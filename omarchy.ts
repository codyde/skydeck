// An Omarchy desktop (Hyprland) over SSH, as a desk drives it: Cua Driver there reads windows and presses what says it
// can be pressed; Hyprland brings windows forward and moves the pointer; `wtype` types. What Cua Driver says on Linux is
// put in the words it uses on a Mac, so every rule of the desk holds there too: what is risky, what is a password.
// Nothing is done behind a locked screen, and nothing typed into a window that isn't in front.
import { type Answer, type Driver, DriverError, driverLine } from "./driver.ts";
import { hostName } from "./host-name.ts";
import { quoted, type Ran, runOn, startOn } from "./ssh.ts";

export const CUA_LINUX = {
	version: "0.90.0",
	sha256: {
		x86_64: "da9faad6ae6d2feaa9706752774f1c12fdaefb11923d1857a89faed4c2fa83e1",
		arm64: "4bd6947012dba2bb838f978f868078c470ed7e1eb3cd49129dbad2781422432a",
	},
} as const;
const FOLDER = `$HOME/.local/share/skydeck/cua-driver-${CUA_LINUX.version}`;
export const DRIVER_THERE = `${FOLDER}/cua-driver`;

/** What a command of the desktop's needs to know, as nobody signed in to it over SSH has it. */
export const SESSION = `export XDG_RUNTIME_DIR=/run/user/$(id -u)
export DBUS_SESSION_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/bus XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=Hyprland CUA_DRIVER_RS_TELEMETRY=0
i=$(hyprctl instances -j 2>/dev/null)
export HYPRLAND_INSTANCE_SIGNATURE=$(printf %s "$i" | sed -n 's/.*"instance": *"\\([^"]*\\)".*/\\1/p' | tail -1)
export WAYLAND_DISPLAY=$(printf %s "$i" | sed -n 's/.*"wl_socket": *"\\([^"]*\\)".*/\\1/p' | tail -1)
`;

/** How long an app gets to show its first window. */
const LAUNCH_MS = 9_000;
const LOCKED = 40;
const NOT_FRONT = 41;
/** Before anything is done there: a locked screen ends it. */
const UNLOCKED = `[ "$(hyprctl locked 2>/dev/null | head -1)" = false ] || exit ${LOCKED}
`;
const DO = `d() { [ "$(hyprctl dispatch "$1" 2>&1 | head -1)" = ok ]; }
`;
/** Brings a window forward and goes on only once it is there. */
const front = (id: string) => `w=${id}
is() { [ "$(hyprctl activewindow | sed -n '1s/^Window \\([0-9a-f]*\\) .*/0x\\1/p')" = "$w" ]; }
is || { d "hl.dsp.focus({window=\\"address:$w\\"})"; for t in 1 2 3 4 5 6 7 8 9 10; do is && break; sleep 0.03; done; }
is || exit ${NOT_FRONT}
`;
const AWAKE = `hyprctl monitors | grep -q "dpmsStatus: 1" || { d 'hl.dsp.dpms({action="on"})'; sleep 1; }
`;

const ROLES: Readonly<Record<string, string>> = {
	button: "AXButton",
	"push button": "AXButton",
	"toggle button": "AXButton",
	"push button menu": "AXMenuButton",
	"check box": "AXCheckBox",
	switch: "AXCheckBox",
	"radio button": "AXRadioButton",
	"combo box": "AXComboBox",
	entry: "AXTextField",
	"spin button": "AXTextField",
	"password text": "AXSecureTextField",
	text: "AXTextArea",
	terminal: "AXTextArea",
	link: "AXLink",
	"menu item": "AXMenuItem",
	"check menu item": "AXMenuItem",
	"radio menu item": "AXMenuItem",
	static: "AXStaticText",
	label: "AXStaticText",
	paragraph: "AXStaticText",
	caption: "AXStaticText",
	heading: "AXHeading",
	image: "AXImage",
	icon: "AXImage",
	"document web": "AXWebArea",
	"document frame": "AXWebArea",
	"internal frame": "AXWebArea",
	frame: "AXWindow",
	window: "AXWindow",
	dialog: "AXWindow",
	alert: "AXWindow",
	"page tab": "AXTab",
	"page tab list": "AXTabGroup",
	"list item": "AXRow",
	"table row": "AXRow",
	"tree item": "AXRow",
	"table cell": "AXCell",
	"tool bar": "AXToolbar",
	slider: "AXSlider",
	separator: "AXSplitter",
	"scroll pane": "AXScrollArea",
	panel: "AXGroup",
	filler: "AXGroup",
	section: "AXGroup",
	grouping: "AXGroup",
	"menu bar": "AXGroup",
};
export const roleOf = (role: string): string =>
	ROLES[role] ?? `AX${role.replaceAll(/(?:^|[^a-z0-9]+)([a-z0-9])/gi, (_, first: string) => first.toUpperCase())}`;

