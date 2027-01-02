// Which steps need a person's yes, and how a person reads them. Pure, and cautious where the screen doesn't say what a
// step does: a click on something without a name, Return, and single-key shortcuts are asked about.
import type { Ask, Step } from "./contract.ts";
import { placing } from "./place.ts";

/** An element of a look: what the accessibility tree says of it, its box in the picture's pixels. */
export type Element = {
	readonly index: number;
	readonly token: string;
	readonly role: string;
	readonly subrole: string;
	/** Everything that names it: its label, title, description, help and id. */
	readonly names: readonly string[];
	/** What is in it (a field's text, a label's words); never a password. */
	readonly value: string;
	/** The index of what holds it. */
	readonly parent?: number | undefined;
	/** Its box on the screen, in points. */
	readonly screen: { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | undefined;
	readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | undefined;
};

/** Apps never seen or operated: they hold secrets or permissions, or would let the agent answer its own questions. */
const NEVER: readonly RegExp[] = [
	/^com\.earendil\./,
	/^com\.trycua\./,
	/^skydeck\./,
	/^com\.apple\.(keychainaccess|Passwords|SecurityAgent|UserNotificationCenter)/i,
	// On Linux: what asks for passwords, holds keys, or changes the system.
	/seahorse|polkit|pinentry|gcr-prompter|gnome-keyring|kwallet|^org\.gnome\.Settings|gnome-control-center|systemsettings/i,
	/1password|agilebits|bitwarden|lastpass|dashlane|keepass|nordpass|protonpass|proton\.pass/i,
];

/** Pi's own app: off limits too, until a person lets the agent steer it. */
export const PI = { bundle: "com.earendil.pi-roam", name: "Pi Roam" };
export const isPi = (bundle: string): boolean => bundle === PI.bundle;

export const neverAllowed = (bundle: string, steer = false): boolean =>
	bundle === "" || (!(steer && isPi(bundle)) && NEVER.some((each) => each.test(bundle)));

/** What gives a permission in Pi, by its whole name: an agent's question answered, or Skydeck's own settings. */
const PERSONS =
	/^(yes|allow|always allow|approve|grant|review…|make…|turn (on|off) (full control|steering pi|voice)|risky steps|every step|nothing)$/i;
/** On the buttons only a person may press, as their help text (`computer-view.tsx`). */
export const PERSONS_OWN = "Only you can change this";

export const isPersons = (element: Element): boolean =>
	!CONTAINERS.has(element.role) &&
	element.role !== "AXStaticText" &&
	element.names.some((name) => PERSONS.test(name.trim()) || name.includes(PERSONS_OWN));

/**
 * Why a step may not be taken in Pi, or undefined. While something there is only a person's to press, just what surely
 * isn't that goes through: a click on another control with a name, and what changes nothing.
 */
export function persons(step: Step, elements: readonly Element[], partial: boolean): string | undefined {
	if (["scroll", "wait", "until", "point"].includes(step.do)) return undefined;
	const target = targetOf(step, elements);
	// Words not looked up yet: checked again once they are.
	if (target === undefined && step.find !== undefined && !PERSONS.test(step.find.trim())) return undefined;
	const theirs = target === undefined ? step.find !== undefined : isPersons(target);
	if (theirs) return "Only a person answers Pi's questions and changes what you may do: ask them to press it.";
	if (!partial && !elements.some(isPersons)) return undefined;
	if (step.do === "click" && target !== undefined && target.names.length > 0) return undefined;
	if ((step.do === "type" || step.do === "set") && target !== undefined && FIELDS.has(target.role))
		return /[\r\n]/.test(step.text ?? "")
			? "Pi shows something only a person may press: type without a line break."
			: undefined;
	return "Pi shows something only a person may press: click a control by its name, or go to another page first.";
}

const MANAGERS =
	"1password|bitwarden|lastpass|dashlane|keeper|nordpass|proton pass|enpass|roboform|google password manager|icloud passwords";
const MANAGER = new RegExp(`^(${MANAGERS})$`, "i");
const MANAGER_FRAME = new RegExp(`^(${MANAGERS})\\b`, "i");
/** What puts such a prompt away: harmless. */
const AWAY = /^(dismiss|cancel|close|not now|no thanks|hide)\b/i;

const frameName = (element: Element | undefined): string =>
	element?.role === "AXWebArea" ? (element.names[0] ?? "").trim() : "";

type Known = { readonly get: (index: number) => Element | undefined };

/** The password manager whose prompt inside a web page holds `element`; undefined: it is the page's own. */
export function managerOf(element: Element, elements: Known): string | undefined {
	let inside: string | undefined;
	let each: Element | undefined = element;
	for (let depth = 0; each !== undefined && depth < 60; depth += 1) {
		const name = frameName(each);
		if (MANAGER.test(name)) return name;
		// "1Password – Unlock" is its frame within a page, but may be any page's title by itself.
		if (inside !== undefined && name !== "") return inside;
		if (inside === undefined && MANAGER_FRAME.test(name)) inside = name;
		each = each.parent === undefined || each.parent === each.index ? undefined : elements.get(each.parent);
	}
	return undefined;
}

/** Whether a step may touch `element` as far as password managers go: their prompts are only ever put away. */
export const isManagers = (element: Element, elements: Known): boolean =>
	managerOf(element, elements) !== undefined && !AWAY.test((element.names[0] ?? "").trim());

/** Whether the page itself, not a frame in it, is a password manager's. */
export const isManagerPage = (elements: Iterable<Element>, all: Known): boolean => {
	for (const each of elements) {
		if (!MANAGER.test(frameName(each))) continue;
		let up = each.parent === undefined ? undefined : all.get(each.parent);
		while (up !== undefined && up.role !== "AXWebArea") up = up.parent === undefined ? undefined : all.get(up.parent);
		if (up === undefined) return true;
	}
	return false;
};

/** Words of a control that sends, spends, shares, removes or grants. */
export const RISKY =
	/\b(send|submit|post|publish|tweet|buy|purchase|pay|order|checkout|check out|delete|remove|erase|discard|trash|empty|clear all|confirm|transfer|withdraw|share|reply|forward|invite|install|uninstall|sign out|log ?out|subscribe|unsubscribe|book|reserve|accept|agree|approve|allow|authori[sz]e|grant|overwrite|replace|reset|don.t save|merge|deploy|call|donate|quit|shut down|restart)\b/i;

/** Roles that only take the focus, so a click on one is harmless even unnamed. */
const FIELDS = new Set(["AXTextArea", "AXTextField", "AXSearchField", "AXComboBox", "AXScrollArea"]);

/** Shortcuts that never send, close or delete. */
const SAFE_SHORTCUTS = new Set([
	..."acvxzfglrstno".split("").map((key) => `cmd+${key}`),
	// The same on Linux; not Control-C, which ends what runs in a terminal.
	..."avfglt".split("").map((key) => `ctrl+${key}`),
]);
const SAFE_KEYS = /^(tab|escape|esc|up|down|left|right|home|end|pageup|pagedown|f\d{1,2})$/;

export const isSecret = (element: Element): boolean =>
	element.subrole === "AXSecureTextField" || element.role === "AXSecureTextField";

/** What only holds others: a point in one of these says nothing of what a click there does. */
const CONTAINERS = new Set(["AXWindow", "AXWebArea", "AXSplitGroup", "AXApplication"]);

/** The smallest element under a point that isn't the window or the page itself. */
export function elementAt(elements: readonly Element[], x: number, y: number): Element | undefined {
	let best: Element | undefined;
	const area = (each: Element) => (each.box === undefined ? Number.POSITIVE_INFINITY : each.box.w * each.box.h);
	for (const each of elements) {
		if (each.box === undefined || CONTAINERS.has(each.role)) continue;
		const { box } = each;
		if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) continue;
		if (best === undefined || area(each) <= area(best)) best = each;
	}
	return best;
}

