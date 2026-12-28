"use strict";

import "adaptive-extender/web";
import { type PortableStore } from "adaptive-extender/web";
import { type FileRow, PowerRow } from "../models/rows.js";
import { type Track } from "../models/playlist.js";
import { type PlaylistPlayer } from "./playlist-player.js";
import { type AudiosetManager } from "./audioset-manager.js";
import { PowerScanner } from "./power-scanner.js";

//#region Power sync
export class PowerSync {
	#files: PortableStore<typeof FileRow, "id">;
	#powers: PortableStore<typeof PowerRow, "id">;
	#scanner: PowerScanner = new PowerScanner();
	#scans: Map<string, Promise<PowerRow>> = new Map();
	#known: Set<string> = new Set();
	#isRecalled: boolean = false;
	#fresh: Set<string> = new Set();
	#isBusy: boolean = false;
	#id: string | null = null;

	constructor(files: PortableStore<typeof FileRow, "id">, powers: PortableStore<typeof PowerRow, "id">, player: PlaylistPlayer, manager: AudiosetManager) {
		this.#files = files;
		this.#powers = powers;
		player.addEventListener("track", event => void this.#load(event.detail, manager));
		player.addEventListener("change", event => void this.#drain(player));
	}

	async #scan(id: string): Promise<PowerRow> {
		const { file } = ReferenceError.suppress(await this.#files.select(id), `Missing audio data for track '${id}'`);
		const row = new PowerRow(id, PowerRow.edition, await this.#scanner.scan(file));
		const powers = this.#powers;
		await powers.upsert(row);
		if (!this.#known.has(id)) await powers.delete(id);
		return row;
	}

	async #obtain(id: string): Promise<PowerRow | null> {
		const scans = this.#scans;
		this.#known.add(id);
		try {
			const stored = await this.#powers.select(id);
			if (stored !== null && stored.isCurrent) return stored;
			const scan = scans.get(id) ?? this.#scan(id);
			scans.set(id, scan);
			return await scan;
		} catch (reason) {
			console.error(`Power scan of track '${id}' failed cause:\n${Error.from(reason)}`);
			return null;
		} finally {
			scans.delete(id);
		}
	}

	async #load(track: Track | null, manager: AudiosetManager): Promise<void> {
		manager.power = null;
		const id = this.#id = track === null ? null : track.id;
		if (id === null) return;
		const row = await this.#obtain(id);
		if (this.#id === id) manager.power = row;
	}

	async #recall(): Promise<void> {
		if (this.#isRecalled) return;
		this.#isRecalled = true;
		const known = this.#known;
		for (const { id } of await this.#powers.select()) known.add(id);
	}

	async #prune(player: PlaylistPlayer): Promise<void> {
		await this.#recall();
		const known = this.#known;
		const orphans = Array.from(known.difference(new Set(player.tracks.map(track => track.id))));
		if (orphans.length === 0) return;
		for (const id of orphans) known.delete(id);
		await this.#powers.delete(orphans);
	}

	async #drain(player: PlaylistPlayer): Promise<void> {
		const fresh = this.#fresh;
		for (const track of player.tracks) if (track.isPending) fresh.add(track.id);
		await this.#prune(player);
		if (this.#isBusy) return;
		this.#isBusy = true;
		try {
			while (true) {
				const track = player.tracks.find(track => !track.isPending && fresh.has(track.id));
				if (track === undefined) return;
				fresh.delete(track.id);
				await this.#obtain(track.id);
			}
		} finally {
			this.#isBusy = false;
		}
	}
}
//#endregion
