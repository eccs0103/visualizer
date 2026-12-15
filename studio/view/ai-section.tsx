"use strict";

import "adaptive-extender/web";
import { type BufferedCell } from "adaptive-extender/web";
import { type ReactElement, useEffect, useReducer, useState } from "react";
import { type Settings } from "../models/settings.js";
import { type SplitterCatalog } from "../models/splitter-catalog.js";
import { ActiveStatus, UnavailableStatus } from "../models/splitter-status.js";
import { Stem, Stems, StemGains } from "../models/stem.js";
import { type Visualizer } from "../services/visualizer.js";
import { Dj } from "../services/audioset-manager.js";
import { Keyboard } from "./keyboard.js";
import { Fold } from "./fold.js";
import { OptionToggle } from "./option-toggle.js";

//#region Stem gain
export interface GainInput {
	(stem: Stem, value: number): void;
}

export interface StemGainProps {
	stem: Stem;
	title: string;
	definition: string;
	developer: boolean;
	value: number;
	onInput: GainInput;
}

export function StemGain({ stem, title, definition, developer, value, onInput }: StemGainProps): ReactElement {
	const name = Stem[stem];
	return (
		<section className="option" hidden={!developer}>
			<h4 className="title">{title} × <output id={`splitter-${name}-value`} translate="no">{value}</output></h4>
			<span className="definition description">{definition}</span>
			<input id={`splitter-${name}`} type="range" min={0} max={2} step={0.5} value={value} className="value depth rounded" onChange={(event) => onInput(stem, Number(event.currentTarget.value))} />
		</section>
	);
}
//#endregion
//#region AI section
export interface AiSectionProps {
	developer: boolean;
	cell: BufferedCell<typeof Settings>;
	catalog: SplitterCatalog;
	visualizer: Visualizer;
}

