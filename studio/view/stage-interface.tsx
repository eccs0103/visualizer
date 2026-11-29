"use strict";

import "adaptive-extender/web";
import { type MouseEvent, type ReactElement, type RefObject, useEffect, useRef, useState } from "react";
import { Panel } from "../models/settings.js";
import { type Track } from "../models/playlist.js";
import { Rejection } from "../models/rejection.js";
import { type PlaylistPlayer } from "../services/playlist-player.js";
import { type ClipRecorder } from "../services/clip-recorder.js";
import { type Visualizer } from "../services/visualizer.js";
import { type Smoothness } from "../services/smoothness.js";
import { SeekBar } from "./seek-bar.js";
import { NoticeButton } from "./notice-button.js";
import { ClipToggle } from "./clip-toggle.js";

//#region Stage interface
export interface PanelOpen {
	(panel: Panel): void;
}

export interface StageInterfaceProps {
	audioPlayer: HTMLAudioElement;
	player: PlaylistPlayer;
	recorder: ClipRecorder;
	visualizer: Visualizer;
	smoothness: Smoothness;
	onOpen: PanelOpen;
}

export function StageInterface({ audioPlayer, player, recorder, visualizer, smoothness, onOpen }: StageInterfaceProps): ReactElement {
	const refTrack: RefObject<HTMLInputElement | null> = useRef(null);
	const [track, setTrack] = useState<Track | null>(() => player.current);
	const [empty, setEmpty] = useState<boolean>(() => player.isEmpty);
	const [rejections, setRejections] = useState<readonly Rejection[]>(() => player.rejections);
	const [playtime, setPlaytime] = useState<string>(String.empty);

	useEffect(() => {
		const inputPlaybackTrack = refTrack.current;
		if (inputPlaybackTrack === null) return;
		const controller = new AbortController();
		const { signal } = controller;
		const bar = new SeekBar(audioPlayer, inputPlaybackTrack);
		bar.addEventListener("position", event => setPlaytime(event.detail));
		player.addEventListener("track", (event) => {
			setTrack(event.detail);
			bar.reset();
		}, { signal });
		player.addEventListener("change", (event) => {
			setEmpty(player.isEmpty);
			setRejections(player.rejections);
		}, { signal });
		setTrack(player.current);
		setEmpty(player.isEmpty);
		setRejections(player.rejections);
		setPlaytime(bar.playtime);
		return () => {
			controller.abort();
			bar.dispose();
		};
	}, [audioPlayer, player]);

	const toggle = async (event: MouseEvent<HTMLDivElement>): Promise<void> => {
		if (audioPlayer.readyState !== HTMLMediaElement.HAVE_ENOUGH_DATA) return;
		event.stopPropagation();
		if (audioPlayer.paused) await audioPlayer.play();
		else audioPlayer.pause();
	};

	const open = (event: MouseEvent<HTMLButtonElement>, panel: Panel): void => {
		event.stopPropagation();
		onOpen(panel);
	};

	const retreat = async (event: MouseEvent<HTMLButtonElement>): Promise<void> => {
		event.stopPropagation();
		await player.retreat();
	};

	const skip = async (event: MouseEvent<HTMLButtonElement>): Promise<void> => {
		event.stopPropagation();
		await player.skip();
	};

	return (
		<div id="interface" onClick={toggle}>
			<div id="audio-control" className="with-padding large-padding flex with-gap">
				<button id="open-playlist" type="button" className="flex alt-center with-gap" title="Playlist (Shift+Tab)" onClick={(event) => open(event, Panel.playlist)}>
					<span className="icon with-padding small-padding">Open playlist</span>
				</button>
				<button id="playlist-notice" type="button" className="flex alt-center with-gap warn" hidden={rejections.length < 1} title={rejections.map(({ message }) => message).join("\n\n")} onClick={(event) => open(event, Panel.playlist)}>
					<span className="icon with-padding small-padding">Warning</span>
					<b id="playlist-notice-text">{Rejection.summarize(rejections)}</b>
				</button>
			</div>
			<div id="audio-auxiliary" className="with-padding large-padding flex reversed with-gap">
				<button id="open-configurator" type="button" className="flex alt-center with-gap" title="Settings (Tab)" onClick={(event) => open(event, Panel.configurator)}>
					<span className="icon with-padding small-padding">Open configurator</span>
				</button>
				<NoticeButton visualizer={visualizer} smoothness={smoothness} recorder={recorder} onOpen={() => onOpen(Panel.configurator)} />
			</div>
			<div id="transport-bar" className="with-inline-padding large-padding flex column reversed with-gap">
				<div id="playback-control" className="flex alt-center with-gap">
					<button id="playback-previous" type="button" className="flex alt-center with-gap" title="Previous track (Shift+←)" disabled={empty} onClick={retreat}>
						<span className="icon with-padding">Previous track</span>
					</button>
					<span className="icon with-padding small-padding" title="Play or pause (Space, or click anywhere)" aria-disabled={empty}>Toggle playback</span>
					<button id="playback-next" type="button" className="flex alt-center with-gap" title="Next track (Shift+→)" disabled={empty} onClick={skip}>
						<span className="icon with-padding">Next track</span>
					</button>
				</div>
				<ClipToggle recorder={recorder} />
			</div>
			<div id="playback-auxiliary" className="with-inline-padding large-padding flex column reversed">
				<b id="playback-time" translate="no">{playtime}</b>
				<b id="playback-title" translate={track === null ? "yes" : "no"}>{track === null ? "Open the playlist or drop music here" : track.signature}</b>
			</div>
			<input ref={refTrack} id="playback-track" type="range" min="0" max="100" step="0.1" defaultValue="0" title="Seek (← / →)" />
		</div>
	);
}
//#endregion
