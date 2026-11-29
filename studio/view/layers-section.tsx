"use strict";

import "adaptive-extender/web";
import { type BufferedCell } from "adaptive-extender/web";
import { type ReactElement, type RefObject, useEffect, useReducer, useRef, useState } from "react";
import { type Settings } from "../models/settings.js";
import { BackgroundEffectKind, BackgroundFit } from "../models/layer-settings.js";
import { Reorder } from "../models/reorder.js";
import { type Visualizer } from "../services/visualizer.js";
import { type BackgroundLibrary } from "../services/background-library.js";
import { RowDrag } from "./row-drag.js";
import { Fold } from "./fold.js";
import { LayerRow } from "./layer-row.js";
import { OptionRange } from "./option-range.js";
import { OptionSelect } from "./option-select.js";
import { useKeptFocus } from "./use-kept-focus.js";

//#region Layers section
export interface LayersSectionProps {
	cell: BufferedCell<typeof Settings>;
	visualizer: Visualizer;
	library: BackgroundLibrary;
}

export function LayersSection({ cell, visualizer, library }: LayersSectionProps): ReactElement {
	const [, refresh] = useReducer((version: number) => version + 1, 0);
	const [failure, setFailure] = useState<readonly [string, string] | null>(null);
	const refImage: RefObject<HTMLInputElement | null> = useRef(null);
	const refLayers: RefObject<HTMLOListElement | null> = useRef(null);
	const keep = useKeptFocus();
	const settings = cell.content;
	const { visualization, configuration } = settings;
	const { lyrics, layers, background } = configuration;
	const { hasImage } = background;
	let message: string | null = null;
	if (failure !== null && failure[0] === visualization) message = failure[1];

	const arrange = (): void => {
		const { configuration: current } = settings;
		visualizer.arrange(settings.visualization, current.layers, current.background, current.lyrics);
	};

	const adjust = (): void => {
		arrange();
		refresh();
		void cell.save(500);
	};

	useEffect(() => {
		const olVisualizationLayers = refLayers.current;
		if (olVisualizationLayers === null) return;
		const drag = new RowDrag(olVisualizationLayers, ":scope > li:not([data-pinned])");
		drag.addEventListener("reorder", (event) => {
			const count = drag.rows.length;
			const reorder = new Reorder(count - 1 - event.detail.from, count - 1 - event.detail.to);
			if (!settings.configuration.move(reorder)) return;
			setFailure(null);
			adjust();
		});
		return () => drag.dispose();
	}, [settings]);

	const upload = async (input: HTMLInputElement): Promise<void> => {
		const { files } = input;
		if (files === null) return;
		const file = files.item(0);
		input.value = String.empty;
		if (file === null) return;
		const problem = await library.upload(visualization, configuration, file);
		if (problem !== null) return setFailure([visualization, problem]);
		setFailure(null);
		refresh();
		await cell.save(500);
	};

	const remove = async (): Promise<void> => {
		await library.remove(visualization, configuration);
		setFailure(null);
		refresh();
		await cell.save(500);
	};

	const reversed = layers.toReversed();

	return (
		<Fold id="layers" title="Layers" cell={cell}>
			<span className="description">The pieces this picture is made of, from top to bottom. Drag a layer by its handle to change the order. Lyrics always stay on top and the background at the bottom.</span>
			<ol ref={refLayers} id="visualization-layers" className="flex column with-gap" onKeyDown={keep}>
				<LayerRow key={`${visualization}/${lyrics.name}`} settings={lyrics} pinned={true} onAdjust={adjust} />
				{reversed.map(layer => <LayerRow key={`${visualization}/${layer.name}`} settings={layer} pinned={false} onAdjust={adjust} />)}
				<LayerRow key={`${visualization}/${background.name}`} settings={background} pinned={true} onAdjust={adjust}>
					<section className="option">
						<h4 className="title">Image</h4>
						<span className="definition description" translate={hasImage ? "no" : "yes"}>{background.image ?? "No image yet, a plain colour is shown."}</span>
						<div className="value flex with-gap">
							<input ref={refImage} type="file" accept="image/*" hidden onChange={(event) => upload(event.currentTarget)} />
							<button type="button" className="depth rounded with-padding" onClick={(event) => refImage.current?.click()}>Upload</button>
							<button type="button" className="depth rounded with-padding" hidden={!hasImage} onClick={remove}>Remove</button>
						</div>
					</section>
					<OptionSelect title="Fit" definition="How the image fills the screen. Cover fills it and cuts off the edges, contain shows the whole image, stretch squeezes it to fill." reference={BackgroundFit} value={background.fit} hidden={!hasImage} onChange={(value) => { background.fit = value; adjust(); }} />
					<OptionSelect title="Effect" definition="Makes the image move with the music. Pulse zooms in on the beat, shake jolts it on every beat, parallax sways it slowly in calm parts and faster in loud ones." reference={BackgroundEffectKind} value={background.effect} hidden={!hasImage} onChange={(value) => { background.effect = value; adjust(); }}>
						<OptionRange title="Intensity" definition="How strong the effect is." min={0} max={1} step={0.1} value={background.intensity} onInput={(value) => { background.intensity = value; adjust(); }} />
					</OptionSelect>
					<span className="message alert grid-line" hidden={message === null}>{message}</span>
				</LayerRow>
			</ol>
		</Fold>
	);
}
//#endregion
