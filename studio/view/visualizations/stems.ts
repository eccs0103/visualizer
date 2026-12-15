"use strict";

import "adaptive-extender/worker";
import { Color } from "adaptive-extender/worker";
import { Registry, Visualization } from "../../services/visualization-registry.js";
import { type Audioset, type Host } from "../../models/visualization.js";
import { Belt, Blur, Polyline, Shaper, Smoother, SpectrumAnalysis, StemMix, WaveformAnalysis } from "../../services/visualization-tools.js";

const { min, max, sin, trunc, exp, log, PI } = Math;

//#region Flow
class Flow {
	static #bend: number = 0.1;
	static #depth: number = 0.425;
	static #floor: number = 0.34;
	static #room: number = 0.07;
	static #density: number = 0.5;

	#turned: boolean;
	#half: number;
	#breadth: number;
	#side: number;
	#end: number;
	#shift: number;
	#legend: number;
	#count: number;

	constructor(width: number, height: number, length: number) {
		const turned = this.#turned = height > width;
		const side = this.#side = min(width, height);
		const half = this.#half = (turned ? height : width) / 2;
		this.#breadth = turned ? width : height;
		const legend = this.#legend = turned ? height / 2 - side * Flow.#floor : side * Flow.#depth;
		const head = half - side * (turned ? 0.2 : 0.14);
		const tail = turned ? legend - side * Flow.#room : head;
		const end = this.#end = (head + tail) / 2;
		this.#shift = (tail - head) / 2;
		this.#count = max(32, trunc(end / side * length * Flow.#density));
	}

