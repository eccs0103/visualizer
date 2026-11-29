"use strict";

import "adaptive-extender/web";
import { Timespan } from "adaptive-extender/web";
import { type MouseEvent, type ReactElement, useEffect, useState } from "react";
import { type ClipRecorder } from "../services/clip-recorder.js";
import { TextExpert } from "../services/text-expert.js";

//#region Clip toggle
export interface ClipToggleProps {
	recorder: ClipRecorder;
}

export function ClipToggle({ recorder }: ClipToggleProps): ReactElement {
	const [recording, setRecording] = useState<boolean>(() => recorder.isRecording);
	const [busy, setBusy] = useState<boolean>(false);
	const [time, setTime] = useState<string>(() => TextExpert.formatDuration(Timespan.newZero));

	useEffect(() => {
		const controller = new AbortController();
		recorder.addEventListener("tick", event => setTime(TextExpert.formatDuration(event.detail)), { signal: controller.signal });
		return () => controller.abort();
	}, [recorder]);

	const record = async (): Promise<void> => {
		if (!recorder.isRecording) return await recorder.start();
		const file = await recorder.stop();
		try {
			file.download();
		} finally {
			file.revoke();
		}
	};

	const toggle = async (event: MouseEvent<HTMLButtonElement>): Promise<void> => {
		event.stopPropagation();
		setBusy(true);
		try {
			await record();
		} catch (reason) {
			console.error(Error.from(reason));
		} finally {
			const { isRecording } = recorder;
			setRecording(isRecording);
			if (!isRecording) setTime(TextExpert.formatDuration(Timespan.newZero));
			setBusy(false);
		}
	};

	return (
		<button id="clip-toggle" type="button" className="flex alt-center with-gap" title="Record a video clip. Press again to stop and download it" data-recording={recording ? String.empty : undefined} disabled={busy} onClick={toggle}>
			<span className="icon with-padding small-padding">Toggle recording</span>
			<b id="clip-time" hidden={!recording} translate="no">{time}</b>
		</button>
	);
}
//#endregion