type Row = Readonly<Record<string, unknown>>;
type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
const rows = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : []);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const number = (value: unknown): number => (typeof value === "number" ? value : 0);
const boxOf = (value: unknown): Box | undefined => {
	if (typeof value !== "object" || value === null) return undefined;
	const { x, y, w, h, width, height } = value as Row;
	return { x: number(x), y: number(y), w: number(w ?? width), h: number(h ?? height) };
};

/** A tree as Cua Driver writes it on Linux, in its words on a Mac; parts that hold others and have no name go. */
export function treeOf(tree: string, roles: ReadonlyMap<number, string>): string {
	return tree
		.split("\n")
		.flatMap((line) => {
			const found = /^(\s*[-+~] )(\[(\d+)\] )?([a-z][a-z ]*?)(?= "| = | value=| \(| \[|$)(.*)$/.exec(line);
			if (found === null) return [line];
			const [, start = "", shown = "", index, said = "", rest = ""] = found;
			const role = roleOf((index === undefined ? undefined : roles.get(Number(index))) ?? said);
			const after = rest.replace(/^ ""/, "");
			if (/^AX(Group|ScrollArea)$/.test(role) && !/"[^"]/.test(after)) return [];
			return [`${start}${shown}${role}${after}`];
		})
		.join("\n");
}

/** A window read there as a desk reads one here. */
export function stateOf(raw: Row, made: () => string): Record<string, unknown> {
	const bounds = boxOf(raw.window_bounds);
	const scale =
		bounds === undefined || bounds.w === 0 || number(raw.screenshot_width) === 0
			? undefined
			: number(raw.screenshot_width) / bounds.w;
	const found = rows(raw.elements);
	const elements = found.map((each) => {
		const frame = boxOf(each.frame);
		return {
			...each,
			role: roleOf(text(each.role)),
			...(frame === undefined || bounds === undefined || scale === undefined
				? {}
				: {
						screenshot_frame: {
							x: (frame.x - bounds.x) * scale,
							y: (frame.y - bounds.y) * scale,
							w: frame.w * scale,
							h: frame.h * scale,
						},
					}),
		};
	});
	const own = text(raw.snapshot_id);
	const roles = new Map(found.map((each) => [number(each.element_index), text(each.role)]));
	return {
		...raw,
		elements,
		// A terminal, say, tells nothing of what is in it: its picture is all there is to go by.
		...(elements.length === 0 ? { truncated: false, elements_complete: true } : {}),
		snapshot_id: own === "" ? made() : own,
		tree_markdown:
			elements.length === 0
				? "- This window doesn't say what is in it: go by its picture, with `x` and `y`."
				: treeOf(text(raw.tree_markdown), roles),
	};
}

const KEYS: Readonly<Record<string, string>> = {
	return: "Return",
	escape: "Escape",
	esc: "Escape",
	tab: "Tab",
	space: "space",
	backspace: "BackSpace",
	delete: "Delete",
	up: "Up",
	down: "Down",
	left: "Left",
	right: "Right",
	home: "Home",
	end: "End",
	pageup: "Page_Up",
	pagedown: "Page_Down",
	insert: "Insert",
	",": "comma",
	".": "period",
	"/": "slash",
	"-": "minus",
	"=": "equal",
	"[": "bracketleft",
	"]": "bracketright",
	";": "semicolon",
	"`": "grave",
};
const MODIFIERS: Readonly<Record<string, string>> = {
	cmd: "ctrl",
	command: "ctrl",
	ctrl: "ctrl",
	control: "ctrl",
	shift: "shift",
	alt: "alt",
	option: "alt",
};

/** `wtype`'s arguments for a key as an agent names it; a Mac's Command is Control there. */
export function keyArgs(key: string): string {
	const parts = key.toLowerCase().split("+");
	const last = parts.pop() ?? "";
	const name =
		KEYS[last] ?? (/^f\d{1,2}$/.test(last) ? last.toUpperCase() : /^[a-z0-9]$/.test(last) ? last : undefined);
	if (name === undefined) throw new DriverError(`There is no key “${key}” here.`);
	const held = [
		...new Set(
			parts.map((each) => {
				const mod = MODIFIERS[each];
				if (mod === undefined) throw new DriverError(`“${each}” is the window manager's key: work in the window.`);
				return mod;
			}),
		),
	];
	return [...held.map((each) => `-M ${each}`), `-k ${name}`, ...held.reverse().map((each) => `-m ${each}`)].join(" ");
}

