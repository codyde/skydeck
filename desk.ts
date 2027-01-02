// One computer at work: looks at a window of an allowed app and takes steps in it. Every rule is kept here, on the
// server, whatever a model or a tool asks: only allowed apps, nothing while stopped, steps only against the view they
// were chosen from, never into a password field, and risky steps only with a person's yes to exactly those steps.
//
// Made for few model turns, which are what takes time (a look here takes about 40 ms): a batch may name what it acts on
// by its words and so go through windows nobody has seen yet, waits for things to appear by itself, and answers with
// what changed only.
import { createHash } from "node:crypto";
import type { Ahead, App, Ask, Entry, Look, RunArgs, Shot, Step } from "./contract.ts";
import type { Driver } from "./driver.ts";
import { codeOf } from "./events.ts";
import { LEAD_MS, middle, Way } from "./glide.ts";
import { hud as deck } from "./hud.ts";
import { comesLate, everyday, FIRST_PAGE, isSettings, NOT_EVERYDAY, pageAt } from "./pages.ts";
import { placeOf, placing, screenOf } from "./place.ts";
import {
	describe,
	type Element,
	isManagerPage,
	isManagers,
	isPersons,
	isPi,
	isSecret,
	managerOf,
	neverAllowed,
	PI,
	persons,
	reasonToAsk,
	riskOf,
	targetOf,
	visits,
} from "./risk.ts";
import { isBrowser, isChromium, onlyNamed, openable, type ScoutStep } from "./scout.ts";
import {
	type Box,
	changesOf,
	type Elements,
	elementsAfter,
	finding,
	hasControls,
	isDiff,
	lean,
	moved,
	number,
	readable,
	readableChanges,
	rows,
	says,
	text,
} from "./screen.ts";
import { inSight, type Placed } from "./sight.ts";

/** What a desk reads and writes outside itself. */
export type DeskParts = {
	/** Whether it is another computer than this Mac. */
	readonly elsewhere?: () => boolean;
	readonly driver: Driver;
	/** Names the driver's session (its cursor and its snapshots). */
	readonly session: string;
	readonly settings: () => {
		readonly paused: boolean;
		readonly ask: Ask;
		readonly apps: readonly App[];
		/** Full control: any app but the never allowed ones, and no questions. */
		readonly full: boolean;
		/** Whether Pi's own window may be operated. */
		readonly steer?: boolean;
	};
	readonly show: (shot: Shot) => void;
	readonly log: (entry: Entry) => void;
	/** What kind of work took how long, and how it failed: no names, for the events. */
	readonly trace?: (kind: string, ms: number, failed?: string) => void;
};

/** A refusal in words the agent reads. */
export class Refused extends Error {}

/** `opened`: just now, for this read: its content is still coming. */
type Window = { readonly pid: number; readonly id: number; readonly title: string; readonly opened?: true };
type Seen = {
	/** The driver's snapshot. */
	readonly view: string;
	readonly app: App;
	readonly window: Window;
	readonly elements: Elements;
	/** The window's text beyond its elements: labels without a number. */
	readonly loose: string;
	/** Whether the driver left elements out: a password field may be among them. */
	readonly partial: boolean;
	/** The window on the screen, in points. */
	readonly frame: Box | undefined;
	/** The picture's size in pixels; undefined for a read without one. */
	readonly size: { readonly w: number; readonly h: number } | undefined;
};
type Read = { readonly seen: Seen; readonly raw: Record<string, unknown>; readonly image: string | undefined };

/** A page of Pi's, by its title. */
const PI_TITLE = /\bPi Roam\b/i;
/** Whether a window is Pi's, in its own app or a browser: what is the person's to press there stays theirs. */
const showsPi = ({ app, window, elements }: Seen): boolean =>
	isPi(app.bundle) ||
	(isBrowser(app.bundle) &&
		(PI_TITLE.test(window.title) ||
			[...elements.values()].some(({ role, names }) => role === "AXWebArea" && PI_TITLE.test(names[0] ?? ""))));
const STEER_FIRST =
	"This page shows Pi, which is off limits until the person turns on “Steer Pi” in Skydeck settings (the gear beside Skydeck in the sidebar).";
const SHOWS_PI = "This window shows Pi, where approvals are given: agents never see or operate it.";
const STOPPED = "not done: a person pressed Stop";
/** How much of a window's text one look gives. */
const TEXT_MAX = 14_000;
/** How much of it goes with what a person said, when it was opened while they spoke. */
const AHEAD_MAX = 9_000;
/** How many elements the driver reads: a busy window has several hundred. */
const ELEMENTS_MAX = 1_500;
/** The least and the most an app gets to react before the look after steps. */
const SETTLE_MIN_MS = 150;
const SETTLE_MAX_MS = 1_000;
const POLL_MS = 60;
/** How long a step waits for the words it names to appear. */
const FIND_MS = 4_000;
const FIND_STILL_MS = 1_500;
/** The longest one wait takes. */
const WAIT_MAX_MS = 5_000;
/** How long the agent waits for a person who took over, before it says so and stops. */
const YIELD_MAX_MS = 60_000;
/** Steps that change nothing under their hands. */
const PASSIVE: ReadonlySet<Step["do"]> = new Set(["wait", "until", "point"]);
const UNTIL_QUIET_MS = 10_000;
/** How long a window that answered a step must stand still before a wait for it is over. */
const RESTED_MS = 450;
/** A wait up to this long is only for a window to stand still, whether it answered or not. */
const WAIT_SHORT_MS = 1_200;
/** How long one that hasn't answered yet is given: a page may take a moment before anything of it shows. */
const ANSWER_MS = 2_000;
/** The same for a web page: not every browser says that one is on its way. */
const PAGE_MS = 3_000;
/** How long a window may stand still before what was waited for in it is given up on. */
const STILL_MS = 6_000;
/** How long a window without a change counts as quiet. */
const QUIET_MS = 800;
/** How long an app gets to open its first window: started cold it takes a few seconds. */
const OPEN_MS = 8_000;
/** And ahead of a person still speaking. */
const AHEAD_OPEN_MS = 2_500;
const APPROVALS_MAX = 50;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const why = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Roles whose click some apps ignore in the background: tried again in front when nothing happened. */
const SHY = /^AX(StaticText|Row|Cell|Group|Image|OutlineRow)$/;

const NO_DECK = {
	tell: () => undefined,
	used: () => undefined,
	on: false,
	glides: false,
	held: false,
	turn: 0,
} as const;

