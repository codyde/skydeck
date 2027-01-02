// A window as the driver reads it: its elements, kept across reads that say only what changed, and its text as a model
// reads it, without what costs reading and tells nothing (what is scrolled out of sight, closed menus, action lists).
// Pure.
import type { Element } from "./risk.ts";

export const text = (value: unknown): string => (typeof value === "string" ? value : "");
export const number = (value: unknown): number => (typeof value === "number" ? value : 0);
export const rows = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value : []);

export type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };

const boxOf = (value: unknown): Box | undefined => {
	if (typeof value !== "object" || value === null) return undefined;
	const { x, y, w, h } = value as Record<string, unknown>;
	return { x: number(x), y: number(y), w: number(w), h: number(h) };
};

/** An element of the driver's. */
export function elementOf(row: Record<string, unknown>): Element {
	const role = text(row.role);
	const secret = row.subrole === "AXSecureTextField" || role === "AXSecureTextField";
	const value = secret ? "" : text(row.value);
	const named = [row.label, row.title, row.description, row.help, row.placeholder]
		.map(text)
		.filter((each) => each.trim() !== "");
	return {
		index: number(row.element_index),
		token: text(row.element_token),
		role,
		subrole: text(row.subrole),
		// A field's text is what is in it, not its name: it says nothing of what a click does.
		names: /^AX(TextArea|TextField)$/.test(role) ? named.filter((each) => each !== row.value) : named,
		value,
		parent: typeof row.parent_index === "number" ? row.parent_index : undefined,
		box: boxOf(row.screenshot_frame),
		screen: boxOf(row.frame),
	};
}

export type Elements = ReadonlyMap<number, Element>;

/**
 * The elements after a read. One that says what changed since `before` (`tree_diff`) keeps the rest, each named by the
 * new snapshot, under the number it has now: one that came or went moves those after it. Any other read is whole.
 */
export function elementsAfter(before: Elements | undefined, read: Record<string, unknown>): Elements {
	const fresh = rows(read.elements).map(elementOf);
	if (before === undefined || !isDiff(read)) return new Map(fresh.map((each) => [each.index, each]));
	const snapshot = text(read.snapshot_id);
	const gone = new Set<number>();
	for (const line of text(read.tree_diff).split("\n")) {
		const row = /^-\s+\[(\d+)\]/.exec(line);
		if (row !== null) gone.add(Number(row[1]));
	}
	const moves = movesOf(read);
	const now = (index: number) => {
		const move = moves.find(({ from, to }) => index >= from && index <= to);
		return move === undefined ? index : index + move.by;
	};
	const all = new Map<number, Element>();
	for (const [old, each] of before) {
		if (gone.has(old)) continue;
		const index = now(old);
		const parent = each.parent === undefined ? undefined : now(each.parent);
		all.set(index, { ...each, index, parent, token: `${snapshot}:${index}` });
	}
	for (const each of fresh) {
		// The picture's pixels come only with a picture: a box known before stays.
		const known = all.get(each.index);
		all.set(each.index, each.box === undefined && known?.box !== undefined ? { ...each, box: known.box } : each);
	}
	return all;
}

/** Which numbers a read of changes moved, and how far: `reindexed: [5-35] -> [4-34]`. */
function movesOf(read: Record<string, unknown>): { readonly from: number; readonly to: number; readonly by: number }[] {
	return text(read.tree_diff)
		.split("\n")
		.filter((line) => line.startsWith("reindexed:"))
		.flatMap((line) => [...line.matchAll(/\[(\d+)(?:-(\d+))?\]\s*->\s*\[(\d+)/g)])
		.map(([, from, to, first]) => ({
			from: Number(from),
			to: Number(to ?? from),
			by: Number(first) - Number(from),
		}));
}

/** Whether numbers known before now mean something else. */
export const moved = (read: Record<string, unknown>): boolean => /^reindexed:/m.test(text(read.tree_diff));

/** Whether a read says only what changed. */
export const isDiff = (read: Record<string, unknown>): boolean =>
	read.tree_markdown === undefined && (read.since_status === "no_change" || typeof read.tree_diff === "string");

/** What changed, a line each, without the driver's own words on snapshots. */
export const changesOf = (read: Record<string, unknown>): string =>
	text(read.tree_diff)
		.split("\n")
		.filter((line) => /^[+~-]/.test(line))
		.join("\n");

/** A line without the action lists, the ids of what has a name, and `AX`. */
function short(line: string): string {
	const plain = line
		.replaceAll(/ ?custom_actions=\[[^\]]*\]/g, "")
		.replaceAll(/ ?actions=\[[^\]]*\]/g, "")
		.replaceAll(/ \[\s*\]/g, "")
		.replaceAll(/\bAX(?=[A-Z])/g, "");
	return /["(]/.test(plain) ? plain.replaceAll(/\s?\[id=[^\]=]*\]/g, "") : plain;
}

const outside = (box: Box | undefined, window: Box | undefined): boolean =>
	box !== undefined &&
	window !== undefined &&
	(box.x + box.w <= window.x ||
		box.y + box.h <= window.y ||
		box.x >= window.x + window.w ||
		box.y >= window.y + window.h);

