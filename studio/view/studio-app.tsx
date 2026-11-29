"use strict";

import "adaptive-extender/web";
import { type BufferedCell } from "adaptive-extender/web";
import { type ReactElement, type RefObject, useEffect, useRef } from "react";
import { Panel, type Settings } from "../models/settings.js";
import { type SplitterCatalog } from "../models/splitter-catalog.js";
import { type Visualizer } from "../services/visualizer.js";
import { type PlaylistPlayer } from "../services/playlist-player.js";
import { type ClipRecorder } from "../services/clip-recorder.js";
import { type Smoothness } from "../services/smoothness.js";
import { type LyricsSync } from "../services/lyrics-sync.js";
import { type BackgroundLibrary } from "../services/background-library.js";
import { type FileDrop } from "../services/file-drop.js";
import { PanelSwitch } from "./panel-switch.js";
import { StageInterface } from "./stage-interface.js";
import { PlaylistDialog } from "./playlist-dialog.js";
import { ConfiguratorDialog } from "./configurator-dialog.js";

//#region Studio app
export interface StudioAppProps {
	developer: boolean;
	cell: BufferedCell<typeof Settings>;
	catalog: SplitterCatalog;
	audioPlayer: HTMLAudioElement;
	visualizer: Visualizer;
	player: PlaylistPlayer;
	recorder: ClipRecorder;
	smoothness: Smoothness;
	sync: LyricsSync;
	library: BackgroundLibrary;
	drop: FileDrop;
}

export function StudioApp({ developer, cell, catalog, audioPlayer, visualizer, player, recorder, smoothness, sync, library, drop }: StudioAppProps): ReactElement {
	const refPlaylist: RefObject<HTMLDialogElement | null> = useRef(null);
	const refConfigurator: RefObject<HTMLDialogElement | null> = useRef(null);
	const refSwitch: RefObject<PanelSwitch | null> = useRef(null);

	useEffect(() => {
		const dialogPlaylist = refPlaylist.current;
		const dialogConfigurator = refConfigurator.current;
		if (dialogPlaylist === null || dialogConfigurator === null) return;
		const panels = refSwitch.current = new PanelSwitch(cell, dialogPlaylist, dialogConfigurator);
		const controller = new AbortController();
		window.addEventListener("keydown", async (event) => {
			if (event.code !== "Tab") return;
			if (event.repeat) return;
			if (dialogConfigurator.querySelector("dialog[open]") !== null) return;
			event.preventDefault();
			await panels.toggle(event.shiftKey ? Panel.playlist : Panel.configurator);
		}, { signal: controller.signal });
		void panels.activate(cell.content.panel);
		return () => {
			controller.abort();
			panels.dispose();
			refSwitch.current = null;
		};
	}, [cell]);

	const open = (panel: Panel): void => {
		const panels = refSwitch.current;
		if (panels === null) return;
		void panels.activate(panel);
	};

	return (
		<>
			<StageInterface audioPlayer={audioPlayer} player={player} recorder={recorder} visualizer={visualizer} smoothness={smoothness} onOpen={open} />
			<PlaylistDialog ref={refPlaylist} player={player} drop={drop} onClose={() => open(Panel.none)} />
			<ConfiguratorDialog ref={refConfigurator} developer={developer} cell={cell} catalog={catalog} visualizer={visualizer} smoothness={smoothness} sync={sync} library={library} onClose={() => open(Panel.none)} />
		</>
	);
}
//#endregion
