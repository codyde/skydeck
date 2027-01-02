// Steps as a model writes them, made into Skydeck's own: smaller models say "double_click" or "press" for what is a
// click with a count or a key. Some model services end the whole run over a word that isn't in a tool's list, so the
// tool takes any word, and one that says nothing here is answered with the words there are. Pure.
import { arr, bool, num, obj, opt, type Static, str } from "@earendil-works/pi-roam/v1";
import type { Step } from "./contract.ts";
import { placeStep } from "./place.ts";

export const LooseStep = obj({
	do: str(),
	on: opt(num()),
	find: opt(str()),
	x: opt(num()),
	y: opt(num()),
	toX: opt(num()),
	toY: opt(num()),
	text: opt(str()),
	key: opt(str()),
	path: opt(arr(str())),
	direction: opt(str()),
	amount: opt(num()),
	button: opt(str()),
	count: opt(num()),
	gone: opt(bool()),
	ms: opt(num()),
	front: opt(bool()),
	/** place: whose window, when not the one worked in. */
	app: opt(str()),
});
export type LooseStep = Static<typeof LooseStep>;

const DOES = ["click", "type", "key", "scroll", "menu", "drag", "set", "wait", "until", "point"] as const;
type Does = (typeof DOES)[number];

/** Other words for them, without spaces, dashes and case; each with what it says besides. */
const SAME: Readonly<Record<string, { readonly do: Does; readonly count?: number; readonly button?: "right" }>> = {
	press: { do: "click" },
	tap: { do: "click" },
	leftclick: { do: "click" },
	singleclick: { do: "click" },
	select: { do: "click" },
	focus: { do: "click" },
	doubleclick: { do: "click", count: 2 },
	doubletap: { do: "click", count: 2 },
	tripleclick: { do: "click", count: 3 },
	rightclick: { do: "click", button: "right" },
	contextclick: { do: "click", button: "right" },
	contextmenu: { do: "click", button: "right" },
	typetext: { do: "type" },
	input: { do: "type" },
	write: { do: "type" },
	entertext: { do: "type" },
	keypress: { do: "key" },
	presskey: { do: "key" },
	hotkey: { do: "key" },
	shortcut: { do: "key" },
	scrollup: { do: "scroll" },
	scrolldown: { do: "scroll" },
	choosemenu: { do: "menu" },
	menuselect: { do: "menu" },
	draganddrop: { do: "drag" },
	setvalue: { do: "set" },
	fill: { do: "set" },
	sleep: { do: "wait" },
	pause: { do: "wait" },
	waitfor: { do: "until" },
	waituntil: { do: "until" },
	pointat: { do: "point" },
	highlight: { do: "point" },
};

const within = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(value)));

/** One step in Skydeck's words; throws, saying which there are, for one it can't tell. */
export function stepOf(loose: LooseStep): Step {
	const word = loose.do.toLowerCase().replaceAll(/[^a-z]/g, "");
	if (/^(place|arrange|tile|snap|resize|movewindow|placewindow)$/.test(word))
		return placeStep(loose.text ?? loose.direction ?? loose.find ?? "", loose.app);
	const placed =
		loose.on !== undefined || loose.find !== undefined || (loose.x !== undefined && loose.y !== undefined);
	// "press Return" is a key, "press Send" a click.
	const same = (DOES as readonly string[]).includes(word)
		? { do: word as Does }
		: word === "press" && loose.key !== undefined && !placed
			? { do: "key" as const }
			: Object.hasOwn(SAME, word)
				? SAME[word]
				: undefined;
	if (same === undefined)
		throw new Error(
			`There is no step “${loose.do.slice(0, 60)}”. \`do\` is one of ${DOES.join(", ")}, place; a double-click is click with \`count\` 2, a right-click is click with \`button\` right.`,
		);
	const { on, x, y, toX, toY, find, text, key, path, direction, amount, button, count, gone, ms, front } = loose;
	if (on !== undefined && (!Number.isInteger(on) || on < 0)) throw new Error("`on` is a [number] of the view.");
	const way = (direction ?? word.replace(/^scroll/, "")).toLowerCase();
	const right = same.button === "right" || button?.toLowerCase() === "right";
	const times = same.count ?? count;
	return {
		do: same.do,
		...(on === undefined ? {} : { on }),
		...(find === undefined || find === "" ? {} : { find }),
		...(x === undefined ? {} : { x }),
		...(y === undefined ? {} : { y }),
		...(toX === undefined ? {} : { toX }),
		...(toY === undefined ? {} : { toY }),
		...(text === undefined ? {} : { text }),
		...(key === undefined ? {} : { key }),
		...(path === undefined ? {} : { path: path.slice(0, 6) }),
		...(same.do === "scroll" && (way === "up" || way === "down" || way === "left" || way === "right")
			? { direction: way }
			: {}),
		...(amount === undefined ? {} : { amount: within(amount, 1, 50) }),
		...(right ? { button: "right" as const } : button === undefined ? {} : { button: "left" as const }),
		...(times === undefined ? {} : { count: within(times, 1, 3) }),
		...(gone === undefined ? {} : { gone }),
		...(ms === undefined ? {} : { ms: within(ms, 0, 60_000) }),
		...(front === undefined ? {} : { front }),
	};
}

/** What a call opens before its steps: said beside them, or as the first of them, as models do. */
export function openOf<T extends { readonly open?: string; readonly steps: readonly LooseStep[] }>(
	args: T,
): { readonly open: string | undefined; readonly steps: readonly LooseStep[] } {
	const [first, ...rest] = args.steps;
	if (args.open !== undefined && args.open !== "") return { open: args.open, steps: args.steps };
	const at = first?.text ?? first?.find;
	return first !== undefined && /^(open|goto|go_to|navigate|openurl|open_url)$/i.test(first.do) && at !== undefined
		? { open: at, steps: rest }
		: { open: undefined, steps: args.steps };
}

/** All of a call's steps; it is refused whole when one can't be told or there are too many. */
export function stepsOf(steps: readonly LooseStep[]): Step[] {
	if (steps.length === 0 || steps.length > 20) throw new Error("Give 1 to 20 steps.");
	return steps.map(stepOf);
}
