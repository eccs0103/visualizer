"use strict";

import "adaptive-extender/web";
import { type MouseEvent, type ReactElement, type RefObject, useEffect, useReducer, useRef } from "react";
import { PlaybackMode } from "../models/playlist.js";
import { type PlaylistPlayer } from "../services/playlist-player.js";
import { type FileDrop } from "../services/file-drop.js";
import { RowDrag } from "./row-drag.js";
import { TrackRow } from "./track-row.js";
import { useKeptFocus } from "./use-kept-focus.js";

//#region Playlist dialog
export interface PlaylistClose {
	(): void;
}

export interface PlaylistDialogProps {
	ref: RefObject<HTMLDialogElement | null>;
	player: PlaylistPlayer;
	drop: FileDrop;
	onClose: PlaylistClose;
}

export function PlaylistDialog({ ref, player, drop, onClose }: PlaylistDialogProps): ReactElement {
	const [, refresh] = useReducer((version: number) => version + 1, 0);
	const refLoader: RefObject<HTMLInputElement | null> = useRef(null);
	const refTracks: RefObject<HTMLOListElement | null> = useRef(null);
	const keep = useKeptFocus();
	const { tracks, index, mode, rejections } = player;

	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		player.addEventListener("change", event => refresh(), { signal });
		drop.addEventListener("files", event => player.add(event.detail), { signal });
		refresh();
		return () => controller.abort();
	}, [player, drop]);

	useEffect(() => {
		const olPlaylistTracks = refTracks.current;
		if (olPlaylistTracks === null) return;
		const drag = new RowDrag(olPlaylistTracks, ":scope > li");
		drag.addEventListener("reorder", event => player.move(event.detail));
		return () => drag.dispose();
	}, [player]);

	const label = (value: PlaybackMode): string => {
		switch (value) {
		case PlaybackMode.once: return "Play once";
		case PlaybackMode.one: return "Repeat track";
		case PlaybackMode.loop: return "Loop playlist";
		case PlaybackMode.shuffle: return "Shuffle";
		default: throw new Error(`Invalid '${value}' playback mode`);
		}
	};

	const close = (event: MouseEvent<HTMLButtonElement>): void => {
		event.stopPropagation();
		onClose();
	};

	const cycle = (event: MouseEvent<HTMLButtonElement>): void => {
		event.stopPropagation();
		player.nextMode();
	};

	const browse = (event: MouseEvent<HTMLButtonElement>): void => {
		event.stopPropagation();
		refLoader.current?.click();
	};

	const load = async (input: HTMLInputElement): Promise<void> => {
		const files = ReferenceError.suppress(input.files, "Unable to read files list");
		try {
			if (files.length < 1) return;
			await player.add(files);
		} finally {
			input.value = String.empty;
		}
	};

	return (
		<dialog ref={ref} id="playlist" className="layer rounded flex column with-gap" closedby="any" onClose={(event) => player.dismiss()}>
			<input ref={refLoader} id="audio-loader" type="file" accept="audio/*,.lrc,.txt" multiple hidden onInput={(event) => load(event.currentTarget)} />
			<div className="layer with-padding large-padding flex alt-center with-gap">
				<button id="close-playlist" type="button" className="flex alt-center with-gap" title="Close (Esc)" onClick={close}>
					<span className="icon with-padding small-padding">Close playlist</span>
				</button>
				<button id="playlist-mode" type="button" className="flex alt-center with-gap" data-mode={mode} title="Press to change the playback mode" onClick={cycle}>
					<span id="playlist-mode-label">{label(mode)}</span>
					<span className="icon with-padding small-padding">Playback mode</span>
				</button>
			</div>
			<ol ref={refTracks} id="playlist-tracks" className="flex column with-gap with-inline-padding large-padding" onKeyDown={keep}>
				{tracks.map((track, position) => <TrackRow key={track.id} track={track} active={position === index} onActivate={() => player.activate(position)} onRemove={() => player.remove(track.id)} />)}
			</ol>
			<span id="playlist-empty" className="description with-inline-padding large-padding" hidden={tracks.length > 0}>No songs yet. Add some to get started.</span>
			<div id="playlist-failure" className="alert with-inline-padding large-padding flex column" hidden={rejections.length < 1}>
				{rejections.map((rejection, position) => <span key={position}>{rejection.message}</span>)}
			</div>
			<span id="playlist-hint" className="description with-inline-padding large-padding">Drop songs anywhere on the page to add them. To add lyrics to a song, add a .lrc file with the same name. Drag a song by its handle to change the order.</span>
			<div className="layer flex column">
				<button id="playlist-add" type="button" className="with-padding large-padding flex center with-gap" onClick={browse}>
					<span className="icon with-padding small-padding">Add songs or lyrics</span>
					<span>Add songs or lyrics</span>
				</button>
			</div>
		</dialog>
	);
}
//#endregion
