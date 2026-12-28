"use strict";

import "adaptive-extender/web";
import { PowerRow } from "../models/rows.js";
import { Smoother } from "./visualization-tools.js";

const { min, max, round, trunc, sqrt, log10 } = Math;

//#region Power scanner
class PowerBand {
	static #range: number = 25;

	#begin: number;
	#end: number;
	#top: number;

	constructor(begin: number, end: number, top: number) {
		this.#begin = begin;
		this.#end = end;
		this.#top = top;
	}

	measure(spectrum: Float32Array, hertz: number): number {
		const end = max(1, round(this.#end / hertz));
		let power = 0;
		for (let bin = max(1, round(this.#begin / hertz)); bin <= end; bin++) power += 10 ** (spectrum[bin] / 10);
		return min(1, max(0, 1 + (10 * log10(power + 1e-12) - this.#top) / PowerBand.#range));
	}
}

class PowerSample {
	#strength: number;
	#fill: number;

	constructor(strength: number, fill: number) {
		this.#strength = strength;
		this.#fill = fill;
	}

	get strength(): number { return this.#strength; }
	get fill(): number { return this.#fill; }
}

class PowerProbe {
	static #size: number = 2048;
	static #audible: number = -60;
	static #limit: number = 16000;
	static #bands: readonly PowerBand[] = [new PowerBand(20, 60, -22), new PowerBand(60, 250, -20), new PowerBand(250, 500, -27), new PowerBand(500, 2000, -22), new PowerBand(2000, 6000, -22), new PowerBand(6000, 16000, -25)];

	#analyser: AnalyserNode;
	#spectrum: Float32Array<ArrayBuffer>;

	constructor(context: OfflineAudioContext, source: AudioNode) {
		const analyser = this.#analyser = context.createAnalyser();
		analyser.fftSize = PowerProbe.#size;
		analyser.smoothingTimeConstant = 0;
		source.connect(analyser);
		analyser.connect(context.destination);
		this.#spectrum = new Float32Array(analyser.frequencyBinCount);
	}

	measure(): PowerSample {
		const analyser = this.#analyser;
		const spectrum = this.#spectrum;
		const bands = PowerProbe.#bands;
		const hertz = analyser.context.sampleRate / analyser.fftSize;
		analyser.getFloatFrequencyData(spectrum);
		const limit = min(spectrum.length, trunc(PowerProbe.#limit / hertz));
		let audible = 0;
		for (let bin = 1; bin < limit; bin++) if (spectrum[bin] > PowerProbe.#audible) audible++;
		return new PowerSample(bands.reduce((total, band) => total + band.measure(spectrum, hertz), 0) / bands.length, audible / limit);
	}
}

export class PowerScanner {
	static #rate: number = 44100;
	static #share: number = 0.95;
	static #window: number = 2;
	static #lag: number = 0.3;

	static #ease(values: readonly number[], seconds: number): number[] {
		const smoother = new Smoother(seconds);
		return values.map((value) => {
			smoother.push(value, PowerRow.step);
			return smoother.value;
		});
	}

	static #normalize(values: readonly number[]): number[] {
		const sorted = PowerScanner.#ease(values, 1).sort((value, value2) => value - value2);
		const best = max(0.01, sorted[trunc(sorted.length * PowerScanner.#share)] ?? 1);
		return values.map(value => min(1, value / best));
	}

	static #settle(values: readonly number[]): Float32Array<ArrayBuffer> {
		const half = round(PowerScanner.#window / 2 / PowerRow.step);
		const shift = round(PowerScanner.#lag / PowerRow.step) - 1;
		return Float32Array.from(values.keys(), (index) => {
			const center = max(0, min(values.length - 1, index + shift));
			const near = values.slice(max(0, center - half), center + half + 1).sort((value, value2) => value - value2);
			return near[trunc(near.length / 2)];
		});
	}

	static #judge(samples: readonly PowerSample[]): Float32Array<ArrayBuffer> {
		const lag = PowerScanner.#lag;
		const strengths = PowerScanner.#normalize(PowerScanner.#ease(samples.map(sample => sample.strength), lag));
		const fills = PowerScanner.#normalize(PowerScanner.#ease(samples.map(sample => sample.fill), lag));
		return PowerScanner.#settle(PowerScanner.#normalize(strengths.map((strength, index) => sqrt(strength * fills[index]))));
	}

	static async #sample(context: OfflineAudioContext, probe: PowerProbe, time: number): Promise<PowerSample> {
		await context.suspend(time);
		const sample = probe.measure();
		void context.resume();
		return sample;
	}

	async scan(file: Blob): Promise<Float32Array<ArrayBuffer>> {
		const rate = PowerScanner.#rate;
		const decoder = new OfflineAudioContext(1, 1, rate);
		const buffer = await decoder.decodeAudioData(await file.arrayBuffer());
		const context = new OfflineAudioContext(1, buffer.length, rate);
		const source = context.createBufferSource();
		source.buffer = buffer;
		const probe = new PowerProbe(context, source);
		const { step } = PowerRow;
		const samples: Promise<PowerSample>[] = [];
		for (let index = 1; index * step < buffer.duration - step; index++) samples.push(PowerScanner.#sample(context, probe, index * step));
		source.start();
		await context.startRendering();
		return PowerScanner.#judge(await Promise.all(samples));
	}
}
//#endregion
