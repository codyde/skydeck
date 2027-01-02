// Cua Driver (https://github.com/trycua/cua, MIT) as this plugin talks to it: its MCP server over stdio, one JSON
// message a line. On macOS it hands the calls to CuaDriver.app, which holds the Accessibility and Screen Recording
// permissions. Started at the first call, started again after it ends. Knows nothing of what is allowed.
import { type ChildProcessWithoutNullStreams, execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

export type Answer = {
	readonly structured: Record<string, unknown>;
	readonly text: string;
	readonly image: string | undefined;
};

/** The driver as the computer uses it: a test gives its own. */
export type Driver = {
	call(tool: string, args: object): Promise<Answer>;
	/**
	 * Opens an app in front, as a click on its Dock icon does, or a web address in it. `fresh`: another process of it,
	 * where those running are none a person can see; `window`: a browser is asked for a new window.
	 */
	open(
		bundle: string,
		how?: { readonly url?: string; readonly fresh?: boolean; readonly window?: boolean },
	): Promise<void>;
	/**
	 * The app's processes, as macOS itself has them: the driver's own list can miss the person's when a program runs more
	 * of the same app. `seen`: whether a person could see a window of it (a browser run by tests has none).
	 */
	running(bundle: string): Promise<readonly Running[]>;
	/** The app's windows, the one used last first, where a process may have several apps' windows. */
	windows?(bundle: string): Promise<readonly { readonly id: number; readonly pid: number; readonly title: string }[]>;
	/** The screens, each without its menu bar and Dock, in points from the first one's top left. */
	screens?(): Promise<readonly { readonly x: number; readonly y: number; readonly w: number; readonly h: number }[]>;
	/** The bundle of the app in front; `""`: not known. */
	front(): Promise<string>;
	close(): void;
};

/** One process of an app. */
export type Running = { readonly pid: number; readonly seen: boolean };

/** A call the driver refused or couldn't do, in its words. */
export class DriverError extends Error {}

const CALL_MS = 20_000;

type Message = {
	readonly id?: number;
	readonly error?: { readonly message?: string };
	readonly result?: {
		readonly isError?: boolean;
		readonly structuredContent?: Record<string, unknown>;
		readonly content?: readonly { readonly type: string; readonly text?: string; readonly data?: string }[];
	};
};

const NOT_INSTALLED =
	"Cua Driver isn't installed on this Mac. A person can install it from this Computer's live view in Pi, under " +
	"“Get this Mac ready”.";

/** Where Cua Driver is; `undefined`: nowhere. */
export function driverBinary(): string | undefined {
	// A test on a whole Pi names its stand-in.
	if (process.env.SKYDECK_TEST_DRIVER !== undefined) return process.env.SKYDECK_TEST_DRIVER;
	const places = [join(homedir(), ".local/bin/cua-driver"), "/Applications/CuaDriver.app/Contents/MacOS/cua-driver"];
	return places.find((each) => existsSync(each));
}

function binary(): string {
	const found = driverBinary();
	if (found === undefined) throw new DriverError(NOT_INSTALLED);
	return found;
}

type Child = {
	readonly child: ChildProcessWithoutNullStreams;
	readonly request: (method: string, params: object) => Promise<Message>;
};

/**
 * What it answers while another call is under way, or while it still checks its permissions just after it started:
 * nothing was done, so asking again is safe.
 */
const BUSY = /call is in progress|call still stopping|turn is in progress|permissions_pending/i;
const BUSY_MS = 4_000;

/**
 * Runs `work` when the calls before it are over, whoever's: Cua Driver takes one at a time and refuses the next. One
 * refused all the same (another program's call is under way) is asked again for a moment.
 */
export function turns(): <T>(work: () => Promise<T>, most?: number) => Promise<T> {
	let before: Promise<unknown> = Promise.resolve();
	return (work, most = BUSY_MS) => {
		const mine = before.then(async () => {
			for (const until = Date.now() + most; ; ) {
				try {
					return await work();
				} catch (error) {
					if (!(error instanceof DriverError) || !BUSY.test(error.message) || Date.now() >= until) throw error;
					await new Promise((resolve) => setTimeout(resolve, 60));
				}
			}
		});
		before = mine.catch(() => undefined);
		return mine;
	};
}
/** This Mac's. */
export const oneAtATime = turns();

/** One line to a Cua Driver, wherever `launch` starts it; its calls take turns as `inTurn` has it. */
export function driverLine(
	launch: () => ChildProcessWithoutNullStreams,
	inTurn: <T>(work: () => Promise<T>) => Promise<T>,
	words: { readonly stopped: string; readonly helped?: (text: string) => string },
): { call(tool: string, args: object): Promise<Answer>; close(): void } {
	let running: Promise<Child> | undefined;
	let child: ChildProcessWithoutNullStreams | undefined;

	const start = async (): Promise<Child> => {
		const started = launch();
		child = started;
		const waiting = new Map<number, { resolve: (message: Message) => void; reject: (error: Error) => void }>();
		let last = 0;
		const ended = () => {
			if (child === started) {
				child = undefined;
				running = undefined;
			}
			for (const { reject } of waiting.values()) reject(new DriverError(words.stopped));
			waiting.clear();
		};
		started.on("error", ended);
		started.on("exit", ended);
		started.stdin.on("error", ended);
		started.stderr.resume();
		createInterface({ input: started.stdout }).on("line", (line) => {
			let message: Message;
			try {
				message = JSON.parse(line) as Message;
			} catch {
				return; // not a message
			}
			if (message.id === undefined) return;
			waiting.get(message.id)?.resolve(message);
			waiting.delete(message.id);
		});
		const request = (method: string, params: object) =>
			new Promise<Message>((resolve, reject) => {
				last += 1;
				const id = last;
				const timer = setTimeout(() => {
					waiting.delete(id);
					reject(new DriverError(`Cua Driver didn't answer ${method} in time.`));
				}, CALL_MS);
				const settle =
					<T>(then: (value: T) => void) =>
					(value: T) => {
						clearTimeout(timer);
						then(value);
					};
				waiting.set(id, { resolve: settle(resolve), reject: settle(reject) });
				started.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
			});
		await request("initialize", {
			protocolVersion: "2025-06-18",
			capabilities: {},
			clientInfo: { name: "skydeck", version: "0.3.0" },
		});
		started.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
		return { child: started, request };
	};

	return {
		call: (tool, args) =>
			inTurn(async () => {
				const once = async (name: string, given: object): Promise<Answer> => {
					running ??= start().catch((error: unknown) => {
						running = undefined;
						throw error;
					});
					const { request } = await running;
					const { error, result } = await request("tools/call", { name, arguments: given });
					const content = result?.content ?? [];
					const text = content.map((each) => each.text ?? "").join("\n");
					if (error !== undefined || result === undefined) throw new DriverError(error?.message ?? "No answer.");
					if (result.isError === true) throw new DriverError(words.helped?.(text) ?? text);
					return {
						structured: result.structuredContent ?? {},
						text,
						image: content.find(({ type }) => type === "image")?.data,
					};
				};
				try {
					return await once(tool, args);
				} catch (error) {
					// The driver's app outlives this process and closes the session with it: opened again, nothing was done yet.
					const { session } = args as { readonly session?: string };
					if (!(error instanceof DriverError && /start_session/.test(error.message)) || session === undefined)
						throw error;
					await once("start_session", { session });
					return await once(tool, args);
				}
			}),
		close() {
			child?.kill();
		},
	};
}

/** Where a Mac's driver runs: this one, or another over SSH (`mac-there.ts`). */
export type Place = {
	readonly launch: () => ChildProcessWithoutNullStreams;
	readonly inTurn: <T>(work: () => Promise<T>) => Promise<T>;
	/** Runs one of macOS's own programs there; what it says, and it throws when that failed. */
	readonly run: (program: string, args: readonly string[], most: number) => Promise<string>;
	readonly stopped: string;
	readonly helped: (text: string) => string;
	/** What must hold before anything is done there. */
	readonly before?: () => Promise<void>;
	/** macOS tells a command over SSH little of other apps: which is in front, the driver says. */
	readonly told?: boolean;
};

const HERE: Place = {
	launch: () => spawn(binary(), ["mcp", "--legacy-mcp"], { stdio: ["pipe", "pipe", "pipe"] }),
	inTurn: (work) => oneAtATime(work),
	run: (program, args, timeout) =>
		new Promise((resolve, reject) =>
			execFile(program, [...args], { timeout }, (error, out) => (error === null ? resolve(out) : reject(error))),
		),
	stopped: "Cua Driver stopped. Look again.",
	helped,
};

export function cuaDriver(place: Place = HERE): Driver {
	const line = driverLine(place.launch, place.inTurn, place);
	/** What macOS says of the running apps; `""`: nothing. */
	const asked = (args: readonly string[]) => place.run("/usr/bin/lsappinfo", args, 3_000).catch(() => "");
	const self: Driver = {
		call: async (tool, args) => {
			await place.before?.();
			return line.call(tool, args);
		},
		open: async (bundle, { url, fresh = false, window = false } = {}) => {
			if (TEST()) return;
			await place.before?.();
			const args = [...(fresh || window ? ["-n"] : []), "-b", bundle];
			// Handed to the browser already running, which opens the window itself.
			const rest = window
				? ["--args", "--new-window", ...(url === undefined ? [] : [url])]
				: url === undefined
					? []
					: [url];
			await place.run("/usr/bin/open", [...args, ...rest], 20_000).catch(() => undefined);
		},
		running: async (bundle) => {
			if (TEST())
				return (await listed(self))
					.filter((each) => each.bundle_id === bundle)
					.map(({ pid }) => ({ pid, seen: true }));
			// A bundle id, and nothing `lsappinfo` could take for more.
			if (!/^[\w.-]+$/.test(bundle)) return [];
			const found = (await asked(["find", `bundleid=${bundle}`])).match(ASN) ?? [];
			const told = await Promise.all(found.map((each) => asked(["info", "-only", "pid,ApplicationType", each])));
			return told.flatMap(runningOf);
		},
		screens: async () => {
			if (TEST()) return [{ x: 0, y: 30, w: 1440, h: 830 }];
			const script =
				"ObjC.import('AppKit'); const all = $.NSScreen.screens; const top = all.objectAtIndex(0).frame.size.height; const out = []; for (let i = 0; i < all.count; i++) { const f = all.objectAtIndex(i).visibleFrame; out.push([f.origin.x, top - f.origin.y - f.size.height, f.size.width, f.size.height]); } JSON.stringify(out)";
			const told = await place.run("/usr/bin/osascript", ["-l", "JavaScript", "-e", script], 5_000).catch(() => {
				throw new DriverError("The screens can't be told.");
			});
			return (JSON.parse(told) as [number, number, number, number][]).map(([x, y, w, h]) => ({ x, y, w, h }));
		},
		front: async () => {
			if (TEST() || place.told === true) return (await listed(self)).find(({ active }) => active)?.bundle_id ?? "";
			const [front] = (await asked(["front"])).match(ASN) ?? [];
			if (front === undefined) return "";
			return /"CFBundleIdentifier"="([^"]+)"/.exec(await asked(["info", "-only", "bundleid", front]))?.[1] ?? "";
		},
		close: () => line.close(),
	};
	return self;
}

/** A test on a whole Pi never asks or opens anything on the Mac: its stand-in for the driver knows the apps. */
const TEST = () => process.env.SKYDECK_TEST_DRIVER !== undefined;
type Listed = { readonly bundle_id: string; readonly pid: number; readonly active: boolean };
const listed = async (driver: Driver) =>
	((await driver.call("list_apps", {})).structured.apps ?? []) as readonly Listed[];

/** An app as Launch Services names it. */
const ASN = /ASN:0x[0-9a-f]+-0x[0-9a-f]+/gi;

/** One process, from what `lsappinfo info -only pid,ApplicationType` says of it; over SSH it says so in other words. */
export function runningOf(told: string): Running[] {
	const pid = Number.parseInt(/(?:"pid"|\bpid )= ?(\d+)/.exec(told)?.[1] ?? "", 10);
	return Number.isNaN(pid) ? [] : [{ pid, seen: !/(?:"ApplicationType"|\btype)="BackgroundOnly"/.test(told) }];
}

/** The driver's words, with what a person does about a missing permission. */
function helped(text: string): string {
	if (!/permission/i.test(text)) return text;
	return `${text}\nA person must allow Cua Driver under Accessibility and Screen Recording (this Computer's live view in Pi has the buttons).`;
}
