"use strict";

import "adaptive-extender/web";
import { Timespan } from "adaptive-extender/web";
import { type MouseEvent, type ReactElement } from "react";
import { type Track } from "../models/playlist.js";
import { TextExpert } from "../services/text-expert.js";

//#region Track row
export interface TrackAction {
	(): void;
}

export interface TrackRowProps {
	track: Track;
	active: boolean;
	onActivate: TrackAction;
	onRemove: TrackAction;
}

export function TrackRow({ track, active, onActivate, onRemove }: TrackRowProps): ReactElement {
	const activate = (event: MouseEvent<HTMLLIElement>): void => {
		event.stopPropagation();
		onActivate();
	};

	const remove = (event: MouseEvent<HTMLButtonElement>): void => {
		event.stopPropagation();
		onRemove();
	};

	return (
		<li className="rounded depth flex" data-active={active ? String.empty : undefined} aria-disabled={track.isPending} onClick={activate}>
			<span className="handle with-padding flex alt-center" tabIndex={0} onClick={(event) => event.stopPropagation()}>
				<span className="icon with-padding" title="Drag to reorder (or focus and press ↑/↓)">Drag to reorder (or focus and press ↑/↓)</span>
			</span>
			<span className="content flex alt-center with-gap">
				<span className="title fittable" translate="no">{track.signature}</span>
				<span className="lyrics-mark flex alt-center" hidden={!track.lyrics}>
					<span className="icon with-padding" title="Lyrics attached">Lyrics attached</span>
				</span>
				<b translate="no">{TextExpert.formatDuration(Timespan.fromComponents(0, 0, track.duration))}</b>
			</span>
			<button type="button" className="remove with-padding flex alt-center alert" onClick={remove}>
				<span className="icon with-padding" title="Remove track">Remove track</span>
			</button>
		</li>
	);
}
//#endregion
