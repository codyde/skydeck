// Where a window goes when they say "the left half" or "fill the screen": the part of its screen, in points. Pure.
import type { Step } from "./contract.ts";
import type { Box } from "./screen.ts";

const WORDS: readonly [RegExp, string][] = [
	[/\b(full|fill|max(imi[sz]ed?)?|whole|entire|all)\b/, "full"],
	[/\b(cent(er|re)d?|middle)\b/, "center"],
];
const PLACES =
	"left, right, top, bottom, top left, top right, bottom left, bottom right, left third, middle third, right third, full or center";

/** The box for `where` within `area`; throws, saying which there are, for one it can't tell. */
export function placeOf(where: string, area: Box): Box {
	const words = where.toLowerCase().replaceAll(/[-_]/g, " ");
	const { x, y, w, h } = area;
	const has = (word: string) => new RegExp(`\\b${word}\\b`).test(words);
	if (/\bthirds?\b/.test(words)) {
		const at = has("left") ? 0 : has("right") ? 2 : 1;
		return { x: x + (w / 3) * at, y, w: w / 3, h };
	}
	const [left, right, top, bottom] = ["left", "right", "top", "bottom"].map(has);
	if (left || right || top || bottom) {
		if ((left && right) || (top && bottom)) throw new Error(`“${where.slice(0, 40)}” is no one place: ${PLACES}.`);
		return {
			x: right ? x + w / 2 : x,
			y: bottom ? y + h / 2 : y,
			w: left || right ? w / 2 : w,
			h: top || bottom ? h / 2 : h,
		};
	}
	const found = WORDS.find(([each]) => each.test(words))?.[1];
	if (found === "full") return area;
	if (found === "center") return { x: x + w * 0.15, y: y + h * 0.08, w: w * 0.7, h: h * 0.84 };
	throw new Error(`There is no place “${where.slice(0, 40)}”. It is ${PLACES}.`);
}

/** The screen a window is on: the one that has most of it. */
export function screenOf(window: Box, screens: readonly Box[]): Box | undefined {
	const shared = (each: Box) =>
		Math.max(0, Math.min(each.x + each.w, window.x + window.w) - Math.max(each.x, window.x)) *
		Math.max(0, Math.min(each.y + each.h, window.y + window.h) - Math.max(each.y, window.y));
	return [...screens].sort((a, b) => shared(b) - shared(a))[0];
}

/** On its way to the server it is a menu step of Skydeck's own: the kinds of steps are part of what is stored. */
const OWN = ["Skydeck", "Place window"] as const;

export const placeStep = (where: string, app: string | undefined): Step => ({
	do: "menu",
	path: [...OWN, where.slice(0, 200), ...(app === undefined || app === "" ? [] : [app.slice(0, 200)])],
});

/** What a step places where, when it is one of these; `app`: `""` for the one worked in. */
export function placing({ do: what, path }: Step): { readonly where: string; readonly app: string } | undefined {
	if (what !== "menu" || path?.[0] !== OWN[0] || path[1] !== OWN[1]) return undefined;
	return { where: path[2] ?? "", app: path[3] ?? "" };
}
