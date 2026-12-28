"use strict";

import "adaptive-extender/worker";
import { Color, Random } from "adaptive-extender/worker";
import { Registry, Visualization } from "../../services/visualization-registry.js";
import { type Audioset, type Host } from "../../models/visualization.js";
import { AutoRange, Belt, Blur, HueDrift, Shaper, Smoother, SpectrumAnalysis, StemMix, WaveformAnalysis } from "../../services/visualization-tools.js";

const { min, max, sin, cos, exp, sqrt, trunc, PI } = Math;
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
	static #density: number = 6;
	static #bands: number = 3;
	static #corners: number = 7;
	static #rise: number = 1.5;
	static #fall: number = 0.9;
	static #kick: number = 1.3;
	static #inertia: number = 0.3;
	static #growth: number = 0.25;
	static #streak: number = 0.09;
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
		for (let index = 0; index < count; index++) {
			const depth = depths[index] = index.lerp(0, count, -1, 1);
			const place = places[index] = random.number(-1, 1) * sqrt(1 - depth * depth * 0.5);
			nears[index] = 1 - 0.6 * min(1, sqrt(place * place + depth * depth));
			sizes[index] = Stones.#scatter.apply(random.number(0, 1)).lerp(0, 1, 0.006, 0.034);
			seeds[index] = random.number(0, 2 * PI);
		}
	}

	#weight(index: number): number {
		return this.#sizes[index].lerp(0.006, 0.034, 0.7, 1.5);
	}

	kick(power: number): void {
		const speeds = this.#speeds;
		const nears = this.#nears;
		const impulse = Stones.#kick * power;
		for (let index = 0; index < this.#count; index++) speeds[index] = max(speeds[index], impulse * nears[index] / this.#weight(index));
	}

	advance(lift: number, delta: number, ceiling: number): void {
		const speeds = this.#speeds;
		const heights = this.#heights;
		const angles = this.#angles;
		const seeds = this.#seeds;
		const ages = this.#ages;
		const follow = 1 - exp(-delta / Stones.#inertia);
		const target = lift.lerp(0, 1, -Stones.#fall, Stones.#rise);
		for (let index = 0; index < this.#count; index++) {
			const speed = speeds[index] + (target / this.#weight(index) - speeds[index]) * follow;
			const height = heights[index] + speed * delta;
			angles[index] += height > 0 ? (speed + 0.3) * sin(seeds[index]) * 4 * delta : 0;
			ages[index] += delta;
			speeds[index] = height > 0 ? speed : max(0, speed);
			heights[index] = max(0, height);
			if (height < ceiling) continue;
			heights[index] = 0;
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
			const y = this.#y(index, ground);
			const seed = this.#seeds[index];
			const radius = this.#sizes[index] * side * ground.scale(this.#depths[index]) * min(1, this.#ages[index] / growth);
			for (let corner = 0; corner < corners; corner++) {
				const angle = this.#angles[index] + seed + corner / corners * 2 * PI;
				const distance = radius * (0.78 + 0.22 * sin(seed * 7 + corner * 2.4));
				if (corner === 0) body.moveTo(x + distance * cos(angle), y + distance * sin(angle));
				else body.lineTo(x + distance * cos(angle), y + distance * sin(angle));
			}
			body.closePath();
			for (let corner = 0; corner < corners; corner += 2) {
				const angle = this.#angles[index] + seed + corner / corners * 2 * PI;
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

	bolt(path: Path2D, ground: Ground): void {
		const count = this.#count;
		if (count === 0) return;
		const { side, floor } = ground;
		const jitter = side * 0.022;
		let x = 0;
		let y = floor - random.number(0, 0.4) * side;
		path.moveTo(x, y);
		for (let link = 0; link < 2; link++) {
			const index = random.integer(0, count - 1);
			const x2 = this.#x(index, ground);
			const y2 = this.#y(index, ground);
			for (let step = 1; step < 8; step++) path.lineTo(step.lerp(0, 8, x, x2) + random.number(-1, 1) * jitter, step.lerp(0, 8, y, y2) + random.number(-1, 1) * jitter);
			path.lineTo(x2, y2);
			x = x2;
			y = y2;
		}
	}
}
//#endregion
//#region Gravity
Registry.attach("Gravity", class Gravity extends Visualization {
	static #longest: number = 0.1;
	static #steps: number = 48;
	static #current: number = 2.2;
	static #calm: number = 0.55;
	static #typical: number = 0.274;
	static #loud: Shaper = Shaper.smoothstep.between(0.6, 0.95);
	static #sparks: number = 90;
	static #storm: number = 0.5;
	static #bolts: number = 3;
	static #fadeIn: Shaper = Shaper.smoothstep.between(0, 0.05);
	static #fadeOut: Shaper = Shaper.smoothstep.between(0.9, 1);
	static #size: number = 0.05;

	#ground: Ground;
	#stones: Stones = new Stones();
	#rings: Ring[] = [];
	#belt: Belt;
	#dark: boolean;
	#time: number | null = null;
	#force: number = 0;
	#lift: number = 0;
	#travel: number = 0;
	#climb: number = 0;
	#aura: Path2D = new Path2D();
	#core: Path2D = new Path2D();
	#bolt: Path2D = new Path2D();
	#volume: Smoother = new Smoother(0.15);
	#peak: Smoother = new Smoother(60, Gravity.#typical);
	#steady: Smoother = new Smoother(0.5);
	#held: Smoother = new Smoother(60);
	#pulse: Smoother = new Smoother(0.14);
	#flash: Smoother = new Smoother(0.09);
	#color: Color;
	#light: Color;
	#drift: HueDrift = new HueDrift(Color.fromHSL(205, 100, 60), 360 / 8);
	#bassline: StemMix = new StemMix(0, 1, 0, 0, 0, 0, 1);
	#melody: StemMix = new StemMix(0, 0, 1, 1, 1, 1, 1);
	#bass: SpectrumAnalysis = new SpectrumAnalysis();
	#tune: SpectrumAnalysis = new SpectrumAnalysis();
	#waveform: WaveformAnalysis = new WaveformAnalysis();
	#loudness: AutoRange = new AutoRange(0.0355, 0.1996);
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
		const loudness = this.#loudness;

		bass.analyze(this.#bassline.mix(audioset), audioset);
		tune.analyze(this.#melody.mix(audioset), audioset);
		waveform.analyze(audioset);
		loudness.push(audioset.volume, host);
		this.#punch.push(audioset.spectralFlux, host);
		this.#bassLevel.push(bass.bassLevel, host);
		this.#centroid.push(tune.spectralCentroid, host);
		this.#high.push(audioset.high, host);
	}

	#runForce(host: Host, delta: number): void {
		const { level } = this.#waveform;
		const { audioset } = host;
		const volume = this.#volume;
		const peak = this.#peak;
		const steady = this.#steady;
		const held = this.#held;

		volume.push(audioset.volume, delta);
		peak.push(Gravity.#typical, delta);
		peak.raise(volume.value);
		steady.push(level, delta);
		const share = Gravity.#loud.apply(volume.value / peak.value);
		held.push(0, delta * (1 - share));
		held.raise(steady.value);
		const force = this.#force = audioset.power ?? max(level, held.value * share);
		this.#lift = max(force, this.#loudness.level * Gravity.#calm);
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

	#runHit(host: Host): void {
		const { audioset } = host;
		const stones = this.#stones;
		if (!this.#isBeat(audioset)) return;
		const strength = this.#punch.level.lerp(0, 1, 0.25, 1) * max(0.3, this.#force);

		stones.kick(strength);
		this.#pulse.raise(strength);
		this.#rings.push(new Ring(strength));
		if (strength < Gravity.#storm) return;
		this.#flash.raise(1);
		const bolt = this.#bolt = new Path2D();
		for (let index = 0; index < Gravity.#bolts; index++) stones.bolt(bolt, this.#ground);
	}

	#runMotion(delta: number): void {
		const ground = this.#ground;
		const { side } = ground;
		const lift = this.#lift;
		const pulse = this.#pulse;
		const flash = this.#flash;
		const stones = this.#stones;

		pulse.push(0, delta);
		flash.push(0, delta);
		for (const ring of this.#rings) ring.advance(delta);
		this.#rings = this.#rings.filter(ring => ring.alive);
		stones.advance(lift, delta, ground.ceiling / side);
		this.#climb += delta * (0.15 + 1.1 * lift);
	}

	#runCamera(host: Host): void {
		const { context } = host;
		const { side, floor } = this.#ground;
		const shake = this.#flash.value * side * 0.012;
		const zoom = 1 + this.#pulse.value * 0.05;

		context.translate(random.number(-1, 1) * shake, random.number(-1, 1) * shake + floor);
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
		const lift = this.#lift;
		const distance = delta * side * Gravity.#current * (0.5 + lift);

		this.#travel += distance;
		this.#belt.advance(distance, min(1, 0.45 * lift * (0.4 + 0.6 * this.#bassLevel.level) + 0.7 * this.#pulse.value));
		this.#aura = this.#traceColumn(0.1);
		this.#core = this.#traceColumn(0.04);
	}

	update(host: Host): void {
		const { audioset, environment } = host;
		if (audioset.length === 0) return;
		const delta = Number.isFinite(environment.delta) ? environment.delta.clamp(0, Gravity.#longest) : 0;

		this.#runLevels(host);
		this.#runForce(host, delta);
		this.#drift.tick(delta, audioset.volume);
		this.#runColor();
		this.#runMotion(delta);
		this.#runHit(host);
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
		gradient.addColorStop((0.35 + 0.6 * this.#lift).clamp(0, 1), stop.pass(strength * 0.5).toString());
		gradient.addColorStop(1, stop.pass(0).toString());
		return gradient;
	}

	#drawAura(host: Host): void {
		const { context } = host;
		const { side } = this.#ground;
		const aura = this.#aura;
		const blur = this.#blur;
		const strength = min(1, 0.35 + 0.5 * this.#lift + 0.5 * this.#pulse.value);

		context.fillStyle = this.#newColumnGradient(context, this.#color, strength);
		blur.fill(context, aura, side * 0.05);
		context.globalAlpha = 0.45;
		context.fill(aura);
		context.globalAlpha = 1;
		context.fillStyle = this.#newColumnGradient(context, this.#light, strength);
		blur.fill(context, this.#core, side * 0.008);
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
		glow.addColorStop(0, color.pass(min(1, 0.3 + 0.3 * this.#lift + 0.4 * pulse)).toString());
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
	}

	#drawSparks(host: Host): void {
		const { context } = host;
		const { side, floor, ceiling } = this.#ground;
		const count = Gravity.#sparks;
		const climb = this.#climb;
		const high = this.#high.level;
		const length = side * (0.01 + 0.09 * this.#lift);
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
	}

	#drawLightning(host: Host): void {
		const { context } = host;
		const { side } = this.#ground;
		const flash = this.#flash.value;
		if (flash < 0.02) return;

		const bolt = this.#bolt;
		context.globalAlpha = flash;
		context.lineJoin = "round";
		context.strokeStyle = this.#color.toString();
		context.lineWidth = side * 0.012;
		this.#blur.stroke(context, bolt, side * 0.012);
		context.strokeStyle = this.#light.toString();
		context.lineWidth = max(1, side * 0.003);
		context.stroke(bolt);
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
