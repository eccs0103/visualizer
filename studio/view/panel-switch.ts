"use strict";

import "adaptive-extender/web";
import { type BufferedCell } from "adaptive-extender/web";
import { Panel, type Settings } from "../models/settings.js";

//#region Panel switch
export class PanelSwitch {
	#cell: BufferedCell<typeof Settings>;
	#dialogs: Map<Panel, HTMLDialogElement>;
	#panel: Panel = Panel.none;
	#abort: AbortController = new AbortController();

	constructor(cell: BufferedCell<typeof Settings>, dialogPlaylist: HTMLDialogElement, dialogConfigurator: HTMLDialogElement) {
		this.#cell = cell;
		const dialogs = this.#dialogs = new Map([
			[Panel.playlist, dialogPlaylist],
			[Panel.configurator, dialogConfigurator],
		]);
		const { signal } = this.#abort;

		for (const [panel, dialog] of dialogs) {
			dialog.addEventListener("close", async (event) => {
				if (this.#panel !== panel) return;
				this.#panel = Panel.none;
				const settings = cell.content;
				settings.panel = Panel.none;
				await cell.save(500);
			}, { signal });
			dialog.addEventListener("click", async (event) => {
				if (!this.#isOutside(dialog, event)) return;
				await this.activate(Panel.none);
			}, { signal });
		}
	}

	async #setActivity(dialog: HTMLDialogElement, value: boolean): Promise<void> {
		if (dialog.open === value) return;
		const duration = 50;
		const fill: FillMode = "both";
		if (value) {
			dialog.showModal();
			await dialog.animate([{ opacity: "0", easing: "ease-in" }, { opacity: "1" }], { duration, fill }).finished;
			return;
		}
		await dialog.animate([{ opacity: "1", easing: "ease-out" }, { opacity: "0" }], { duration, fill }).finished;
		dialog.close();
	}

	#isOutside(dialog: HTMLDialogElement, event: MouseEvent): boolean {
		if (event.target !== dialog) return false;
		const { left, right, top, bottom } = dialog.getBoundingClientRect();
		return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
	}

	async activate(next: Panel): Promise<void> {
		const current = this.#panel;
		if (current === next) return;
		this.#panel = next;

		const dialogs = this.#dialogs;
		const cell = this.#cell;

		const outgoing = dialogs.get(current);
		if (outgoing !== undefined) await this.#setActivity(outgoing, false);

		const incoming = dialogs.get(next);
		if (incoming !== undefined) await this.#setActivity(incoming, true);

		const settings = cell.content;
		settings.panel = next;
		await cell.save(500);
	}

	async toggle(panel: Panel): Promise<void> {
		await this.activate(this.#panel === panel ? Panel.none : panel);
	}

	dispose(): void {
		this.#abort.abort();
	}
}
//#endregion