/** `cmd+shift+a` from any order, case and spelling of its parts. */
export function normalKey(key: string): string {
	const names: Record<string, string> = {
		command: "cmd",
		meta: "cmd",
		control: "ctrl",
		option: "alt",
		enter: "return",
	};
	const parts = key
		.toLowerCase()
		.split("+")
		.map((part) => names[part.trim()] ?? part.trim());
	const last = parts.pop() ?? "";
	return [...parts.sort(), last].join("+");
}

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** The element a step acts on: the one it numbers, else the one under its point. */
export function targetOf(step: Step, elements: readonly Element[]): Element | undefined {
	if (step.on !== undefined) return elements.find(({ index }) => index === step.on);
	if (step.x !== undefined && step.y !== undefined) return elementAt(elements, step.x, step.y);
	return undefined;
}

/** What a step acts on, in words. */
function whereOf(step: Step, elements: readonly Element[]): string {
	const target = targetOf(step, elements);
	const name = target?.names[0];
	if (target === undefined && step.find !== undefined) return `“${cut(step.find, 60)}”`;
	if (name !== undefined) return `“${cut(name.replaceAll(/\s+/g, " "), 60)}”`;
	if (step.x !== undefined && step.y !== undefined) return `the point ${Math.round(step.x)}, ${Math.round(step.y)}`;
	return target === undefined ? "the focused field" : `an unnamed ${target.role.replace(/^AX/, "").toLowerCase()}`;
}

