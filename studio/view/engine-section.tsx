"use strict";

import "adaptive-extender/web";
import { type BufferedCell } from "adaptive-extender/web";
import { type ReactElement, useEffect, useReducer, useState } from "react";
import { type Settings } from "../models/settings.js";
import { Visualizer } from "../services/visualizer.js";
import { type Smoothness } from "../services/smoothness.js";
import { type LyricsSync } from "../services/lyrics-sync.js";
import { Fold } from "./fold.js";
import { OptionNumber } from "./option-number.js";
import { OptionToggle } from "./option-toggle.js";
import { OptionRange } from "./option-range.js";

//#region Engine section
export interface EngineSectionProps {
	cell: BufferedCell<typeof Settings>;
	visualizer: Visualizer;
	smoothness: Smoothness;
	sync: LyricsSync;
}

export function EngineSection({ cell, visualizer, smoothness, sync }: EngineSectionProps): ReactElement {
	const [, refresh] = useReducer((version: number) => version + 1, 0);
	const [frames, setFrames] = useState<string>("Measuring…");
	const [slow, setSlow] = useState<boolean>(() => smoothness.slow);
	const settings = cell.content;

	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		smoothness.addEventListener("measure", event => setFrames(event.detail.summary), { signal });
		smoothness.addEventListener("change", event => setSlow(smoothness.slow), { signal });
		setSlow(smoothness.slow);
		return () => controller.abort();
	}, [smoothness]);

	const rate = (value: number): number => {
		visualizer.rate = value;
		settings.rate = visualizer.rate;
		void cell.save(500);
		return visualizer.rate;
	};

	const show = (checked: boolean): void => {
		sync.enabled = checked;
		settings.lyrics = checked;
		refresh();
		void cell.save(500);
	};

	const look = (checked: boolean): void => {
		settings.lookup = checked;
		refresh();
		void cell.save(500);
	};

	const shake = (value: number): void => {
		visualizer.shake = value;
		settings.shake = value;
		refresh();
		void cell.save(500);
	};

	return (
		<Fold id="engine" title="Engine" cell={cell}>
			<OptionNumber id="visualizer-rate" title="Rate" definition="The most times per second the picture is redrawn. It is never more than the screen shows: a 60 Hz screen draws at most 60, even at a higher Rate. Higher looks smoother but works the computer harder." min={Visualizer.minRate} max={Visualizer.maxRate} step={30} value={visualizer.rate} onCommit={rate} />
			<section className="option">
				<h4 className="title">Smoothness</h4>
				<span className="definition description">How many frames per second are drawn now, out of the most this Rate and screen allow. A freeze or a drop below that is marked right away, and the mark stays until it runs smoothly for a few seconds. A lower Rate or Quality, or the AI off, makes the page lighter.</span>
				<output id="visualizer-smoothness" className={slow ? "value with-padding warn" : "value with-padding"} translate="no">{frames}</output>
			</section>
			<OptionToggle id="lyrics-toggle" title="Lyrics" definition="Shows the song's words on screen when the track has lyrics. To add lyrics, add a .lrc file with the same name as the song to the playlist." checked={settings.lyrics} onToggle={show}>
				<OptionToggle id="lyrics-lookup-toggle" title="Lyrics lookup" definition="If a song has no lyrics, tries to find them on the internet by its file name." checked={settings.lookup} onToggle={look} />
				<OptionRange id="lyrics-shake" title="Shake" definition="How much the lyrics move along with the visuals. 0 keeps them still, 1 moves them as much as everything else." min={0} max={1} step={0.1} value={settings.shake} onInput={shake} />
			</OptionToggle>
		</Fold>
	);
}
//#endregion