export function AiSection({ developer, cell, catalog, visualizer }: AiSectionProps): ReactElement {
	const [, refresh] = useReducer((version: number) => version + 1, 0);
	const [gains, setGains] = useState<Map<Stem, number>>(() => new Map(Stems.all.map(stem => [stem, 1])));
	const settings = cell.content;
	const { splitter } = visualizer;
	const { status, model } = splitter;
	const choice = settings.choice(catalog);
	const slowed = status instanceof ActiveStatus && status.slowed && model !== null;

	const choose = (folder: string): void => {
		settings.model = folder;
		splitter.model = settings.pick(catalog);
		refresh();
		void cell.save(500);
	};

	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		splitter.addEventListener("status", event => refresh(), { signal });
		window.addEventListener("keydown", (event) => {
			if (!event.shiftKey) return;
			const step = Keyboard.vertical(event.code);
			if (step === 0) return;
			if (Keyboard.typing) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (event.repeat) return;
			const folders = catalog.models.map(item => item.folder);
			choose(Keyboard.cycle(folders, settings.choice(catalog).folder, step));
		}, { capture: true, signal });
		refresh();
		return () => controller.abort();
	}, [splitter, catalog]);

	const toggle = (checked: boolean): void => {
		settings.splitter = checked;
		splitter.model = settings.pick(catalog);
		refresh();
		void cell.save(500);
	};

	const steer = (checked: boolean): void => {
		const { manager } = visualizer;
		const { configuration } = settings;
		settings.dj = checked;
		manager.dj = checked ? new Dj(configuration) : null;
		if (!checked) manager.apply(configuration);
		refresh();
		void cell.save(500);
	};

	const gain = (source: Map<Stem, number>, stem: Stem): number => ReferenceError.suppress(source.get(stem), `No gain for the '${Stem[stem]}' stem`);

	const weigh = (stem: Stem, value: number): void => {
		const next = new Map(gains);
		next.set(stem, value);
		setGains(next);
		visualizer.weigh(new StemGains(gain(next, Stem.drums), gain(next, Stem.bass), gain(next, Stem.vocals), gain(next, Stem.guitar), gain(next, Stem.keys), gain(next, Stem.other)));
	};

	let classes = "value with-padding";
	if (status instanceof UnavailableStatus) classes += " alert";
	if (slowed) classes += " warn";

	return (
		<Fold id="ai" title="Automation" cell={cell}>
			<span className="description">Things that work by themselves while the song plays. Each one has its own job, and its settings are listed under it.</span>
			<section id="ai-splitter" className="option">
				<h4 className="title">AI splitter</h4>
				<span className="definition description">An AI listens to the song and splits it into instruments (drums, bass, vocals, guitar, keys and the rest), so the visuals can react to each one separately. It needs a browser with WebGPU. When it is off or unavailable, all instruments react together.</span>
				<input id="splitter-toggle" type="checkbox" hidden checked={settings.splitter} onChange={(event) => toggle(event.currentTarget.checked)} />
				<label htmlFor="splitter-toggle" role="checkbox" className="value depth toggle">
					<span className="layer knob"></span>
				</label>
				<section className="option">
					<h4 className="title">Status</h4>
					<span className="definition description">How the AI runs on this computer. <span id="visualizer-splitter-hint" className="warn" hidden={!slowed}>{slowed ? `${model.name} is too heavy for this computer: it falls behind the song, so it splits it worse. Try another model, or turn the AI off. If the computer has two graphics cards, set the browser to "High performance" in the system's graphics settings.` : null}</span></span>
					<output id="visualizer-splitter" className={classes} translate="no">{status.summary}</output>
				</section>
				<section className="option">
					<h4 className="title">Model</h4>
					<span className="definition description">Which trained model splits the song. The number is the size of the model. <span id="splitter-model-description">{choice.description}</span></span>
					<select id="splitter-model" className="value rounded depth with-padding" value={choice.folder} onChange={(event) => choose(event.currentTarget.value)}>
						{catalog.models.map(item => <option key={item.folder} value={item.folder} translate="no">{developer ? item.label : item.name}</option>)}
					</select>
				</section>
				<StemGain stem={Stem.drums} title="Drums" definition="Makes the drums stronger or weaker for the visuals. 1 leaves it exactly as the AI split it." developer={developer} value={gain(gains, Stem.drums)} onInput={weigh} />
				<StemGain stem={Stem.bass} title="Bass" definition="Makes the bass stronger or weaker for the visuals. 1 leaves it exactly as the AI split it." developer={developer} value={gain(gains, Stem.bass)} onInput={weigh} />
				<StemGain stem={Stem.vocals} title="Vocals" definition="Makes the vocals stronger or weaker for the visuals. 1 leaves it exactly as the AI split it." developer={developer} value={gain(gains, Stem.vocals)} onInput={weigh} />
				<StemGain stem={Stem.guitar} title="Guitar" definition="Makes the guitar stronger or weaker for the visuals. 1 leaves it exactly as the AI split it." developer={developer} value={gain(gains, Stem.guitar)} onInput={weigh} />
				<StemGain stem={Stem.keys} title="Keys" definition="Makes the keys stronger or weaker for the visuals. 1 leaves it exactly as the AI split it." developer={developer} value={gain(gains, Stem.keys)} onInput={weigh} />
				<StemGain stem={Stem.other} title="Other" definition="Makes everything else (strings, wind, pads…) stronger or weaker for the visuals. 1 leaves it exactly as the AI split it." developer={developer} value={gain(gains, Stem.other)} onInput={weigh} />
			</section>
			<section id="ai-dj" className="option">
				<h4 className="title">Conductor</h4>
				<span className="definition description">Moves Smoothing, Focus, Spread, Boost, Tilt and Punch of the visualization by itself while the song plays, so the visuals always fit the music. Watch the sliders move under Visualization. Your own values are kept and come back when it is off.</span>
				<input id="dj-toggle" type="checkbox" hidden checked={settings.dj} onChange={(event) => steer(event.currentTarget.checked)} />
				<label htmlFor="dj-toggle" role="checkbox" className="value depth toggle">
					<span className="layer knob"></span>
				</label>
			</section>
		</Fold>
	);
}
//#endregion
