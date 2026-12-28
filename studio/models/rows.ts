"use strict";

import "adaptive-extender/worker";
import { Any, Field, Model } from "adaptive-extender/worker";

const { min, max, round, trunc } = Math;

//#region Row
export interface RowScheme {
	id: string;
}

export abstract class Row extends Model {
	@Field(String, { name: "id" })
	id: string;

	constructor();
	constructor(id: string);
	constructor(id?: string) {
		super();
		if (new.target === Row) throw new TypeError("Unable to create an instance of an abstract class");
		if (id === undefined) return;
		this.id = id;
	}

	static orphans(rows: Iterable<Row>, ids: ReadonlySet<string>): string[] {
		const orphans: string[] = [];
		for (const { id } of rows) {
			if (ids.has(id)) continue;
			orphans.push(id);
		}
		return orphans;
	}
}
//#endregion
//#region File row
export interface FileRowScheme extends RowScheme {
	file: Blob;
}

export class FileRow extends Row {
	@Field(Any.ByReference(Blob), { name: "file" })
	file: Blob;

	constructor();
	constructor(id: string, file: Blob);
	constructor(id?: string, file?: Blob) {
		if (id === undefined || file === undefined) {
			super();
			return;
		}

		super(id);
		this.file = file;
	}
}
//#endregion
//#region Text row
export interface TextRowScheme extends RowScheme {
	text: string;
}

export class TextRow extends Row {
	@Field(String, { name: "text" })
	text: string;

	constructor();
	constructor(id: string, text: string);
	constructor(id?: string, text?: string) {
		if (id === undefined || text === undefined) {
			super();
			return;
		}

		super(id);
		this.text = text;
	}
}
//#endregion
//#region Power row
export interface PowerRowScheme extends RowScheme {
	edition: number;
	levels: Float32Array<ArrayBuffer>;
}

export class PowerRow extends Row {
	static #edition: number = 1;
	static #step: number = 0.05;
	static #grades: number = 100;

	@Field(Number, { name: "edition" })
	edition: number;

	@Field(Any.ByReference(Float32Array<ArrayBuffer>), { name: "levels" })
	levels: Float32Array<ArrayBuffer>;

	#peak: number | null = null;

	constructor();
	constructor(id: string, edition: number, levels: Float32Array<ArrayBuffer>);
	constructor(id?: string, edition?: number, levels?: Float32Array<ArrayBuffer>) {
		if (id === undefined || edition === undefined || levels === undefined) {
			super();
			return;
		}

		super(id);
		this.edition = edition;
		this.levels = levels;
	}

	static get edition(): number { return PowerRow.#edition; }
	static get step(): number { return PowerRow.#step; }

	get isCurrent(): boolean { return this.edition === PowerRow.#edition; }

	// Jenks natural breaks with three groups: the borders that leave the least spread inside calm, loud and strongest
	#split(): number {
		const grades = PowerRow.#grades;
		const counts = new Float64Array(grades + 1);
		const sums = new Float64Array(grades + 1);
		for (const level of this.levels) {
			const grade = min(grades, trunc(level * grades) + 1);
			counts[grade]++;
			sums[grade] += level;
		}
		for (let grade = 1; grade <= grades; grade++) {
			counts[grade] += counts[grade - 1];
			sums[grade] += sums[grade - 1];
		}
		let best = 0;
		let border = grades;
		for (let low = 1; low < grades - 1; low++) {
			for (let high = low + 1; high < grades; high++) {
				const calm = counts[low];
				const loud = counts[high] - calm;
				const strong = counts[grades] - counts[high];
				if (calm === 0 || loud === 0 || strong === 0) continue;
				const fit = sums[low] ** 2 / calm + (sums[high] - sums[low]) ** 2 / loud + (sums[grades] - sums[high]) ** 2 / strong;
				if (fit <= best) continue;
				best = fit;
				border = high;
			}
		}
		return border / grades;
	}

	get peak(): number { return this.#peak ??= this.#split(); }

	at(time: number): number | null {
		const { levels } = this;
		if (levels.length === 0) return null;
		return levels[min(levels.length - 1, max(0, round(time / PowerRow.#step)))];
	}
}
//#endregion