/** A step as a person reads it. Text to be typed is given whole: a yes covers what was read. */
export function describe(step: Step, elements: readonly Element[]): string {
	const where = whereOf(step, elements);
	switch (step.do) {
		case "click":
			return `${step.button === "right" ? "right-click" : (step.count ?? 1) > 1 ? "double-click" : "click"} ${where}`;
		case "type":
			return `type ${JSON.stringify(step.text ?? "")} into ${where}`;
		case "set":
			return `set ${where} to ${JSON.stringify(step.text ?? "")}`;
		case "key":
			return `press ${normalKey(step.key ?? "")}`;
		case "menu": {
			const placed = placing(step);
			if (placed !== undefined) return `place ${placed.app === "" ? "the window" : placed.app} ${placed.where}`;
			return `choose ${(step.path ?? []).join(" › ")}`;
		}
		case "scroll":
			return `scroll ${step.direction ?? "down"}`;
		case "drag":
			return `drag from ${where} to ${Math.round(step.toX ?? 0)}, ${Math.round(step.toY ?? 0)}`;
		case "wait":
			return `wait ${step.ms ?? 500} ms`;
		case "until":
			if (step.find === undefined) return "wait until the window is quiet";
			return `wait until “${cut(step.find, 60)}” ${step.gone === true ? "is gone" : "shows"}`;
		case "point":
			return `point at ${where}`;
	}
}

/** Why a step needs a yes, or undefined. */
export function riskOf(step: Step, elements: readonly Element[], bundle: string): string | undefined {
	switch (step.do) {
		case "click": {
			const target = targetOf(step, elements);
			if (target === undefined && step.find !== undefined) {
				const said = RISKY.exec(step.find)?.[0];
				return said === undefined ? undefined : `the control says “${said}”`;
			}
			if (target === undefined) return "it clicks where the screen has no readable control";
			const word = target.names.map((name) => RISKY.exec(name)?.[0]).find((each) => each !== undefined);
			if (word !== undefined) return `the control says “${word}”`;
			if (target.names.length === 0 && !FIELDS.has(target.role)) return "it clicks a control without a name";
			return undefined;
		}
		case "type":
			return /[\r\n]/.test(step.text ?? "") ? "the text has a line break, which can send it" : undefined;
		case "key": {
			const key = normalKey(step.key ?? "");
			if (SAFE_KEYS.test(key) || SAFE_SHORTCUTS.has(key)) return undefined;
			return key === "return" ? "Return can send or confirm" : `${key} may do something that can't be undone`;
		}
		case "menu": {
			if (placing(step) !== undefined) return undefined;
			const word = RISKY.exec((step.path ?? []).join(" "))?.[0];
			return word === undefined ? undefined : `the menu item says “${word}”`;
		}
		case "drag":
			return /finder|mail/i.test(bundle) ? "dragging here can move files or messages" : undefined;
		case "set":
		case "scroll":
		case "wait":
		case "until":
		case "point":
			return undefined;
	}
}

const ADDRESS_BAR =
	/^(address and search bar|smart search field|search with .+ or enter address|address bar|url bar)$/i;
/** What an address bar runs, or opens of the computer's own, rather than visits. */
const NO_VISIT = /^\s*(javascript|data|file|view-source|chrome|chromium|edge|brave|about|blob):/i;

/** Whether `element` is the browser's own address bar, and no field of a page that calls itself so. */
function isAddressBar(element: Element | undefined, elements: readonly Element[]): boolean {
	if (element === undefined || !FIELDS.has(element.role)) return false;
	if (!element.names.some((name) => ADDRESS_BAR.test(name.trim()))) return false;
	let up = element.parent;
	for (let depth = 0; up !== undefined && depth < 60; depth += 1) {
		const each = elements.find(({ index }) => index === up);
		if (each?.role === "AXWebArea") return false;
		up = each?.parent;
	}
	return true;
}

/** Whether step `at` is the Return that opens what was just typed in a browser's address bar: it only goes to a page. */
export function visits(steps: readonly Step[], at: number, elements: readonly Element[], browser: boolean): boolean {
	const [typed, before] = [steps[at - 1], steps[at - 2]];
	if (!browser || steps[at]?.do !== "key" || normalKey(steps[at]?.key ?? "") !== "return") return false;
	if (targetOf(steps[at]!, elements) !== undefined || steps[at]?.find !== undefined) return false;
	if (
		(typed?.do !== "type" && typed?.do !== "set") ||
		/[\r\n]/.test(typed.text ?? "") ||
		NO_VISIT.test(typed.text ?? "")
	)
		return false;
	const placed = typed.on !== undefined || typed.find !== undefined || typed.x !== undefined;
	if (placed) return isAddressBar(targetOf(typed, elements), elements);
	return before?.do === "key" && /^(cmd|ctrl)\+l$/.test(normalKey(before.key ?? ""));
}

/** Why these steps need a person's yes; `""`: they don't. */
export function reasonToAsk(
	ask: Ask,
	steps: readonly Step[],
	elements: readonly Element[],
	bundle: string,
	sensitive: boolean,
	browser = false,
): string {
	if (ask === "never") return "";
	if (ask === "every") return "you asked to approve every step";
	const reasons = steps
		.map((step, at) => (visits(steps, at, elements, browser) ? undefined : riskOf(step, elements, bundle)))
		.filter((each) => each !== undefined);
	if (sensitive) reasons.unshift("the agent says the steps are sensitive");
	return cut([...new Set(reasons)].join("; "), 600);
}
