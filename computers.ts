// The computers Skydeck may use, and what it may do on each: one list for the whole Pi, which every chat goes by. This
// Mac is the first (`host` ""), the others are reached over SSH. Server only; it checks no caller (`server.ts` and
// `computers-page.ts` do).
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import {
	arr,
	BACKGROUND_CONTEXT,
	bool,
	type Ctx,
	type FacetHost,
	idOf,
	invalid,
	method,
	obj,
	type PiRoamPrincipal,
	type Static,
	str,
	ThingsList,
	until,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { App, Ask, ComputerKind, Preference, Space } from "./contract.ts";
import { codeOf, log } from "./events.ts";
import { hostName } from "./host-name.ts";
import { Work } from "./live.ts";
import { messages } from "./messages.ts";
import { skydeckPlugin } from "./plugin.ts";
import { isHost, runOn } from "./ssh.ts";

/** `ask` "never": any app and no questions. */
export const Known = obj({
	host: str(),
	name: str(),
	ask: Ask,
	apps: arr(App),
	steer: bool(),
	preferences: arr(Preference),
});
export type Known = Static<typeof Known>;

const Stored = skydeckPlugin.document("computers", {
	schema: obj({ ready: bool(), list: arr(Known) }),
	version: 1,
	persist: true,
	checkpointWhen: () => true,
	initial: () => ({ ready: false, list: [] as Known[] }),
});

const Change = obj({ host: str(), known: Known });
export const Computers = skydeckPlugin.local("computers-list", {
	version: 1,
	params: {},
	members: {
		/** Whether what was set before there was a list is in it. */
		ready: bool(),
		list: arr(Known),
		/** Adds the one at `host`, called what it calls itself; one that is there already is no second one. */
		add: method(obj({ host: str() }), str()),
		remove: method(obj({ host: str() })),
		/** Writes one that is there; one removed meanwhile stays away. */
		write: method(Change),
	},
});

export const fresh = (host: string, name: string): Known => ({
	host,
	name,
	ask: "risky",
	apps: [],
	steer: false,
	preferences: [],
});

const short = (name: string) => name.split(".")[0] ?? name;
const plain = (word: string) => word.trim().toLowerCase().replaceAll("’", "'");
/** The one that is meant: by its name, its host, or the first part of either. */
export function meant<T extends { readonly name: string; readonly host: string }>(
	said: string,
	all: readonly T[],
): T | undefined {
	const word = plain(said);
	if (/^(this|the|my) (mac|computer)$/.test(word)) return all.find(({ host }) => host === "");
	const ways: readonly ((each: T) => readonly string[])[] = [
		({ name, host }) => [name, host, hostName(host)],
		({ name, host }) => [short(name), short(hostName(host))],
	];
	for (const way of ways) {
		const found = all.find((each) => way(each).some((one) => one !== "" && plain(one) === word));
		if (found !== undefined) return found;
	}
	return undefined;
}

/** What people call this Mac. */
const ownName = () =>
	new Promise<string>((resolve) =>
		execFile("/usr/sbin/scutil", ["--get", "ComputerName"], { timeout: 3_000 }, (error, out) =>
			resolve(error === null && out.trim() !== "" ? out.trim().slice(0, 100) : hostname().replace(/\.local$/, "")),
		),
	);

/** The names in the person's SSH config, to choose from; `[]`: none to be read. */
export async function nearby(file = join(homedir(), ".ssh/config")): Promise<string[]> {
	const text = await readFile(file, "utf8").catch(() => "");
	const names = [...text.matchAll(/^[ \t]*Host[ \t=]+(.+)$/gim)].flatMap(([, all = ""]) => all.trim().split(/\s+/));
	return [...new Set(names)].filter((each) => isHost(each) && !/^(github|gitlab|bitbucket)\./.test(each)).slice(0, 50);
}

/** One change after the other: each goes by what the one before left. */
let before: Promise<unknown> = Promise.resolve();
export function changeKnown(
	computers: {
		readonly list: { readonly value: readonly Known[] };
		write(args: Static<typeof Change>, ctx: Ctx<PiRoamPrincipal>): Promise<unknown>;
	},
	host: string,
	edit: (now: Known) => Partial<Known>,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<null> {
	const mine = before.then(async () => {
		const now = computers.list.value.find((each) => each.host === host);
		if (now === undefined) throw invalid("args", "skydeck: this computer isn't in Skydeck any more");
		await computers.write({ host, known: { ...now, ...edit(now) } }, ctx);
		return null;
	});
	before = mine.catch(() => undefined);
	return mine;
}

export function serveList(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Computers, (_params, self) => {
		const stored = self.document(Stored);
		const runtime = self.registry(ServerRuntime);
		let ended = false;
		/** What each place had set by itself goes in once: its apps and preferences. What takes the asking away doesn't. */
		const gather = async (ctx: Ctx<PiRoamPrincipal>) => {
			const pi = await (await ctx.get(Things, {})).pi({}, ctx);
			const { rows } = await until((await ctx.get(Workspace, { workspace: pi })).children, () => true, ctx);
			const list: Known[] = [fresh("", await ownName())];
			for (const { workspace, name } of rows.filter(({ kind }) => kind === Space.name)) {
				const things = await ctx.get(ThingsList, { workspace, kind: ComputerKind.name, from: "here" });
				for (const row of (await until(things.list, () => true, ctx)).rows) {
					const work = await ctx.get(Work, { computer: idOf(ComputerKind, row)! });
					const own = await until(work.before, () => true, ctx);
					let at = list.find(({ host: each }) => each === own.host);
					if (at === undefined) {
						at = fresh(own.host, name);
						list.push(at);
					}
					at.apps.push(...own.apps.filter(({ bundle }) => !at.apps.some((each) => each.bundle === bundle)));
					at.preferences.push(
						...own.preferences.filter(({ text }) => !at.preferences.some((each) => each.text === text)),
					);
				}
			}
			await stored.change((draft) => {
				if (draft.ready) return;
				draft.ready = true;
				draft.list = [...list, ...draft.list.filter(({ host }) => !list.some((each) => each.host === host))];
			}, ctx);
			log(`${list.length} computers in the list`);
		};
		const begin = async (tries = 0): Promise<void> => {
			if (ended || stored.value.ready) return;
			try {
				await runtime.value.host.root(gather, BACKGROUND_CONTEXT);
			} catch (error) {
				log(`the computers weren't listed: ${codeOf(error)}`);
				if (!ended && tries < 20) setTimeout(() => void begin(tries + 1), 500);
			}
		};
		self.open(
			async () => {
				// Beside: it reads places that open this.
				setTimeout(() => void begin(), 0);
			},
			() => {
				ended = true;
			},
		);
		return {
			ready: self.derive([stored], ([{ ready }]) => ready),
			list: self.derive([stored], ([{ list }]) => list),
			add: async ({ host: at }, ctx) => {
				if (!isHost(at))
					throw invalid("args", "skydeck: no SSH host", { message: messages.message("remoteNoHost") });
				const own = await runOn(at, "uname -n", 8_000);
				const name = own.code === 0 && /^[\w.-]{1,60}$/.test(own.out.trim()) ? own.out.trim() : hostName(at);
				let called = name;
				await stored.change((draft) => {
					// By what it calls itself: `studio` and `me@studio` are one computer.
					const there = draft.list.find((each) => each.host === at || (each.host !== "" && each.name === name));
					if (there !== undefined) called = there.name;
					else draft.list.push(fresh(at, name));
				}, ctx);
				log("a computer over SSH added");
				return called;
			},
			remove: async ({ host: at }, ctx) => {
				if (at === "") throw invalid("args", "skydeck: this Mac stays");
				await stored.change((draft) => {
					draft.list = draft.list.filter((each) => each.host !== at);
				}, ctx);
				log("a computer over SSH removed");
				return null;
			},
			write: async ({ host: at, known }, ctx) => {
				await stored.change((draft) => {
					draft.list = draft.list.map((each) => (each.host === at ? { ...known, host: at } : each));
				}, ctx);
				return null;
			},
		};
	});
}