export class Desk {
	readonly #parts: DeskParts;
	/** What this Mac shows of the work; of another computer's nothing: its windows aren't on this screen. */
	get #hud(): Pick<typeof deck, "tell" | "used" | "on" | "turn" | "glides" | "held"> {
		return this.#parts.elsewhere?.() === true ? NO_DECK : deck;
	}
	#seen: Seen | undefined;
	#lines = 0;
	#stops = 0;
	#lastImage = "";
	/** When the person last said something new: what is only being waited for ends then. */
	#hurriedAt = 0;
	/** What they said last, and the apps doubted since because it only names something after them. */
	#said = "";
	readonly #doubted = new Set<string>();
	/** Whether the window was last read with its picture. */
	#pictured = false;
	/** The window brought forward last, in which run. */
	#raised = { id: 0, turn: -1 };
	readonly #way = new Way();
	/** Sets the pointer off to the next step's, once it has landed. */
	#onward: ReturnType<typeof setTimeout> | undefined;
	/** Whether a click is on its way that the pointer has yet to show. */
	#pressing = false;
	/** Whether the driver draws a pointer of its own. */
	#driverDraws = true;
	/** What the agent typed last, and in which window, until it clicks or presses a key. */
	#typed = { window: 0, text: "" };
	/** The questions a person said yes to, each used once. */
	readonly #approved = new Set<string>();
	/** One look or run at a time: there is one Mac. */
	#queue: Promise<unknown> = Promise.resolve();

	constructor(parts: DeskParts) {
		this.#parts = parts;
	}

	see(args: { readonly app?: string; readonly open?: string }): Promise<Look> {
		return this.#inTurn(async () => {
			this.#checkRunning();
			const app = await this.#meant(args.app);
			this.#hud.tell({ type: "status", mood: "acting", text: `Looking at ${app.name}` });
			if (args.open !== undefined && isSettings(app.bundle)) {
				const page = pageAt(args.open);
				if (page === undefined) throw new Refused(NOT_EVERYDAY);
				await this.#parts.driver.open(app.bundle, { url: page });
				await pause(700);
				const there = await this.#settled(await this.#read(app, false), RESTED_MS, 3_000);
				await this.#raise(there.seen.window, there.seen.app);
				return this.#whole(there, null);
			}
			if (args.open !== undefined) {
				if (!/^https?:\/\//i.test(args.open)) throw new Refused("`open` takes an http or https address.");
				await this.#openIn(app, args.open);
				this.#note(`Opened ${args.open} in ${app.name}`, true);
				await pause(400);
				const loaded = await this.#settled(await this.#read(app, false), QUIET_MS, 5_000);
				await this.#raise(loaded.seen.window, loaded.seen.app);
				return this.#whole(loaded, null);
			}
			const read = await this.#read(app, true);
			await this.#raise(read.seen.window, read.seen.app);
			return this.#whole(read, null);
		});
	}

	/** The apps there are to name: every one but the never allowed, or those a person allowed. */
	async apps(): Promise<string[]> {
		const { apps, full, steer } = this.#parts.settings();
		if (!full) return [...apps.map(({ name }) => name), ...(steer === true ? [PI.name] : [])];
		const { structured } = await this.#call("list_apps", {});
		return rows(structured.apps)
			.filter((each) => !neverAllowed(text(each.bundle_id), steer))
			.map((each) => text(each.name));
	}

	/** Ahead of a person still speaking: brings an app forward and reads it; `""`: reads the one in front. */
	glance(name: string): Promise<Ahead> {
		return this.#inTurn(async () => {
			this.#checkRunning();
			if (name === "") {
				// What they look at as they begin: read as it is, nothing brought forward.
				const front = await this.#parts.driver.front();
				const app = await this.#allowedApp(front || "nothing");
				// System Settings is never turned to another page for this: they may be on one of their own.
				const window = isSettings(app.bundle) ? await this.#front(app) : undefined;
				const { seen, raw } =
					window === undefined
						? await this.#read(app, false)
						: await this.#readWindow(app, window, false, undefined);
				return this.#ahead(seen, text(raw.tree_markdown));
			}
			const app = await this.#allowedApp(name);
			// Only a moment for one without a window: the agent's own work waits behind this.
			await this.#window(app, AHEAD_OPEN_MS);
			const { seen, raw } = await this.#read(app, false);
			await this.#raise(seen.window, seen.app);
			this.#note(`Opened ${seen.app.name} while you spoke`, true);
			return this.#ahead(seen, text(raw.tree_markdown));
		});
	}

	/**
	 * Ahead of a person still speaking: opens one thing in the window last read, or scrolls it. Only what is sure to do no
	 * more than that (`openable`), looked up again as the window is now, whatever was asked and whatever full control allows.
	 */
	nudge(step: ScoutStep): Promise<Ahead> {
		return this.#inTurn(async () => {
			this.#checkRunning();
			const before = this.#seen;
			if (before === undefined) throw new Refused("No window yet.");
			this.#checkAllowed(before.app);
			if (this.#parts.settings().ask === "every" && !this.#parts.settings().full)
				throw new Refused("Every step is asked.");
			if ("site" in step) {
				if (!isBrowser(before.app.bundle)) throw new Refused("No browser in front.");
				await this.#openIn(before.app, `https://${step.site}/`);
				this.#note(`Opened ${step.site} while you spoke`, true);
				await pause(400);
				await this.#settled(await this.#read(before.app, false), 500, 4_000);
				const opened = await this.#read(before.app, false);
				return this.#ahead(opened.seen, text(opened.raw.tree_markdown));
			}
			if (this.#hud.held) throw new Refused("The user is at it themselves.");
			const { seen } = await this.#read(before.app, false);
			// In Pi only where the person lets agents steer it, and never while something there is theirs to answer.
			if (showsPi(before) && "click" in step && [...seen.elements.values()].some(isPersons))
				throw new Refused("Pi asks them something.");
			const taken: Step =
				"click" in step
					? { do: "click", on: openable(seen.elements, seen.frame).get(step.click)?.index ?? -1 }
					: { do: "scroll", direction: step.scroll };
			if (taken.on === -1) throw new Refused("It isn't there any more, or does more than open.");
			await this.#glide(taken, seen);
			await this.#take(taken, seen);
			this.#note(`${capital(describe(taken, [...seen.elements.values()]))} while you spoke`, true);
			await pause(POLL_MS);
			await this.#settled(await this.#read(seen.app, false), 0, 700);
			const after = await this.#read(seen.app, false);
			return this.#ahead(after.seen, text(after.raw.tree_markdown));
		});
	}

	async #ahead(seen: Seen, tree: string): Promise<Ahead> {
		this.#keep(seen);
		this.#told = seen;
		const words = `${await this.#beside(seen)}${lean(readable(tree, seen.elements, seen.frame))}`;
		return {
			view: seen.view,
			app: seen.app.name,
			browser: isBrowser(seen.app.bundle),
			title: seen.window.title,
			items: [...openable(seen.elements, seen.frame).keys()],
			text: words.length > AHEAD_MAX ? `${words.slice(0, AHEAD_MAX)}\n… cut` : words,
		};
	}

	/** What a person is asked about `args`. Without a view, about the app's front window as it is now. */
	async plan(args: RunArgs) {
		const seen =
			args.view === undefined
				? await this.#inTurn(async () => {
						this.#checkRunning();
						const known = await this.#known(args);
						return known ?? this.#keep((await this.#read(await this.#meant(args.app), false)).seen);
					})
				: this.#current(args.view);
		const { ask, full } = this.#parts.settings();
		const elements = [...seen.elements.values()];
		const steps = args.steps.map((step) => this.#aimed(step, seen) ?? step);
		const because = reasonToAsk(
			full ? "never" : ask,
			steps,
			elements,
			seen.app.bundle,
			args.sensitive === true,
			isBrowser(seen.app.bundle),
		);
		if (because !== "") this.#hud.tell({ type: "status", mood: "waiting", text: "Needs your yes" });
		return {
			app: seen.app.name,
			steps: steps.map((step) => describe(step, elements)).join(", then ") + this.#written(steps, seen),
			because,
			key: keyOf(args, seen.app),
		};
	}

	/** What was typed in the window just before a lone click: a person approving “Send” sees what is sent. */
	#written(steps: readonly Step[], seen: Seen): string {
		if (steps.length !== 1 || steps[0]?.do !== "click" || this.#typed.window !== seen.window.id) return "";
		return this.#typed.text === "" ? "" : `, with “${this.#typed.text}” typed before`;
	}

	approve(key: string): void {
		if (this.#approved.size >= APPROVALS_MAX) this.#approved.clear();
		this.#approved.add(key);
	}

	/** Whether a person said yes to `key`; a yes counts once. */
	take(key: string): boolean {
		return this.#approved.delete(key);
	}

	/** They said something new: a wait under way ends, so the agent hears it at once. */
	hurry(said = "", cut = true): void {
		if (cut) this.#hurriedAt = Date.now();
		this.#said = said;
		this.#doubted.clear();
	}

	/** Stops the steps under way, and what waits its turn, without closing the computer. */
	stop(): void {
		this.#stops += 1;
		this.#approved.clear();
	}

	run(args: RunArgs): Promise<{ report: string; look: Look | null }> {
		const stops = this.#stops;
		const stopped = () => this.#stops !== stops || this.#parts.settings().paused;
		return this.#inTurn(async () => {
			this.#checkRunning();
			if (stopped()) return { report: STOPPED, look: null };
			const known = await this.#known(args);
			const base =
				args.view === undefined
					? (known ?? this.#keep((await this.#read(await this.#meant(args.app), true)).seen))
					: this.#current(args.view);
			this.#checkAllowed(base.app);
			const { full, ask } = this.#parts.settings();
			const elements = [...base.elements.values()];
			const because = reasonToAsk(
				full ? "never" : ask,
				args.steps.map((step) => this.#aimed(step, base) ?? step),
				elements,
				base.app.bundle,
				args.sensitive === true,
				isBrowser(base.app.bundle),
			);
			const approved = because !== "" && this.take(keyOf(args, base.app));
			if (because !== "" && !approved) throw new Refused(`A person must approve these steps first: ${because}.`);
			// Checked before the first step, so a bad batch does nothing.
			for (const step of args.steps) checkStep(step, base);

			await this.#raise(base.window, base.app);
			/** The steps as they were aimed, for what a Return after them does. */
			const aimed = args.steps.map((step) => this.#aimed(step, base) ?? step);
			const report: string[] = [];
			let mark: Shot["mark"] = null;
			// Read since by something else: its numbers are looked up anew, each meaning what it did then.
			let now = base === this.#seen ? base : this.#keep((await this.#again(base, base)).seen);
			/** Whether a step was taken since `now` was read. */
			let dirty = false;
			for (const [index, asked] of args.steps.entries()) {
				const line = (said: string) => report.push(`${index + 1}. ${said}`);
				let words = describe(asked, []);
				const began = Date.now();
				const trace = (failed?: string) => this.#parts.trace?.(asked.do, Date.now() - began, failed);
				try {
					if (stopped()) throw new Stopped();
					if (!PASSIVE.has(asked.do) && this.#hud.held) {
						const took = await this.#yield(stopped);
						if (stopped()) throw new Stopped();
						if (took === undefined) {
							line("not done: the user is using the computer themselves. Say what is left, and wait for them");
							break;
						}
						report.push(
							`(The user used the computer themselves for ${Math.max(1, Math.round(took / 1_000))} s here.)`,
						);
						// Where the keyboard goes may be another place now.
						if (
							(asked.do === "type" || asked.do === "key") &&
							asked.find === undefined &&
							asked.on === undefined
						) {
							line("not done: look where the keyboard goes now, after the user was at it");
							break;
						}
						this.#raised = { id: 0, turn: -1 };
						now = (await this.#again(now, base)).seen;
						dirty = false;
					}
					const placed = placing(asked);
					if (placed !== undefined) {
						this.#hud.tell({ type: "status", mood: "acting", text: capital(words) });
						await this.#place(placed.where, placed.app, now.app);
						dirty = true;
						line(`${words}: done`);
						this.#note(capital(words), true);
						trace();
						continue;
					}
					if (asked.do === "until" && asked.find === undefined) {
						this.#hud.tell({ type: "status", mood: "acting", text: capital(words) });
						now = await this.#rested(now, base, Math.min(asked.ms ?? 5_000, UNTIL_QUIET_MS), stopped, dirty);
						dirty = false;
						line(`${words}: done`);
						trace();
						if (this.#hurriedAt > began) break;
						continue;
					}
					if (asked.do === "until") {
						this.#hud.tell({ type: "status", mood: "acting", text: capital(words) });
						const { seen, met } = await this.#until(asked, now, base, stopped);
						now = seen;
						dirty = false;
						line(
							`${words}: ${met ? "done" : this.#hurriedAt > began ? "left, as the user said something new" : Date.now() - began >= (asked.ms ?? 20_000) ? "still waiting when the time was up" : "it didn't, and the window stands still: look at what is there instead"}`,
						);
						trace(met ? undefined : "never showed");
						if (!met) break;
						continue;
					}
					let step = asked;
					if (asked.find !== undefined) {
						const found = await this.#find(asked.find, now, base, dirty, stopped);
						now = found.seen;
						dirty = false;
						step = { ...asked, on: found.element.index };
					} else if (dirty && isSettings(now.app.bundle)) {
						// The page may be another since the last step.
						now = (await this.#again(now, base)).seen;
						dirty = false;
						if (asked.on !== undefined) step = { ...asked, on: sameNow(asked.on, base, now) };
					} else if (asked.on !== undefined) {
						step = { ...asked, on: sameNow(asked.on, base, now) };
					}
					// A point is one of the last picture: the reads between steps have none.
					const pointed = (step.on === undefined && step.x !== undefined) || step.do === "drag";
					if (pointed && !this.#pictured) now = (await this.#read(now.app, true)).seen;
					const all = [...now.elements.values()];
					words = describe(step, all);
					checkStep(step, now);
					// Found on the way, so nobody could be asked before: a risky one stops the batch here.
					const risk =
						full || approved || ask === "never" || visits(aimed, index, all, isBrowser(now.app.bundle))
							? undefined
							: riskOf(step, all, now.app.bundle);
					if (risk !== undefined) {
						line(
							`${words}: not done, it needs a person's yes (${risk}). Send this step again from the view below`,
						);
						break;
					}
					this.#hud.tell({ type: "status", mood: "acting", text: capital(words) });
					// A step may have opened another window: the person sees that one too.
					await this.#raise(now.window, now.app);
					await this.#glide(
						step,
						now,
						now === base
							? args.steps.slice(index + 1)
							: args.steps.slice(index + 1).filter(({ on }) => on === undefined),
					);
					if (step.do === "wait") {
						now = await this.#rested(now, base, Math.min(step.ms ?? 500, WAIT_MAX_MS), stopped, dirty);
						dirty = false;
						line(`${words}: done`);
						trace();
						// What they just said may change what comes next.
						if (this.#hurriedAt > began) break;
						continue;
					}
					let said = await this.#inFront(step, now);
					if (step.do === "type" || step.do === "set") {
						const before = this.#typed.window === now.window.id && step.do === "type" ? this.#typed.text : "";
						this.#typed = {
							window: now.window.id,
							text: [before, step.text ?? ""].filter((each) => each !== "").join(" / "),
						};
					} else if (step.do === "click" || step.do === "key") {
						this.#typed = { window: 0, text: "" };
					}
					mark = markOf(step, now) ?? mark;
					dirty = step.do !== "point";
					if (dirty && isShy(step, all)) {
						// Only a plain click on a label or a row: a second one there does no harm.
						const after = await this.#settled(await this.#again(now, now), 0, 500);
						// Against the window as it was before the click, not against a read in between.
						const same = showSame(after.seen, now);
						if (same && riskOf(step, all, now.app.bundle) === undefined && !stopped()) {
							await this.#take({ ...step, front: true }, { ...now, elements: after.seen.elements });
							said = "sent, in front (nothing changed in the background)";
						}
					}
					line(`${words}: ${said}`);
					this.#note(capital(words), true);
					trace();
				} catch (error) {
					clearTimeout(this.#onward);
					this.#pressing = false;
					if (error instanceof Stopped) {
						line(STOPPED);
						this.#note("Stopped by a person", false);
						return { report: report.join("\n"), look: null };
					}
					trace(codeOf(error));
					line(`${words}: FAILED, the steps after it were not taken. ${why(error)}`);
					this.#note(`${capital(words)}: failed`, false);
					break;
				}
			}
			// The steps were taken whatever the look says: its failure is reported, never thrown.
			try {
				const after = await this.#settled(await this.#again(base, base), 0, SETTLE_MAX_MS);
				const look = await this.#after(
					args.view === undefined && known === undefined ? undefined : base,
					after.seen,
					mark,
				);
				this.#hud.tell({ type: "status", mood: "thinking", text: "Thinking…" });
				return { report: report.join("\n"), look };
			} catch (error) {
				report.push(`Couldn't look afterwards: ${why(error)}`);
				return { report: report.join("\n"), look: null };
			}
		});
	}

	/** The installed app called `name` (or with that bundle id), refused when never allowed. */
	async find(name: string): Promise<App> {
		const { structured } = await this.#call("list_apps", {});
		const wanted = name.trim().toLowerCase();
		const apps = rows(structured.apps).map((each) => ({ bundle: text(each.bundle_id), name: text(each.name) }));
		const app =
			apps.find(({ bundle }) => bundle.toLowerCase() === wanted) ??
			apps.find((each) => each.name.toLowerCase() === wanted.replace(/\.app$/, ""));
		if (app === undefined) {
			const near = apps.filter((each) => each.name.toLowerCase().includes(wanted)).map((each) => each.name);
			throw new Refused(
				`No app called ${name} here.${near.length > 0 ? ` Near: ${near.slice(0, 8).join(", ")}.` : ""}`,
			);
		}
		if (isPi(app.bundle) && this.#parts.settings().steer !== true) {
			throw new Refused(
				"Pi is off limits until the person turns on “Steer Pi” in Skydeck settings (the gear beside Skydeck in the sidebar).",
			);
		}
		if (neverAllowed(app.bundle, this.#parts.settings().steer)) {
			throw new Refused(`${app.name} is never operated by an agent: it holds secrets, permissions or approvals.`);
		}
		return app;
	}

	/** Forgets the window last seen: its steps are refused until the next look. */
	forget(): void {
		this.#seen = undefined;
		this.#approved.clear();
	}

	#inTurn<T>(work: () => Promise<T>): Promise<T> {
		const turn = this.#queue.then(work);
		this.#queue = turn.catch(() => undefined);
		return turn;
	}

	#call(tool: string, args: object) {
		return this.#parts.driver.call(tool, { ...args, session: this.#parts.session });
	}

	#note(words: string, ok: boolean): void {
		this.#lines += 1;
		this.#parts.log({ id: this.#lines, at: Date.now(), text: words.slice(0, 300), ok });
	}

	#keep(seen: Seen): Seen {
		this.#seen = seen;
		return seen;
	}

	#checkRunning(): void {
		if (this.#parts.settings().paused) {
			throw new Refused("A person stopped this computer. End your turn: only they can resume it.");
		}
	}

	/** The window the agent was shown last: what its [numbers] are of, also when it only names the app. */
	#told: Seen | undefined;

	/** That window, for steps with [numbers] and no view, in the same app; undefined: they name no number, or none was shown. */
	async #known(args: RunArgs): Promise<Seen | undefined> {
		const told = this.#told;
		if (args.view !== undefined || told === undefined || !args.steps.some(({ on }) => on !== undefined))
			return undefined;
		const app = args.app === undefined ? told.app : await this.#meant(args.app);
		if (app.bundle !== told.app.bundle) return undefined;
		// Another window of the app by now: what is there is read, and a number may be refused.
		return (await this.#front(app))?.id === told.window.id ? told : undefined;
	}

	#current(view: string): Seen {
		if (view === "" || this.#seen?.view !== view) {
			throw new Refused("That view is no longer the current one: look again, or give `app` and use `find`.");
		}
		return this.#seen;
	}

	/** Refuses an app whose permission a person has taken back since it was seen. */
	#checkAllowed(app: App): void {
		const { apps, full, steer } = this.#parts.settings();
		if (steer === true && isPi(app.bundle)) return;
		if (!neverAllowed(app.bundle) && (full || apps.some(({ bundle }) => bundle === app.bundle))) return;
		throw new Refused(`${app.name} isn't allowed here any more.`);
	}

	/**
	 * The app an agent names. Holds it back, once, from an app they only said in the name of something else ("the Lighthouse theme
	 * plug-in"): it is brought up in front of them, and is seldom where that is.
	 */
	async #meant(name: string | undefined): Promise<App> {
		const app = await this.#allowedApp(name);
		const front = this.#seen?.app;
		if (name === undefined || front === undefined || front.bundle === app.bundle) return app;
		if (this.#doubted.has(app.bundle) || !onlyNamed(this.#said, app.name)) return app;
		this.#doubted.add(app.bundle);
		throw new Refused(
			`They didn't ask for the app ${app.name}: they said “${this.#said.slice(0, 300)}”, where ${app.name} is part of a name. Look where such a thing lives: in ${front.name}, which they have in front, another window in sight, or a site. If it can only be in the app ${app.name}, do this again.`,
		);
	}

	async #allowedApp(name: string | undefined): Promise<App> {
		const { apps, full, steer } = this.#parts.settings();
		const known = apps.map((each) => each.name).join(", ") || "none yet";
		if (name === undefined) {
			if (this.#seen === undefined) throw new Refused(`Say which app.${full ? "" : ` Allowed: ${known}.`}`);
			return this.#allowedApp(this.#seen.app.bundle);
		}
		const wanted = name
			.trim()
			.toLowerCase()
			.replace(/\.app$/, "");
		if (["pi", PI.name.toLowerCase(), PI.bundle].includes(wanted)) return steer === true ? PI : this.find(PI.bundle);
		const app = apps.find((each) => each.bundle.toLowerCase() === wanted || each.name.toLowerCase() === wanted);
		// Any installed app; `find` refuses the never allowed ones.
		if (app === undefined && full) return this.find(name);
		if (app === undefined || neverAllowed(app.bundle)) {
			throw new Refused(`${name} isn't allowed here. Allowed: ${known}. Ask with computer_ask_app.`);
		}
		return app;
	}

	/** Names in the window last read, as speech recognition may hear them: short ones, controls' and titles'. */
	names(): string[] {
		const found = new Set<string>();
		for (const { role, names } of this.#seen?.elements.values() ?? []) {
			const name = (names[0] ?? "").replaceAll(/\s+/g, " ").trim();
			if (role === "AXWindow" || role === "AXMenuBarItem" || name.length < 3 || name.length > 45) continue;
			if (/[\p{L}]/u.test(name) && name.split(" ").length <= 6) found.add(name);
		}
		return [...found];
	}

	/** The app's processes a person could see, and whether it only runs without a screen (`hidden`: a program's tests). */
	async #running(app: App): Promise<{ readonly pids: readonly number[]; readonly hidden: boolean }> {
		// By process: names repeat between apps, a bundle id doesn't.
		const all = await this.#parts.driver.running(app.bundle);
		const pids = all.filter(({ seen }) => seen).map(({ pid }) => pid);
		return { pids, hidden: all.length > 0 && pids.length === 0 };
	}

	/** Opens a web address in the app, bringing it forward where the driver can't do it behind the others. */
	async #openIn(app: App, url: string): Promise<void> {
		const { hidden } = await this.#running(app);
		if (!hidden && (await this.#front(app)) !== undefined) {
			try {
				await this.#call("launch_app", { bundle_id: app.bundle, urls: [url] });
				return;
			} catch (error) {
				if (!/background_unavailable/.test(why(error))) throw error;
			}
		}
		await this.#parts.driver.open(app.bundle, { url, fresh: hidden });
	}

	/** The app's front window, if it has one. */
	async #front(app: App): Promise<Window | undefined> {
		return (await this.#fronts(app))[0];
	}

	/** The window last worked in, of each app: gone back to also from another desktop, where it is in full screen. */
	readonly #worked = new Map<string, number>();

	/** The app's windows, the front one first. */
	async #fronts(app: App): Promise<readonly Window[]> {
		if (this.#parts.driver.windows !== undefined) return this.#parts.driver.windows(app.bundle);
		const { pids } = await this.#running(app);
		const found = await Promise.all(
			pids.map(async (pid) => rows((await this.#call("list_windows", { pid })).structured.windows)),
		);
		const all = found.flat();
		const last = all.find(
			(each) => number(each.window_id) === this.#worked.get(app.bundle) && each.is_on_screen !== true,
		);
		// With the app in front they see its windows here, and mean those.
		const back = last !== undefined && (await this.#parts.driver.front().catch(() => "")) !== app.bundle;
		const first = (each: object) => Number(back && each === last);
		return all
			.filter((each) => !isStrip(each, all) && !isBubble(each, all))
			.filter((each) => each.kind === undefined && (each.layer === 0 || each.layer === 8))
			.filter((each) => each.is_on_screen === true || text(each.title) !== "")
			.sort(
				(a, b) =>
					first(b) - first(a) ||
					Number(b.is_on_screen === true) - Number(a.is_on_screen === true) ||
					number(b.z_index) - number(a.z_index),
			)
			.map((each) => ({ pid: number(each.pid), id: number(each.window_id), title: text(each.title) }));
	}

	/** System Settings' window, on a page agents may use: it opens where it was left, which may be another. */
	async #everydayPage(app: App): Promise<Window | undefined> {
		const allowed = async () => {
			const window = await this.#front(app);
			if (window === undefined) return undefined;
			return this.#readWindow(app, window, false, undefined).then(
				({ seen }) => (seen.view === "" ? undefined : window),
				() => undefined,
			);
		};
		const now = await allowed();
		if (now !== undefined) return now;
		await this.#parts.driver.open(app.bundle, { url: FIRST_PAGE });
		for (const until = Date.now() + OPEN_MS; Date.now() < until; await pause(200)) {
			const there = await allowed();
			if (there !== undefined) return { ...there, opened: true };
		}
		throw new Refused(NOT_EVERYDAY);
	}

	/** The app's front window. One without any is opened, in front if it takes that; `most`: how long that may take. */
	async #window(app: App, most = OPEN_MS): Promise<Window> {
		const open = isSettings(app.bundle) ? await this.#everydayPage(app) : await this.#front(app);
		if (open !== undefined) return open;
		const { pids, hidden } = await this.#running(app);
		const began = Date.now();
		// Not running: started behind the others, and raised once read. Running without a window: only in front will it do.
		if (pids.length === 0 && !hidden) await this.#call("launch_app", { bundle_id: app.bundle });
		else await this.#parts.driver.open(app.bundle, { fresh: hidden });
		let asked = 0;
		while (Date.now() - began < most) {
			await pause(150);
			const window = await this.#front(app);
			if (window !== undefined) return { ...window, opened: true };
			const waited = Date.now() - began;
			if (asked === 0 && waited > 1_500) {
				asked = 1;
				await this.#parts.driver.open(app.bundle);
			} else if (asked === 1 && waited > 3_000 && isChromium(app.bundle)) {
				asked = 2;
				await this.#parts.driver.open(app.bundle, { window: true });
			}
		}
		throw new Refused(`${app.name} has no window open, and opening one didn't work.`);
	}

	/** Reads window `window`; another app's that shows Pi is refused: there the agent could answer its own questions. */
	/** Pi in another app's window: in a browser it is steered as Pi's own, where the person lets it; else nobody's to see. */
	#checkPi(app: App, title: string): void {
		if (isPi(app.bundle) || !PI_TITLE.test(title)) return;
		if (!isBrowser(app.bundle)) throw new Refused(SHOWS_PI);
		if (this.#parts.settings().steer !== true) throw new Refused(STEER_FIRST);
	}

	async #readWindow(app: App, window: Window, picture: boolean, since: Seen | undefined, tries = 0): Promise<Read> {
		this.#checkPi(app, window.title);
		const { structured: raw, image } = await this.#call("get_window_state", {
			pid: window.pid,
			window_id: window.id,
			tree_format: "both",
			max_elements: ELEMENTS_MAX,
			include_screenshot: picture,
			screenshot_format: "jpeg",
			screenshot_quality: 60,
			max_image_dimension: 1280,
			...(since === undefined ? {} : { since: since.view }),
		});
		this.#checkPi(app, text(raw.window_title));
		this.#pictured = picture && image !== undefined;
		const diff = since !== undefined && isDiff(raw);
		const elements = elementsAfter(diff ? since.elements : undefined, raw);
		// At every read, as a click may lead from one page to another.
		const loose = diff ? looseAfter(since.loose, changesOf(raw)) : looseOf(text(raw.tree_markdown));
		const title = text(raw.window_title) || window.title;
		if (isSettings(app.bundle) && text(raw.snapshot_id) !== "" && !everyday(title, loose)) {
			// What tells this page from the one under Privacy comes a moment after its title.
			if (!comesLate(title) || tries >= 4) throw new Refused(NOT_EVERYDAY);
			await pause(250);
			return this.#readWindow(app, window, picture, undefined, tries + 1);
		}
		if (isManagerPage(elements.values(), elements)) {
			throw new Refused("This tab shows a password manager: agents never see or operate one.");
		}
		const size =
			number(raw.screenshot_width) > 0
				? { w: number(raw.screenshot_width), h: number(raw.screenshot_height) }
				: undefined;
		const bounds = raw.window_bounds as Record<string, unknown> | undefined;
		const seen: Seen = {
			view: text(raw.snapshot_id),
			app,
			window: { ...window, title: text(raw.window_title) || window.title },
			elements,
			loose,
			partial: raw.truncated === true || raw.elements_complete === false,
			frame:
				bounds === undefined
					? since?.frame
					: { x: number(bounds.x), y: number(bounds.y), w: number(bounds.width), h: number(bounds.height) },
			size: size ?? (diff ? since.size : undefined),
		};
		return { seen, raw, image };
	}

	/** Reads the app's front window whole: once it has loaded, when it was opened for this. */
	async #read(app: App, picture: boolean): Promise<Read> {
		const window = await this.#window(app);
		if (window.opened === true) {
			const first = await this.#read(app, false).catch(() => undefined);
			if (first !== undefined) await this.#settled(first, 700, 5_000);
			return this.#read(app, picture);
		}
		const read = await this.#readWindow(app, window, picture, undefined);
		// A note laid over the window, with nothing to press in it: the window under it is meant.
		const note = window.title === "" && read.seen.view !== "" && !hasControls(read.seen.elements);
		const under = note
			? (await this.#fronts(app)).find(({ id, title }) => id !== window.id && title !== "")
			: undefined;
		if (under !== undefined) {
			const main = await this.#readWindow(app, under, picture, undefined);
			if (main.seen.view !== "" && hasControls(main.seen.elements)) return main;
		}
		if (read.seen.view !== "") return read;
		// A tip or popover in front has no controls of its own: the driver names the window it belongs to.
		const host = number(read.raw.ax_host_window_id);
		if (host !== 0 && host !== window.id) {
			const behind = await this.#readWindow(app, { pid: window.pid, id: host, title: "" }, picture, undefined);
			if (behind.seen.view !== "") return behind;
		}
		// What lies in front may be nothing but a cover macOS or the app lays over its window: the next one that has a name
		// and can be read is the one they see.
		for (const next of (await this.#fronts(app))
			.filter(({ id, title }) => id !== window.id && title !== "")
			.slice(0, 2)) {
			const below = await this.#readWindow(app, next, picture, undefined);
			if (below.seen.view !== "") return below;
		}
		this.#seen = undefined;
		throw new Refused(`${app.name}'s front window can't be read now. Wait a moment and look again.`);
	}

	/** Reads the app again, as what changed since `base` while the same window is in front. */
	async #again(now: Seen, base: Seen): Promise<Read> {
		const front = await this.#front(now.app);
		if (front !== undefined && front.id === base.window.id) {
			const read = await this.#readWindow(now.app, front, false, base);
			if (read.seen.view !== "") return read;
		}
		return this.#read(now.app, false);
	}

	/** Reads until two reads are alike for `quiet` ms, for `most` at the longest. */
	async #settled(first: Read, quiet: number, most: number): Promise<Read> {
		const started = Date.now();
		let last = first;
		let since = started;
		while (Date.now() - started < most) {
			await pause(POLL_MS);
			const next = await this.#again(last.seen, first.seen);
			if (!alike(last, next)) since = Date.now();
			last = next;
			const still = Date.now() - since;
			if (still >= quiet && Date.now() - started >= SETTLE_MIN_MS && still >= POLL_MS) break;
		}
		return last;
	}

	/** The element that says `words`, waited for a little: the app may still be opening it. */
	async #find(words: string, now: Seen, base: Seen, dirty: boolean, stopped: () => boolean) {
		// Something was just done, which may still bring it up; else it is there soon, or not at all.
		const until = Date.now() + (dirty ? FIND_MS : FIND_STILL_MS);
		let seen = dirty ? (await this.#again(now, base)).seen : now;
		let since = Date.now();
		for (;;) {
			const found = finding(words, seen.elements, seen.frame);
			if (typeof found !== "string") return { seen, element: found };
			if (stopped()) throw new Stopped();
			// In a window that stands still it seldom comes later: better said at once than waited for.
			const still = Date.now() - since > FIND_STILL_MS && !isBusy(seen, now);
			if (still || Date.now() > until || found.startsWith("several")) throw new Refused(`${capital(found)}.`);
			await pause(POLL_MS * 2);
			const next = (await this.#again(seen, base)).seen;
			if (!showSame(seen, next)) since = Date.now();
			seen = next;
		}
	}

	/** Waits until the window says (or no longer says) the step's words, or without any, until it is quiet. */
	async #until(step: Step, now: Seen, base: Seen, stopped: () => boolean) {
		const started = Date.now();
		const most = step.ms ?? 20_000;
		// What a still window doesn't say yet it seldom says later: better looked at than waited for.
		const still = step.ms !== undefined && step.ms > 20_000 ? step.ms : STILL_MS;
		let last = await this.#again(now, base);
		let since = Date.now();
		for (;;) {
			if (stopped()) throw new Stopped();
			const met = says(step.find ?? "", last.seen.elements, last.seen.loose) !== (step.gone === true);
			const over = Date.now() - started >= most || Date.now() - since >= still || this.#hurriedAt > started;
			if (met || over) return { seen: last.seen, met };
			await pause(Date.now() - started < 3_000 ? POLL_MS * 2 : 300);
			const next = await this.#again(last.seen, base);
			if (!alike(last, next)) since = Date.now();
			last = next;
		}
	}

	/**
	 * The window once what was done to it has settled: changed since `before`, and still again. The agent says how long at
	 * most; it can't know how long it takes, and guesses high.
	 */
	async #rested(
		before: Seen,
		base: Seen,
		most: number,
		stopped: () => boolean,
		/** Whether a step was taken since `before`: else there is nothing to answer, only to settle. */
		acted = true,
	): Promise<Seen> {
		const started = Date.now();
		// A window on its way (a page that closes, one just opening) can't be read for a moment: that is no failure of a wait.
		const read = (now: Seen) => this.#again(now, base).catch(() => undefined);
		const patience = isBrowser(before.app.bundle) ? PAGE_MS : ANSWER_MS;
		let seen = before;
		let since = started;
		for (;;) {
			const next = await read(seen);
			if (next === undefined || !showSame(seen, next.seen)) since = Date.now();
			seen = next?.seen ?? seen;
			const took = Date.now() - started;
			if (took >= most || stopped() || this.#hurriedAt > started) return seen;
			const answered = !acted || most <= WAIT_SHORT_MS || (!showSame(before, seen) && !isBusy(seen, before));
			if (Date.now() - since >= RESTED_MS && (answered || took >= patience)) return seen;
			await pause(Math.min(POLL_MS * 2, Math.max(0, most - took)));
		}
	}

	/** `step` with the number of what its words find in `seen`; undefined when they find nothing there yet. */
	#aimed(step: Step, seen: Seen): Step | undefined {
		if (step.find === undefined || step.do === "until") return step;
		const found = finding(step.find, seen.elements, seen.frame);
		return typeof found === "string" ? undefined : { ...step, on: found.index };
	}

	/** The look after steps: what changed since `base` when the agent has it, else the window whole. */
	async #after(base: Seen | undefined, now: Seen, mark: Shot["mark"]): Promise<Look> {
		if (base === undefined || base.window.id !== now.window.id)
			return this.#whole(await this.#read(now.app, true), mark);
		const read = await this.#readWindow(now.app, now.window, true, base);
		// Once numbers moved, those the agent knows are wrong: it gets them all anew.
		if (read.seen.view === "" || !isDiff(read.raw) || moved(read.raw))
			return this.#whole(await this.#read(now.app, true), mark);
		const changes = readableChanges(changesOf(read.raw), read.seen.elements, read.seen.frame);
		// Most of it changed: whole is shorter to read than what went and what came.
		if (changes.length > TEXT_MAX / 2) return this.#whole(await this.#read(now.app, true), mark);
		const same = read.image === undefined || read.image === this.#lastImage;
		const words =
			changes === ""
				? same
					? "Nothing changed in the window."
					: "Only the picture changed."
				: `Changed since ${base.view} (+ new, ~ changed, - gone; other [numbers] still hold):\n${changes}`;
		return this.#look(read, words, mark, !same);
	}

	/** Each process's app, as the driver last listed them. */
	#whose = new Map<number, App>();

	/** The windows they had in sight in this session of work, by number. */
	readonly #met = new Set<number>();

	/** A line on the other windows they see, before a window's own text; `""`: none, or not to be told. */
	async #beside(seen: Seen): Promise<string> {
		// Another computer's has its own ways; and it is a help, never worth a failure.
		if (this.#parts.driver.windows !== undefined) return "";
		try {
			const { structured } = await this.#call("list_windows", {});
			const shown = rows(structured.windows).filter(
				(each) => each.layer === 0 && (each.is_on_screen === true || text(each.title) !== ""),
			);
			if (shown.some(({ pid }) => !this.#whose.has(number(pid)))) {
				const { structured: listed } = await this.#call("list_apps", {});
				this.#whose = new Map(
					rows(listed.apps).map((each) => [
						number(each.pid),
						{ bundle: text(each.bundle_id), name: text(each.name) },
					]),
				);
			}
			const { apps, full, steer } = this.#parts.settings();
			const placed = shown.flatMap((each): Placed[] => {
				const bounds = each.bounds as Record<string, unknown> | undefined;
				if (bounds === undefined) return [];
				const whose = this.#whose.get(number(each.pid));
				const app = whose?.name || text(each.app_name);
				// What a window is called is theirs to show: of an app the agent may not use, only that it is there.
				const told =
					whose !== undefined &&
					!neverAllowed(whose.bundle, steer) &&
					(full || isPi(whose.bundle) || apps.some(({ bundle }) => bundle === whose.bundle));
				const box = { x: number(bounds.x), y: number(bounds.y), w: number(bounds.width), h: number(bounds.height) };
				return [
					{
						id: number(each.window_id),
						app,
						title: told ? text(each.title) : "",
						box,
						z: each.is_on_screen === true ? number(each.z_index) : -1,
					},
				];
			});
			const line = inSight(placed, seen.window.id, this.#met);
			return line === "" ? "" : `${line}\n`;
		} catch {
			return "";
		}
	}

	/** Moves a window to a part of its screen: the front one of `name`, or of the app worked in. */
	async #place(where: string, name: string, worked: App): Promise<void> {
		const { driver } = this.#parts;
		if (driver.screens === undefined) throw new Refused("Windows can't be placed on this computer.");
		const app = name === "" ? worked : await this.#allowedApp(name);
		const window = await this.#window(app);
		await this.#raise(window, app);
		const bounds = async () => {
			const { structured } = await this.#call("list_windows", { pid: window.pid });
			const at = rows(structured.windows).find((each) => number(each.window_id) === window.id)?.bounds as
				| Record<string, unknown>
				| undefined;
			return at && { x: number(at.x), y: number(at.y), w: number(at.width), h: number(at.height) };
		};
		const now = await bounds();
		const area = now && screenOf(now, await driver.screens());
		if (area === undefined) throw new Error("its screen can't be told");
		const { x, y, w, h } = placeOf(where, area);
		const frame = { x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) };
		await this.#call("set_window_frame", { pid: window.pid, window_id: window.id, ...frame });
	}

	async #whole(read: Read, mark: Shot["mark"]): Promise<Look> {
		const pictured = read.image === undefined ? await this.#read(read.seen.app, true) : read;
		const { seen, raw } = pictured;
		const all = `${await this.#beside(seen)}${lean(readable(text(raw.tree_markdown), seen.elements, seen.frame))}`;
		const words = all.length > TEXT_MAX ? `${all.slice(0, TEXT_MAX)}\n… cut: use the picture for the rest` : all;
		return this.#look(pictured, words, mark, true);
	}

	#look({ seen, image }: Read, words: string, mark: Shot["mark"], picture: boolean): Look {
		this.#keep(seen);
		this.#told = seen;
		if (image !== undefined) {
			this.#lastImage = image;
			this.#parts.show({ app: seen.app.name, title: seen.window.title, image, mark });
		}
		return {
			view: seen.view,
			app: seen.app.name,
			title: seen.window.title,
			text: words,
			image: picture ? (image ?? null) : null,
		};
	}

	/**
	 * Brings a window forward, so the person sees what is done there: once a run and window, so one they put another
	 * window over stays where they put it. The steps don't need it: a window that won't come is worked in all the same.
	 */
	async #raise(window: Window, app: App): Promise<void> {
		this.#hud.used();
		if (this.#raised.id === window.id && this.#raised.turn === this.#hud.turn) return;
		this.#raised = { id: window.id, turn: this.#hud.turn };
		this.#worked.set(app.bundle, window.id);
		this.#hud.tell({ type: "window", id: window.id });
		// macOS may take a second to go to another desktop: the app comes along while the steps begin. Its exact window
		// only where it has several.
		const { driver } = this.#parts;
		if (driver.windows === undefined && !isPi(app.bundle)) {
			const [front, windows] = await Promise.all([
				driver.front().catch(() => ""),
				this.#call("list_windows", { pid: window.pid }).catch(() => undefined),
			]);
			const titled = rows(windows?.structured.windows).filter((each) => each.layer === 0 && text(each.title) !== "");
			if (front !== app.bundle && titled.length === 1) {
				void driver.open(app.bundle).catch(() => undefined);
				return;
			}
		}
		await this.#stay(window, app);
	}

	/** Draws around what a step acts on, while the Mac shows it. */
	/**
	 * Brings the pointer to what a step is for, and answers as it lands. Then it sets out for the next step's, while the
	 * desk still reads what this one did: it is often there already when that step's turn comes.
	 */
	async #glide(step: Step, seen: Seen, later: readonly Step[] = []): Promise<void> {
		this.#cursor();
		if (!this.#hud.glides || step.do === "point") this.#ring(step, seen);
		clearTimeout(this.#onward);
		if (!this.#hud.glides) return;
		// The step before was done sooner than it landed.
		if (this.#pressing) this.#press();
		// It left the screen when the last run ended.
		if (this.#way.turn !== this.#hud.turn) this.#way.anew(this.#hud.turn);
		const boxOf = (each: Step | undefined): Box | undefined => {
			if (each === undefined || !["click", "type", "set", "point", "scroll", "drag"].includes(each.do))
				return undefined;
			const aimed = this.#aimed(each, seen);
			if (aimed === undefined) return undefined;
			return targetOf(aimed, [...seen.elements.values()])?.screen ?? pointOf(aimed, seen);
		};
		const box = boxOf(step);
		if (box === undefined) return;
		const touches = step.do === "click" || step.do === "type" || step.do === "set";
		const [next, then] = later.slice(0, 2).map(boxOf);
		const set = (to: Box, on: Box | undefined) => {
			const { ms, tell } = this.#way.go(middle(to));
			if (!tell) return ms;
			this.#hud.tell({ type: "glide", ...middle(to), ...(on && { next: middle(on) }), for: ms / 1000 });
			return ms;
		};
		const ms = set(box, next);
		this.#pressing = touches;
		this.#onward = setTimeout(() => {
			if (touches) this.#press();
			if (next !== undefined) set(next, then);
		}, ms);
		await pause(Math.max(0, ms - LEAD_MS));
	}

	#press(): void {
		this.#pressing = false;
		this.#hud.tell({ type: "press" });
	}

	/** Waits while the person uses the Mac; how long that was, undefined when they go on and on. */
	async #yield(stopped: () => boolean): Promise<number | undefined> {
		const began = Date.now();
		clearTimeout(this.#onward);
		this.#pressing = false;
		while (this.#hud.held) {
			if (stopped()) return 0;
			if (Date.now() - began > YIELD_MAX_MS) return undefined;
			await pause(80);
		}
		return Date.now() - began;
	}

	/** One pointer on the screen: the driver's goes where the Mac helper draws one. */
	#cursor(): void {
		if (this.#parts.elsewhere?.() === true) return;
		const enabled = !this.#hud.glides;
		// Said before every step, as it takes no time: the driver forgets it with a session that was quiet or ended.
		if (enabled && this.#driverDraws) return;
		this.#driverDraws = enabled;
		// Before the step that follows, as the driver takes calls in their order. An older driver has no such call.
		void this.#call("set_agent_cursor", { enabled }).catch(() => undefined);
	}

	#ring(step: Step, seen: Seen): void {
		if (!this.#hud.on || !(step.do === "click" || step.do === "type" || step.do === "set" || step.do === "point"))
			return;
		const box = targetOf(step, [...seen.elements.values()])?.screen ?? pointOf(step, seen);
		if (box === undefined) return;
		const pointed = step.do === "point";
		if (pointed) this.#hud.used(true);
		this.#hud.tell({ type: "ring", ...box, ...(pointed ? { label: step.text ?? "" } : {}), for: pointed ? 6 : 0.6 });
	}

	/** Has the window in front, and leaves it there. */
	async #stay(window: Window, app: App): Promise<void> {
		const { driver } = this.#parts;
		const bring = () => this.#call("bring_to_front", { pid: window.pid, window_id: window.id });
		if (driver.windows !== undefined) return void (await bring().catch(() => undefined));
		// The driver takes a second to say so of one that is in front already, or has something small of its own over it.
		const there = async () => {
			const [front, [first]] = await Promise.all([
				driver.front().catch(() => ""),
				this.#fronts(app).catch((): readonly Window[] => []),
			]);
			return front === app.bundle && first?.id === window.id;
		};
		if (await there()) return;
		const comes = async (most: number) => {
			for (const until = Date.now() + most; Date.now() < until; await pause(60)) if (await there()) return true;
			return false;
		};
		// The app's own first window comes with the app.
		if ((await this.#fronts(app).catch((): readonly Window[] => []))[0]?.id === window.id) {
			await driver.open(app.bundle).catch(() => undefined);
			if (await comes(500)) return;
		}
		try {
			await bring();
			return;
		} catch {
			if (await there()) return;
		}
		// On a desktop of its own, as in full screen, the driver can't reach it: macOS itself goes there with the app.
		await driver.open(app.bundle).catch(() => undefined);
		if (await comes(700)) return;
		// It went to another of its windows: every app lists them all in its Window menu.
		const from = (await this.#fronts(app).catch(() => [])).find(({ id }) => id !== window.id);
		if (from === undefined || window.title === "") return;
		const path = ["Window", window.title];
		await this.#call("invoke_menu", { pid: from.pid, window_id: from.id, path }).catch(() => undefined);
		await comes(1_200);
	}

	/** Takes a step, once more in front where the app takes nothing behind the others: nothing was done before that. */
	async #inFront(step: Step, seen: Seen): Promise<string> {
		// The driver goes there and back for each such step: with the app in front to stay, it needn't.
		if (step.front === true) await this.#stay(seen.window, seen.app);
		try {
			return await this.#take(step, seen);
		} catch (error) {
			const again = step.front !== true && ["click", "type", "key", "scroll", "drag"].includes(step.do);
			if (!again || !/background_unavailable/.test(why(error))) throw error;
			await this.#stay(seen.window, seen.app);
			return `${await this.#take({ ...step, front: true }, seen)}, in front`;
		}
	}

	/** Takes one step; answers what the driver says of its effect. */
	async #take(step: Step, seen: Seen): Promise<string> {
		if (!["key", "type", "set"].includes(step.do)) return this.#taking(step, seen);
		this.#hud.tell({ type: "keys", on: true });
		try {
			return await this.#taking(step, seen);
		} finally {
			this.#hud.tell({ type: "keys", on: false });
		}
	}

	async #taking(step: Step, seen: Seen): Promise<string> {
		if (step.do === "point") return this.#hud.on ? "shown on the screen" : "not shown: nothing draws on that screen";
		const { pid, id: window_id } = seen.window;
		const target = step.on === undefined ? undefined : seen.elements.get(step.on);
		const at =
			target !== undefined
				? { element_token: target.token }
				: step.x !== undefined && step.y !== undefined
					? { x: step.x, y: step.y }
					: {};
		if (step.on !== undefined && target === undefined) throw new Error("it is gone");
		const how = step.front === true ? { delivery_mode: "foreground" } : {};
		// The desk looks for itself afterwards: the driver needn't wait for a window to open.
		const base = { pid, window_id, post_action_wait: "none", ...how };
		const { structured, text: said } = await (() => {
			switch (step.do) {
				case "click":
					return this.#call("click", { ...base, ...at, button: step.button ?? "left", count: step.count ?? 1 });
				case "type":
					return this.#call("type_text", { ...base, ...at, text: step.text ?? "", literal: true });
				case "set":
					return this.#call("set_value", { pid, window_id, ...at, value: step.text ?? "" });
				case "key":
					return this.#call("press_key", { ...base, ...at, key: normalForDriver(step.key ?? "") });
				case "menu":
					return this.#call("invoke_menu", { pid, window_id, path: step.path ?? [] });
				case "scroll":
					return this.#call("scroll", {
						...base,
						...at,
						direction: step.direction ?? "down",
						amount: step.amount ?? 5,
					});
				case "drag":
					return this.#call("drag", { ...base, from_x: step.x, from_y: step.y, to_x: step.toX, to_y: step.toY });
				case "wait":
				case "until":
					throw new Error("waiting is no action");
			}
		})();
		const effect = text(structured.effect);
		if (effect === "refused" || effect === "suspected_noop") throw new Error(said);
		return effect === "confirmed" ? "done" : "sent";
	}
}

