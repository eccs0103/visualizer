"use strict";

import "adaptive-extender/web";
import { BufferedCell, type PortableStore } from "adaptive-extender/web";
import { Playlist, PlaybackMode, Track } from "../models/playlist.js";
import { type Reorder } from "../models/reorder.js";
import { Row, FileRow, TextRow } from "../models/rows.js";
import { Rejection } from "../models/rejection.js";

//#region Playlist player
export interface PlaylistPlayerEventMap {
	"change": Event;
	"track": CustomEvent<Track | null>;
}

export class PlaylistPlayer extends EventTarget {
	#audioPlayer: HTMLAudioElement;
	#store: PortableStore<typeof FileRow, "id">;
	#lyrics: PortableStore<typeof TextRow, "id">;
	#cell: BufferedCell<typeof Playlist>;
	#rejection: Rejection | null = null;

	constructor(audioPlayer: HTMLAudioElement, store: PortableStore<typeof FileRow, "id">, lyrics: PortableStore<typeof TextRow, "id">, cell: BufferedCell<typeof Playlist>) {
		super();
		this.#audioPlayer = audioPlayer;
		this.#store = store;
		this.#lyrics = lyrics;
		this.#cell = cell;
	}

	addEventListener<K extends keyof PlaylistPlayerEventMap>(type: K, listener: (this: PlaylistPlayer, event: PlaylistPlayerEventMap[K]) => any, options?: boolean | AddEventListenerOptions): void;
	addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
	addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
		return super.addEventListener(type, listener, options);
	}

	removeEventListener<K extends keyof PlaylistPlayerEventMap>(type: K, listener: (this: PlaylistPlayer, event: PlaylistPlayerEventMap[K]) => any, options?: boolean | EventListenerOptions): void;
	removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
	removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void {
		return super.removeEventListener(type, listener, options);
	}

	get #playlist(): Playlist { return this.#cell.content; }
	get tracks(): readonly Track[] { return this.#playlist.tracks; }
	get index(): number { return this.#playlist.index; }
	get mode(): PlaybackMode { return this.#playlist.mode; }
	get isEmpty(): boolean { return this.#playlist.isEmpty; }
	get current(): Track | null { return this.#playlist.current; }
	get rejection(): Rejection | null { return this.#rejection; }

	static #lyricsExtensions = new Set([".lrc", ".txt"]);

	static #isLyricsFile(file: File): boolean {
		const index = file.name.lastIndexOf(".");
		if (index < 0) return false;
		return PlaylistPlayer.#lyricsExtensions.has(file.name.slice(index).toLowerCase());
	}

	static async #probeDuration(file: File): Promise<number> {
		const probe = new Audio();
		const url = URL.createObjectURL(file);
		try {
			await Promise.withSignal((signal, resolve, reject) => {
				probe.addEventListener("loadedmetadata", event => resolve(), { signal });
				probe.addEventListener("error", event => reject(new Error(`'${file.name}' is not a song this browser can play`)), { signal });
				probe.src = url;
			});
			return probe.duration.insteadNaN(0);
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	async #load(track: Track | null): Promise<void> {
		const audioPlayer = this.#audioPlayer;
		if (!String.isEmpty(audioPlayer.src)) {
			URL.revokeObjectURL(audioPlayer.src);
		}

		if (track === null) {
			audioPlayer.removeAttribute("src");
			audioPlayer.srcObject = null;
			this.dispatchEvent(new CustomEvent("track", { detail: null }));
			return;
		}

		const row = ReferenceError.suppress(await this.#store.select(track.id), `Missing audio data for track '${track.signature}'`);
		const url = URL.createObjectURL(row.file);
		await Promise.withSignal((signal, resolve, reject) => {
			audioPlayer.addEventListener("canplay", event => resolve(), { signal });
			audioPlayer.addEventListener("error", event => reject(new Error(`Failed to load audio file '${track.signature}'`)), { signal });
			audioPlayer.src = url;
		});
		this.dispatchEvent(new CustomEvent("track", { detail: track }));
	}

	async #play(): Promise<void> {
		try {
			await this.#audioPlayer.play();
		} catch (reason) {
			const error = Error.from(reason);
			if (error.name !== "NotAllowedError") throw error;
		}
	}

	#emitChange(): void {
		this.dispatchEvent(new Event("change"));
	}

	async #persist(): Promise<void> {
		if (this.#playlist.hasPending) return;
		await this.#cell.save(500);
	}

	#notify(): void {
		this.#emitChange();
		void this.#persist();
	}

	async #commit(track: Track | null, resume: boolean): Promise<void> {
		this.#emitChange();
		await this.#load(track);
		if (resume && track !== null) await this.#play();
		else this.#audioPlayer.pause();
		void this.#persist();
	}

	async restore(): Promise<void> {
		const playlist = this.#playlist;
		const store = this.#store;
		const lyrics = this.#lyrics;

		const ids = new Set(playlist.tracks.map(track => track.id));
		await store.delete(Row.orphans(await store.select(), ids));
		await lyrics.delete(Row.orphans(await lyrics.select(), ids));

		void this.#persist();
		await this.#load(playlist.current);
		this.#emitChange();
	}

	async readLyrics(track: Track): Promise<string | null> {
		const row = await this.#lyrics.select(track.id);
		if (row === null) return null;
		const { text } = row;
		const hasLyrics = !String.isEmpty(text);
		if (track.lyrics !== hasLyrics) {
			track.lyrics = hasLyrics;
			this.#notify();
		}
		return text;
	}

	async setLyrics(track: Track, text: string, checked: number | null): Promise<void> {
		await this.#lyrics.upsert(new TextRow(track.id, text));
		track.lyrics = !String.isEmpty(text);
		track.checked = checked;
		this.#notify();
	}

	#appendPending(files: readonly File[]): Map<Track, File> {
		const playlist = this.#playlist;
		const imports = new Map<Track, File>();
		for (const file of files) {
			const track = Track.pending(file.name);
			playlist.append(track);
			imports.set(track, file);
		}
		return imports;
	}

	async #import(track: Track, file: File): Promise<Rejection | null> {
		try {
			const duration = await PlaylistPlayer.#probeDuration(file);
			await this.#store.insert(new FileRow(track.id, file));
			track.resolve(duration);
			return null;
		} catch (reason) {
			this.#playlist.remove(track.id);
			return new Rejection(file.name, Error.from(reason).message);
		} finally {
			this.#emitChange();
		}
	}

	async #drain(imports: ReadonlyMap<Track, File>): Promise<Rejection | null> {
		let failure: Rejection | null = null;
		for (const [track, file] of imports) {
			const reason = await this.#import(track, file);
			if (reason === null) continue;
			if (failure !== null) continue;
			failure = reason;
		}
		return failure;
	}

	async #attachLyrics(files: readonly File[]): Promise<Rejection | null> {
		let failure: Rejection | null = null;
		for (const file of files) {
			const signature = Track.probeSignature(file.name);
			const track = this.#playlist.tracks.find(track => track.signature === signature);
			if (track === undefined) {
				failure ??= new Rejection(file.name, `'${file.name}' has no song with the same name in the playlist`);
				continue;
			}
			await this.setLyrics(track, await file.text(), null);
		}
		return failure;
	}

	async #preselect(wasEmpty: boolean): Promise<void> {
		if (!wasEmpty) return;
		const playlist = this.#playlist;
		if (playlist.isEmpty) return;
		playlist.index = 0;
		this.#emitChange();
		await this.#load(playlist.current);
	}

	async add(source: Iterable<File>): Promise<void> {
		const files = Array.from(source);
		const wasEmpty = this.#playlist.isEmpty;

		const imports = this.#appendPending(files.filter(file => !PlaylistPlayer.#isLyricsFile(file)));
		this.#emitChange();

		const failure = await this.#drain(imports);
		const orphan = await this.#attachLyrics(files.filter(file => PlaylistPlayer.#isLyricsFile(file)));
		this.#rejection = failure ?? orphan;
		await this.#preselect(wasEmpty);

		this.#emitChange();
		void this.#persist();
	}

	dismiss(): void {
		if (this.#rejection === null) return;
		this.#rejection = null;
		this.#emitChange();
	}

	async remove(id: string): Promise<void> {
		const playlist = this.#playlist;
		const { current } = playlist;
		let wasCurrent = false;
		if (current !== null) wasCurrent = current.matches(id);
		if (!playlist.remove(id)) return;
		this.#emitChange();

		await this.#store.delete(id);
		await this.#lyrics.delete(id);
		if (wasCurrent) await this.#load(playlist.current);
		void this.#persist();
	}

	move(reorder: Reorder): void {
		if (!this.#playlist.move(reorder)) return;
		this.#notify();
	}

	async activate(index: number): Promise<void> {
		const track = this.#playlist.select(index);
		if (track === null) return;
		await this.#commit(track, true);
	}

	async advance(): Promise<Track | null> {
		const playlist = this.#playlist;
		const track = playlist.advance();
		await this.#commit(track ?? playlist.current, track !== null);
		return track;
	}

	async skip(): Promise<void> {
		const wasPlaying = !this.#audioPlayer.paused;
		const track = this.#playlist.skip();
		if (track === null) return;
		await this.#commit(track, wasPlaying);
	}

	async retreat(): Promise<void> {
		const wasPlaying = !this.#audioPlayer.paused;
		const track = this.#playlist.retreat();
		if (track === null) return;
		await this.#commit(track, wasPlaying);
	}

	nextMode(): PlaybackMode {
		const mode = this.#playlist.nextMode();
		this.#notify();
		return mode;
	}
}
//#endregion
