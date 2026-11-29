"use strict";

import "adaptive-extender/web";
import { type ReactElement, type ReactNode } from "react";
import { Blend } from "../models/blend.js";
import { type LayerSettings } from "../models/layer-settings.js";
import { OptionRange } from "./option-range.js";
import { OptionSelect } from "./option-select.js";

//#region Layer row
export interface LayerAdjust {
	(): void;
}

export interface LayerRowProps {
	settings: LayerSettings;
	pinned: boolean;
	onAdjust: LayerAdjust;
	children?: ReactNode;
}

export function LayerRow({ settings, pinned, onAdjust, children }: LayerRowProps): ReactElement {
	const opacity = (value: number): void => {
		settings.opacity = value;
		onAdjust();
	};

	const blend = (value: Blend): void => {
		settings.blend = value;
		onAdjust();
	};

	return (
		<li className="rounded depth flex alt-center" data-pinned={pinned ? String.empty : undefined}>
			{pinned ? (
				<span className="pin with-padding flex alt-center" aria-hidden={true}>
					<span className="icon with-padding" title="Pinned">Pinned</span>
				</span>
			) : (
				<span className="handle with-padding flex alt-center" tabIndex={0}>
					<span className="icon with-padding" title="Drag to reorder (or focus and press ↑/↓)">Drag to reorder (or focus and press ↑/↓)</span>
				</span>
			)}
			<section className="option layer with-padding large-padding">
				<h3 className="title" translate="no">{settings.name}</h3>
				<OptionRange title="Opacity" definition="How visible the layer is. 0 hides it completely, 1 shows it fully." min={0} max={1} step={0.1} value={settings.opacity} onInput={opacity} />
				<OptionSelect title="Blend mode" definition="How the layer's colours mix with the layers under it." reference={Blend} value={settings.blend} onChange={blend} />
				{children}
			</section>
		</li>
	);
}
//#endregion
