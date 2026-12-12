"use strict";

import "adaptive-extender/web";
import { type ReactElement } from "react";

//#region Option range
export interface OptionRangeProps {
	id?: string;
	title: string;
	definition: string;
	min: number;
	max: number;
	step: number;
	value: number;
	disabled?: boolean;
	onInput(value: number): void;
}

export function OptionRange({ id, title, definition, min, max, step, value, disabled, onInput }: OptionRangeProps): ReactElement {
	return (
		<section className="option">
			<h4 className="title">{title}</h4>
			<span className="definition description">{definition}</span>
			<input id={id} type="range" min={min} max={max} step={step} value={value} title={title} disabled={disabled} className="value depth rounded" onChange={(event) => onInput(Number(event.currentTarget.value))} />
		</section>
	);
}
//#endregion