/**
 * Whether a window is the empty strip macOS lays over the top of one in full screen or beside another: untitled, as
 * wide, and over its top edge or right above it, with nothing in it. The window under it is the one a person sees.
 */
export function isStrip(window: Record<string, unknown>, all: readonly Record<string, unknown>[]): boolean {
	const own = window.bounds as Record<string, unknown> | undefined;
	if (text(window.title) !== "" || own === undefined) return false;
	return all.some((each) => {
		const under = each.bounds as Record<string, unknown> | undefined;
		return (
			each !== window &&
			under !== undefined &&
			text(each.title) !== "" &&
			number(under.x) === number(own.x) &&
			[number(own.y), number(own.y) + number(own.height)].includes(number(under.y)) &&
			number(under.width) === number(own.width) &&
			number(under.height) > number(own.height) * 3
		);
	});
}

/** Whether a window is a small thing an app lays over its own, as a browser says where a link goes: untitled and low. */
export function isBubble(window: Record<string, unknown>, all: readonly Record<string, unknown>[]): boolean {
	const own = window.bounds as Record<string, unknown> | undefined;
	return (
		text(window.title) === "" &&
		own !== undefined &&
		number(own.height) <= 48 &&
		all.some((each) => each !== window && each.pid === window.pid && text(each.title) !== "")
	);
}

