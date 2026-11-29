"use strict";

import "adaptive-extender/web";
import { type ReactElement, type RefObject } from "react";

//#region Reset dialog
export interface ResetConfirm {
	(): void;
}

export interface ResetDialogProps {
	ref: RefObject<HTMLDialogElement | null>;
	visualization: string;
	onConfirm: ResetConfirm;
}

export function ResetDialog({ ref, visualization, onConfirm }: ResetDialogProps): ReactElement {
	const close = (dialog: HTMLDialogElement): void => {
		if (dialog.returnValue !== "reset") return;
		onConfirm();
	};

	return (
		<dialog ref={ref} id="reset" className="pop-up layer rounded" closedby="any" aria-labelledby="reset-title" onClose={(event) => close(event.currentTarget)}>
			<div className="container flex column with-gap with-padding large-padding">
				<form method="dialog" className="contents">
					<h3 id="reset-title">Reset <span id="reset-visualization" translate="no">{visualization}</span>?</h3>
					<p className="description">Quality, Smoothing, Focus, Spread, Boost, Tilt and Punch go back to how they started. Layers and the background stay as they are.</p>
					<footer className="flex with-gap">
						<button type="submit" value="cancel" className="depth rounded with-padding" autoFocus>Cancel</button>
						<button type="submit" value="reset" className="depth rounded alert with-padding">Reset</button>
					</footer>
				</form>
			</div>
		</dialog>
	);
}
//#endregion
