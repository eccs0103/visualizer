"use strict";

import "adaptive-extender/web";
import { type BufferedCell } from "adaptive-extender/web";
import { type MouseEvent, type ReactElement, type RefObject, useReducer, useRef } from "react";
import { type Settings } from "../models/settings.js";
import { type SplitterCatalog } from "../models/splitter-catalog.js";
import { type Visualizer } from "../services/visualizer.js";
import { type Smoothness } from "../services/smoothness.js";
import { type LyricsSync } from "../services/lyrics-sync.js";
import { type BackgroundLibrary } from "../services/background-library.js";
import { EngineSection } from "./engine-section.js";
import { AiSection } from "./ai-section.js";
import { VisualizationSection } from "./visualization-section.js";
import { LayersSection } from "./layers-section.js";
import { ResetDialog } from "./reset-dialog.js";

//#region Configurator dialog
export interface ConfiguratorClose {
	(): void;
}

export interface ConfiguratorDialogProps {
	ref: RefObject<HTMLDialogElement | null>;
	developer: boolean;
	cell: BufferedCell<typeof Settings>;
	catalog: SplitterCatalog;
	visualizer: Visualizer;
	smoothness: Smoothness;
	sync: LyricsSync;
	library: BackgroundLibrary;
	onClose: ConfiguratorClose;
}

export function ConfiguratorDialog({ ref, developer, cell, catalog, visualizer, smoothness, sync, library, onClose }: ConfiguratorDialogProps): ReactElement {
	const [, refresh] = useReducer((version: number) => version + 1, 0);
	const refReset: RefObject<HTMLDialogElement | null> = useRef(null);

	const close = (event: MouseEvent<HTMLButtonElement>): void => {
		event.stopPropagation();
		onClose();
	};

	const ask = (): void => {
		const dialogReset = refReset.current;
		if (dialogReset === null) return;
		dialogReset.returnValue = String.empty;
		dialogReset.showModal();
	};

	const reset = (): void => {
		const { configuration } = cell.content;
		configuration.reset();
		visualizer.manager.apply(configuration);
		refresh();
		void cell.save(500);
	};

	return (
		<dialog ref={ref} id="configurator" className="layer rounded flex column with-gap" closedby="any">
			<div className="layer with-padding large-padding flex reversed">
				<button id="close-configurator" type="button" className="flex alt-center with-gap" title="Close (Esc)" onClick={close}>
					<span className="icon with-padding small-padding">Close configurator</span>
				</button>
			</div>
			<div className="flex column with-gap with-inline-padding large-padding">
				<EngineSection cell={cell} visualizer={visualizer} smoothness={smoothness} sync={sync} />
				<hr className="depth" />
				<AiSection developer={developer} cell={cell} catalog={catalog} visualizer={visualizer} />
				<hr className="depth" />
				<VisualizationSection cell={cell} visualizer={visualizer} onSelect={refresh} onReset={ask} />
				<hr className="depth" />
				<LayersSection cell={cell} visualizer={visualizer} library={library} />
			</div>
			<ResetDialog ref={refReset} visualization={visualizer.visualization} onConfirm={reset} />
		</dialog>
	);
}
//#endregion