/** A person's Stop, between or inside steps. */
class Stopped extends Error {}

/** Refuses a step in a password manager's prompt on a page, and Return while one is up: it may be what Return answers. */
function checkManager(step: Step, seen: Seen): void {
	const elements = [...seen.elements.values()];
	const target = targetOf(step, elements);
	if (target !== undefined && step.do !== "point" && isManagers(target, seen.elements)) {
		throw new Refused(
			`That is ${managerOf(target, seen.elements)}'s prompt: only the user answers a password manager. Say you are waiting for them.`,
		);
	}
	if (step.do !== "key" || target !== undefined || !/^(return|enter|space)$/i.test((step.key ?? "").trim())) return;
	const prompt = elements.find((each) => each.role === "AXButton" && isManagers(each, seen.elements));
	if (prompt === undefined) return;
	throw new Refused(
		`${managerOf(prompt, seen.elements)}'s prompt is up and may take this key: name what it is for with \`on\` or \`find\`, or say you are waiting for the user.`,
	);
}

/** Refuses a step that lacks what it needs, or would put text in a password field. */
function checkStep(step: Step, seen: Seen): void {
	checkManager(step, seen);
	if (showsPi(seen)) {
		const theirs = persons(step, [...seen.elements.values()], seen.partial);
		if (theirs !== undefined) throw new Refused(theirs);
	}
	const placed = step.on !== undefined || step.find !== undefined || (step.x !== undefined && step.y !== undefined);
	if (step.on !== undefined && !seen.elements.has(step.on)) {
		throw new Refused(`There is no element [${step.on}] in this view.`);
	}
	if ((step.do === "click" || step.do === "point") && !placed) {
		throw new Refused(`\`${step.do}\` needs \`on\`, \`find\`, or \`x\` and \`y\`.`);
	}
	if (step.do === "set" && step.on === undefined && step.find === undefined) {
		throw new Refused("`set` needs `on` or `find`.");
	}
	if (step.do === "key" && (step.key ?? "") === "") throw new Refused("`key` needs a key.");
	if (step.do === "menu" && (step.path ?? []).length === 0) throw new Refused("`menu` needs a path.");
	if (step.do === "drag" && [step.x, step.y, step.toX, step.toY].includes(undefined)) {
		throw new Refused("A drag needs `x`, `y`, `toX` and `toY`.");
	}
	if (step.do !== "type" && step.do !== "set") return;
	// Words not looked up yet: checked again once they are.
	if (step.find !== undefined && step.on === undefined) return;
	const elements = [...seen.elements.values()];
	const target = targetOf(step, elements);
	if (target !== undefined ? isSecret(target) : elements.some(isSecret)) {
		throw new Refused(
			target === undefined
				? "This window has a password field: say which field to type in with `on`."
				: "Agents never fill password fields: ask a person to type it.",
		);
	}
	if (target === undefined && seen.partial) {
		throw new Refused("This window is too busy to know what is typed into: name the field with `on` or `find`.");
	}
}

