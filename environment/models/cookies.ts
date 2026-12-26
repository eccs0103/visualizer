"use strict";

import "adaptive-extender/core";

//#region Cookies
export class Cookies {
	static read(header: string, name: string): string | null {
		const prefix = `${name}=`;
		const entry = header.split(";").map(pair => pair.trim()).find(pair => pair.startsWith(prefix));
		if (entry === undefined) return null;
		return Cookies.#decode(entry.slice(prefix.length));
	}

	static #decode(text: string): string | null {
		try {
			return decodeURIComponent(text);
		} catch {
			return null;
		}
	}
}
//#endregion
