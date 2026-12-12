"use strict";

import "adaptive-extender/web";
import { Signal } from "../models/audio-features.js";
import { type VisualizationSettings } from "../models/settings.js";
import { ModelTap } from "./model-tap.js";
import { type StemGrid } from "../models/stem-weights.js";
import { Smoother } from "./visualization-tools.js";

const { trunc, sqrt, sqpw, log, log2, log10, round, max, min, abs } = Math;

//#region Spectrum frame
export class SpectrumFrame {
	static #bottom: number = -240;
	static #top: number = 16000;
	static #silence: number = -75;

	#decibels: Float32Array<ArrayBuffer> = new Float32Array(0);
	#band: Float32Array<ArrayBuffer> = new Float32Array(0);
	#hertz: number = 0;
	#delta: number = 0;
	#level: number = SpectrumFrame.#bottom;
	#time: number | null = null;

	get band(): Float32Array<ArrayBuffer> { return this.#band; }
	get hertz(): number { return this.#hertz; }
	get delta(): number { return this.#delta; }
	get level(): number { return this.#level; }
	get silent(): boolean { return this.#level < SpectrumFrame.#silence; }

	read(analyser: AnalyserNode, time: number): void {
		const { frequencyBinCount: length, fftSize, context } = analyser;
		if (this.#decibels.length !== length) this.#decibels = new Float32Array(length);
		const decibels = this.#decibels;
		analyser.getFloatFrequencyData(decibels);
		const { sampleRate } = context;
		const bottom = SpectrumFrame.#bottom;
		const band = this.#band = decibels.subarray(1, trunc(SpectrumFrame.#top / (sampleRate / 2) * length));
		let power = 0;
		for (let index = 0; index < band.length; index++) {
			const value = band[index] = max(band[index], bottom);
			power += 10 ** (value / 10);
		}
		this.#hertz = sampleRate / fftSize;
		this.#level = 10 * log10(power / band.length);
		const last = this.#time;
		this.#time = time;
		this.#delta = last === null ? 0 : (time - last) / 1000;
	}
}
//#endregion
//#region Dj
export class Dj {
	static #glide: number = 0.408;
	static #attack: number = 0.1;
	static #release: number = 4;
	static #low: number = 0.1;
	static #high: number = 0.98;
	static #bass: number = 250;
	static #treble: number = 3000;
	static #strength: number = 0.5;
	static #patience: number = 30;
	static #warmup: number = 0.5;
	static #window: number = 2;
	static #beat: number = 0.25;
	static #calm: number = 0.111;
	static #wild: number = 0.25;
	static #blink: number = 1;
	static #restless: number = 0.9;
	static #wildest: number = 0.99;
	static #reach: number = 0.375;

	#quiet: Smoother = new Smoother(Dj.#release, -90);
	#loud: Smoother = new Smoother(Dj.#release, -30);
	#balance: Smoother = new Smoother(Dj.#patience, 0);
	#trend: Smoother | null = null;
	#variance: Smoother = new Smoother(Dj.#window, 0);
	#flicker: Smoother = new Smoother(Dj.#blink, 0);
	#levels: Distribution = new Distribution(-240, 60, 1);
	#flickers: Distribution = new Distribution(0, 0.2, 0.0002);
	#heard: number = 0;
	#ceiling: number;
	#base: number;
	#sorted: Float32Array<ArrayBuffer> = new Float32Array(0);
	#shown: Float32Array<ArrayBuffer> = new Float32Array(0);
	#shown2: Float32Array<ArrayBuffer> = new Float32Array(0);
	#focus: Smoother;
	#spread: Smoother;
	#boost: Smoother;
	#tilt: Smoother;
	#punch: Smoother;
	#smoothing: Smoother;

	constructor(configuration: VisualizationSettings) {
		const glide = Dj.#glide;
		this.#ceiling = configuration.focus + configuration.spread;
		this.#base = configuration.smoothing;
		this.#focus = new Smoother(glide, configuration.focus);
		this.#spread = new Smoother(glide, configuration.spread);
		this.#boost = new Smoother(glide, configuration.boost);
		this.#tilt = new Smoother(glide, configuration.tilt);
		this.#punch = new Smoother(glide, configuration.punch);
		this.#smoothing = new Smoother(glide, configuration.smoothing);
	}

	get focus(): number { return this.#focus.value; }
	get spread(): number { return this.#spread.value; }
	get boost(): number { return this.#boost.value; }
	get tilt(): number { return this.#tilt.value; }
	get punch(): number { return this.#punch.value; }
	get smoothing(): number { return this.#smoothing.value; }

	static #percentile(sorted: Float32Array, share: number): number {
		const position = share * (sorted.length - 1);
		const index = trunc(position);
		const next = min(index + 1, sorted.length - 1);
		return sorted[index] + (sorted[next] - sorted[index]) * (position - index);
	}

	static #between(value: number, lowest: number, highest: number): number {
		return min(highest, max(lowest, value));
	}

	forget(): void {
		this.#levels.clear();
		this.#flickers.clear();
		this.#heard = 0;
	}

	measure(frame: SpectrumFrame, source: SpectrumFrame): void {
		const { delta } = frame;
		if (frame.silent || source.silent) {
			this.#heard = 0;
			return;
		}
		const heard = this.#heard += delta;
		if (heard < Dj.#warmup) return;
		const levels = this.#levels;
		const lift = 20 * log10(this.#boost.value);
		const flicker = this.#jitter(frame);
		this.#follow(frame, lift);
		const loudest = ReferenceError.suppress(levels.percentile(Dj.#high), "The song's memory is empty");
		const quiet = this.#quiet.value;
		const loud = max(this.#loud.value, this.#hold(loudest + lift, lift));
		const spread = Dj.#between((loud - quiet) / 2, AudiosetManager.minSpread, AudiosetManager.maxSpread);
		this.#focus.push(Dj.#between((loud + quiet) / 2, AudiosetManager.minFocus, AudiosetManager.maxFocus), delta);
		this.#spread.push(spread, delta);
		this.#boost.push(Dj.#between(10 ** ((this.#ceiling - loudest) / 20), AudiosetManager.minBoost, AudiosetManager.maxBoost), delta);
		this.#tilt.push(this.#lean(source), delta);
		this.#punch.push(this.#squeeze(source, spread), delta);
		this.#smoothing.push(this.#softness(flicker), delta);
	}

	#hold(ceiling: number, lift: number): number {
		return max(ceiling, this.#ceiling + lift);
	}

	#follow(frame: SpectrumFrame, lift: number): void {
		const { band, delta } = frame;
		const levels = this.#levels;
		if (this.#sorted.length !== band.length) this.#sorted = new Float32Array(band.length);
		const sorted = this.#sorted;
		sorted.set(band);
		sorted.sort();
		for (let index = 0; index < band.length; index++) levels.add(band[index] - lift);
		const high = Dj.#percentile(sorted, Dj.#high);
		const loud = this.#loud;
		this.#quiet.push(Dj.#percentile(sorted, Dj.#low), delta);
		loud.chase(high, delta, high > loud.value ? Dj.#attack : Dj.#release);
	}

	#jitter(frame: SpectrumFrame): number {
		const { band, delta } = frame;
		const spread = this.#spread.value;
		const floor = this.#focus.value - spread;
		const width = 2 * spread;
		const flicker = this.#flicker;
		if (this.#shown.length !== band.length) {
			this.#shown = new Float32Array(band.length);
			this.#shown2 = new Float32Array(band.length);
		}
		const shown = this.#shown;
		const shown2 = this.#shown2;
		let total = 0;
		for (let index = 0; index < band.length; index++) {
			const value = Dj.#between((band[index] - floor) / width, 0, 1);
			const step = value - shown[index];
			const step2 = shown[index] - shown2[index];
			if (step * step2 < 0) total += min(abs(step), abs(step2));
			shown2[index] = shown[index];
			shown[index] = value;
		}
		flicker.push(total / band.length, delta);
		return flicker.value;
	}

	#lean(source: SpectrumFrame): number {
		const { band, hertz, delta } = source;
		const bass = Dj.#bass;
		const treble = Dj.#treble;
		const balance = this.#balance;
		let low = 0, lows = 0, high = 0, highs = 0;
		for (let index = 0; index < band.length; index++) {
			const frequency = (index + 1) * hertz;
			if (frequency < bass) {
				low += band[index];
				lows++;
			}
			if (frequency >= treble) {
				high += band[index];
				highs++;
			}
		}
		if (lows < 1 || highs < 1) return balance.value;
		const target = (low / lows - high / highs) / 2 * Dj.#strength;
		balance.push(Dj.#between(target, AudiosetManager.minTilt, AudiosetManager.maxTilt), delta);
		return balance.value;
	}

	#squeeze(source: SpectrumFrame, spread: number): number {
		const { level, delta } = source;
		const trend = this.#trend ??= new Smoother(Dj.#beat, level);
		const variance = this.#variance;
		trend.push(level, delta);
		variance.push((level - trend.value) ** 2, delta);
		const swing = sqrt(variance.value) / spread;
		const calm = Dj.#calm;
		return Dj.#between((swing - calm) / (Dj.#wild - calm), AudiosetManager.minPunch, AudiosetManager.maxPunch);
	}

	#softness(flicker: number): number {
		const flickers = this.#flickers;
		const base = this.#base;
		flickers.add(flicker);
		const restless = flickers.percentile(Dj.#restless);
		const wildest = flickers.percentile(Dj.#wildest);
		if (restless === null || wildest === null || wildest <= restless || flicker <= restless) return base;
		return base + (1 - base) * Dj.#reach * min(1, log(flicker / restless) / log(wildest / restless));
	}
}
//#endregion
//#region Distribution
export class Distribution {
	#low: number;
	#step: number;
	#counts: Uint32Array<ArrayBuffer>;
	#total: number = 0;

	constructor(low: number, high: number, step: number) {
		this.#low = low;
		this.#step = step;
		this.#counts = new Uint32Array(trunc((high - low) / step) + 1);
	}

	add(value: number): void {
		const counts = this.#counts;
		counts[min(counts.length - 1, max(0, trunc((value - this.#low) / this.#step)))]++;
		this.#total++;
	}

	percentile(share: number): number | null {
		const total = this.#total;
		if (total < 1) return null;
		const counts = this.#counts;
		const low = this.#low;
		const step = this.#step;
		const goal = share * total;
		let sum = 0;
		for (let index = 0; index < counts.length; index++) {
			sum += counts[index];
			if (sum >= goal) return low + index * step;
		}
		return low + (counts.length - 1) * step;
	}

	clear(): void {
		this.#counts.fill(0);
		this.#total = 0;
	}
}
//#endregion

//#region Audioset manager
export class AudiosetManager {
	static #minQuality: number = 5;
	static #maxQuality: number = 15;
	static #minSmoothing: number = 0;
	static #maxSmoothing: number = 1;
	static #minFocus: number = -100;
	static #maxFocus: number = -20;
	static #minSpread: number = 1;
	static #maxSpread: number = 59;
	static #minBoost: number = 0.25;
	static #maxBoost: number = 4;
	static #minTilt: number = -12;
	static #maxTilt: number = 12;
	static #minPunch: number = 0;
	static #maxPunch: number = 1;
	static #rate: number = 44100;

	#context: AudioContext;
	#analyser: AnalyserNode;
	#tap: ModelTap;
	#gain: GainNode;
	#lowShelf: BiquadFilterNode;
	#highShelf: BiquadFilterNode;
	#compressor: DynamicsCompressorNode;
	#signal: Signal = Signal.create();
	#bytes: Uint8Array<ArrayBuffer>;
	#frame: SpectrumFrame = new SpectrumFrame();
	#source: SpectrumFrame = new SpectrumFrame();
	#dj: Dj | null = null;

	constructor(media: HTMLMediaElement) {
		const context = this.#context = new AudioContext({ sampleRate: AudiosetManager.#rate });
		media.addEventListener("play", async event => await context.resume());

		const source = context.createMediaElementSource(media);
		source.connect(context.destination);

		const gain = this.#gain = context.createGain();
		gain.gain.value = 1;

		const lowShelf = this.#lowShelf = context.createBiquadFilter();
		lowShelf.type = "lowshelf";
		lowShelf.frequency.value = 250;
		lowShelf.gain.value = 0;

		const highShelf = this.#highShelf = context.createBiquadFilter();
		highShelf.type = "highshelf";
		highShelf.frequency.value = 3000;
		highShelf.gain.value = 0;

		const compressor = this.#compressor = context.createDynamicsCompressor();
		compressor.threshold.value = 0;
		compressor.ratio.value = 1;
		compressor.knee.value = 30;

		const analyser = this.#analyser = context.createAnalyser();
		source.connect(gain);
		gain.connect(lowShelf);
		lowShelf.connect(highShelf);
		highShelf.connect(compressor);
		compressor.connect(analyser);

		this.#tap = new ModelTap(context, source);

		this.#bytes = new Uint8Array(analyser.frequencyBinCount);
	}

	static get minQuality(): number { return AudiosetManager.#minQuality; }
	static get maxQuality(): number { return AudiosetManager.#maxQuality; }
	static get minSmoothing(): number { return AudiosetManager.#minSmoothing; }
	static get maxSmoothing(): number { return AudiosetManager.#maxSmoothing; }
	static get minFocus(): number { return AudiosetManager.#minFocus; }
	static get maxFocus(): number { return AudiosetManager.#maxFocus; }
	static get minSpread(): number { return AudiosetManager.#minSpread; }
	static get maxSpread(): number { return AudiosetManager.#maxSpread; }
	static get minBoost(): number { return AudiosetManager.#minBoost; }
	static get maxBoost(): number { return AudiosetManager.#maxBoost; }
	static get minTilt(): number { return AudiosetManager.#minTilt; }
	static get maxTilt(): number { return AudiosetManager.#maxTilt; }
	static get minPunch(): number { return AudiosetManager.#minPunch; }
	static get maxPunch(): number { return AudiosetManager.#maxPunch; }

	get sampleRate(): number { return this.#context.sampleRate; }
	get signal(): Signal { return this.#signal; }

	get dj(): Dj | null { return this.#dj; }
	set dj(value: Dj | null) { this.#dj = value; }

	get quality(): number {
		return log2(this.#analyser.fftSize);
	}

	set quality(value: number) {
		if (!Number.isFinite(value)) throw new TypeError(`The quality ${value} must be a finite number`);
		value = trunc(value).clamp(AudiosetManager.#minQuality, AudiosetManager.#maxQuality);
		const analyser = this.#analyser;
		analyser.fftSize = (1 << value);
		this.#bytes = new Uint8Array(analyser.frequencyBinCount);
	}

	get smoothing(): number {
		return this.#analyser.smoothingTimeConstant;
	}

	set smoothing(value: number) {
		if (!Number.isFinite(value)) throw new TypeError(`The smoothing ${value} must be a finite number`);
		this.#analyser.smoothingTimeConstant = value.clamp(AudiosetManager.#minSmoothing, AudiosetManager.#maxSmoothing);
	}

	get focus(): number {
		const { maxDecibels, minDecibels } = this.#analyser;
		return (maxDecibels + minDecibels) / 2;
	}

	set focus(value: number) {
		if (!Number.isFinite(value)) throw new TypeError(`The focus ${value} must be a finite number`);
		value = value.clamp(AudiosetManager.#minFocus, AudiosetManager.#maxFocus);
		const { spread } = this;
		this.#applyDecibels(round(value - spread), round(value + spread));
	}

	get spread(): number {
		const { maxDecibels, minDecibels } = this.#analyser;
		return (maxDecibels - minDecibels) / 2;
	}

	set spread(value: number) {
		if (!Number.isFinite(value)) throw new TypeError(`The spread ${value} must be a finite number`);
		value = value.clamp(AudiosetManager.#minSpread, AudiosetManager.#maxSpread);
		const { focus } = this;
		this.#applyDecibels(round(focus - value), round(focus + value));
	}

	#applyDecibels(minDecibels: number, maxDecibels: number): void {
		const analyser = this.#analyser;
		if (minDecibels >= analyser.maxDecibels) {
			analyser.maxDecibels = maxDecibels;
			analyser.minDecibels = minDecibels;
			return;
		}
		analyser.minDecibels = minDecibels;
		analyser.maxDecibels = maxDecibels;
	}

	get boost(): number {
		return this.#gain.gain.value;
	}

	set boost(value: number) {
		if (!Number.isFinite(value)) throw new TypeError(`The boost ${value} must be a finite number`);
		this.#gain.gain.value = value.clamp(AudiosetManager.#minBoost, AudiosetManager.#maxBoost);
	}

	get tilt(): number {
		return this.#highShelf.gain.value;
	}

	set tilt(value: number) {
		if (!Number.isFinite(value)) throw new TypeError(`The tilt ${value} must be a finite number`);
		value = value.clamp(AudiosetManager.#minTilt, AudiosetManager.#maxTilt);
		this.#lowShelf.gain.value = -value;
		this.#highShelf.gain.value = value;
	}

	get punch(): number {
		return this.#compressor.ratio.value.lerp(1, 12, 0, 1);
	}

	set punch(value: number) {
		if (!Number.isFinite(value)) throw new TypeError(`The punch ${value} must be a finite number`);
		value = value.clamp(AudiosetManager.#minPunch, AudiosetManager.#maxPunch);
		const compressor = this.#compressor;
		compressor.threshold.value = value.lerp(0, 1, 0, -24);
		compressor.ratio.value = value.lerp(0, 1, 1, 12);
		compressor.knee.value = value.lerp(0, 1, 30, 0);
	}

	apply(configuration: VisualizationSettings): void {
		this.quality = configuration.quality;
		this.smoothing = configuration.smoothing;
		const focus = configuration.focus.clamp(AudiosetManager.#minFocus, AudiosetManager.#maxFocus);
		const spread = configuration.spread.clamp(AudiosetManager.#minSpread, AudiosetManager.#maxSpread);
		this.#applyDecibels(round(focus - spread), round(focus + spread));
		this.boost = configuration.boost;
		this.tilt = configuration.tilt;
		this.punch = configuration.punch;
	}

	#steer(analyser: AnalyserNode): void {
		const dj = this.#dj;
		if (dj === null) return;
		const frame = this.#frame;
		const source = this.#source;
		const time = performance.now();
		frame.read(analyser, time);
		this.#tap.read(source, time);
		dj.measure(frame, source);
		const { focus, spread } = dj;
		this.#applyDecibels(round(focus - spread), round(focus + spread));
		this.boost = dj.boost;
		this.tilt = dj.tilt;
		this.punch = dj.punch;
		this.smoothing = dj.smoothing;
	}

	capture(grid: StemGrid | null): void {
		const signal = this.#signal;
		const bytes = this.#bytes;
		const { frequency, temporal, model } = signal;
		const analyser = this.#analyser;
		const { length } = bytes;
		this.#steer(analyser);
		analyser.getByteFrequencyData(bytes);
		for (let index = 0; index < length; index++) frequency[index] = bytes[index] / 255;

		let summary = 0;
		analyser.getByteTimeDomainData(bytes);
		for (let index = 0; index < length; index++) {
			const datum = bytes[index] / 255;
			temporal[index] = datum;
			summary += sqpw(datum * 2 - 1);
		}

		if (grid !== null) this.#tap.capture(model, grid);

		signal.publish(length, sqrt(summary / length), performance.timeOrigin + performance.now());
	}
}
//#endregion
