"use strict";

import "adaptive-extender/web";
import { type ReactElement, type ReactNode } from "react";

//#region Option select
export interface SelectChange<T> {
	(value: T): void;
}

export interface OptionSelectProps<T extends string> {
	title: string;
	definition: string;
	reference: Readonly<Record<string, T>>;
	value: T;
	hidden?: boolean;
	onChange: SelectChange<T>;
	children?: ReactNode;
}

export function OptionSelect<T extends string>({ title, definition, reference, value, hidden, onChange, children }: OptionSelectProps<T>): ReactElement {
	const values = Object.values(reference);
	const choose = (chosen: string): void => onChange(ReferenceError.suppress(values.find(candidate => candidate === chosen), `Unknown option '${chosen}'`));

	return (
		<section className="option" hidden={hidden}>
			<h4 className="title">{title}</h4>
			<span className="definition description">{definition}</span>
			<select title={title} value={value} className="value depth rounded with-padding" onChange={(event) => choose(event.currentTarget.value)}>
				{Object.entries(reference).map(([name, item]) => <option key={item} value={item}>{name.toTitleCase()}</option>)}
			</select>
			{children}
		</section>
	);
}
//#endregion