	get turned(): boolean { return this.#turned; }
	get side(): number { return this.#side; }
	get breadth(): number { return this.#breadth; }
	get bend(): number { return this.#half * Flow.#bend; }
	get end(): number { return this.#end; }
	get legend(): number { return this.#legend; }
	get count(): number { return this.#count; }

	x(along: number, across: number): number {
		return this.#turned ? across : along;
	}

	y(along: number, across: number): number {
		return this.#turned ? this.#shift - along : across;
	}

	lineTo(path: Path2D, along: number, across: number): void {
		path.lineTo(this.x(along, across), this.y(along, across));
	}
}
//#endregion
//#region Thread
class Thread {
	static #spacing: number = 0.12;
	static #split: number = 0.2;
	static #sparks: number = 5;
	static #lag: number = 0.15;
	static #ghost: number = 0.85;
	static #pulsing: number = 1;
	static #swelling: number = 0.5;
	static #thickening: number = 1.5;
	static #spreading: number = 4;
	static #fading: number = 0.3;
	static #coarse: number = 4;
	static #shaper: Shaper = Shaper.sigmoid().then(Shaper.arcsinSaturate);
	static #presence: Shaper = Shaper.smoothstep.between(0.1, 0.35);
	static #bins: Shaper = Shaper.exponential(3);
	static #silence: number = Thread.#shaper.apply(0);

	#name: string;
	#base: Color;
	#lane: number;
	#direction: number;
	#part: StemMix;
	#gain: number;
	#warmth: Shaper;
	#share: Smoother = new Smoother(Thread.#lag);
	#heat: Smoother = new Smoother(Thread.#lag);
	#analysis: SpectrumAnalysis = new SpectrumAnalysis();
	#belt: Belt;
	#color: Color;
	#stroke: string;
	#shade: string;
	#origin: string;
	#gradient: CanvasGradient | null = null;
	#flow: Flow;
	#width: number;
	#softness: number;
	#blur: Blur = new Blur();
	#dot: number;
	#level: number = 0;
	#amplitude: number;
	#alongs: Float32Array = new Float32Array(0);
	#acrosses: Float32Array = new Float32Array(0);
	#fractions: Float32Array = new Float32Array(0);
	#tapers: Float32Array = new Float32Array(0);
	#envelopes: Float32Array = new Float32Array(0);
	#distances: Float32Array = new Float32Array(0);
	#line: Polyline = new Polyline();
	#aura: Path2D = new Path2D();
	#sleeve: Path2D = new Path2D();
	#spots: Path2D = new Path2D();

	constructor(name: string, base: Color, lane: number, direction: number, part: StemMix, gain: number, calm: number, loud: number) {
		this.#name = name;
		this.#base = base;
		this.#lane = lane;
		this.#direction = direction;
		this.#part = part;
		this.#gain = gain;
		this.#warmth = Shaper.smoothstep.between(calm, loud);
	}

	static get silence(): number { return Thread.#silence; }

	get name(): string { return this.#name; }
	get share(): number { return this.#share.value; }
	get rise(): number { return this.#analysis.spectralFlux; }
	get color(): Color { return this.#color; }

	get #alpha(): number {
		return Thread.#presence.apply(this.#share.value).lerp(0, 1, Thread.#ghost, 1);
	}

	paint(dark: boolean): void {
		const base = this.#base;
		const { hue, saturation, lightness } = base;

		const color = this.#color = dark ? new Color(base) : Color.fromHSL(hue, saturation * 0.9, 100 - lightness);
		this.#stroke = color.toString();
		this.#shade = new Color(color).pass(dark ? 0.22 : 0.18).toString();
	}

	fit(flow: Flow, source: Color, dark: boolean): void {
		const { side, breadth, bend, end, count } = flow;
		const split = Thread.#split;
		const direction = this.#direction;
		const plain = direction < 0 ? bend * split / (1 - split) : bend;
		const across = this.#lane * breadth;
		const alongs = this.#alongs = new Float32Array(count);
		const acrosses = this.#acrosses = new Float32Array(count);
		const fractions = this.#fractions = new Float32Array(count);
		const tapers = this.#tapers = new Float32Array(count);
		const distances = this.#distances = new Float32Array(count);
		const smoothstep = Shaper.smoothstep;
		const bins = Thread.#bins;

		this.#flow = flow;
		this.#belt = new Belt(2 * end, 0, 0);
		this.#origin = source.toString();
		this.#gradient = null;
		this.#width = max(1, side >> 8);
		this.#softness = (dark ? side >> 6 : side >> 7) * 0.4;
		this.#dot = max(1.5, side >> 8);
		this.#amplitude = breadth * Thread.#spacing / 2;
		this.#envelopes = new Float32Array(count);
		for (let index = 0; index < count; index++) {
			const along = alongs[index] = index.lerp(0, count - 1) * end;
			const lane = max(0, along - plain);
			acrosses[index] = across * smoothstep.apply(min(1, along / bend));
			fractions[index] = bins.apply(lane / (end - plain));
			tapers[index] = smoothstep.apply(min(1, lane / (plain / 4)));
			distances[index] = end + direction * along;
		}
	}

	#measure(spectrum: Float32Array): number {
		const fractions = this.#fractions;
		const tapers = this.#tapers;
		const envelopes = this.#envelopes;
		const gain = this.#gain;
		const amplitude = this.#amplitude;
		const shaper = Thread.#shaper;
		const { length } = spectrum;
		const { length: count } = envelopes;

		let sum = 0;
		let weight = 0;
		for (let index = 0; index < count; index++) {
			const level = shaper.apply(min(1, spectrum[trunc(fractions[index] * (length - 1))] * gain));
			const taper = tapers[index];
			envelopes[index] = level * amplitude * taper;
			sum += level * taper;
			weight += taper;
		}
		return weight > 0 ? sum / weight : 0;
	}

	level(spectrum: Float32Array): number {
		const fractions = this.#fractions;
		const tapers = this.#tapers;
		const shaper = Thread.#shaper;
		const { length } = spectrum;

		let sum = 0;
		let weight = 0;
		for (let index = 0; index < fractions.length; index++) {
			const taper = tapers[index];
			sum += shaper.apply(min(1, spectrum[trunc(fractions[index] * (length - 1))])) * taper;
			weight += taper;
		}
		return weight > 0 ? sum / weight : 0;
	}

	mean(spectrum: Float32Array): number {
		const fractions = this.#fractions;
		const tapers = this.#tapers;
		const { length } = spectrum;

		let sum = 0;
		let weight = 0;
		for (let index = 0; index < fractions.length; index++) {
			const taper = tapers[index];
			sum += spectrum[trunc(fractions[index] * (length - 1))] * taper;
			weight += taper;
		}
		return weight > 0 ? sum / weight : 0;
	}

	separate(audioset: Audioset): Float32Array {
		return this.#part.separate(audioset);
	}

	listen(pulse: number, distance: number, level: number): void {
		const belt = this.#belt;
		const distances = this.#distances;
		const envelopes = this.#envelopes;
		const pulsing = Thread.#pulsing;
		const swell = 1 + Thread.#swelling * level;

		this.#level = level;
		belt.advance(distance, pulse);
		for (let index = 0; index < envelopes.length; index++) envelopes[index] *= swell + pulsing * belt.at(distances[index]);
	}

	trace(belt: Belt, travel: number): void {
		const flow = this.#flow;
		const alongs = this.#alongs;
		const acrosses = this.#acrosses;
		const envelopes = this.#envelopes;
		const distances = this.#distances;
		const direction = this.#direction;
		const amplitude = this.#amplitude;
		const { length: count } = alongs;
		const offset = direction * travel / alongs[count - 1];

		const coarse = Thread.#coarse;
		const line = this.#line = new Polyline();
		const aura = this.#aura = new Path2D();
		for (let index = 0; index < count; index++) {
			const along = alongs[index] * direction;
			const across = acrosses[index] + envelopes[index] * sin(2 * PI * belt.at(distances[index]));
			const x = flow.x(along, across);
			const y = flow.y(along, across);
			line.lineTo(x, y);
			if (index % coarse === 0 || index === count - 1) aura.lineTo(x, y);
		}

		const sleeve = this.#sleeve = new Path2D();
		for (let index = 0; index < count; index++) flow.lineTo(sleeve, alongs[index] * direction, acrosses[index] + envelopes[index]);
		for (let index = count - 1; index >= 0; index--) flow.lineTo(sleeve, alongs[index] * direction, acrosses[index] - envelopes[index]);
		sleeve.closePath();

		const sparks = Thread.#sparks;
		const dot = this.#dot;
		const spots = this.#spots = new Path2D();
		for (let spark = 0; spark < sparks; spark++) {
			const index = trunc((offset + spark / sparks).mod(1) * (count - 1));
			const envelope = envelopes[index];
			const along = alongs[index] * direction;
			const across = acrosses[index] + envelope * sin(2 * PI * belt.at(distances[index]));
			const x = flow.x(along, across);
			const y = flow.y(along, across);
			const radius = dot * (1 + envelope / amplitude);
			spots.moveTo(x + radius, y);
			spots.arc(x, y, radius, 0, 2 * PI);
			aura.moveTo(x + radius, y);
			aura.arc(x, y, radius, 0, 2 * PI);
		}
	}

	update(audioset: Audioset, total: number, delta: number): void {
		const spectrum = this.#part.mix(audioset);
		let sum = 0;
		for (let index = 0; index < spectrum.length; index++) sum += spectrum[index];
		this.#share.push(total > 0 ? sum / total : 0, delta);
		this.#heat.push(this.#warmth.apply(this.#measure(spectrum)), delta);
		this.#analysis.analyze(spectrum, audioset);
	}

	#obtainGradient(context: OffscreenCanvasRenderingContext2D): CanvasGradient {
		const shared = this.#gradient;
		if (shared !== null) return shared;
		const flow = this.#flow;
		const along = this.#direction * flow.bend;
		const across = this.#lane * flow.breadth;

		const gradient = this.#gradient = context.createLinearGradient(flow.x(0, 0), flow.y(0, 0), flow.x(along, across), flow.y(along, across));
		gradient.addColorStop(0, this.#origin);
		gradient.addColorStop(1, this.#stroke);
		return gradient;
	}

	draw(host: Host): void {
		const alpha = this.#alpha;
		const stroke = this.#stroke;
		const line = this.#line;
		const heat = this.#heat.value;
		const width = this.#width * (1 + Thread.#thickening * this.#level);
		const { context } = host;

		context.globalAlpha = alpha;
		context.fillStyle = this.#shade;
		context.fill(this.#sleeve);
		context.lineJoin = "round";
		context.globalAlpha = alpha * (1 - Thread.#fading * heat);
		context.strokeStyle = stroke;
		context.lineWidth = width * (1 + Thread.#spreading * heat);
		this.#blur.stroke(context, this.#aura, this.#softness);
		context.globalAlpha = alpha;
		context.strokeStyle = this.#obtainGradient(context);
		context.lineWidth = width;
		line.stroke(context);
		context.fillStyle = stroke;
		context.fill(this.#spots);
	}

	#ink(context: OffscreenCanvasRenderingContext2D): void {
		context.globalAlpha = this.#alpha;
		context.fillStyle = this.#stroke;
	}

	label(context: OffscreenCanvasRenderingContext2D): void {
		const flow = this.#flow;
		const direction = this.#direction;
		const along = direction * (flow.end + flow.side * 0.015);
		const across = this.#lane * flow.breadth;
		const ahead = direction > 0;

		context.textAlign = ahead ? "left" : "right";
		context.textBaseline = "middle";
		if (flow.turned) {
			context.textAlign = "center";
			context.textBaseline = ahead ? "bottom" : "top";
		}
		this.#ink(context);
		context.fillText(this.#name, flow.x(along, across), flow.y(along, across));
	}

	mark(context: OffscreenCanvasRenderingContext2D, x: number, y: number, width: number, height: number): void {
		this.#ink(context);
		context.fillRect(x, y, width, height);
	}

	caption(context: OffscreenCanvasRenderingContext2D, x: number, y: number): void {
		this.#ink(context);
		context.fillText(this.#name, x, y);
	}
}
//#endregion
//#region Stems
Registry.attach("Stems", class Stems extends Visualization {
	static #stride: number = 0.45;
	static #knee: number = 4;
	static #rate: number = 60;
	static #reach: number = 0.8;
	static #instant: boolean = true;
	static #short: number = 0.25;
	static #ceiling: number = 2;
	static #drive: number = 0.5;
	static #cruise: number = 3.5;
	static #exponent: number = 1.6;
	static #floor: number = 0.01;
	static #quiet: number = 0.01;
	static #ease: number = 0.07;
	static #tiny: number = 1e-6;
	static #stretch: number = 8;
	static #typical: number = 0.274;
	static #swell: Shaper = Shaper.smoothstep.between(0.6, 1);
	static #fadeIn: Shaper = Shaper.smoothstep.between(0, 0.05);
	static #fadeOut: Shaper = Shaper.smoothstep.between(0.9, 1);
	static #size: number = 0.05;
	static #room: number = 0.07;
	static #lead: number = 1.5;
	static #dim: number = 0.35;
	static #low: number = 0.12;
	static #halo: number = 0.3;

	#mix: Thread = new Thread("Mix", Color.fromHSL(0, 0, 95), 0, -1, new StemMix(1, 1, 1, 1, 1, 1, 1), 1, 0.499, 0.776);
	#backing: Thread = new Thread("Backing", Color.fromHSL(0, 0, 50), 0, 1, new StemMix(1, 1, 0, 1, 1, 1, 1), 1, 0.241, 0.744);
	#stems: Thread[] = [
		new Thread("Vocals", Color.fromHSL(320, 100, 62), -0.30, 1, new StemMix(0, 0, 1, 0, 0, 0, 1), 2, 0.072, 0.557),
		new Thread("Guitar", Color.fromHSL(130, 100, 62), -0.18, 1, new StemMix(0, 0, 0, 1, 0, 0, 1), 2, 0.200, 0.565),
		new Thread("Keys", Color.fromHSL(190, 100, 62), -0.06, 1, new StemMix(0, 0, 0, 0, 1, 0, 1), 2, 0.121, 0.292),
		new Thread("Other", Color.fromHSL(0, 0, 62), 0.06, 1, new StemMix(0, 0, 0, 0, 0, 1, 1), 2, 0.039, 0.183),
		new Thread("Drums", Color.fromHSL(35, 100, 62), 0.18, 1, new StemMix(1, 0, 0, 0, 0, 0, 1), 2, 0.221, 0.608),
		new Thread("Bass", Color.fromHSL(260, 100, 62), 0.30, 1, new StemMix(0, 1, 0, 0, 0, 0, 1), 2, 0.073, 0.111),
	];
	#loudness: Smoother = new Smoother(1);
	#peak: Smoother = new Smoother(60, Stems.#typical);
	#waveform: WaveformAnalysis = new WaveformAnalysis();
	#rhythm: SpectrumAnalysis = new SpectrumAnalysis();
	#quick: Smoother = new Smoother(Stems.#short);
	#paces: number = 0;
	#levels: number = 0;
	#densities: number = 0;
	#heard: number = 0;
	#glide: Smoother = new Smoother(Stems.#ease, log(Stems.#floor));
	#glide2: Smoother = new Smoother(Stems.#ease, log(Stems.#floor));
	#tempo: number = 0;
	#phase: number = 0;
	#travel: number = 0;
	#flow: Flow;
	#belt: Belt;
	#haze: number;
	#balance: Float32Array = new Float32Array(this.#stems.length).fill(1);

	constructor() {
		super();
		const mix = this.#mix;
		this.newLayer("Ambient", this.#drawAmbient.bind(this));
		this.newLayer(mix.name, mix.draw.bind(mix));
		for (const stem of this.#stems) this.newLayer(stem.name, stem.draw.bind(stem));
		this.newLayer("Names", this.#drawNames.bind(this));
		this.newLayer("Legend", this.#drawLegend.bind(this));
		this.newLyrics(this.#drawLyrics.bind(this));
	}

	get #wavelength(): number {
		return this.#flow.side / 20 * (1 + (Stems.#stretch - 1) * this.#tempo);
	}

	//#region Rebuild
	rebuild(host: Host): void {
		const mix = this.#mix;
		const stems = this.#stems;
		const { context, audioset, environment } = host;
		const { width, height } = context.canvas;
		const dark = environment.colorBackground.lightness < 50;
		const flow = this.#flow = new Flow(width, height, audioset.length);

		this.#belt = new Belt(2 * flow.end, this.#phase, 1 / this.#wavelength);
		this.#haze = dark ? 0.25 : 0.12;
		mix.paint(dark);
		for (const stem of stems) stem.paint(dark);
		const source = mix.color;
		mix.fit(flow, source, dark);
		for (const stem of stems) stem.fit(flow, source, dark);
		this.#backing.fit(flow, source, dark);
	}
	//#endregion
	//#region Update
	#runThreads(host: Host): number {
		const { audioset, environment } = host;
		const { delta } = environment;
		const { dataFrequency, length } = audioset;

		let total = 0;
		for (let index = 0; index < length; index++) total += dataFrequency[index];
		this.#mix.update(audioset, total, delta);
		for (const stem of this.#stems) stem.update(audioset, total, delta);
		return total;
	}

	#runPulse(host: Host, distance: number): void {
		const stems = this.#stems;
		const waveform = this.#waveform;

		waveform.analyze(host.audioset);
		const { hit, level } = waveform;
		this.#mix.listen(hit, distance, level);
		let sum = 0;
		for (const stem of stems) sum += stem.rise;
		for (const stem of stems) stem.listen(sum > 0 ? hit * stem.rise / sum : 0, distance, level);
	}

	#runSpeed(host: Host): number {
		const backing = this.#backing;
		const rhythm = this.#rhythm;
		const quick = this.#quick;
		const glide = this.#glide;
		const glide2 = this.#glide2;
		const instant = Stems.#instant;
		const tiny = Stems.#tiny;
		const { audioset, environment } = host;
		const { delta } = environment;

		const spectrum = backing.separate(audioset);
		rhythm.analyze(spectrum, audioset);
		const flux = rhythm.spectralFlux / delta / (1 / delta / Stems.#rate) ** Stems.#reach;
		if (instant) quick.chase(flux, delta, tiny);
		else quick.push(flux, delta);
		const pace = quick.value;
		const level = max(0, backing.level(spectrum) - Thread.silence);
		const density = backing.mean(spectrum);
		if (audioset.volume >= Stems.#quiet) this.#remember(pace, level, density);
		const heard = max(1, this.#heard);
		const usual = max(this.#paces / heard, tiny);
		const power = pace * pace;
		const weight = power / (power + usual * usual);
		const calm = level / max(this.#levels / heard, tiny);
		const busy = density / max(this.#densities / heard, tiny) * min(Stems.#ceiling, pace / usual) ** Stems.#drive;
		const blend = (1 - weight) * log(max(calm, tiny)) + weight * log(max(busy, tiny));
		const target = log(max(Stems.#floor, Stems.#cruise * exp(Stems.#exponent * blend)));
		if (instant) return exp(target) * this.#flow.side;
		glide.push(target, delta);
		glide2.push(glide.value, delta);
		return exp(glide2.value) * this.#flow.side;
	}

	#remember(pace: number, level: number, density: number): void {
		this.#paces += pace;
		this.#levels += level;
		this.#densities += density;
		this.#heard++;
	}

	#runPace(host: Host): number {
		const loudness = this.#loudness;
		const peak = this.#peak;
		const { audioset, environment } = host;
		const { volume } = audioset;
		const { delta } = environment;

		if (!Number.isFinite(delta) || delta <= 0) return 0;
		loudness.push(volume, delta);
		peak.push(Stems.#typical, delta);
		peak.raise(loudness.value);
		this.#tempo = Stems.#swell.apply(loudness.value / peak.value);
		const knee = Stems.#knee;
		const speed = this.#runSpeed(host);
		const frequency = speed / this.#wavelength;
		const step = delta * frequency / (1 + (frequency * delta / Stems.#stride) ** knee) ** (1 / knee);
		const distance = delta * speed;
		const phase = this.#phase += step;
		this.#travel += distance;
		this.#belt.advance(distance, phase);
		return distance;
	}

	#runTraces(): void {
		const belt = this.#belt;
		const travel = this.#travel;

		this.#mix.trace(belt, travel);
		for (const stem of this.#stems) stem.trace(belt, travel);
	}

	get #ambient(): Color {
		const stems = this.#stems;
		const balance = this.#balance;
		let color = stems[0].color;
		let weight = 0;
		for (let index = 0; index < stems.length; index++) {
			const share = balance[index];
			if (share <= 0) continue;
			weight += share;
			color = Color.mix(color, stems[index].color, share / weight);
		}
		return color;
	}

	#runAmbient(total: number): void {
		const stems = this.#stems;
		const balance = this.#balance;
		if (total <= 0) return;
		let weight = 0;
		for (const stem of stems) weight += stem.share;
		if (weight <= 0) return;
		for (let index = 0; index < stems.length; index++) balance[index] = stems[index].share;
	}

	update(host: Host): void {
		if (host.audioset.length === 0) return;
		const total = this.#runThreads(host);
		const distance = this.#runPace(host);
		this.#runPulse(host, distance);
		this.#runTraces();
		this.#runAmbient(total);
	}
	//#endregion
	//#region Layers
	#drawAmbient(host: Host): void {
		const color = this.#ambient;
		const { context } = host;
		const { width, height } = context.canvas;

		const gradient = context.createRadialGradient(0, 0, 0, 0, 0, max(width, height) * 0.75);
		const stop = new Color(color);
		gradient.addColorStop(0, stop.pass(this.#haze).toString());
		gradient.addColorStop(1, stop.pass(0).toString());
		context.fillStyle = gradient;
		context.fillRect(-width, -height, width * 2, height * 2);
	}

	#drawNames(host: Host): void {
		const { context } = host;

		context.font = `${trunc(this.#flow.side / 36)}px sans-serif`;
		this.#mix.label(context);
		for (const stem of this.#stems) stem.label(context);
	}

	#drawLegend(host: Host): void {
		const stems = this.#stems;
		const { side, legend } = this.#flow;
		const { context } = host;
		const { width, height } = context.canvas;
		const span = side * 0.9;
		const left = (width - span) / 2;
		const middle = height / 2;
		const top = middle + legend;
		const thickness = max(2, side >> 7);
		const slot = span / stems.length;

		context.resetTransform();
		context.font = `${trunc(side / 36)}px sans-serif`;
		context.textAlign = "center";
		let x = left;
		for (let index = 0; index < stems.length; index++) {
			const stem = stems[index];
			const segment = stem.share * span;
			stem.mark(context, x, top, segment, thickness);
			stem.caption(context, left + slot * (index + 0.5), top + side * 0.045);
			x += segment;
		}
	}

	#presence(progress: number | null): number {
		if (progress === null) return 1;
		return Stems.#fadeIn.apply(progress) * (1 - Stems.#fadeOut.apply(progress));
	}

	#drawLyrics(host: Host): void {
		const { context, environment } = host;
		const { lyrics } = environment;
		if (lyrics === null) return;
		const { current, next, progress } = lyrics;
		const { width, height } = context.canvas;
		const side = min(width, height);
		const size = side * Stems.#size;
		const y = this.#flow.turned ? height * Stems.#low : side * Stems.#room - height / 2;
		const reach = width * 0.9;
		const lit = this.#stems[0].color;
		const stroke = lit.toString();
		const dim = Stems.#dim;

		context.textAlign = "center";
		context.textBaseline = "middle";
		context.shadowColor = "black";
		context.shadowBlur = size * Stems.#halo;
		context.fillStyle = stroke;
		if (next !== null) {
			context.font = `${size * 0.7}px sans-serif`;
			context.globalAlpha = dim;
			context.fillText(next, 0, y + size * Stems.#lead, reach);
		}
		if (current === null) return;

		context.font = `600 ${size}px sans-serif`;
		context.globalAlpha = this.#presence(progress);
		const half = min(context.measureText(current).width, reach) / 2;
		const gradient = context.createLinearGradient(-half, 0, half, 0);
		const stop = progress === null ? 1 : progress;
		const shade = new Color(lit).pass(dim).toString();
		gradient.addColorStop(0, stroke);
		gradient.addColorStop(stop, stroke);
		gradient.addColorStop(stop, shade);
		gradient.addColorStop(1, shade);
		context.fillStyle = gradient;
		context.fillText(current, 0, y, reach);
	}
	//#endregion
});
//#endregion
