"use strict";

import "adaptive-extender/web";
import { type ReactElement, useEffect, useReducer } from "react";
import { type Visualizer } from "../services/visualizer.js";
import { type Smoothness } from "../services/smoothness.js";
import { type ClipRecorder } from "../services/clip-recorder.js";
import { UnavailableStatus } from "../models/splitter-status.js";

//#region Notice button
export interface NoticeOpen {
	(): void;
}

export interface NoticeButtonProps {
	visualizer: Visualizer;
	smoothness: Smoothness;
	recorder: ClipRecorder;
	onOpen: NoticeOpen;
}

export function NoticeButton({ visualizer, smoothness, recorder, onOpen }: NoticeButtonProps): ReactElement {
	const [, refresh] = useReducer((version: number) => version + 1, 0);
	const { splitter } = visualizer;

	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		smoothness.addEventListener("change", event => refresh(), { signal });
		splitter.addEventListener("status", event => refresh(), { signal });
		recorder.addEventListener("start", event => refresh(), { signal });
		recorder.addEventListener("stop", event => refresh(), { signal });
		refresh();
		return () => controller.abort();
	}, [smoothness, splitter, recorder]);

	const collect = (): (readonly [string, string])[] => {
		const { status } = splitter;
		const notices: (readonly [string, string])[] = [];
		if (!visualizer.accelerated) notices.push(["Graphics acceleration is off", "Graphics acceleration is off, so the browser draws everything on the processor. Turn on \"Use graphics acceleration when available\" in the browser settings and restart the browser."]);
		if (smoothness.slow) {
			if (recorder.isRecording) notices.push(["Recording stutters", "The computer can't keep up with recording, so the clip will stutter. A lower Rate or Quality, or the AI off, makes it lighter."]);
			else notices.push(["Running slowly", "The computer can't keep up, so the picture stutters. A lower Rate or Quality, or the AI off, makes it lighter."]);
		}
		if (status instanceof UnavailableStatus) notices.push(["AI unavailable", `The AI can't run here. ${status.reason}`]);
		return notices;
	};

	const notices = collect();
	const first = notices.at(0);

	return (
		<button id="notice" type="button" className="flex alt-center with-gap warn" hidden={first === undefined} title={first === undefined ? undefined : notices.map(([, detail]) => detail).join("\n\n")} onClick={(event) => { event.stopPropagation(); onOpen(); }}>
			<span className="icon with-padding small-padding">Warning</span>
			<b id="notice-text">{first?.[0]}</b>
		</button>
	);
}
//#endregion
