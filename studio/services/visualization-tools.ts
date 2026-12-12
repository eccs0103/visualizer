"use strict";

import "adaptive-extender/worker";
import { Color, Vector2D } from "adaptive-extender/worker";
import { SabLayout } from "../models/audio-features.js";
import { type Audioset, type Host } from "../models/visualization.js";

const { split, PI, exp, sqrt, asin, min, max, abs, log10, round, trunc, ceil } = Math;

//#region Shaper
export interface Curve {
	(x: number): number;
}

export class Shaper {
	static #arcsinSaturate: Shaper = new Shaper(x => asin(sqrt(x)) * 2 / PI);
	static #smoothstep: Shaper = new Shaper(x => x * x * (3 - 2 * x));

	#callback: Curve;

	constructor(callback: Curve) {
		this.#callback = callback;
	}

	static get arcsinSaturate(): Shaper { return this.#arcsinSaturate; }
	static get smoothstep(): Shaper { return this.#smoothstep; }

	static sigmoid(steepness: number = 12, center: number = 0.5): Shaper {
		return new Shaper(x => 1 / (1 + exp(-(steepness * (x - center)))));
	}

	static exponential(steepness: number): Shaper {
		const range = exp(steepness) - 1;
		return new Shaper(x => (exp(x * steepness) - 1) / range);
	}

	apply(value: number): number {
		return this.#callback(value);
	}

	then(next: Shaper): Shaper {
		const callback = this.#callback;
		const following = next.#callback;
		return new Shaper(x => following(callback(x)));
	}

	between(low: number, high: number): Shaper {
		const callback = this.#callback;
		return new Shaper(x => callback(x.clamp(low, high).lerp(low, high)));
	}
}
//#endregion
//#region Hue drift
export class HueDrift {
	#color: Color;
	#rate: number;
	#offset: number = 0;

	constructor(color: Color, rate: number) {
		this.#color = color;
		this.#rate = rate;
	}

	get color(): Color { return this.#color; }

	tick(delta: number, factor: number = 1): void {
		if (!Number.isFinite(delta)) return;
		const [integer, fractional] = split(this.#offset + this.#rate * delta * factor);
		this.#color.rotate(integer);
		this.#offset = fractional;
	}
}
//#endregion
//#region Stem mix
export class StemMix {
	static #range: number = 60;
	static #tiny: number = 1e-6;
	static #steps: number = 1024;
	static #decibels: Float64Array = StemMix.#tabulate();

	#drums: number;
	#bass: number;
	#vocals: number;
	#guitar: number;
	#keys: number;
	#other: number;
	#gain: number;
	#spectrum: Float32Array = new Float32Array(0);

	constructor(drums: number, bass: number, vocals: number, guitar: number, keys: number, other: number, gain: number) {
		this.#drums = drums;
		this.#bass = bass;
		this.#vocals = vocals;
		this.#guitar = guitar;
		this.#keys = keys;
		this.#other = other;
		this.#gain = gain;
	}

	mix(audioset: Audioset): Float32Array {
		const whole = audioset.dataFrequency;
		const drums = audioset.dataDrums;
		const bass = audioset.dataBass;
		const vocals = audioset.dataVocals;
		const guitar = audioset.dataGuitar;
		const keys = audioset.dataKeys;
		const other = audioset.dataOther;
		const { length } = whole;
		let spectrum = this.#spectrum;
		if (spectrum.length !== length) spectrum = this.#spectrum = new Float32Array(length);
		const cutDrums = 1 - this.#drums;
		const cutBass = 1 - this.#bass;
		const cutVocals = 1 - this.#vocals;
		const cutGuitar = 1 - this.#guitar;
		const cutKeys = 1 - this.#keys;
		const cutOther = 1 - this.#other;
		const gain = this.#gain;
		for (let index = 0; index < length; index++) {
			const rest = whole[index] - drums[index] * cutDrums - bass[index] * cutBass - vocals[index] * cutVocals - guitar[index] * cutGuitar - keys[index] * cutKeys - other[index] * cutOther;
			spectrum[index] = min(1, rest * gain);
		}
		return spectrum;
	}

	static #tabulate(): Float64Array {
		const steps = StemMix.#steps;
		const range = StemMix.#range;
		const tiny = StemMix.#tiny;
		const decibels = new Float64Array(steps + 2);
		for (let step = 0; step <= steps; step++) decibels[step] = 20 * log10(max(tiny, 1 - step / steps)) / range;
		decibels[steps + 1] = decibels[steps];
		return decibels;
	}

	separate(audioset: Audioset): Float32Array {
		const whole = audioset.dataFrequency;
		const drums = audioset.dataDrums;
		const bass = audioset.dataBass;
		const vocals = audioset.dataVocals;
		const guitar = audioset.dataGuitar;
		const keys = audioset.dataKeys;
		const other = audioset.dataOther;
		const decibels = StemMix.#decibels;
		const steps = StemMix.#steps;
		const { length } = whole;
		let spectrum = this.#spectrum;
		if (spectrum.length !== length) spectrum = this.#spectrum = new Float32Array(length);
		const cutDrums = 1 - this.#drums;
		const cutBass = 1 - this.#bass;
		const cutVocals = 1 - this.#vocals;
		const cutGuitar = 1 - this.#guitar;
		const cutKeys = 1 - this.#keys;
		const cutOther = 1 - this.#other;
		const gain = this.#gain;
		for (let index = 0; index < length; index++) {
			const value = whole[index];
			const cut = drums[index] * cutDrums + bass[index] * cutBass + vocals[index] * cutVocals + guitar[index] * cutGuitar + keys[index] * cutKeys + other[index] * cutOther;
			if (value <= 0 || cut <= 0) {
				spectrum[index] = min(1, max(0, value) * gain);
				continue;
			}
			const position = min(steps, max(0, cut / value * steps));
			const step = trunc(position);
			const low = decibels[step];
			spectrum[index] = min(1, max(0, value + low + (decibels[step + 1] - low) * (position - step)) * gain);
		}
		return spectrum;
	}
}
//#endregion
//#region Spectrum analysis
export class SpectrumAnalysis {
	static #capacity: number = 1280;
	static #multiplier: number = 1.5;
	static #window: number = 63.5 / 60 * 1000;
	static #gap: number = 3.5 / 60 * 1000;
	static #bands: [number, number][] = [
		[20, 60],
		[60, 250],
		[250, 500],
		[500, 2000],
		[2000, 6000],
		[6000, 20000],
	];

	#previous: Float32Array = new Float32Array(SabLayout.maxLength);
	#fluxHistory: Float32Array = new Float32Array(SpectrumAnalysis.#capacity);
	#timeHistory: Float64Array = new Float64Array(SpectrumAnalysis.#capacity);
	#fluxCursor: number = 0;
	#lastBeat: number = -Infinity;
	#bins: [number, number][] | null = null;
	#length: number = 0;
	#sampleRate: number = 0;
	#time: number | null = null;
	#values: Float32Array = new Float32Array(12);
	#pending: boolean = false;
	#percussiveness: number = 0;
	#mean: number = 0;
	#deviation: number = 0;

	get spectralFlux(): number { return this.#values[0]; }
	get subBass(): number { return this.#resolved[1]; }
	get bass(): number { return this.#resolved[2]; }
	get lowMid(): number { return this.#resolved[3]; }
	get mid(): number { return this.#resolved[4]; }
	get highMid(): number { return this.#resolved[5]; }
	get high(): number { return this.#resolved[6]; }
	get spectralCentroid(): number { return this.#resolved[7]; }
	get percussiveness(): number { return this.#values[8]; }
	get beatDetected(): boolean { return this.#values[9] > 0.5; }
	get dropIntensity(): number { return this.#resolved[10]; }
	get bassLevel(): number { return this.#resolved[11]; }

	get #resolved(): Float32Array {
		const values = this.#values;
		if (!this.#pending) return values;
		this.#pending = false;
		const previous = this.#previous;
		const length = this.#length;
		this.#computeBandEnergies(previous, this.#obtainBins(length, this.#sampleRate));
		values[7] = this.#computeSpectralCentroid(previous, length);
		values[10] = min(1, this.#percussiveness * 3) * values[1];
		values[11] = values[1] * 0.4 + values[2] * 0.6;
		return values;
	}

	get energy(): number {
		const values = this.#resolved;
		return values[1] + values[2] + values[3] + values[4] + values[5] + values[6];
	}

	static centroid(...analyses: SpectrumAnalysis[]): number {
		let weighted = 0, total = 0;
		for (const { spectralCentroid, energy } of analyses) {
			weighted += spectralCentroid * energy;
			total += energy;
		}
		if (total > 0) return weighted / total;
		return 0;
	}

	#computeBins(length: number, sampleRate: number): [number, number][] {
		const binWidth = (sampleRate / 2) / length;
		return SpectrumAnalysis.#bands.map(([low, high]) => [
			max(0, round(low / binWidth)),
			min(length - 1, round(high / binWidth)),
		]);
	}

	#obtainBins(length: number, sampleRate: number): [number, number][] {
		const bins = this.#bins;
		if (bins !== null && length === this.#length && sampleRate === this.#sampleRate) return bins;
		this.#length = length;
		this.#sampleRate = sampleRate;
		return this.#bins = this.#computeBins(length, sampleRate);
	}

	#computeSpectralFlux(frequency: ArrayLike<number>, length: number, time: number): number {
		const previous = this.#previous;
		const capacity = SpectrumAnalysis.#capacity;
		const cursor = this.#fluxCursor;
		let flux = 0;
		for (let binIndex = 0; binIndex < length; binIndex++) {
			const diff = frequency[binIndex] - previous[binIndex];
			if (diff > 0) flux += diff;
		}
		flux /= length;
		previous.set(frequency);
		this.#fluxHistory[cursor % capacity] = flux;
		this.#timeHistory[cursor % capacity] = time;
		this.#fluxCursor = cursor + 1;
		return flux;
	}

	#computeBandEnergies(frequency: ArrayLike<number>, bins: [number, number][]): void {
		const values = this.#values;
		for (let bandIndex = 0; bandIndex < 6; bandIndex++) {
			const [low, high] = bins[bandIndex];
			values[1 + bandIndex] = 0;
			if (low >= high) continue;
			let sum = 0;
			for (let binIndex = low; binIndex <= high; binIndex++) sum += frequency[binIndex];
			values[1 + bandIndex] = sum / (high - low + 1);
		}
	}

	#computeSpectralCentroid(frequency: ArrayLike<number>, length: number): number {
		let sumWeighted = 0, sumEnergy = 0;
		for (let binIndex = 0; binIndex < length; binIndex++) {
			sumWeighted += frequency[binIndex] * binIndex;
			sumEnergy += frequency[binIndex];
		}
		if (sumEnergy > 0.001) return sumWeighted / (sumEnergy * length);
		return 0;
	}

	#computeFluxStats(time: number): void {
		const fluxHistory = this.#fluxHistory;
		const timeHistory = this.#timeHistory;
		const capacity = SpectrumAnalysis.#capacity;
		const cursor = this.#fluxCursor;
		const filled = min(cursor, capacity);
		const window = SpectrumAnalysis.#window;
		let count = 0;
		while (count < filled && time - timeHistory[(cursor - 1 - count) % capacity] < window) count++;
		const start = (cursor - count) % capacity;
		const end = cursor % capacity;
		const wraps = count > 0 && start >= end;
		let mean = 0;
		for (let index = wraps ? 0 : start; index < end; index++) mean += fluxHistory[index];
		if (wraps) for (let index = start; index < capacity; index++) mean += fluxHistory[index];
		mean /= max(1, count);
		let variance = 0;
		for (let index = wraps ? 0 : start; index < end; index++) {
			const diff = fluxHistory[index] - mean;
			variance += diff * diff;
		}
		if (wraps) for (let index = start; index < capacity; index++) {
			const diff = fluxHistory[index] - mean;
			variance += diff * diff;
		}
		this.#mean = mean;
		this.#deviation = sqrt(variance / max(1, count));
	}

	#detectBeat(flux: number, time: number): boolean {
		const detected = flux > this.#mean + SpectrumAnalysis.#multiplier * this.#deviation && time - this.#lastBeat >= SpectrumAnalysis.#gap;
		if (detected) this.#lastBeat = time;
		return detected;
	}

	analyze(spectrum: ArrayLike<number>, audioset: Audioset): void {
		const { time, length, sampleRate } = audioset;
		if (time === this.#time) return;
		this.#time = time;
		if (length === 0) return;

		this.#obtainBins(length, sampleRate);
		const flux = this.#computeSpectralFlux(spectrum, length, time);
		this.#computeFluxStats(time);
		const percussiveness = this.#percussiveness = min(1, flux / (this.#mean + 0.001));
		const beatDetected = this.#detectBeat(flux, time);

		const values = this.#values;
		values[0] = flux;
		values[8] = percussiveness;
		values[9] = Number(beatDetected);
		this.#pending = true;
	}
}
//#endregion
//#region Waveform analysis
export class WaveformAnalysis {
	static #onset: number = 0.15;
	static #density: number = 1.5;
	static #short: number = 0.4;
	static #long: number = 8;
	static #floor: number = 80;
	static #silence: number = 0.01;
	static #samples: number = 512;
	static #typical: number = 67.55;
	static #busy: number = 0.5802;
	static #jump: number = 3.936;
	static #loud: number = 0.4753;
	static #punch: number = 0.4606;

	#time: number | null = null;
	#follower: Smoother = new Smoother(WaveformAnalysis.#onset, WaveformAnalysis.#typical);
	#weight: Smoother = new Smoother(WaveformAnalysis.#density);
	#near: Smoother = new Smoother(WaveformAnalysis.#short, WaveformAnalysis.#typical);
	#far: Smoother = new Smoother(WaveformAnalysis.#long, WaveformAnalysis.#typical);
	#level: number = 0;
	#hit: number = 0;

	get level(): number { return this.#level; }
	get hit(): number { return this.#hit; }

	analyze(audioset: Audioset): void {
		const follower = this.#follower;
		const weight = this.#weight;
		const near = this.#near;
		const far = this.#far;
		const { time, sampleRate, dataTemporal } = audioset;
		const { length } = dataTemporal;
		const last = this.#time;

		if (time === last) return;
		this.#time = time;
		if (last === null) return;
		const delta = (time - last) / 1000;
		if (!Number.isFinite(delta) || delta <= 0) return;
		const count = min(length, max(WaveformAnalysis.#samples, round(delta * sampleRate)));
		let sum = 0;
		let peak = 0;
		for (let index = length - count; index < length; index++) {
			const sample = dataTemporal[index] * 2 - 1;
			sum += sample * sample;
			peak = max(peak, abs(sample));
		}
		const rms = sqrt(sum / count);
		this.#level = 0;
		this.#hit = 0;
		if (rms < WaveformAnalysis.#silence) return;
		const energy = 20 * log10(rms) + WaveformAnalysis.#floor;
		follower.push(energy, delta);
		weight.push(max(0, energy - follower.value) * rms, delta);
		near.push(energy, delta);
		far.push(energy, delta);
		const context = min(1, weight.value / WaveformAnalysis.#busy + max(0, near.value - far.value) / WaveformAnalysis.#jump);
		this.#level = min(1, context * rms / WaveformAnalysis.#loud);
		this.#hit = min(1, context * peak * rms / WaveformAnalysis.#punch);
	}
}
//#endregion
//#region Trail
export class Trail {
	#interval: number;
	#values: Float32Array;
	#cursor: number = 0;
	#count: number = 0;
	#wait: number = 0;
	#held: number = 0;

	constructor(seconds: number, interval: number = 0.01) {
		this.#interval = interval;
		this.#values = new Float32Array(trunc(seconds / interval) + 2);
	}

	get size(): number { return this.#values.length; }
	get count(): number { return this.#count; }

	push(value: number, delta: number): void {
		const values = this.#values;
		const interval = this.#interval;
		const { length } = values;
		let cursor = this.#cursor;
		let count = this.#count;
		let held = max(this.#held, value);
		let wait = this.#wait - min(delta, interval * length);
		while (wait <= 0) {
			cursor = (cursor + 1) % length;
			values[cursor] = held;
			held = value;
			wait += interval;
			count++;
		}
		this.#cursor = cursor;
		this.#count = min(count, length);
		this.#held = held;
		this.#wait = wait;
	}

	at(seconds: number): number {
		const values = this.#values;
		const cursor = this.#cursor;
		const { length } = values;
		const position = seconds / this.#interval;
		const step = trunc(position);
		const slot = cursor - step;
		const newer = values[(slot % length + length) % length];
		const older = values[((slot - 1) % length + length) % length];
		return newer + (older - newer) * (position - step);
	}

	copy(target: Float64Array): Float64Array {
		const values = this.#values;
		const count = this.#count;
		const copied = target.subarray(0, count);
		copied.set(count < values.length ? values.subarray(1, count + 1) : values);
		return copied;
	}

	clear(): void {
		this.#cursor = 0;
		this.#count = 0;
		this.#wait = 0;
		this.#held = 0;
	}
}
//#endregion
//#region Belt
export class Belt {
	static #slots: number = 1024;

	#spacing: number;
	#values: Float64Array = new Float64Array(Belt.#slots);
	#cursor: number = 0;
	#rest: number = 0;
	#value: number;

	constructor(span: number, value: number, slope: number) {
		const values = this.#values;
		const { length } = values;
		const spacing = this.#spacing = span / (length - 2);
		this.#value = value;
		for (let slot = 0; slot < length; slot++) values[(length - slot) % length] = value - slope * slot * spacing;
	}

	advance(distance: number, value: number): void {
		const values = this.#values;
		const spacing = this.#spacing;
		const rest = this.#rest;
		const start = this.#value;
		const { length } = values;
		const total = rest + distance;
		const slots = trunc(total / spacing);
		let cursor = this.#cursor;
		for (let slot = max(1, slots - length + 1); slot <= slots; slot++) {
			cursor = (cursor + 1) % length;
			values[cursor] = start + (value - start) * (slot * spacing - rest) / distance;
		}
		this.#cursor = cursor;
		this.#rest = total - slots * spacing;
		this.#value = value;
	}

	at(distance: number): number {
		const values = this.#values;
		const cursor = this.#cursor;
		const rest = this.#rest;
		const { length } = values;
		const newest = values[cursor];
		if (distance < rest) {
			const value = this.#value;
			return value + (newest - value) * distance / rest;
		}
		const position = (distance - rest) / this.#spacing;
		const step = trunc(position);
		const slot = cursor - step;
		const newer = values[(slot % length + length) % length];
		const older = values[((slot - 1) % length + length) % length];
		return newer + (older - newer) * (position - step);
	}
}
//#endregion
//#region Auto range
export class AutoRange {
	static #seconds: number = 32;
	static #interval: number = 0.125;
	static #refresh: number = 0.5;
	static #warmup: number = 40;
	static #floor: number = 0.3;
	static #silence: number = 0.01;
	static #gap: number = 1.5;

	#lowPrior: number;
	#highPrior: number;
	#trail: Trail = new Trail(AutoRange.#seconds, AutoRange.#interval);
	#sorted: Float64Array = new Float64Array(this.#trail.size);
	#untilRefresh: number = 0;
	#silent: number = 0;
	#low: number;
	#high: number;
	#level: number = 0;

	constructor(low: number, high: number) {
		this.#lowPrior = low;
		this.#highPrior = high;
		this.#low = low;
		this.#high = high;
	}

	get level(): number { return this.#level; }

	#reset(): void {
		this.#trail.clear();
		this.#low = this.#lowPrior;
		this.#high = this.#highPrior;
	}

	#watchSilence(volume: number, delta: number): void {
		if (volume >= AutoRange.#silence) {
			this.#silent = 0;
			return;
		}
		const gap = AutoRange.#gap;
		const before = this.#silent;
		const silent = this.#silent = before + delta;
		if (before >= gap || silent < gap) return;
		this.#reset();
	}

	#sample(value: number, delta: number): void {
		this.#trail.push(value, delta);
		this.#untilRefresh -= delta;
		if (this.#untilRefresh > 0) return;
		this.#untilRefresh += AutoRange.#refresh;
		this.#refit();
	}

	#refit(): void {
		const sorted = this.#trail.copy(this.#sorted);
		const { length: count } = sorted;
		if (count < 8) return;
		sorted.sort();
		let low = sorted[trunc(count * 0.05)], high = sorted[min(count - 1, trunc(count * 0.95))];
		const lowPrior = this.#lowPrior;
		const highPrior = this.#highPrior;
		const floor = (highPrior - lowPrior) * AutoRange.#floor;
		if (high - low < floor) {
			const middle = (high + low) / 2;
			low = middle - floor / 2;
			high = middle + floor / 2;
		}
		const trust = min(1, count / AutoRange.#warmup);
		this.#low = lowPrior + (low - lowPrior) * trust;
		this.#high = highPrior + (high - highPrior) * trust;
	}

	push(value: number, host: Host): void {
		const { audioset, environment } = host;
		const { volume } = audioset;
		let { delta } = environment;
		if (!Number.isFinite(delta) || delta < 0) delta = 0;
		this.#watchSilence(volume, delta);
		if (volume >= AutoRange.#silence) this.#sample(value, delta);
		const low = this.#low;
		const high = max(this.#high, low + 1e-9);
		this.#level = value.clamp(low, high).lerp(low, high, 0, 1);
	}
}
//#endregion
//#region Smoother
export class Smoother {
	#seconds: number;
	#value: number;

	constructor(seconds: number, value: number = 0) {
		this.#seconds = seconds;
		this.#value = value;
	}

	get value(): number { return this.#value; }

	push(target: number, delta: number): void {
		this.chase(target, delta, this.#seconds);
	}

	chase(target: number, delta: number, seconds: number): void {
		if (!Number.isFinite(delta) || delta <= 0) return;
		const value = this.#value;
		this.#value = value + (target - value) * (1 - exp(-delta / seconds));
	}

	raise(floor: number): void {
		this.#value = max(floor, this.#value);
	}
}
//#endregion
//#region Blur
export class Blur {
	static #detail: number = 2;

	#scratch: OffscreenCanvasRenderingContext2D = ReferenceError.suppress(new OffscreenCanvas(1, 1).getContext("2d"), "Failed to acquire 2D rendering context for the blur");

	#prepare(context: OffscreenCanvasRenderingContext2D, radius: number): OffscreenCanvasRenderingContext2D {
		const detail = Blur.#detail;
		if (radius <= detail) {
			context.filter = `blur(${radius}px)`;
			return context;
		}
		const scratch = this.#scratch;
		const { canvas } = scratch;
		const scale = detail / radius;
		const width = ceil(context.canvas.width * scale);
		const height = ceil(context.canvas.height * scale);
		if (canvas.width < width || canvas.height < height) {
			canvas.width = max(canvas.width, width);
			canvas.height = max(canvas.height, height);
		}
		const { a, b, c, d, e, f } = context.getTransform();
		scratch.resetTransform();
		scratch.clearRect(0, 0, canvas.width, canvas.height);
		scratch.setTransform(a * scale, b * scale, c * scale, d * scale, e * scale, f * scale);
		scratch.fillStyle = context.fillStyle;
		scratch.strokeStyle = context.strokeStyle;
		scratch.lineWidth = context.lineWidth;
		scratch.lineJoin = context.lineJoin;
		scratch.lineCap = context.lineCap;
		scratch.filter = `blur(${detail}px)`;
		return scratch;
	}

	#compose(context: OffscreenCanvasRenderingContext2D, radius: number): void {
		const detail = Blur.#detail;
		if (radius <= detail) {
			context.filter = "none";
			return;
		}
		const scale = detail / radius;
		const { width, height } = context.canvas;

		context.save();
		context.resetTransform();
		context.drawImage(this.#scratch.canvas, 0, 0, width * scale, height * scale, 0, 0, width, height);
		context.restore();
	}

	fill(context: OffscreenCanvasRenderingContext2D, path: Path2D, radius: number): void {
		this.#prepare(context, radius).fill(path);
		this.#compose(context, radius);
	}

	stroke(context: OffscreenCanvasRenderingContext2D, path: Path2D, radius: number): void {
		this.#prepare(context, radius).stroke(path);
		this.#compose(context, radius);
	}
}
//#endregion
//#region Polyline
export class Polyline {
	static #span: number = 64;
	static #step: number = 4;

	#path: Path2D = new Path2D();
	#sparse: Path2D = new Path2D();
	#pieces: Path2D[] = [];
	#origin: Vector2D = Vector2D.newNaN;
	#count: number = 0;

	get path(): Path2D { return this.#path; }
	get sparse(): Path2D { return this.#sparse; }

	moveTo(x: number, y: number): void {
		const origin = this.#origin;
		const piece = new Path2D();

		this.#count++;
		this.#path.moveTo(x, y);
		this.#sparse.moveTo(x, y);
		piece.moveTo(x, y);
		this.#pieces.push(piece);
		origin.x = x;
		origin.y = y;
	}

	lineTo(x: number, y: number): void {
		const pieces = this.#pieces;
		const count = this.#count;
		if (count === 0) return this.moveTo(x, y);

		this.#count = count + 1;
		this.#path.lineTo(x, y);
		if (count % Polyline.#step === 0) this.#sparse.lineTo(x, y);
		pieces[pieces.length - 1].lineTo(x, y);
		if (count % Polyline.#span !== 0) return;
		const piece = new Path2D();
		piece.moveTo(x, y);
		pieces.push(piece);
	}

	closePath(): void {
		const pieces = this.#pieces;
		const { x, y } = this.#origin;

		this.#path.closePath();
		this.#sparse.closePath();
		if (pieces.length === 0) return;
		pieces[pieces.length - 1].lineTo(x, y);
	}

	stroke(context: OffscreenCanvasRenderingContext2D): void {
		for (const piece of this.#pieces) context.stroke(piece);
	}
}
//#endregion