/**
 * Types `words` into what has the focus. `wtype` gives each new character the next key there is, and the fourteenth is
 * Backspace: more than that go in as a paste, which browsers and terminals take alike, and the clipboard is put back.
 */
export function typing(words: string): string {
	if (words === "") return "true";
	const [, text = "", ends = ""] = /^([\s\S]*?)(\n*)$/.exec(words) ?? [];
	const enters = `wtype -k Return\n`.repeat(Math.min(ends.length, 5));
	if (text === "") return enters;
	const sent = `printf %s ${Buffer.from(text).toString("base64")} | base64 -d`;
	if (new Set(text).size <= 13 && !text.includes("\n")) return `${sent} | wtype -\n${enters}`;
	return `t=$(mktemp -d); y=$(wl-paste -l 2>/dev/null | head -1); z=$(wl-paste -p -l 2>/dev/null | head -1)
[ -z "$y" ] || wl-paste -n -t "$y" > "$t/y" 2>/dev/null
[ -z "$z" ] || wl-paste -p -n -t "$z" > "$t/z" 2>/dev/null
${sent} | wl-copy >/dev/null 2>&1
${sent} | wl-copy -p >/dev/null 2>&1
if is; then wtype -M shift -k Insert -m shift; sleep 0.25; c=0; else c=${NOT_FRONT}; fi
if [ -n "$y" ]; then wl-copy -t "$y" < "$t/y" >/dev/null 2>&1; else wl-copy -c; fi
if [ -n "$z" ]; then wl-copy -p -t "$z" < "$t/z" >/dev/null 2>&1; else wl-copy -p -c; fi
rm -rf "$t"; [ $c = 0 ] || exit $c
${enters}`;
}

/** The window manager's own id of a window, from its number. */
export const addressOf = (id: number): string => `0x${BigInt(Math.trunc(id)).toString(16)}`;

/** A command line that opens an app by its id, with an address; both as one word each. */
export function launchLine(app: string, url?: string): string {
	if (!/^[\w.@-]+$/.test(app) || app.startsWith("-")) throw new DriverError(`${app} can't be opened by its name.`);
	const address = url === undefined ? "" : ` '${new URL(url).href.replaceAll("'", "%27").replaceAll("\\", "%5C")}'`;
	return `gtk-launch ${app}${address}`;
}

