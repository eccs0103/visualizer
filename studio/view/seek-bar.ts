"use strict";

import "adaptive-extender/web";
import { Timespan } from "adaptive-extender/web";
import { TextExpert } from "../services/text-expert.js";

//#region Seek bar
export interface SeekBarEventMap {
	"position": CustomEvent<string>;
}

export class SeekBar extends EventTarget {
	#audioPlayer: HTMLAudioElement;
	#inputPlaybackTrack: HTMLInputElement;
	#abort: AbortController = new AbortController();
	#scrubbing: boolean = false;

	constructor(audioPlayer: HTMLAudioElement, inputPlaybackTrack: HTMLInputElement) {
		super();
		this.#audioPlayer = audioPlayer;
		this.#inputPlaybackTrack = inputPlaybackTrack;
		const { signal } = this.#abort;

		audioPlayer.addEventListener("timeupdate", (event) => {
			if (this.#scrubbing || document.activeElement === inputPlaybackTrack) return;
			const { currentTime, duration } = audioPlayer;
			this.#showPosition((currentTime / duration).insteadNaN(0), currentTime);
		}, { signal });

		inputPlaybackTrack.addEventListener("click", event => event.stopPropagation(), { signal });
		inputPlaybackTrack.addEventListener("pointerdown", (event) => {
			event.stopPropagation();
			this.#scrubbing = true;
			inputPlaybackTrack.setPointerCapture(event.pointerId);
			this.#scrubTo(event.clientX);
		}, { signal });
		inputPlaybackTrack.addEventListener("pointermove", (event) => {
			if (!this.#scrubbing) return;
			this.#scrubTo(event.clientX);
		}, { signal });
		inputPlaybackTrack.addEventListener("pointerup", (event) => {
			this.#scrubTo(event.clientX);
			this.#commitSeek();
			this.#scrubbing = false;
			inputPlaybackTrack.blur();
		}, { signal });
		inputPlaybackTrack.addEventListener("pointercancel", (event) => {
			this.#scrubbing = false;
			inputPlaybackTrack.blur();
		}, { signal });

		inputPlaybackTrack.addEventListener("input", (event) => {
			if (this.#scrubbing) return;
			if (audioPlayer.readyState !== HTMLMediaElement.HAVE_ENOUGH_DATA) return;
			this.#updateSeekTrack();
		}, { signal });
		inputPlaybackTrack.addEventListener("change", (event) => {
			if (this.#scrubbing) return;
			this.#commitSeek();
		}, { signal });
	}

	addEventListener<K extends keyof SeekBarEventMap>(type: K, listener: (this: SeekBar, event: SeekBarEventMap[K]) => any, options?: boolean | AddEventListenerOptions): void;
	addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
	addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
		return super.addEventListener(type, listener, options);
	}

	removeEventListener<K extends keyof SeekBarEventMap>(type: K, listener: (this: SeekBar, event: SeekBarEventMap[K]) => any, options?: boolean | EventListenerOptions): void;
	removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
	removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void {
		return super.removeEventListener(type, listener, options);
	}

	get playtime(): string {
		return this.#toPlaytimeInfo(this.#audioPlayer.currentTime);
	}

	#toPlaytimeInfo(seconds: number): string {
		const { duration } = this.#audioPlayer;
		const current = TextExpert.formatDuration(Timespan.fromComponents(0, 0, seconds));
		if (Number.isNaN(duration)) return current;
		return `${current} • ${TextExpert.formatDuration(Timespan.fromComponents(0, 0, duration))}`;
	}

	#seekFactor(): number {
		const { value, min, max } = this.#inputPlaybackTrack;
		return Number(value).lerp(Number(min), Number(max));
	}

	#seekFactorFromPoint(x: number): number {
		const { left, right } = this.#inputPlaybackTrack.getBoundingClientRect();
		return x.lerp(left, right).clamp(0, 1);
	}

	#showPosition(factor: number, seconds: number): void {
		const inputPlaybackTrack = this.#inputPlaybackTrack;
		inputPlaybackTrack.value = `${factor * 100}`;
		inputPlaybackTrack.style.setProperty("--track-value", `${factor * 100}%`);
		this.dispatchEvent(new CustomEvent("position", { detail: this.#toPlaytimeInfo(seconds) }));
	}

	#updateSeekTrack(): void {
		const factor = this.#seekFactor();
		this.#showPosition(factor, (this.#audioPlayer.duration * factor).insteadNaN(0));
	}

	#scrubTo(x: number): void {
		if (this.#audioPlayer.readyState !== HTMLMediaElement.HAVE_ENOUGH_DATA) return;
		this.#inputPlaybackTrack.value = `${this.#seekFactorFromPoint(x) * 100}`;
		this.#updateSeekTrack();
	}

	#commitSeek(): void {
		const audioPlayer = this.#audioPlayer;
		if (audioPlayer.readyState !== HTMLMediaElement.HAVE_ENOUGH_DATA) return;
		this.#updateSeekTrack();
		audioPlayer.currentTime = (audioPlayer.duration * this.#seekFactor()).insteadNaN(0);
	}

	reset(): void {
		this.#showPosition(0, 0);
	}

	dispose(): void {
		this.#abort.abort();
	}
}
//#endregion
