"use strict";

import "adaptive-extender/worker";
import { Color, Random } from "adaptive-extender/worker";
import { Registry, Visualization } from "../../services/visualization-registry.js";
import { type Audioset, type Host } from "../../models/visualization.js";
import { AutoRange, Belt, Blur, HueDrift, Shaper, Smoother, SpectrumAnalysis, StemMix, WaveformAnalysis } from "../../services/visualization-tools.js";

const { min, max, abs, sin, cos, exp, log, sqrt, trunc, ceil, hypot, PI } = Math;
const random = Random.global;

//#region Ground
class Ground {
	static #level: number = 0.3;
	static #tilt: number = 0.3;
	static #margin: number = 0.15;

	#side: number;
	#floor: number;
	#reach: number;
	#ceiling: number;

	constructor(width: number, height: number) {
		const side = this.#side = min(width, height);
		const floor = this.#floor = height * Ground.#level;
		this.#reach = width / 2;
		this.#ceiling = floor + height / 2 + side * Ground.#margin;
	}

	get side(): number { return this.#side; }
	get floor(): number { return this.#floor; }
	get reach(): number { return this.#reach; }
	get ceiling(): number { return this.#ceiling; }

	scale(depth: number): number {
		return depth.lerp(-1, 1, 0.5, 1.4);
	}

	ring(path: Path2D, radius: number): void {
		path.moveTo(radius, this.#floor);
		path.ellipse(0, this.#floor, radius, radius * Ground.#tilt, 0, 0, 2 * PI);
	}

	y(depth: number): number {
		return this.#floor + depth * this.#side * Ground.#tilt / 2;
	}
}
//#endregion
//#region Ring
class Ring {
	static #life: number = 0.7;
	static #speed: number = 5;

	#power: number;
	#age: number = 0;

	constructor(power: number) {
		this.#power = power;
	}

	get alive(): boolean { return this.#age < Ring.#life; }
	get presence(): number { return sqrt(this.#power) * (1 - this.#age / Ring.#life) ** 2; }

	advance(delta: number): void {
		this.#age += delta;
	}

	trace(ground: Ground): Path2D {
		const path = new Path2D();
		const spread = 1 - exp(-this.#age * Ring.#speed);
		ground.ring(path, ground.side * 0.06 + max(ground.reach, ground.side / 2) * spread * (0.6 + 0.5 * this.#power));
		return path;
	}
}
//#endregion
//#region Stones
class Stones {
	static #density: number = 10;
	static #small: number = 0.006;
	static #large: number = 0.055;
	static #buried: number = 0.35;
	static #emergence: number = 0.4;
	static #rattle: number = 45;
	static #surge: Shaper = Shaper.exponential(3);
	static #gap: number = 0.18;
	static #attempts: number = 8;
	static #bands: number = 3;
	static #corners: number = 7;
	static #rise: number = 6;
	static #fall: number = 0.5;
	static #kick: number = 3;
	static #inertia: number = 0.3;
	static #growth: number = 0.25;
	static #streak: number = 0.05;
	static #scatter: Shaper = Shaper.exponential(4);

	#count: number = 0;
	#places: Float32Array = new Float32Array(0);
	#depths: Float32Array = new Float32Array(0);
	#nears: Float32Array = new Float32Array(0);
	#sizes: Float32Array = new Float32Array(0);
	#seeds: Float32Array = new Float32Array(0);
	#heights: Float32Array = new Float32Array(0);
	#speeds: Float32Array = new Float32Array(0);
	#angles: Float32Array = new Float32Array(0);
	#ages: Float32Array = new Float32Array(0);
	#emergences: Float32Array = new Float32Array(0);
	#tremors: Float32Array = new Float32Array(0);
	#clock: number = 0;
	#bodies: Path2D[] = [];
	#streaks: Path2D = new Path2D();

	get bodies(): readonly Path2D[] { return this.#bodies; }
	get streaks(): Path2D { return this.#streaks; }

	fit(length: number): void {
		const count = trunc(Stones.#density * sqrt(length));
		if (count === this.#count) return;
		this.#count = count;
		const places = this.#places = new Float32Array(count);
		const depths = this.#depths = new Float32Array(count);
		const nears = this.#nears = new Float32Array(count);
		const sizes = this.#sizes = new Float32Array(count);
		const seeds = this.#seeds = new Float32Array(count);
		this.#heights = new Float32Array(count);
		this.#speeds = new Float32Array(count);
		this.#angles = new Float32Array(count);
		this.#ages = new Float32Array(count).fill(Stones.#growth);
		this.#emergences = new Float32Array(count).fill(Stones.#buried);
		this.#tremors = new Float32Array(count);
		for (let index = 0; index < count; index++) {
			const depth = depths[index] = index.lerp(0, count, -1, 1);
			const place = places[index] = random.number(-1, 1) * sqrt(1 - depth * depth * 0.5);
			nears[index] = 1 - 0.6 * min(1, sqrt(place * place + depth * depth));
			sizes[index] = Stones.#scatter.apply(random.number(0, 1)).lerp(0, 1, Stones.#small, Stones.#large);
			seeds[index] = random.number(0, 2 * PI);
		}
	}

	#heft(index: number): number {
		return this.#sizes[index].lerp(Stones.#small, Stones.#large, 0.7, 1.5);
	}

	kick(strength: number, power: number): void {
		const speeds = this.#speeds;
		const nears = this.#nears;
		const impulse = Stones.#kick * strength * Stones.#surge.apply(power);
		for (let index = 0; index < this.#count; index++) speeds[index] += impulse * nears[index] / this.#heft(index);
	}

	advance(power: number, pulse: number, delta: number, ceiling: number): void {
		const speeds = this.#speeds;
		const heights = this.#heights;
		const angles = this.#angles;
		const seeds = this.#seeds;
		const ages = this.#ages;
		const emergences = this.#emergences;
		const tremors = this.#tremors;
		const follow = 1 - exp(-delta / Stones.#inertia);
		const emerge = 1 - exp(-delta / Stones.#emergence);
		const clock = this.#clock += delta;
		const push = Stones.#rise * Stones.#surge.apply(power);
		for (let index = 0; index < this.#count; index++) {
			const heft = this.#heft(index);
			const lift = push / heft;
			const weight = Stones.#fall * heft;
			const strain = min(1, lift / weight);
			const speed = speeds[index] + (lift - weight - speeds[index]) * follow;
			const height = heights[index] + speed * delta;
			angles[index] += height > 0 ? (speed + 0.3) * sin(seeds[index]) * 4 * delta : 0;
			ages[index] += delta;
			emergences[index] += (max(Stones.#buried, strain) - emergences[index]) * emerge;
			tremors[index] = height > 0 ? 0 : sin(clock * Stones.#rattle + seeds[index] * 5) * strain * strain * (0.3 + 0.7 * pulse);
			speeds[index] = height > 0 ? speed : max(0, speed);
			heights[index] = max(0, height);
			if (height < ceiling) continue;
			heights[index] = height % ceiling;
			ages[index] = 0;
		}
	}

	#x(index: number, ground: Ground): number {
		return this.#places[index] * ground.reach;
	}

	#y(index: number, ground: Ground): number {
		return ground.y(this.#depths[index]) - this.#heights[index] * ground.side;
	}

	trace(ground: Ground): void {
		const count = this.#count;
		const bands = Stones.#bands;
		const corners = Stones.#corners;
		const growth = Stones.#growth;
		const bodies = this.#bodies = Array.from({ length: bands }, () => new Path2D());
		const streaks = this.#streaks = new Path2D();
		const speeds = this.#speeds;
		const { side } = ground;
		for (let index = 0; index < count; index++) {
			const body = bodies[trunc(index / count * bands)];
			const x = this.#x(index, ground);
			const tremor = this.#tremors[index];
			const seed = this.#seeds[index];
			const radius = this.#sizes[index] * side * ground.scale(this.#depths[index]) * this.#emergences[index] * min(1, max(this.#ages[index], this.#heights[index]) / growth);
			const y = this.#y(index, ground) - abs(tremor) * radius * 0.5;
			for (let corner = 0; corner < corners; corner++) {
				const angle = this.#angles[index] + tremor * 0.15 + seed + corner / corners * 2 * PI;
				const distance = radius * (0.78 + 0.22 * sin(seed * 7 + corner * 2.4));
				if (corner === 0) body.moveTo(x + distance * cos(angle), y + distance * sin(angle));
				else body.lineTo(x + distance * cos(angle), y + distance * sin(angle));
			}
			body.closePath();
			for (let corner = 0; corner < corners; corner += 2) {
				const angle = this.#angles[index] + tremor * 0.15 + seed + corner / corners * 2 * PI;
				const distance = radius * (0.78 + 0.22 * sin(seed * 7 + corner * 2.4));
				body.moveTo(x - radius * 0.15, y - radius * 0.25);
				body.lineTo(x + distance * cos(angle), y + distance * sin(angle));
			}
			const tail = speeds[index] * Stones.#streak * side;
			if (tail < radius) continue;
			streaks.moveTo(x - radius * 0.7, y);
			streaks.lineTo(x + radius * 0.7, y);
			streaks.lineTo(x, max(y, min(ground.y(this.#depths[index]), y + radius + tail)));
			streaks.closePath();
		}
	}

	#nearest(x: number, y: number, ground: Ground): number {
		const reach = ground.side * Stones.#gap;
		let best = 0;
		let shortest = Infinity;
		for (let attempt = 0; attempt < Stones.#attempts; attempt++) {
			const index = random.integer(0, this.#count - 1);
			const distance = hypot(this.#x(index, ground) - x, this.#y(index, ground) - y);
			if (distance < reach || distance >= shortest) continue;
			best = index;
			shortest = distance;
		}
		return best;
	}

	bolt(ground: Ground, links: number): Path2D {
		const path = new Path2D();
		const count = this.#count;
		if (count === 0) return path;
		const start = random.integer(0, count - 1);
		let x = this.#x(start, ground);
		let y = this.#y(start, ground);
		path.moveTo(x, y);
		for (let link = 0; link < links; link++) {
			const index = this.#nearest(x, y, ground);
			const x2 = this.#x(index, ground);
			const y2 = this.#y(index, ground);
			const jitter = hypot(x2 - x, y2 - y) * 0.09;
			for (let step = 1; step < 8; step++) path.lineTo(step.lerp(0, 8, x, x2) + random.number(-1, 1) * jitter, step.lerp(0, 8, y, y2) + random.number(-1, 1) * jitter);
			path.lineTo(x2, y2);
			x = x2;
			y = y2;
		}
		return path;
	}
}
//#endregion
//#region Storm
class Bolt {
	static #life: number = 0.09;

	#path: Path2D;
	#strength: number;
	#age: number = 0;

	constructor(path: Path2D, strength: number) {
		this.#path = path;
		this.#strength = strength;
	}

	get path(): Path2D { return this.#path; }
	get presence(): number { return this.#strength * exp(-this.#age / Bolt.#life); }
	get alive(): boolean { return this.presence > 0.2; }

	advance(delta: number): void {
		this.#age += delta;
	}
}

class Storm {
	static #resistance: number = 0.05;
	static #typical: number = 0.78;

	#charge: number = 0;

	// A capacitor charged by the power through a resistor discharges at the breakdown voltage: a period of RC * ln(E / (E - V))
	advance(power: number, peak: number | null, delta: number): number {
		const breakdown = peak ?? Storm.#typical;
		if (power <= breakdown) {
			this.#charge = 0;
			return 0;
		}
		const charge = this.#charge + delta / (Storm.#resistance * log(power / (power - breakdown)));
		const strikes = trunc(charge);
		this.#charge = charge - strikes;
		return strikes;
	}
}
//#endregion
//#region Quake
class Quake {
	static #rate: number = 10;
	static #life: number = 0.45;
	static #reach: number = 0.2;
	static #passes: number = 5;
	static #detail: number = 4;

	#age: number = 0;
	#energy: Smoother = new Smoother(Quake.#life);
	#length: number = 0;
	#front: OffscreenCanvasRenderingContext2D = Quake.#newContext();
	#back: OffscreenCanvasRenderingContext2D = Quake.#newContext();

	static #newContext(): OffscreenCanvasRenderingContext2D {
		return ReferenceError.suppress(new OffscreenCanvas(1, 1).getContext("2d"), "Failed to acquire 2D rendering context for the quake");
	}

	hit(strength: number): void {
		const energy = this.#energy;
		if (strength <= energy.value) return;
		energy.raise(strength);
		this.#age = 0;
	}

	advance(side: number, delta: number): void {
		const energy = this.#energy;
		this.#length = energy.value * max(0, cos(this.#age * Quake.#rate * 2 * PI)) * side * Quake.#reach;
		this.#age += delta;
		energy.push(0, delta);
	}

	#fit(width: number, height: number): void {
		const { canvas } = this.#front;
		if (canvas.width === width && canvas.height === height) return;
		for (const context of [this.#front, this.#back]) {
			context.canvas.width = width;
			context.canvas.height = height;
		}
	}

	#mirror(source: OffscreenCanvas, rows: number, margin: number): void {
		const front = this.#front;
		const { width } = source;
		front.globalAlpha = 1;
		front.globalCompositeOperation = "copy";
		front.drawImage(source, 0, margin, width, rows);
		front.globalCompositeOperation = "source-over";
		for (const edge of [margin, margin + rows]) {
			front.setTransform(1, 0, 0, -1, 0, 2 * edge);
			front.drawImage(source, 0, margin, width, rows);
		}
		front.resetTransform();
	}

	#halve(offset: number): void {
		const front = this.#front;
		const back = this.#back;
		back.globalAlpha = 0.5;
		back.globalCompositeOperation = "copy";
		back.drawImage(front.canvas, 0, -offset);
		back.globalCompositeOperation = "lighter";
		back.drawImage(front.canvas, 0, offset);
		this.#front = back;
		this.#back = front;
	}

	smear(context: OffscreenCanvasRenderingContext2D): void {
		const detail = Quake.#detail;
		const length = this.#length / detail;
		if (length < 1) return;
		const { canvas } = context;
		const { width, height } = canvas;
		const rows = ceil(height / detail);
		const margin = ceil(min(width, height) * Quake.#reach / detail / 2);
		this.#fit(width, rows + 2 * margin);
		this.#mirror(canvas, rows, margin);
		for (let pass = 0; pass < Quake.#passes; pass++) this.#halve(length / 2 ** (pass + 2));
		context.save();
		context.resetTransform();
		context.globalAlpha = 1;
		context.globalCompositeOperation = "copy";
		context.drawImage(this.#front.canvas, 0, margin, width, rows, 0, 0, width, height);
		context.restore();
	}
}
//#endregion
//#region Gravity
Registry.attach("Gravity", class Gravity extends Visualization {
	static #longest: number = 0.1;
	static #steps: number = 48;
	static #current: number = 2.2;
	static #silence: number = 0.01;
	static #curve: Shaper = Shaper.exponential(3);
	static #sparks: number = 90;
	static #fadeIn: Shaper = Shaper.smoothstep.between(0, 0.05);
	static #fadeOut: Shaper = Shaper.smoothstep.between(0.9, 1);
	static #size: number = 0.05;

	#ground: Ground;
	#stones: Stones = new Stones();
	#rings: Ring[] = [];
	#belt: Belt;
	#dark: boolean;
	#time: number | null = null;
	#surge: number = 0;
	#storm: Storm = new Storm();
	#quake: Quake = new Quake();
	#travel: number = 0;
	#climb: number = 0;
	#aura: Path2D = new Path2D();
	#core: Path2D = new Path2D();
	#bolts: Bolt[] = [];
	#power: Smoother = new Smoother(0.15);
	#pulse: Smoother = new Smoother(0.14);
	#color: Color;
	#light: Color;
	#drift: HueDrift = new HueDrift(Color.fromHSL(205, 100, 60), 360 / 8);
	#bassline: StemMix = new StemMix(0, 1, 0, 0, 0, 0, 1);
	#melody: StemMix = new StemMix(0, 0, 1, 1, 1, 1, 1);
	#bass: SpectrumAnalysis = new SpectrumAnalysis();
	#tune: SpectrumAnalysis = new SpectrumAnalysis();
	#waveform: WaveformAnalysis = new WaveformAnalysis();
	#punch: AutoRange = new AutoRange(0.0010, 0.0202);
	#bassLevel: AutoRange = new AutoRange(0.0240, 0.7524);
	#centroid: AutoRange = new AutoRange(0.0930, 0.3115);
	#high: AutoRange = new AutoRange(0.0006, 0.2653);
	#blur: Blur = new Blur();

	constructor() {
		super();
		this.newLayer("Aura", this.#drawAura.bind(this));
		this.newLayer("Ground", this.#drawGround.bind(this));
		this.newLayer("Stones", this.#drawStones.bind(this));
		this.newLayer("Sparks", this.#drawSparks.bind(this));
		this.newLayer("Lightning", this.#drawLightning.bind(this));
		this.newLyrics(this.#drawLyrics.bind(this));
	}

	//#region Rebuild
	rebuild(host: Host): void {
		const { context, audioset, environment } = host;
		const { width, height } = context.canvas;

		const ground = this.#ground = new Ground(width, height);
		this.#dark = environment.colorBackground.lightness < 50;
		this.#belt = new Belt(ground.ceiling, 0, 0);
		this.#stones.fit(audioset.length);
		this.#runColor();
	}
	//#endregion
	//#region Update
	#runLevels(host: Host): void {
		const { audioset } = host;
		const bass = this.#bass;
		const tune = this.#tune;
		const waveform = this.#waveform;

		bass.analyze(this.#bassline.mix(audioset), audioset);
		tune.analyze(this.#melody.mix(audioset), audioset);
		waveform.analyze(audioset);
		this.#punch.push(audioset.spectralFlux, host);
		this.#bassLevel.push(bass.bassLevel, host);
		this.#centroid.push(tune.spectralCentroid, host);
		this.#high.push(audioset.high, host);
	}

	#runPower(host: Host, delta: number): void {
		const { volume, power } = host.audioset;
		const smoother = this.#power;
		const target = volume < Gravity.#silence ? 0 : power ?? this.#waveform.level;

		smoother.push(target, delta);
		smoother.raise(target);
		this.#surge = Gravity.#curve.apply(smoother.value);
	}

	#runColor(): void {
		const dark = this.#dark;
		const color = this.#color = new Color(this.#drift.color).rotate(trunc(this.#centroid.level.lerp(0, 1, -35, 35))).illuminate(dark ? 0.6 : 0.45);
		this.#light = new Color(color).illuminate(dark ? 0.9 : 0.62);
	}

	#isBeat(audioset: Audioset): boolean {
		const { time, beatDetected } = audioset;
		if (time === this.#time) return false;
		this.#time = time;
		return beatDetected;
	}

	#strike(strength: number): void {
		this.#bolts.push(new Bolt(this.#stones.bolt(this.#ground, random.integer(1, 3)), strength));
	}

	#runHit(host: Host, delta: number): void {
		const { audioset } = host;
		const { value: power } = this.#power;
		const surge = this.#surge;
		const strikes = this.#storm.advance(power, audioset.peak, delta);
		for (let strike = 0; strike < strikes; strike++) this.#strike(sqrt(surge) * random.number(0.7, 1));
		if (!this.#isBeat(audioset)) return;
		const strength = this.#punch.level.lerp(0, 1, 0.25, 1) * max(0.2, power);

		this.#stones.kick(strength, power);
		this.#pulse.raise(strength);
		this.#quake.hit(strength * surge);
		this.#rings.push(new Ring(strength));
	}

	#runMotion(delta: number): void {
		const ground = this.#ground;
		const { side } = ground;
		const surge = this.#surge;
		const pulse = this.#pulse;
		const stones = this.#stones;

		pulse.push(0, delta);
		for (const ring of this.#rings) ring.advance(delta);
		this.#rings = this.#rings.filter(ring => ring.alive);
		for (const bolt of this.#bolts) bolt.advance(delta);
		this.#bolts = this.#bolts.filter(bolt => bolt.alive);
		stones.advance(this.#power.value, pulse.value, delta, ground.ceiling / side);
		this.#climb += delta * (0.15 + 1.1 * surge);
	}

	#runCamera(host: Host): void {
		const { context } = host;
		const { floor } = this.#ground;
		const zoom = 1 + this.#pulse.value * 0.05;

		context.translate(0, floor);
		context.scale(zoom, zoom);
		context.translate(0, -floor);
	}

	#traceColumn(breadth: number): Path2D {
		const { side, floor, ceiling } = this.#ground;
		const belt = this.#belt;
		const steps = Gravity.#steps;
		const travel = this.#travel / side;
		const path = new Path2D();
		let foot = 0;
		for (let step = -steps; step <= steps; step++) {
			const direction = step < 0 ? -1 : 1;
			const progress = (step < 0 ? steps + step : steps - step) / steps;
			const height = progress * ceiling;
			const phase = height / side * 9 - travel * 9 + direction;
			const flicker = 1 + min(1, progress * 6) * (0.16 * sin(phase) + 0.1 * sin(phase * 2.3 + direction * 2));
			const root = 1 + 1.4 * exp(-progress * 14);
			foot = breadth * side * (0.25 + 2 * belt.at(height)) * flicker * root;
			path.lineTo(direction * foot, floor - height);
		}
		path.ellipse(0, floor, foot, foot * 0.3, 0, 0, PI);
		path.closePath();
		return path;
	}

	#runColumn(delta: number): void {
		const { side } = this.#ground;
		const surge = this.#surge;
		const distance = delta * side * Gravity.#current * (0.5 + surge);

		this.#travel += distance;
		this.#belt.advance(distance, min(1, 0.45 * surge * (0.4 + 0.6 * this.#bassLevel.level) + 0.7 * this.#pulse.value));
		this.#aura = this.#traceColumn(0.1);
		this.#core = this.#traceColumn(0.04);
	}

	update(host: Host): void {
		const { audioset, environment } = host;
		if (audioset.length === 0) return;
		const delta = Number.isFinite(environment.delta) ? environment.delta.clamp(0, Gravity.#longest) : 0;

		this.#runLevels(host);
		this.#runPower(host, delta);
		this.#drift.tick(delta, audioset.volume);
		this.#runColor();
		this.#runMotion(delta);
		this.#runHit(host, delta);
		this.#quake.advance(this.#ground.side, delta);
		this.#runColumn(delta);
		this.#stones.trace(this.#ground);
		this.#runCamera(host);
	}
	//#endregion
	//#region Layers
	#newColumnGradient(context: OffscreenCanvasRenderingContext2D, color: Color, strength: number): CanvasGradient {
		const { floor, ceiling } = this.#ground;
		const gradient = context.createLinearGradient(0, floor, 0, floor - ceiling);
		const stop = new Color(color);
		gradient.addColorStop(0, stop.pass(strength).toString());
		gradient.addColorStop((0.35 + 0.6 * this.#surge).clamp(0, 1), stop.pass(strength * 0.5).toString());
		gradient.addColorStop(1, stop.pass(0).toString());
		return gradient;
	}

	#drawAura(host: Host): void {
		const { context } = host;
		const { side } = this.#ground;
		const aura = this.#aura;
		const blur = this.#blur;
		const strength = min(1, 0.35 + 0.5 * this.#surge + 0.5 * this.#pulse.value);

		context.fillStyle = this.#newColumnGradient(context, this.#color, strength);
		blur.fill(context, aura, side * 0.05);
		context.globalAlpha = 0.45;
		context.fill(aura);
		context.globalAlpha = 1;
		context.fillStyle = this.#newColumnGradient(context, this.#light, strength);
		blur.fill(context, this.#core, side * 0.008);
		this.#quake.smear(context);
	}

	#drawGround(host: Host): void {
		const { context } = host;
		const ground = this.#ground;
		const { side, floor, reach } = ground;
		const pulse = this.#pulse.value;
		const color = new Color(this.#color);

		context.save();
		context.translate(0, floor);
		context.scale(1, 0.3);
		const radius = max(reach, side / 2) * (0.7 + 0.3 * pulse);
		const glow = context.createRadialGradient(0, 0, 0, 0, 0, radius);
		glow.addColorStop(0, color.pass(min(1, 0.3 + 0.3 * this.#surge + 0.4 * pulse)).toString());
		glow.addColorStop(0.3, color.pass(0.12 + 0.15 * pulse).toString());
		glow.addColorStop(1, color.pass(0).toString());
		context.fillStyle = glow;
		context.beginPath();
		context.arc(0, 0, radius, 0, 2 * PI);
		context.fill();
		context.restore();

		context.strokeStyle = this.#light.toString();
		for (const ring of this.#rings) {
			const presence = ring.presence;
			const path = ring.trace(ground);
			context.globalAlpha = presence * 0.35;
			context.lineWidth = side * 0.035 * presence;
			context.stroke(path);
			context.globalAlpha = presence;
			context.lineWidth = max(1, side * 0.008 * presence);
			context.stroke(path);
		}
		this.#quake.smear(context);
	}

	#drawStones(host: Host): void {
		const { context } = host;
		const { side, floor, reach } = this.#ground;
		const stones = this.#stones;
		const pulse = this.#pulse.value;
		const color = this.#color;
		const dark = this.#dark;

		context.fillStyle = color.toString();
		context.globalAlpha = 0.3;
		context.fill(stones.streaks);
		context.globalAlpha = 1;

		const centre = floor - side * 0.3;
		const rock = context.createRadialGradient(0, centre, side * 0.05, 0, centre, max(reach, side * 0.8));
		rock.addColorStop(0, new Color(color).illuminate(dark ? 0.3 + 0.3 * pulse : 0.55).toString());
		rock.addColorStop(0.5, new Color(color).saturate(0.45).illuminate(dark ? 0.13 + 0.08 * pulse : 0.4).toString());
		rock.addColorStop(1, new Color(color).saturate(0.3).illuminate(dark ? 0.08 : 0.3).toString());
		const edge = context.createRadialGradient(0, centre, side * 0.05, 0, centre, max(reach, side * 0.8));
		edge.addColorStop(0, this.#light.toString());
		edge.addColorStop(1, new Color(color).pass(0.3 + 0.5 * pulse).toString());
		context.fillStyle = rock;
		context.strokeStyle = edge;
		context.lineJoin = "round";
		context.lineWidth = max(1, side * 0.0022);
		for (const body of stones.bodies) {
			context.fill(body);
			context.stroke(body);
		}
		this.#quake.smear(context);
	}

	#drawSparks(host: Host): void {
		const { context } = host;
		const { side, floor, ceiling } = this.#ground;
		const count = Gravity.#sparks;
		const climb = this.#climb;
		const high = this.#high.level;
		const length = side * (0.01 + 0.09 * this.#surge);
		const path = new Path2D();
		for (let index = 0; index < count; index++) {
			const seed = (index * 0.618034).mod(1);
			const progress = (climb * (0.7 + 0.9 * seed) + index * 0.754878).mod(1);
			const angle = index * 2.4 + climb * 3;
			const x = side * (0.05 + 0.33 * seed) * sin(angle) * (1 - 0.4 * progress);
			const y = floor - progress * ceiling;
			path.moveTo(x, y);
			path.lineTo(x, y + length * (0.5 + seed));
		}
		context.lineCap = "round";
		context.lineWidth = max(1, side * (0.002 + 0.003 * high));
		context.globalAlpha = high.lerp(0, 1, 0.2, 1);
		context.strokeStyle = this.#newColumnGradient(context, this.#light, 1);
		context.stroke(path);
		this.#quake.smear(context);
	}

	#drawLightning(host: Host): void {
		const { context } = host;
		const { side } = this.#ground;
		const blur = this.#blur;
		context.lineJoin = "miter";
		for (const { path, presence } of this.#bolts) {
			context.globalAlpha = min(1, presence * 1.6);
			context.strokeStyle = this.#color.toString();
			context.lineWidth = side * 0.05 * presence;
			blur.stroke(context, path, side * 0.02);
			context.strokeStyle = this.#light.toString();
			context.lineWidth = max(1, side * 0.013 * presence);
			context.stroke(path);
		}
		this.#quake.smear(context);
	}

	#drawLyrics(host: Host): void {
		const { context, environment } = host;
		const { lyrics } = environment;
		if (lyrics === null || lyrics.current === null) return;
		const { current, progress } = lyrics;
		const { side } = this.#ground;
		const size = side * Gravity.#size;
		const rise = progress === null ? 0.5 : progress;

		context.textAlign = "center";
		context.textBaseline = "middle";
		context.font = `600 ${size}px sans-serif`;
		context.globalAlpha = progress === null ? 1 : Gravity.#fadeIn.apply(progress) * (1 - Gravity.#fadeOut.apply(progress));
		context.lineJoin = "round";
		context.lineWidth = size * 0.2;
		context.strokeStyle = new Color(this.#color).illuminate(this.#dark ? 0.12 : 0.95).toString();
		context.fillStyle = this.#light.toString();
		if (!this.#dark) context.fillStyle = this.#color.toString();
		const y = rise.lerp(0, 1, 0.12, -0.12) * side;
		const reach = context.canvas.width * 0.9;
		context.strokeText(current, 0, y, reach);
		context.fillText(current, 0, y, reach);
	}
	//#endregion
});
//#endregion
