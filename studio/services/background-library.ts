"use strict";

import "adaptive-extender/web";
import { type Store, type PortableStore } from "adaptive-extender/web";
import { type Settings, type VisualizationSettings } from "../models/settings.js";
import { FileRow } from "../models/rows.js";
import { type Visualizer } from "./visualizer.js";
import { LegacyBackgrounds, LegacyBareFiles } from "./legacy-stores.js";

//#region Background library
export class BackgroundLibrary {
	static #maxSize: number = 50 * 1024 * 1024;
	#visualizer: Visualizer;
	#store: PortableStore<typeof FileRow, "id"> = indexedDB.openPortableStore("Visualizer", "Backgrounds", FileRow, "id");

	constructor(visualizer: Visualizer) {
		this.#visualizer = visualizer;
	}

	async restore(settings: Settings): Promise<boolean> {
		const store = this.#store;
		const raw: Store<string> = indexedDB.openStore("Visualizer", "Backgrounds");
		await LegacyBareFiles.migrate(raw, store);
		await LegacyBackgrounds.migrate(store);
		let isReset = false;
		for (const [name, configuration] of settings.attachments) {
			const { background } = configuration;
			if (!background.hasImage) continue;
			const row = await store.select(name);
			if (row !== null) {
				this.#visualizer.setBackground(name, row.file);
				continue;
			}
			console.error(`The stored background image of '${name}' is missing, the background image was reset`);
			background.image = null;
			isReset = true;
		}
		return isReset;
	}

	async #validate(file: File): Promise<string | null> {
		if (!file.type.startsWith("image/")) return "Choose an image file";
		if (file.size > BackgroundLibrary.#maxSize) return "The image is larger than 50 MB";
		try {
			const probe = await createImageBitmap(file);
			probe.close();
		} catch {
			return "This image format is not supported";
		}
		return null;
	}

	async upload(visualization: string, configuration: VisualizationSettings, file: File): Promise<string | null> {
		const problem = await this.#validate(file);
		if (problem !== null) return problem;
		try {
			await this.#store.upsert(new FileRow(visualization, file));
		} catch (reason) {
			console.error(`Failed to store the background image:\n${Error.from(reason)}`);
			return "The image could not be stored, the browser storage may be full";
		}
		configuration.background.image = file.name;
		this.#visualizer.setBackground(visualization, file);
		return null;
	}

	async remove(visualization: string, configuration: VisualizationSettings): Promise<void> {
		await this.#store.delete(visualization);
		configuration.background.image = null;
		this.#visualizer.setBackground(visualization, null);
	}
}
//#endregion
