"use strict";

import "adaptive-extender/web";
import { Controller, BufferedCell, MetadataInjector, URI, type Store, type PortableStore } from "adaptive-extender/web";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Settings, LegacySettings } from "../models/settings.js";
import { Playlist } from "../models/playlist.js";
import { FileRow, PowerRow, TextRow } from "../models/rows.js";
import { Visualizer } from "../services/visualizer.js";
import { Dj } from "../services/audioset-manager.js";
import { WakeGuard } from "../services/wake-guard.js";
import { PlaylistPlayer } from "../services/playlist-player.js";
import { ClipRecorder } from "../services/clip-recorder.js";
import { Smoothness } from "../services/smoothness.js";
import { LyricsFinder } from "../services/lyrics-finder.js";
import { LyricsSync } from "../services/lyrics-sync.js";
import { PowerSync } from "../services/power-sync.js";
import { BackgroundLibrary } from "../services/background-library.js";
import { FileDrop } from "../services/file-drop.js";
import { LegacyAudio, LegacyLyrics, LegacyBareFiles, LegacyBareTexts, LegacyCell } from "../services/legacy-stores.js";
import { AudioController } from "./audio-controller.js";
import { SplitterCollector } from "./splitter-collector.js";
import { ClipController } from "./clip-controller.js";
import { AnalyticsController } from "../../environment/controllers/analytics-controller.js";
import { CrossOriginIsolationController } from "../../environment/controllers/coi-controller.js";
import { StudioApp } from "../view/studio-app.js";
import "../view/visualizations.js";

const { baseURI, body } = document;

//#region Studio controller
class StudioController extends Controller {
	async run(): Promise<void> {
		MetadataInjector.inject({
			type: "Application",
			name: "Visualizer",
			webpage: new URI("https://visualizer.eccs.dev/"),
			preview: new URI("../icons/equalizer.png", baseURI),
			category: "MultimediaApplication",
			os: "Web Browser",
			description: "AI-powered real-time music visualizer for browsers. An AI splits every song into instruments (drums, bass, vocals, guitar, keys and the rest) so the visuals react to each one, Canvas 2D rendering, and a simple API for custom visualizations.",
			keywords: ["music visualizer", "web audio", "canvas visualization", "real-time audio", "ai visualizer"],
		});
		void AnalyticsController.launch();

		const uri = new URI(location.href);
		const developer = uri.searchParams.get("for") === "developers";
		uri.searchParams.set("for", "developers");
		if (!developer) console.log(`Are you a developer? Try ${uri} for developer settings!`);
		LegacyCell.migrate("Visualizer\\Studio\\Settings", "Visualizer\\Settings");
		LegacyCell.migrate("Visualizer\\Studio\\Playlist", "Visualizer\\Playlist");
		const cell: BufferedCell<typeof Settings> = localStorage.openBufferedCell("Visualizer\\Settings", Settings, new Settings());
		const { playlist: inherited } = localStorage.openPortableCell(cell.key, LegacySettings, new LegacySettings()).content;
		const playlist: BufferedCell<typeof Playlist> = localStorage.openBufferedCell("Visualizer\\Playlist", Playlist, inherited ?? new Playlist());
		if (inherited !== undefined) void cell.save();
		const store: PortableStore<typeof FileRow, "id"> = indexedDB.openPortableStore("Visualizer", "Audiolist", FileRow, "id");
		const lyrics: PortableStore<typeof TextRow, "id"> = indexedDB.openPortableStore("Visualizer", "Lyrics", TextRow, "id");
		const powers: PortableStore<typeof PowerRow, "id"> = indexedDB.openPortableStore("Visualizer", "Powers", PowerRow, "id");
		const rawAudiolist: Store<string> = indexedDB.openStore("Visualizer", "Audiolist");
		const rawLyrics: Store<string> = indexedDB.openStore("Visualizer", "Lyrics");
		const legacy: Store<number> = indexedDB.openStore<number>("Visualizer", "Audiolist");
		await LegacyBareTexts.migrate(rawLyrics, lyrics);
		await LegacyBareFiles.migrate(rawAudiolist, store);
		await LegacyLyrics.migrate(rawAudiolist, lyrics);

		const audioPlayer = body.getElement(HTMLAudioElement, "audio#player");
		const canvasDisplay = body.getElement(HTMLCanvasElement, "canvas#display");
		const visualizer = new Visualizer(canvasDisplay, audioPlayer);
		const guard = new WakeGuard();
		const player = new PlaylistPlayer(audioPlayer, store, lyrics, playlist);
		const recorder = new ClipRecorder(canvasDisplay, audioPlayer);
		const smoothness = new Smoothness(visualizer);
		smoothness.addEventListener("measure", event => visualizer.splitter.pace(event.detail));

		const settings = cell.content;
		const catalog = await visualizer.splitter.catalog;
		settings.reconcile(catalog);
		visualizer.rate = settings.rate;
		visualizer.visualization = settings.visualization;
		visualizer.manager.apply(settings.configuration);
		if (settings.dj) visualizer.manager.dj = new Dj(settings.configuration);
		visualizer.shake = settings.shake;
		visualizer.splitter.model = settings.pick(catalog);
		for (const [name, { layers, background, lyrics: lines }] of settings.attachments) visualizer.arrange(name, layers, background, lines);

		const sync = new LyricsSync(new LyricsFinder(player, settings), audioPlayer, visualizer);
		sync.enabled = settings.lyrics;
		player.addEventListener("track", event => void sync.load(event.detail));
		player.addEventListener("track", event => visualizer.manager.dj?.forget());
		new PowerSync(store, powers, player, visualizer.manager);
		const library = new BackgroundLibrary(visualizer);
		const drop = new FileDrop(body);

		await AudioController.launch(guard, player, audioPlayer);
		await ClipController.launch(guard, visualizer, recorder);
		void SplitterCollector.launch(visualizer, smoothness, recorder);
		if (await library.restore(settings)) await cell.save(500);

		const divRoot = body.getElement(HTMLDivElement, "div#root");
		const root = createRoot(divRoot);
		flushSync(() => root.render(<StrictMode><StudioApp developer={developer} cell={cell} catalog={catalog} audioPlayer={audioPlayer} visualizer={visualizer} player={player} recorder={recorder} smoothness={smoothness} sync={sync} library={library} drop={drop} /></StrictMode>));

		await sync.load(player.current);
		await LegacyAudio.migrate(legacy, player);
		await player.restore();
	}

	async catch(error: Error): Promise<void> {
		const message = `${error}\n\nAn error occurred. Any further actions may result in errors. To prevent this from happening, would you like to reload?`;
		if (window.confirm(message)) location.reload();
	}
}
//#endregion

await CrossOriginIsolationController.launch();
await StudioController.launch();