/** The number now of what the agent knows as `index`; refused where that can't be told. */
function sameNow(index: number, base: Seen, now: Seen): number {
	if (now === base) return index;
	const wanted = base.elements.get(index);
	const like = (seen: Seen) =>
		[...seen.elements.values()]
			.filter(({ role, names }) => role === wanted?.role && (names[0] ?? "") === (wanted.names[0] ?? ""))
			.sort((a, b) => a.index - b.index);
	if (wanted !== undefined && base.window.id === now.window.id) {
		// Its number may have moved. Of several alike it is the one in the same place among them, if none came or went.
		const [before, after] = [like(base), like(now)];
		const found = after[before.findIndex((each) => each.index === index)];
		if (found !== undefined && before.length === after.length) return found.index;
		const there = now.elements.get(index);
		const stayed = there !== undefined && after.includes(there) && wanted.screen !== undefined;
		if (stayed && JSON.stringify(there.screen) === JSON.stringify(wanted.screen)) return index;
	}
	throw new Refused(`[${index}] is something else since the steps before it: use \`find\`.`);
}

const isShy = (step: Step, elements: readonly Element[]): boolean =>
	step.do === "click" &&
	step.front !== true &&
	(step.button ?? "left") === "left" &&
	(step.count ?? 1) === 1 &&
	SHY.test(targetOf(step, elements)?.role ?? "");

