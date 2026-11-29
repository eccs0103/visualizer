"use strict";

import "adaptive-extender/core";

//#region Rejection
export class Rejection {
	#file: string;
	#message: string;

	constructor(file: string, message: string) {
		this.#file = file;
		this.#message = message;
	}

	get message(): string { return this.#message; }

	static summarize(rejections: readonly Rejection[]): string {
		if (rejections.length !== 1) return `Not added: ${rejections.length} files`;
		return `Not added: ${rejections[0].#file}`;
	}
}
//#endregion
