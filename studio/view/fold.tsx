"use strict";

import "adaptive-extender/web";
import { type BufferedCell } from "adaptive-extender/web";
import { type ReactElement, type ReactNode } from "react";
import { type Settings } from "../models/settings.js";

//#region Fold
export interface FoldProps {
	id: string;
	title: string;
	cell: BufferedCell<typeof Settings>;
	children: ReactNode;
}

export function Fold({ id, title, cell, children }: FoldProps): ReactElement {
	const settings = cell.content;

	const toggle = async (open: boolean): Promise<void> => {
		settings.fold(id, !open);
		await cell.save(500);
	};

	return (
		<details id={id} className="flex column with-gap" open={!settings.folds(id)} onToggle={(event) => toggle(event.currentTarget.open)}>
			<summary className="flex alt-center with-gap"><h2>{title}</h2><span className="icon in-line"></span></summary>
			{children}
		</details>
	);
}
//#endregion
