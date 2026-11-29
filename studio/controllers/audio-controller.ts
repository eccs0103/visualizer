"use strict";

import "adaptive-extender/web";
import { Controller } from "adaptive-extender/web";
import { PlaylistPlayer } from "../services/playlist-player.js";
import { WakeGuard } from "../services/wake-guard.js";
import { Keyboard } from "../view/keyboard.js";

//#region Audio controller
export class AudioController extends Controller<[WakeGuard, PlaylistPlayer, HTMLAudioElement]> {
	#markPlaying(audioPlayer: HTMLAudioElement, value: boolean): void {
		if (!audioPlayer.hasAttribute("data-ready")) return;
		audioPlayer.toggleAttribute("data-playing", value);
	}

	async #playToggle(audioPlayer: HTMLAudioElement): Promise<void> {
		if (audioPlayer.paused) await audioPlayer.play();
		else audioPlayer.pause();
	}

	#seekBy(audioPlayer: HTMLAudioElement, delta: number): void {
		if (audioPlayer.readyState !== HTMLMediaElement.HAVE_ENOUGH_DATA) return;
		const { duration, currentTime } = audioPlayer;
		if (Number.isNaN(duration)) return;
		audioPlayer.currentTime = (currentTime + delta).clamp(0, duration);
	}

	async run(guard: WakeGuard, player: PlaylistPlayer, audioPlayer: HTMLAudioElement): Promise<void> {
		audioPlayer.addEventListener("canplay", event => audioPlayer.toggleAttribute("data-ready", true));
		audioPlayer.addEventListener("emptied", event => audioPlayer.toggleAttribute("data-ready", false));
		audioPlayer.addEventListener("play", event => this.#markPlaying(audioPlayer, true));
		audioPlayer.addEventListener("pause", event => this.#markPlaying(audioPlayer, false));

		audioPlayer.addEventListener("canplay", event => guard.activate("playback"));
		audioPlayer.addEventListener("emptied", event => guard.deactivate("playback"));

		audioPlayer.addEventListener("ended", async (event) => {
			const track = await player.advance();
			if (track === null) this.#markPlaying(audioPlayer, false);
		});

		window.addEventListener("keydown", async (event) => {
			if (event.code !== "Space") return;
			if (event.repeat) return;
			if (Keyboard.typing) return;
			event.preventDefault();
			await this.#playToggle(audioPlayer);
		});

		window.addEventListener("keydown", async (event) => {
			const step = Keyboard.horizontal(event.code);
			if (step === 0) return;
			if (Keyboard.typing) return;
			if (document.querySelector("dialog[open]") !== null) return;
			event.preventDefault();
			if (!event.shiftKey) return this.#seekBy(audioPlayer, step * 5);
			if (event.repeat) return;
			if (step > 0) await player.skip();
			else await player.retreat();
		});
	}
}
//#endregion
