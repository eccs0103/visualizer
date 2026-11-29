"use strict";

import "adaptive-extender/web";
import { Controller } from "adaptive-extender/web";
import { Visualizer } from "../services/visualizer.js";
import { type ClipRecorder } from "../services/clip-recorder.js";
import { WakeGuard } from "../services/wake-guard.js";

//#region Clip controller
export class ClipController extends Controller<[WakeGuard, Visualizer, ClipRecorder]> {
	async run(guard: WakeGuard, visualizer: Visualizer, recorder: ClipRecorder): Promise<void> {
		recorder.addEventListener("start", event => guard.activate("recording"));
		recorder.addEventListener("stop", event => guard.deactivate("recording"));
		visualizer.addEventListener("update", event => recorder.tick());
	}
}
//#endregion
