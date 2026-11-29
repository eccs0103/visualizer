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

	get summary(): string { return `Not added: ${this.#file}`; }
	get message(): string { return this.#message; }
}
//#endregion
