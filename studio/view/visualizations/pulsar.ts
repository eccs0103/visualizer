"use strict";

import "adaptive-extender/worker";
import { Color, Random } from "adaptive-extender/worker";
import { Registry, Visualization } from "../../services/visualization-registry.js";
import { type Host } from "../../models/visualization.js";
import { AutoRange, Blur, HueDrift, Polyline, Shaper, SpectrumAnalysis, StemMix } from "../../services/visualization-tools.js";

const { min, sin, cos, PI, abs, trunc, SQRT1_2, meanGeometric } = Math;
const random = Random.global;

//#region Pulsar
Registry.attach("Pulsar", class Pulsar extends Visualization {
	static #countStops: number = 96;
	static #shaperFrequency: Shaper = Shaper.sigmoid().then(Shaper.arcsinSaturate);
	static #fadeIn: Shaper = Shaper.smoothstep.between(0, 0.05);
	static #fadeOut: Shaper = Shaper.smoothstep.between(0.9, 1);
	static #size: number = 0.1;
	static #limit: number = 1.7;
	static #floor: number = 0.14;
	static #light: number = 0.8;
	static #turn: number = 40;
	static #dim: number = 0.35;

	#radius: number;
	#stopsHalo: string[] = [];
	#haloGradient: CanvasGradient | null = null;
	#pathHalo: Polyline = new Polyline();
	#pathWave: Polyline = new Polyline();
	#drift: HueDrift = new HueDrift(Color.fromHSL(0, 100, 60), 360 / 6);
	#colorShadow: Color;
	#silhouette: StemMix = new StemMix(0.5, 1, 1, 1, 1, 1, 1.03);
	#instruments: StemMix = new StemMix(0, 0, 0, 1, 1, 1, 1);
	#kit: StemMix = new StemMix(1, 0, 0, 0, 0, 0, 1);
	#bassline: StemMix = new StemMix(0, 1, 0, 0, 0, 0, 1);
	#voice: StemMix = new StemMix(0, 0, 1, 0, 0, 0, 1);
	#drums: SpectrumAnalysis = new SpectrumAnalysis();
	#bass: SpectrumAnalysis = new SpectrumAnalysis();
	#vocals: SpectrumAnalysis = new SpectrumAnalysis();
	#other: SpectrumAnalysis = new SpectrumAnalysis();
	#drop: AutoRange = new AutoRange(0.0455, 0.9471);
	#percussiveness: AutoRange = new AutoRange(0.0259, 1);
	#bassLevel: AutoRange = new AutoRange(0.0240, 0.7524);
	#centroid: AutoRange = new AutoRange(0.0930, 0.3115);
	#blur: Blur = new Blur();

	constructor() {
		super();
		this.newLayer("Halo", this.#drawHalo.bind(this));
		this.newLayer("Wave", this.#drawWave.bind(this));
		this.newLayer("Shadow", this.#drawShadow.bind(this));
		this.newLyrics(this.#drawLyrics.bind(this));
	}

	//#region Rebuild
	rebuild(host: Host): void {
		const { context, environment } = host;
		const { width, height } = context.canvas;
		const { hue, saturation, lightness } = environment.colorBackground;

		this.#radius = min(width, height) / 2;
		this.#colorShadow = Color.fromHSL(hue, saturation, lightness.snap(100));
	}
	//#endregion
	//#region Update
	#runLevels(host: Host): void {
		const { audioset } = host;
		const { subBass } = audioset;
		const drums = this.#drums;
		const bass = this.#bass;
		const vocals = this.#vocals;
		const other = this.#other;

		drums.analyze(this.#kit.mix(audioset), audioset);
		bass.analyze(this.#bassline.mix(audioset), audioset);
		vocals.analyze(this.#voice.mix(audioset), audioset);
		other.analyze(this.#instruments.mix(audioset), audioset);
		this.#drop.push(min(1, drums.percussiveness * 3) * subBass, host);
		this.#percussiveness.push(drums.percussiveness, host);
		this.#bassLevel.push(bass.bassLevel, host);
		this.#centroid.push(SpectrumAnalysis.centroid(vocals, other), host);
	}

	#runCameraUpdate(host: Host): void {
		const radius = this.#radius;

		const shake = this.#drop.level.lerp(0, 1, 0, radius >> 6);
		host.context.translate(random.number(-1, 1) * shake, random.number(-1, 1) * shake);
	}

	#runHaloRotation(host: Host): void {
		const { audioset, environment } = host;

		this.#drift.tick(environment.delta, audioset.volume);
	}

	#runHaloBuilding(host: Host): void {
		const radius = this.#radius;
		const countStops = Pulsar.#countStops;
		const colorHaloOuter = this.#drift.color;
		const shaperFrequency = Pulsar.#shaperFrequency;
		const stops = this.#stopsHalo;
		const { audioset } = host;
		const { volume, bassLevel, length } = audioset; // brightness stays on production's own scale
		const dataFrequency = this.#silhouette.mix(audioset);
		const semiLength = length / 2;
		const hueBias = this.#centroid.level.lerp(0, 1, -30, 30);
		const normIllumination = meanGeometric(volume.lerp(0, 1, 0.1, 1.0), bassLevel.clamp(0, 0.6).lerp(0, 0.6, 0.5, 1.0));

		this.#haloGradient = null;
		stops.length = 0;
		const { hue } = colorHaloOuter;
		const colorStop = new Color(colorHaloOuter).illuminate(normIllumination);
		for (let index = 0; index < countStops; index++) {
			const normEdge = abs(index.lerp(0, countStops) - 0.5) * 2;
			colorStop.hue = hue + (180 * normEdge + hueBias);
			stops.push(colorStop.toString());
		}

		const distances = new Float64Array(trunc(semiLength) + 1);
		for (let index = 0; index < distances.length; index++) {
			const normOffset = abs(index - semiLength).lerp(0, semiLength + 1);
			const normScale = shaperFrequency.apply(dataFrequency[trunc(normOffset * semiLength)]);
			distances[index] = normScale.lerp(0, 1, 0.6, 1.0) * radius;
		}
		const path = this.#pathHalo = new Polyline();
		for (let index = 0; index < length; index++) {
			const normProgress = index.lerp(0, length);
			const distance = distances[min(index, length - index)];
			path.lineTo(distance * sin(normProgress * 2 * PI), distance * cos(normProgress * 2 * PI));
		}
		path.closePath();
	}

	#runWaveBuilding(host: Host): void {
		const radius = this.#radius;
		const { context, audioset } = host;
		const { width } = context.canvas;
		const { dataTemporal, volume, length } = audioset;
		const scalePercussive = this.#percussiveness.level.lerp(0, 1, 1.0, 1.15);

		const path = this.#pathWave = new Polyline();
		path.moveTo(-width / 2, 0);
		for (let index = 0; index < length; index++) {
			const normProgress = index.lerp(0, length);
			const normDatumTemporal = dataTemporal[trunc(normProgress * length)].lerp(0, 1, -1, 1);
			const normScale = normDatumTemporal * volume * scalePercussive;
			path.lineTo(width * (normProgress - 0.5), radius * normScale);
		}
		path.lineTo(width / 2, 0);
	}

	update(host: Host): void {
		this.#runLevels(host);
		this.#runHaloRotation(host);
		this.#runCameraUpdate(host);
		this.#runHaloBuilding(host);
		this.#runWaveBuilding(host);
	}
	//#endregion
	//#region Layers
	#obtainHaloGradient(context: OffscreenCanvasRenderingContext2D): CanvasGradient {
		const shared = this.#haloGradient;
		if (shared !== null) return shared;
		const stops = this.#stopsHalo;
		const { length } = stops;

		const haloGradient = this.#haloGradient = context.createConicGradient(PI / 2, 0, 0);
		for (let index = 0; index < length; index++) haloGradient.addColorStop(index.lerp(0, length), stops[index]);
		haloGradient.addColorStop(1, stops[0]);
		return haloGradient;
	}

	#drawHalo(host: Host): void {
		const radius = this.#radius;
		const colorShadow = this.#colorShadow;
		const pathHalo = this.#pathHalo;
		const { context } = host;

		context.lineWidth = radius >> 7;
		context.fillStyle = colorShadow.toString();
		context.fill(pathHalo.path);
		context.strokeStyle = this.#obtainHaloGradient(context);
		const blurHalo = trunc(this.#bassLevel.level.lerp(0, 1, radius >> 6, radius >> 3) / 2);
		if (blurHalo >= 1) this.#blur.stroke(context, pathHalo.sparse, blurHalo);
		pathHalo.stroke(context);
	}

	#drawWave(host: Host): void {
		const radius = this.#radius;
		const pathWave = this.#pathWave;
		const { context } = host;

		context.lineWidth = radius >> 7;
		context.clip(this.#pathHalo.path);
		const haloGradient = this.#obtainHaloGradient(context);
		context.fillStyle = haloGradient;
		context.fill(pathWave.path);
		context.strokeStyle = haloGradient;
		pathWave.stroke(context);
	}

	#drawShadow(host: Host): void {
		const radius = this.#radius;
		const colorShadow = this.#colorShadow;
		const { context } = host;

		const shadowGradient = context.createRadialGradient(0, 0, 0, 0, 0, radius);
		const colorStop = new Color(colorShadow);
		shadowGradient.addColorStop(0, colorStop.pass(1).toString());
		shadowGradient.addColorStop(0.5, colorStop.pass(SQRT1_2).toString());
		shadowGradient.addColorStop(1, colorStop.pass(0).toString());
		context.fillStyle = shadowGradient;
		context.fill(this.#pathWave.path);
	}

	#drawLyrics(host: Host): void {
		const radius = this.#radius;
		const { context, environment } = host;
		const { lyrics } = environment;
		if (lyrics === null || lyrics.current === null) return;
		const { current, progress } = lyrics;
		const { width, height } = context.canvas;

		const size = radius * Pulsar.#size;
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.font = `600 ${size}px sans-serif`;
		const fit = min(1, min(width * 0.9, radius * Pulsar.#limit) / context.measureText(current).width);
		context.font = `600 ${size * fit}px sans-serif`;
		const span = context.measureText(current).width;
		const y = height * (0.5 - Pulsar.#floor);
		const colorText = new Color(this.#drift.color).illuminate(Pulsar.#light);
		const start = colorText.toString();
		const gradient = context.createLinearGradient(-span / 2, 0, span / 2, 0);
		gradient.addColorStop(0, start);
		gradient.addColorStop(1, new Color(colorText).rotate(Pulsar.#turn).toString());
		const presence = progress === null ? 1 : Pulsar.#fadeIn.apply(progress) * (1 - Pulsar.#fadeOut.apply(progress));

		context.fillStyle = gradient;
		context.shadowColor = start;
		context.shadowBlur = radius >> 7;
		context.globalAlpha = presence * Pulsar.#dim;
		context.fillText(current, 0, y);
		context.globalAlpha = presence;
		context.save();
		context.beginPath();
		context.rect(-span / 2, y - size, span * (progress === null ? 1 : progress), size * 2);
		context.clip();
		context.fillText(current, 0, y);
		context.restore();
	}
	//#endregion
});
//#endregion
