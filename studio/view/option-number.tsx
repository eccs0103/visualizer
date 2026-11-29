"use strict";

import "adaptive-extender/web";
import { type ReactElement, type ReactNode, type RefObject, useEffect, useRef } from "react";

//#region Option number
export interface NumberCommit {
	(value: number): number;
}

export interface OptionNumberProps {
	id: string;
	title: string;
	definition: string;
	min: number;
	max: number;
	step: number;
	value: number;
	onCommit: NumberCommit;
	children?: ReactNode;
}

export function OptionNumber({ id, title, definition, min, max, step, value, onCommit, children }: OptionNumberProps): ReactElement {
	const refInput: RefObject<HTMLInputElement | null> = useRef(null);
	const refCommitted: RefObject<number> = useRef(value);

	useEffect(() => {
		const input = refInput.current;
		if (input === null) return;
		input.value = String(value);
		refCommitted.current = value;
	}, [value]);

	useEffect(() => {
		const input = refInput.current;
		if (input === null) return;
		const controller = new AbortController();
		input.addEventListener("change", (event) => {
			if (!Number.isNaN(input.valueAsNumber)) refCommitted.current = onCommit(input.valueAsNumber);
			input.value = String(refCommitted.current);
		}, { signal: controller.signal });
		return () => controller.abort();
	}, [onCommit]);

	return (
		<section className="option">
			<h4 className="title">{title}</h4>
			<span className="definition description">{definition}</span>
			<input ref={refInput} id={id} type="number" min={min} max={max} step={step} defaultValue={value} className="value rounded depth with-padding" />
			{children}
		</section>
	);
}
//#endregion
