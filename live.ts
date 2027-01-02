// One computer's work on the server, shared by everyone who holds it: its settings, its desk, and the last picture and
// the activity (in memory: gone with a restart). The driver's process starts at the first look and ends with it.
import { randomUUID } from "node:crypto";
import {
	arr,
	bool,
	type Ctx,
	type FacetHost,
	invalid,
	method,
	nul,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	type Static,
	str,
	union,
	until,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { Computers, changeKnown, fresh, type Known } from "./computers.ts";
import {
	Ahead,
	App,
	Ask,
	ComputerId,
	ComputerKind,
	Entry,
	METHODS,
	Preference,
	Recap,
	RemoteState,
	RemoteSystem,
	Shot,
} from "./contract.ts";
import { Desk, Refused } from "./desk.ts";
import { type Driver, DriverError } from "./driver.ts";
import { codeOf, log } from "./events.ts";
import { hostName } from "./host-name.ts";
import { hud } from "./hud.ts";
import { messages } from "./messages.ts";
import { skydeckPlugin } from "./plugin.ts";
import { clean, isSecret } from "./preferences.ts";
import { fix, lookAt, type There } from "./remote.ts";
import { isPi } from "./risk.ts";
import { isHost } from "./ssh.ts";

const Stored = obj({ paused: bool(), ask: Ask, apps: arr(App) });
type Stored = Static<typeof Stored>;
const FIRST: Stored = { paused: false, ask: "risky", apps: [] };

const GONE = "This computer isn't in Skydeck any more. A person adds it again on the Skydeck page.";

/** What people chose for a computer: kept across restarts. Since the list (`computers.ts`) only whether it is stopped goes. */
export const Settings = skydeckPlugin.thingValue(ComputerKind, "settings", {
	version: 1,
	schema: Stored,
	empty: FIRST,
});

/** Whether a person gave full control: off until they do. */
export const Full = skydeckPlugin.thingValue(ComputerKind, "full-control", {
	version: 1,
	schema: bool(),
	empty: false,
});

/** What came of the live sessions had with a computer, the newest first. */
export const Recaps = skydeckPlugin.thingValue(ComputerKind, "recaps", {
	version: 1,
	schema: arr(Recap),
	empty: [],
});
const RECAPS_MAX = 100;

/** What the person told it to remember, oldest first. */
export const Preferences = skydeckPlugin.thingValue(ComputerKind, "preferences", {
	version: 1,
	schema: arr(Preference),
	empty: [],
});
const PREFERENCES_MAX = 50;
/** How often a computer over SSH is looked at: while something is missing, and once it has all. */
const REMOTE_MS = 6_000;
const REMOTE_READY_MS = 60_000;
/** How long the first look at a computer over SSH is waited for. */
const KNOWN_MS = 20_000;

/** Whether a person let agents operate Pi's own window: off until they do. */
export const Steer = skydeckPlugin.thingValue(ComputerKind, "steer", { version: 1, schema: bool(), empty: false });

/** Where the computer is, as `ssh` takes it; `""`: this Mac. Set once, as it is made. */
export const Host = skydeckPlugin.thingValue(ComputerKind, "host", { version: 1, schema: str(), empty: "" });

/** The model a person chose for live sessions; none: Skydeck picks. */
const Chosen = obj({ choice: union([ModelChoice, nul()]) });
export const Model = skydeckPlugin.thingValue(ComputerKind, "model", {
	version: 1,
	schema: Chosen,
	empty: { choice: null } as Static<typeof Chosen>,
});

/** A pause longer than this is no thought: another request, most likely. */
const THINKING_MAX_MS = 5 * 60_000;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

const ACTIVITY_MAX = 60;
/** A computer's work: the kind's own members, checked for the caller by the kind (`server.ts`). */
export const Work = skydeckPlugin.local("work", {
	version: 1,
	params: { computer: ComputerId },
	members: {
		paused: bool(),
		ask: Ask,
		apps: arr(App),
		shot: union([Shot, nul()]),
		activity: arr(Entry),
		full: bool(),
		host: str(),
		remote: RemoteState,
		system: RemoteSystem,
		/** What its computer is called. */
		called: str(),
		/** What was set here before the computers had a list of their own (`computers.ts`). */
		before: obj({ host: str(), apps: arr(App), preferences: arr(Preference) }),
		/** Has it work on another computer, from a clean slate there. */
		setHost: method(obj({ host: str() })),
		fixRemote: method(),
		steer: bool(),
		model: union([ModelChoice, nul()]),
		setSteer: method(obj({ steer: bool() })),
		setModel: method(obj({ model: union([ModelChoice, nul()]) })),
		recaps: arr(Recap),
		addRecap: method(Recap),
		preferences: arr(Preference),
		/** Adds one, or says why not; the same words again change nothing. */
		prefer: method(obj({ text: str(), how: oneOf("said", "written") })),
		dropPreferences: method(obj({ ids: arr(str()) })),
		...METHODS,
		/** They said something new: what is only waited for ends. */
		/** They said something new: what is only being waited for ends, and what they said tells which apps they mean. */
		hurry: method(obj({ said: str(), cut: bool() })),
		/** Ahead of a person still speaking (`pilot.ts` alone calls these): the apps they may name, one opened, one thing in it. */
		appNames: method(undefined, arr(str())),
		/** Names in the window last read. */
		seenNames: method(undefined, arr(str())),
		glance: method(obj({ app: str() }), Ahead),
		nudge: method(obj({ click: opt(str()), scroll: opt(oneOf("up", "down")), site: opt(str()) }), Ahead),
	},
});

/** Serves `Work` on `host`, each with a driver of `makeDriver`'s. */
export function serveWork(
	host: FacetHost<PiRoamPrincipal>,
	makeDriver: (host: string, system: RemoteSystem) => Driver,
): void {
	host.serve(Work, ({ computer }, self) => {
		const settings = Settings.at(self, computer);
		const host = Host.at(self, computer);
		const remote = self.writable<RemoteState>("looking");
		const system = self.writable<RemoteSystem>("");
		const model = Model.at(self, computer);
		const recaps = Recaps.at(self, computer);
		const older = Preferences.at(self, computer);
		const computers = self.get(Computers, {});
		const find = (list: readonly Known[], at: string) => list.find((each) => each.host === at);
		const mine = self.derive([host.value, computers.list], ([at, list]) => find(list, at) ?? fresh(at, hostName(at)));
		const full = { value: self.derive([mine], ([value]) => value.ask === "never") };
		const steer = { value: self.derive([mine], ([value]) => value.steer) };
		const preferences = { value: self.derive([mine], ([value]) => value.preferences) };
		/** Changes what goes for this computer, in every chat. */
		const change = async (edit: (now: Known) => Partial<Known>, ctx: Ctx<PiRoamPrincipal>) => {
			await until(computers.ready, (ready) => ready, ctx);
			return changeKnown(computers, host.value.value, edit, ctx);
		};
		const shot = self.writable<Shot | null>(null);
		const activity = self.writable<readonly Entry[]>([]);
		/** Made at its first use: where the computer is is known then. */
		let made: Driver | undefined;
		const current = () => {
			made ??= makeDriver(host.value.value, system.value);
			return made;
		};
		/** A computer over SSH is driven as what it is, so first it must have said. */
		const known = async () => {
			for (const most = Date.now() + 10_000; !computers.ready.value && Date.now() < most; )
				await new Promise((resolve) => setTimeout(resolve, 50));
			if (find(computers.list.value, host.value.value) === undefined) throw new Refused(GONE);
			if (host.value.value === "") return;
			for (const until = Date.now() + KNOWN_MS; system.value === "" && Date.now() < until; ) {
				if (remote.value === "unreachable") break;
				await new Promise((resolve) => setTimeout(resolve, 50));
			}
			if (system.value === "") throw new Refused(`${hostName(host.value.value)} can't be reached over SSH now.`);
		};
		let closed = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const installing = () => remote.value === "installing";
		const look = async () => {
			clearTimeout(timer);
			if (closed) return;
			// As it opens, what is stored isn't there yet.
			const at = (host.value as { readonly value: string } | undefined)?.value;
			if (at === undefined) {
				timer = setTimeout(() => void look(), 100);
				return;
			}
			if (at === "") return;
			if (!installing()) {
				const { state: found, system: is } = await lookAt(at).catch(
					(): There => ({ state: "unreachable", system: "" }),
				);
				if (closed || host.value.value !== at) return;
				// What it is stays so while it can't be reached.
				if (is !== "" && system.value !== is) system.set(is);
				if (!installing() && remote.value !== found) {
					remote.set(found);
					log(`over SSH: ${found}`);
				}
			}
			clearTimeout(timer);
			timer = setTimeout(() => void look(), remote.value === "ready" ? REMOTE_READY_MS : REMOTE_MS);
		};
		self.open(
			async () => {
				// Beside: a computer opens without waiting for it.
				void look();
				return hud.onStop(() => desk.stop());
			},
			(unstop) => {
				closed = true;
				clearTimeout(timer);
				unstop();
				made?.close();
			},
		);
		/** Rises as the computer is another one: work begun on the one before never goes on there. */
		let moves = 0;
		const makeDesk = () => {
			const own = moves;
			const driver = () => {
				if (own !== moves) throw new Refused("This chat works on another computer now. Look again.");
				return current();
			};
			return new Desk({
				driver: {
					call: (tool, args) => driver().call(tool, args),
					open: (bundle, how) => driver().open(bundle, how),
					running: (bundle) => driver().running(bundle),
					front: () => driver().front(),
					get screens() {
						return driver().screens;
					},
					get windows() {
						return driver().windows;
					},
					close: () => undefined,
				},
				elsewhere: () => host.value.value !== "",
				session: `skydeck-${computer}`,
				settings: () => ({
					paused: settings.value.value.paused,
					ask: mine.value.ask,
					apps: mine.value.apps,
					full: full.value.value,
					steer: steer.value.value,
				}),
				show: (next) => shot.set(next),
				trace: (kind, ms, failed) =>
					log(`step: ${kind} ${seconds(ms)}${failed === undefined ? "" : `, failed: ${failed}`}`),
				log: (entry) => activity.set([entry, ...activity.value].slice(0, ACTIVITY_MAX)),
			});
		};
		let desk = makeDesk();
		/** When the agent's last call here ended: what comes before the next is its own thinking, or its waiting. */
		let ended = 0;
		/** One call of the agent's, in the events: its kind and its times. */
		const timed = async <T>(kind: string, work: () => Promise<T>): Promise<T> => {
			const began = Date.now();
			if (ended !== 0 && began - ended < THINKING_MAX_MS) log(`agent: thought ${seconds(began - ended)}`);
			try {
				const answer = await work();
				log(`agent: ${kind} ${seconds(Date.now() - began)}`);
				return answer;
			} catch (error) {
				log(`agent: ${kind} ${seconds(Date.now() - began)}, failed: ${codeOf(error)}`);
				throw error;
			} finally {
				ended = Date.now();
			}
		};
		/** What a person or an agent asks of the desk, once it is known what is driven. */
		const there = <T>(work: () => Promise<T>): Promise<T> =>
			said(async () => {
				await known();
				return work();
			});
		const allow = (app: App) => (now: Known) =>
			now.apps.some(({ bundle }) => bundle === app.bundle) ? {} : { apps: [...now.apps, app] };
		return {
			paused: self.derive([settings.value], ([value]) => value.paused),
			ask: self.derive([mine], ([value]) => value.ask),
			apps: self.derive([mine], ([value]) => value.apps),
			full: self.derive([full.value], ([value]) => value),
			host: self.derive([host.value], ([value]) => value),
			remote: self.derive([host.value, remote], ([at, state]) => (at === "" ? "none" : state)),
			system: self.derive([system], ([value]) => value),
			called: self.derive([mine], ([value]) => value.name),
			before: self.derive([host.value, settings.value, older.value], ([at, { apps }, preferences]) => ({
				host: at,
				apps,
				preferences,
			})),
			setHost: async ({ host: at }, ctx) => {
				if (at !== "" && !isHost(at))
					throw invalid("args", "skydeck: no SSH host", { message: messages.message("remoteNoHost") });
				if (host.value.value === at) return null;
				// Nothing seen or approved on the one before goes for the next.
				desk.stop();
				moves += 1;
				made?.close();
				made = undefined;
				await host.update(() => at, ctx);
				system.set("");
				remote.set("looking");
				shot.set(null);
				desk = makeDesk();
				void look();
				return null;
			},
			fixRemote: async () => {
				const [at, state] = [host.value.value, remote.value];
				if (at === "" || (state !== "missing" && state !== "unreadable")) {
					await look();
					return null;
				}
				remote.set("installing");
				try {
					await fix(at, { state, system: system.value });
					log(`over SSH: ${state === "missing" ? "Cua Driver installed" : "asked to be allowed"}`);
				} catch (error) {
					console.warn("skydeck: the computer over SSH wasn't set up", error);
					throw invalid("args", "skydeck: it didn't work there", { message: messages.message("remoteFailed") });
				} finally {
					remote.set("looking");
					await look();
				}
				return null;
			},
			steer: self.derive([steer.value], ([value]) => value),
			model: self.derive([model.value], ([value]) => value.choice),
			recaps: self.derive([recaps.value], ([value]) => value),
			preferences: self.derive([preferences.value], ([value]) => value),
			prefer: async ({ text: words, how }, ctx) => {
				const text = clean(words).slice(0, 300);
				if (text === "") return null;
				if (isSecret(text))
					throw invalid("args", "skydeck: that looks like a secret", {
						message: messages.message("preferencesSecret"),
					});
				if (preferences.value.value.length >= PREFERENCES_MAX)
					throw invalid("args", "skydeck: too many preferences", { message: messages.message("preferencesFull") });
				await change(
					(now) =>
						now.preferences.some((each) => each.text.toLowerCase() === text.toLowerCase())
							? {}
							: { preferences: [...now.preferences, { id: randomUUID(), text, at: Date.now(), how }] },
					ctx,
				);
				log("preference added");
				return null;
			},
			dropPreferences: async ({ ids }, ctx) => {
				await change((now) => ({ preferences: now.preferences.filter(({ id }) => !ids.includes(id)) }), ctx);
				log(`${ids.length} preferences removed`);
				return null;
			},
			// One a thread: going on in it says what came of it last.
			addRecap: async (recap, ctx) => {
				await recaps.update(
					(now) => [recap, ...now.filter(({ session }) => session !== recap.session)].slice(0, RECAPS_MAX),
					ctx,
				);
				return null;
			},
			shot: self.derive([shot], ([value]) => value),
			activity: self.derive([activity], ([value]) => [...value]),
			hurry: async ({ said, cut }) => {
				desk.hurry(said, cut);
				// From here on it is thinking about this; the time before was theirs.
				ended = Date.now();
				return null;
			},
			appNames: () => there(() => desk.apps()),
			seenNames: async () => desk.names(),
			glance: ({ app }) => there(() => desk.glance(app)),
			nudge: ({ click, scroll, site }) =>
				there(async () =>
					desk.nudge(
						site !== undefined ? { site } : click !== undefined ? { click } : { scroll: scroll ?? "down" },
					),
				),
			see: (args) =>
				there(() => timed(args.open === undefined ? "looks" : "opens an address", () => desk.see(args))),
			plan: (args) => there(() => desk.plan(args)),
			run: (args) => there(() => timed(`takes ${args.steps.length} steps`, () => desk.run(args))),
			findApp: ({ app: name }) =>
				there(async () => {
					const app = await desk.find(name);
					const allowed =
						(steer.value.value && isPi(app.bundle)) ||
						full.value.value ||
						mine.value.apps.some(({ bundle }) => bundle === app.bundle);
					return { app, allowed, key: `app:${app.bundle}` };
				}),
			approve: async ({ key }) => {
				desk.approve(key);
				return null;
			},
			grantApp: ({ app: name }, ctx) =>
				there(async () => {
					const app = await desk.find(name);
					if (full.value.value || isPi(app.bundle)) return app;
					if (mine.value.apps.some(({ bundle }) => bundle === app.bundle)) return app;
					if (!desk.take(`app:${app.bundle}`)) throw new Refused(`A person must allow ${app.name} first.`);
					await change(allow(app), ctx);
					return app;
				}),
			setPaused: async ({ paused }, ctx) => {
				// What was chosen or approved before a stop is void after it.
				if (paused) {
					desk.stop();
					desk.forget();
				}
				await settings.update((now) => ({ ...now, paused }), ctx);
				return null;
			},
			setFull: async ({ full: on }, ctx) => {
				// Taken back: a view of an app nobody allowed by itself is void at once.
				if (!on) desk.forget();
				return change(() => ({ ask: on ? "never" : "risky" }), ctx);
			},
			setSteer: async ({ steer: on }, ctx) => {
				if (!on) desk.forget();
				log(`steering Pi ${on ? "on" : "off"}`);
				return change(() => ({ steer: on }), ctx);
			},
			setModel: ({ model: choice }, ctx) => model.update(() => ({ choice }), ctx),
			setAsk: ({ ask }, ctx) => {
				// What was seen or chosen while nothing was asked is void when it is again.
				desk.forget();
				return change(() => ({ ask }), ctx);
			},
			addApp: ({ app: name }, ctx) =>
				there(async () => {
					const app = await desk.find(name);
					// Steering is its own switch: taken back, nothing of it stays.
					return isPi(app.bundle) ? null : change(allow(app), ctx);
				}),
			removeApp: ({ bundle }, ctx) => {
				desk.forget();
				return change((now) => ({ apps: now.apps.filter((app) => app.bundle !== bundle) }), ctx);
			},
		};
	});
}

/** `work`'s answer; a refusal of the desk's or the driver's reaches the caller in its words. */
async function said<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		if (!(error instanceof Refused || error instanceof DriverError)) throw error;
		throw invalid("args", `skydeck: ${error.message}`);
	}
}