/** The window's text: each element in sight with its [number], closed menus as one line. */
export function readable(tree: string, elements: Elements, window: Box | undefined): string {
	const lines: string[] = [];
	const menus: string[] = [];
	/** The depth of a part out of sight: what is deeper goes with it. */
	let hidden = Number.POSITIVE_INFINITY;
	for (const line of tree.split("\n")) {
		const row = /^(\s*)- (?:\[(\d+)\] )?/.exec(line);
		if (row === null) {
			if (hidden === Number.POSITIVE_INFINITY) lines.push(line);
			continue;
		}
		const depth = row[1]!.length;
		if (depth > hidden) continue;
		hidden = Number.POSITIVE_INFINITY;
		const element = row[2] === undefined ? undefined : elements.get(Number(row[2]));
		if (/^\s*- (\[\d+\] )?AXMenuBar\b/.test(line)) continue;
		if (element?.role === "AXMenuBarItem") {
			if (element.names[0] !== undefined && element.names[0] !== "Apple") menus.push(element.names[0]);
			continue;
		}
		if (element !== undefined && element.role !== "AXWindow" && outside(element.screen, window)) {
			hidden = depth;
			continue;
		}
		const unnamed = element !== undefined && element.names.length === 0 && element.value === "";
		const at =
			unnamed && element.box !== undefined
				? ` at ${Math.round(element.box.x + element.box.w / 2)},${Math.round(element.box.y + element.box.h / 2)}`
				: "";
		lines.push(`${short(line)}${at}`);
	}
	if (menus.length > 0) lines.push(`Menus: ${menus.join(", ")}`);
	return lines.join("\n");
}

/** Parts that only hold others: without a name they say nothing. */
const HOLDER = /^\s*- (?:\[\d+\] )?(?:Row|Cell|Column|List|Outline|Splitter|SplitGroup)\b(?!.*["(])/;
const NAME_MAX = 70;

/** The same text with less to read: shallow indents, no nameless holders, and long names of tabs and buttons cut. */
export const lean = (words: string): string =>
	words
		.split("\n")
		.filter((line) => !HOLDER.test(line))
		.map((line) => {
			const depth = /^\s*/.exec(line)![0].length;
			const body = line.slice(depth).replace(/^- /, "");
			const named = /^(?:\[\d+\] )?(?:RadioButton|Tab|Button|Link|MenuItem|PopUpButton)\b/.test(body);
			const cut = named
				? body.replace(/"([^"]*)"/, (whole, name: string) =>
						name.length > NAME_MAX ? `"${name.slice(0, NAME_MAX - 1)}…"` : whole,
					)
				: body;
			return `${" ".repeat(Math.min(Math.floor(depth / 2), 5))}${cut}`;
		})
		.join("\n");

/** What changed, as a model reads it: without what is out of sight. */
export function readableChanges(changes: string, elements: Elements, window: Box | undefined): string {
	return changes
		.split("\n")
		.filter((line) => {
			const added = /^[+~]\s+\[(\d+)\]/.exec(line);
			return added === null || !outside(elements.get(Number(added[1]))?.screen, window);
		})
		.map(short)
		.join("\n");
}

const plain = (words: string) =>
	words
		.replaceAll(/[\u200e\u200f\u202a-\u202e]/g, "")
		.replaceAll(/\s+/g, " ")
		.trim()
		.toLowerCase();

/** Whether anything in a window can be acted on: one without says something, and covers the one they mean. */
export const hasControls = (elements: Elements): boolean => [...elements.values()].some(({ role }) => ACTED.test(role));

const ACTED =
	/^AX(Button|Link|MenuItem|MenuButton|PopUpButton|CheckBox|RadioButton|TextField|TextArea|ComboBox|Tab|Row|Cell|DisclosureTriangle)/;

/** The element that says `words`: exactly before at its start before anywhere, controls before labels, in sight. */
export function finding(words: string, elements: Elements, window: Box | undefined): Element | string {
	const wanted = plain(words);
	let best: { readonly rank: number; readonly found: Element[] } = { rank: Number.POSITIVE_INFINITY, found: [] };
	for (const element of elements.values()) {
		if (element.role === "AXWindow" || element.role === "AXWebArea" || outside(element.screen, window)) continue;
		const said = [...element.names, element.value].map(plain).filter((each) => each !== "");
		const match = said.some((each) => each === wanted)
			? 0
			: said.some((each) => each.startsWith(wanted))
				? 2
				: said.some((each) => each.includes(wanted))
					? 4
					: undefined;
		if (match === undefined) continue;
		const rank = match + (ACTED.test(element.role) ? 0 : 1);
		if (rank < best.rank) best = { rank, found: [element] };
		else if (rank === best.rank) best.found.push(element);
	}
	const [first, ...others] = best.found;
	if (first === undefined) return `nothing here says “${words}”`;
	const name = (each: Element) => plain(each.names[0] ?? each.value);
	if (others.every((each) => name(each) === name(first))) return first;
	const some = best.found.slice(0, 5).map((each) => `[${each.index}] “${(each.names[0] ?? each.value).slice(0, 60)}”`);
	return `several things say “${words}”: ${some.join(", ")}`;
}

/** Whether the window says `words` anywhere: in an element, or in the `loose` lines of its text. */
export const says = (words: string, elements: Elements, loose: string): boolean => {
	const wanted = plain(words);
	for (const { names, value } of elements.values()) {
		if ([...names, value].some((each) => plain(each).includes(wanted))) return true;
	}
	return plain(loose).includes(wanted);
};
