"use strict";

import "adaptive-extender/web";
import { type ReactElement, type ReactNode } from "react";

//#region Option toggle
export interface ToggleChange {
	(checked: boolean): void;
}

export interface OptionToggleProps {
	id: string;
	title: string;
	definition: ReactNode;
	checked: boolean;
	onToggle: ToggleChange;
	children?: ReactNode;
}

export function OptionToggle({ id, title, definition, checked, onToggle, children }: OptionToggleProps): ReactElement {
	return (
		<section className="option">
			<h4 className="title">{title}</h4>
			<span className="definition description">{definition}</span>
			<input id={id} type="checkbox" hidden checked={checked} onChange={(event) => onToggle(event.currentTarget.checked)} />
			<label htmlFor={id} role="checkbox" className="value depth toggle">
				<span className="layer knob"></span>
			</label>
			{children}
		</section>
	);
}
//#endregion