const lua = (words: string): string => `"${words.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

type Client = {
	readonly id: number;
	readonly pid: number;
	readonly bundle: string;
	readonly title: string;
	readonly recent: number;
	readonly shown: boolean;
	/** In full screen, with nothing of its own bars. */
	readonly full: boolean;
};
type State = { readonly elements: ReadonlyMap<string, Row>; readonly bounds: Box; readonly scale: number };

export function omarchyDriver(host: string): Driver {
	const name = hostName(host);
	let turn: Promise<unknown> = Promise.resolve();
	const line = driverLine(
		() => startOn(host, `${SESSION}exec "${DRIVER_THERE}" mcp --legacy-mcp`),
		(work) => {
			const mine = turn.then(work);
			turn = mine.catch(() => undefined);
			return mine;
		},
		{ stopped: `The line to ${name} was cut. Look again.` },
	);
	const run = async (script: string): Promise<Ran> => {
		const ran = await runOn(host, `${SESSION}${DO}${script}`);
		if (ran.code === 0) return ran;
		if (ran.code === 255) throw new DriverError(`${name} can't be reached over SSH now.`);
		if (ran.code === LOCKED)
			throw new DriverError(
				`${name}'s screen is locked. Only a person unlocks it: say that you are waiting for that.`,
			);
		if (ran.code === NOT_FRONT)
			throw new DriverError("The window didn't come to the front, so nothing was typed or clicked.");
		throw new DriverError(ran.code === -1 ? `${name} didn't answer in time.` : `It didn't work on ${name}.`);
	};
	let made = 0;
	const states = new Map<number, State>();

	/** The apps there: those installed, and windows of others by what they call themselves. */
	const apps = async (): Promise<{ readonly apps: Row[]; readonly clients: Client[] }> => {
		const [{ structured }, { out }] = await Promise.all([
			line.call("list_apps", {}),
			run(`${UNLOCKED}hyprctl clients -j`),
		]);
		const listed = rows(structured.apps).filter((each) => text(each.bundle_id) !== "");
		const byWindow = new Map(
			listed.flatMap((app) =>
				rows(app.windows).map((each) => [number(each.window_id), text(app.bundle_id)] as const),
			),
		);
		const byName = new Map(listed.map((app) => [text(app.bundle_id).toLowerCase(), text(app.bundle_id)]));
		const clients = rows(JSON.parse(out)).map((each): Client => {
			const id = Number(BigInt(text(each.address)));
			const own = text(each.class);
			return {
				id,
				pid: number(each.pid),
				bundle: byName.get(own.toLowerCase()) ?? byWindow.get(id) ?? own,
				title: text(each.title),
				recent: number(each.focusHistoryID),
				full: number(each.fullscreen) === 2,
				shown: each.mapped !== false && each.hidden !== true,
			};
		});
		const extra = [...new Set(clients.map(({ bundle }) => bundle))].filter(
			(each) => each !== "" && !byName.has(each.toLowerCase()),
		);
		return { apps: [...listed, ...extra.map((each) => ({ bundle_id: each, name: each }))], clients };
	};
	const launch = async (app: string, url?: string): Promise<void> => {
		const mine = async () => (await apps()).clients.filter(({ bundle }) => bundle === app);
		const before = await mine();
		// Under something in full screen, the screensaver say, a new window would take that over.
		await run(`${UNLOCKED}pkill -f org.omarchy.screensaver
d ${quoted(`hl.dsp.exec_cmd(${lua(launchLine(app, url))})`)}`);
		// Only once it is there: looked for sooner, it would be opened a second time.
		const known = new Map(before.map(({ id, title }) => [id, title]));
		for (const until = Date.now() + (before.length === 0 ? LAUNCH_MS : LAUNCH_MS / 3); Date.now() < until; ) {
			await new Promise((resolve) => setTimeout(resolve, 150));
			const now = await mine();
			const fresh = now.find(({ id }) => !known.has(id));
			if (fresh?.full === true)
				await run(`d 'hl.dsp.window.fullscreen({mode="fullscreen",window="address:${addressOf(fresh.id)}"})'`);
			if (fresh !== undefined || now.some(({ id, title }) => known.get(id) !== title)) return;
		}
	};
	const done: Answer = { structured: { effect: "unverifiable" }, text: "sent", image: undefined };
	const act = async (id: number, script: string): Promise<Answer> => {
		await run(`${UNLOCKED}${front(addressOf(id))}${script}`);
		return done;
	};
	/** Where a step goes on the screen: its element's middle, or its point in the picture. */
	const pointOf = (id: number, args: Row): { readonly x: number; readonly y: number } | undefined => {
		const state = states.get(id);
		if (state === undefined) return undefined;
		const frame = boxOf(state.elements.get(text(args.element_token))?.frame);
		if (frame !== undefined && frame.w > 0)
			return { x: Math.round(frame.x + frame.w / 2), y: Math.round(frame.y + frame.h / 2) };
		if (typeof args.x !== "number" || typeof args.y !== "number") return undefined;
		return {
			x: Math.round(state.bounds.x + args.x / state.scale),
			y: Math.round(state.bounds.y + args.y / state.scale),
		};
	};
	const NO_POINT = "That place isn't known any more: look again.";
	const move = ({ x, y }: { readonly x: number; readonly y: number }) =>
		`d 'hl.dsp.cursor.move({x=${x},y=${y}})'\nsleep 0.05\n`;
	const press = (button: string, state: "down" | "up") =>
		`d "hl.dsp.send_key_state({mods=\\"\\",key=\\"mouse:${button}\\",state=\\"${state}\\",window=\\"address:$w\\"})"\n`;
	const clicked = (args: Row, id: number): string => {
		const at = pointOf(id, args);
		if (at === undefined) throw new DriverError(NO_POINT);
		const button = args.button === "right" ? "273" : "272";
		const times = Math.min(3, Math.max(1, number(args.count) || 1));
		return move(at) + (press(button, "down") + press(button, "up")).repeat(times);
	};

	const call = async (tool: string, args: object): Promise<Answer> => {
		const given = args as Row;
		const id = number(given.window_id);
		switch (tool) {
			case "list_apps": {
				const { apps: found } = await apps();
				return { structured: { apps: found }, text: "", image: undefined };
			}
			case "get_window_state": {
				// Read anew each time: what changed is told in the Mac driver's way only.
				const { since: _, ...rest } = given;
				await run(`${UNLOCKED}${given.include_screenshot === true ? AWAKE : ""}true`);
				const { structured: raw, image, text: said } = await line.call(tool, rest);
				made += 1;
				const structured = stateOf(raw, () => `w${made}`);
				const found = rows(structured.elements);
				if (found.length === 0 && given.include_screenshot === true && image === undefined)
					throw new DriverError("This window can't be read: it gives neither its controls nor a picture.");
				const bounds = boxOf(raw.window_bounds);
				if (bounds !== undefined) {
					const width = number(raw.screenshot_width);
					states.set(id, {
						elements: new Map(found.map((each) => [text(each.element_token), each])),
						bounds,
						scale: width > 0 && bounds.w > 0 ? width / bounds.w : (states.get(id)?.scale ?? 1),
					});
				}
				return { structured, text: said, image };
			}
			case "launch_app":
				await launch(text(given.bundle_id), Array.isArray(given.urls) ? text(given.urls[0]) : undefined);
				return done;
			case "bring_to_front":
				return act(id, "");
			case "click": {
				const element = states.get(id)?.elements.get(text(given.element_token));
				const actions = Array.isArray(element?.actions) ? element.actions.map(String) : [];
				const plain =
					given.button !== "right" && (number(given.count) || 1) === 1 && given.delivery_mode === undefined;
				if (plain && actions.some((each) => /^(press|jump|click|activate|toggle)$/i.test(each))) {
					await run(UNLOCKED);
					const answer = await line.call(tool, given).catch(() => undefined);
					if (answer !== undefined && text(answer.structured.effect) !== "refused") return answer;
				}
				return act(id, clicked(given, id));
			}
			case "type_text": {
				const first = pointOf(id, given) === undefined ? "" : `${clicked({ ...given, count: 1 }, id)}sleep 0.12\n`;
				return act(id, `${first}is || exit ${NOT_FRONT}\n${typing(text(given.text))}`);
			}
			case "press_key":
				return act(
					id,
					`${pointOf(id, given) === undefined ? "" : clicked({ ...given, count: 1 }, id)}wtype ${keyArgs(text(given.key))}`,
				);
			case "scroll": {
				const direction = text(given.direction) || "down";
				const [key, times] =
					direction === "up" || direction === "down"
						? [direction === "up" ? "Page_Up" : "Page_Down", Math.ceil(number(given.amount) / 6) || 1]
						: [direction === "left" ? "Left" : "Right", number(given.amount) || 5];
				return act(id, `for t in $(seq ${times}); do wtype -k ${key}; sleep 0.05; done`);
			}
			case "drag": {
				const from = pointOf(id, { x: given.from_x, y: given.from_y });
				const to = pointOf(id, { x: given.to_x, y: given.to_y });
				if (from === undefined || to === undefined) throw new DriverError(NO_POINT);
				const between = [0.25, 0.5, 0.75, 1].map((part) =>
					move({ x: Math.round(from.x + (to.x - from.x) * part), y: Math.round(from.y + (to.y - from.y) * part) }),
				);
				return act(id, `${move(from)}${press("272", "down")}${between.join("")}${press("272", "up")}`);
			}
			case "set_value": {
				await run(UNLOCKED);
				const answer = await line.call(tool, given).catch(() => undefined);
				if (answer !== undefined && text(answer.structured.effect) !== "refused") return answer;
				return act(
					id,
					`${clicked({ ...given, count: 1 }, id)}sleep 0.12\nwtype -M ctrl -k a -m ctrl\nis || exit ${NOT_FRONT}\n${typing(text(given.value))}`,
				);
			}
			default:
				await run(UNLOCKED);
				return line.call(tool, given);
		}
	};
	return {
		call,
		open: (bundle, { url } = {}) => launch(bundle, url),
		running: async (bundle) => {
			const { clients } = await apps();
			const pids = clients.filter((each) => each.bundle === bundle).map(({ pid }) => pid);
			return [...new Set(pids)].map((pid) => ({ pid, seen: true }));
		},
		windows: async (bundle) => {
			const { clients } = await apps();
			return clients
				.filter((each) => each.bundle === bundle && each.shown)
				.sort((a, b) => a.recent - b.recent)
				.map(({ id, pid, title }) => ({ id, pid, title }));
		},
		front: async () => (await apps()).clients.find(({ recent }) => recent === 0)?.bundle ?? "",
		close: () => line.close(),
	};
}
