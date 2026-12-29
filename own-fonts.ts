// The person's own typefaces, asked for once a page and made known to it: `Skydeck Sans` and `Skydeck Mono` then draw
// what `frost.module.css` names them for. Without any, the next family there does.
import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { OwnFonts } from "./contract.ts";

const NOWHERE = {};
const NOTHING = [] as const;
let asked = false;

export function useOwnFonts(): void {
	const hold = useHeld(OwnFonts, NOWHERE, NOTHING);
	const held = hold.kind === "ready" ? hold.held : undefined;
	useEffect(() => {
		if (held === undefined || asked) return;
		asked = true;
		const load = async () => {
			for (const { family, weight, data } of await held.plain.all(BACKGROUND_CONTEXT)) {
				const bytes = Uint8Array.from(atob(data), (each) => each.charCodeAt(0));
				document.fonts.add(await new FontFace(family, bytes, { weight: String(weight) }).load());
			}
		};
		// A look, no more: without them the page reads the same.
		load().catch(() => {
			asked = false;
		});
	}, [held]);
}