/** Whether two reads show the same: by what changed since one base, or by the whole text. */
const alike = (a: Read, b: Read): boolean => showSame(a.seen, b.seen);

/** A browser's own button while a page loads. */
const LOADING = /^stop( loading( this page)?)?$/i;

/** Whether it shows that it is loading: a page on its way, or something turning that didn't before. */
const isBusy = (now: Seen, before: Seen): boolean => {
	const turning = ({ elements }: Seen) =>
		[...elements.values()].filter(({ role }) => role === "AXBusyIndicator" || role === "AXProgressIndicator").length;
	const loads =
		isBrowser(now.app.bundle) &&
		[...now.elements.values()].some(
			({ role, names }) => role === "AXButton" && names.some((each) => LOADING.test(each.trim())),
		);
	return loads || turning(now) > turning(before);
};

const showSame = (a: Seen, b: Seen): boolean => a.window.id === b.window.id && a.loose === b.loose && sum(a) === sum(b);

const sum = ({ elements }: Seen): string =>
	[...elements.values()].map(({ index, role, names, value }) => `${index}${role}${names[0] ?? ""}${value}`).join("|");

/** The lines without a number: labels only. */
const looseOf = (tree: string): string =>
	tree
		.split("\n")
		.filter((line) => /^\s*- (?!\[)/.test(line))
		.map((line) => line.trim().slice(2))
		.join("\n");

function looseAfter(before: string, changes: string): string {
	const lines = before === "" ? [] : before.split("\n");
	for (const line of changes.split("\n")) {
		const [, sign, rest] = /^([+~-])\s+(?!\[)(.*)$/.exec(line) ?? [];
		if (rest === undefined) continue;
		const at = lines.indexOf(rest);
		if (sign === "-" && at >= 0) lines.splice(at, 1);
		else if (sign !== "-") lines.push(rest);
	}
	return lines.join("\n");
}

const keyOf = ({ view, steps }: RunArgs, app: App): string =>
	createHash("sha256")
		.update(JSON.stringify([view ?? `app:${app.bundle}`, steps]))
		.digest("hex");

/** The key as the driver takes it (`alt` is its `option`). */
const normalForDriver = (key: string) =>
	key
		.toLowerCase()
		.replaceAll(" ", "")
		.replace(/^enter$/, "return");

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** Where a step went in the picture, as fractions of its sides. */
function markOf(step: Step, seen: Seen): Shot["mark"] {
	const target = targetOf(step, [...seen.elements.values()])?.screen;
	const { frame, size } = seen;
	if (step.x !== undefined && step.y !== undefined && size !== undefined) {
		return { x: step.x / size.w, y: step.y / size.h };
	}
	if (target === undefined || frame === undefined || frame.w === 0 || frame.h === 0) return null;
	return { x: (target.x + target.w / 2 - frame.x) / frame.w, y: (target.y + target.h / 2 - frame.y) / frame.h };
}

/** A small box on the screen around a step's point in the picture. */
function pointOf(step: Step, { frame, size }: Seen): Box | undefined {
	if (step.x === undefined || step.y === undefined || frame === undefined || size === undefined) return undefined;
	const [x, y] = [frame.x + (step.x / size.w) * frame.w, frame.y + (step.y / size.h) * frame.h];
	return { x: x - 10, y: y - 10, w: 20, h: 20 };
}
