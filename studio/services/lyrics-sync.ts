"use strict";

import "adaptive-extender/web";
import { type LyricsFinder } from "./lyrics-finder.js";
import { type Visualizer } from "./visualizer.js";
import { type Lyrics } from "../models/lyrics.js";
import { type Track } from "../models/playlist.js";

//#region Lyrics sync
export class LyricsSync {
	#finder: LyricsFinder;
	#audioPlayer: HTMLAudioElement;
	#visualizer: Visualizer;
	#enabled: boolean = true;
	#lyrics: Lyrics | null = null;
	#index: number = -1;

	constructor(finder: LyricsFinder, audioPlayer: HTMLAudioElement, visualizer: Visualizer) {
		this.#finder = finder;
		this.#audioPlayer = audioPlayer;
		this.#visualizer = visualizer;

		finder.addEventListener("lyrics", (event) => {
			this.#lyrics = event.detail;
			this.#render();
		});
		visualizer.addEventListener("update", event => this.#follow());
		audioPlayer.addEventListener("seeked", event => this.#sync());
	}

	set enabled(value: boolean) {
		this.#enabled = value;
		this.#render();
	}

	#render(): void {
		const visualizer = this.#visualizer;
		const lyrics = this.#lyrics;
		if (!this.#enabled || lyrics === null) return visualizer.updateLyrics(null, null, null, null, null);
		const index = this.#index;
		visualizer.updateLyrics(lyrics.line(index - 1), lyrics.line(index), lyrics.line(index + 1), lyrics.time(index), lyrics.end(index));
	}

	#sync(): void {
		const lyrics = this.#lyrics;
		if (lyrics === null) return;
		const index = lyrics.at(this.#audioPlayer.currentTime);
		if (index === this.#index) return;
		this.#index = index;
		this.#render();
	}

	#follow(): void {
		if (this.#audioPlayer.paused) return;
		this.#sync();
	}

	async load(track: Track | null): Promise<void> {
		this.#lyrics = null;
		this.#index = -1;
		this.#render();
		await this.#finder.load(track);
	}
}
//#endregion
