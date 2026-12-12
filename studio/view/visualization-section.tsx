"use strict";

import "adaptive-extender/web";
import { type BufferedCell } from "adaptive-extender/web";
import { type ReactElement, useEffect, useReducer } from "react";
import { type Settings } from "../models/settings.js";
import { type Visualizer } from "../services/visualizer.js";
import { AudiosetManager } from "../services/audioset-manager.js";
import { Registry } from "../services/visualization-registry.js";
import { Keyboard } from "./keyboard.js";
import { Fold } from "./fold.js";
import { OptionNumber } from "./option-number.js";
import { OptionRange } from "./option-range.js";

//#region Visualization section
export interface VisualizationAction {
	(): void;
}

export interface VisualizationSectionProps {
	cell: BufferedCell<typeof Settings>;
	visualizer: Visualizer;
	onSelect: VisualizationAction;
	onReset: VisualizationAction;
}

export function VisualizationSection({ cell, visualizer, onSelect, onReset }: VisualizationSectionProps): ReactElement {
	const [, refresh] = useReducer((version: number) => version + 1, 0);
	const settings = cell.content;
	const { manager } = visualizer;
	const { configuration } = settings;

	const select = (name: string): void => {
		visualizer.visualization = name;
		settings.visualization = visualizer.visualization;
		manager.apply(settings.configuration);
		onSelect();
		void cell.save(500);
	};

	useEffect(() => {
		const controller = new AbortController();
		window.addEventListener("keydown", (event) => {
			const step = Keyboard.vertical(event.code);
			if (step === 0) return;
			if (event.repeat) return;
			if (Keyboard.typing) return;
			if (document.querySelector("dialog[open]") !== null) return;
			event.preventDefault();
			select(Keyboard.cycle(Array.from(Registry.names()), visualizer.visualization, step));
		}, { signal: controller.signal });
		return () => controller.abort();
	}, [visualizer]);

	useEffect(() => {
		const controller = new AbortController();
		const interval = 50;
		let last = 0;
		let steered = false;
		visualizer.addEventListener("update", (event) => {
			const steering = visualizer.manager.dj !== null;
			if (!steering && !steered) return;
			steered = steering;
			const now = performance.now();
			if (steering && now - last < interval) return;
			last = now;
			refresh();
		}, { signal: controller.signal });
		return () => controller.abort();
	}, [visualizer]);

	const steering = manager.dj !== null;

	const save = (): void => {
		refresh();
		void cell.save(500);
	};

	const quality = (value: number): number => {
		manager.quality = value;
		configuration.quality = manager.quality;
		save();
		return manager.quality;
	};

	return (
		<Fold id="visualization" title="Visualization" cell={cell}>
			<section className="option">
				<h4 className="title">Type</h4>
				<span className="definition description">The look of the visuals. Press <kbd className="depth rounded" translate="no">↑</kbd> / <kbd className="depth rounded" translate="no">↓</kbd> with the panels closed to switch.</span>
				<select id="visualizer-visualization" className="value rounded depth with-padding" value={visualizer.visualization} onChange={(event) => select(event.currentTarget.value)}>
					{Array.from(Registry.names(), name => <option key={name} value={name} translate="no">{name}</option>)}
				</select>
				<OptionNumber id="visualization-quality" title="Quality" definition="How much detail the visuals pick up from the music and draw. Higher is more detailed but works the computer harder. From 5 to 15." min={AudiosetManager.minQuality} max={AudiosetManager.maxQuality} step={1} value={manager.quality} onCommit={quality} />
				<OptionRange id="visualization-smoothing" title="Smoothing" definition="How softly the visuals change. 0 reacts instantly and looks jumpy, 1 is the smoothest." min={AudiosetManager.minSmoothing} max={AudiosetManager.maxSmoothing} step={0.1} value={manager.smoothing} disabled={steering} onInput={(value) => { manager.smoothing = value; configuration.smoothing = manager.smoothing; save(); }} />
				<OptionRange id="visualization-focus" title="Focus" definition="Which loudness the visuals pay most attention to. Lower it for quiet music, raise it for loud music." min={AudiosetManager.minFocus} max={AudiosetManager.maxFocus} step={1} value={manager.focus} disabled={steering} onInput={(value) => { manager.focus = value; configuration.focus = manager.focus; save(); }} />
				<OptionRange id="visualization-spread" title="Spread" definition="How wide a range of loudness the visuals react to. Wider shows both quiet and loud parts, narrower makes the movement sharper." min={AudiosetManager.minSpread} max={AudiosetManager.maxSpread} step={1} value={manager.spread} disabled={steering} onInput={(value) => { manager.spread = value; configuration.spread = manager.spread; save(); }} />
				<OptionRange id="visualization-boost" title="Boost" definition="Makes the music louder for the visuals only, not for your ears. Raise it when the visuals barely move. 1 leaves it unchanged." min={AudiosetManager.minBoost} max={AudiosetManager.maxBoost} step={0.05} value={manager.boost} disabled={steering} onInput={(value) => { manager.boost = value; configuration.boost = manager.boost; save(); }} />
				<OptionRange id="visualization-tilt" title="Tilt" definition="Shifts attention between low and high sounds. Higher favours cymbals and voices, lower favours bass and kick drums. 0 is balanced." min={AudiosetManager.minTilt} max={AudiosetManager.maxTilt} step={0.5} value={manager.tilt} disabled={steering} onInput={(value) => { manager.tilt = value; configuration.tilt = manager.tilt; save(); }} />
				<OptionRange id="visualization-punch" title="Punch" definition="Evens out quiet and loud parts so beats stand out more. 0 is off." min={AudiosetManager.minPunch} max={AudiosetManager.maxPunch} step={0.05} value={manager.punch} disabled={steering} onInput={(value) => { manager.punch = value; configuration.punch = manager.punch; save(); }} />
				<section className="option">
					<h4 className="title">Reset</h4>
					<span className="definition description">Puts Quality, Smoothing, Focus, Spread, Boost, Tilt and Punch of this visualization back to how they started. Layers and the background stay as they are.</span>
					<button id="visualization-reset" type="button" className="value rounded depth warn with-padding flex alt-center with-gap" title="Reset" onClick={onReset}>
						<span className="icon in-line"></span>
						<span>Reset</span>
					</button>
				</section>
			</section>
		</Fold>
	);
}
//#endregion
