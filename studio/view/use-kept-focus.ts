"use strict";

import "adaptive-extender/web";
import { type KeyboardEvent, type RefObject, useLayoutEffect, useRef } from "react";
import { Keyboard } from "./keyboard.js";

//#region Kept focus
export interface FocusKeeper {
	(event: KeyboardEvent<HTMLElement>): void;
}

export function useKeptFocus(): FocusKeeper {
	const refFocused: RefObject<HTMLElement | null> = useRef(null);

	useLayoutEffect(() => {
		const focused = refFocused.current;
		if (focused === null) return;
		refFocused.current = null;
		if (document.activeElement === focused) return;
		focused.focus({ preventScroll: true });
	});

	return (event) => {
		if (Keyboard.vertical(event.code) === 0) return;
		const { target } = event;
		if (!(target instanceof HTMLElement)) return;
		if (!target.classList.contains("handle")) return;
		refFocused.current = target;
	};
}
//#endregion
