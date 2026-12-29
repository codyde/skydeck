// One computer's work on the server, shared by everyone who holds it: its settings, its desk, and the last picture and
// the activity (in memory: gone with a restart). The driver's process starts at the first look and ends with it.
import {
	arr,
	bool,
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
} from "@earendil-works/pi-roam/v1";
import { Ahead, App, Ask, ComputerId, ComputerKind, Entry, METHODS, Shot } from "./contract.ts";
import { Desk, Refused } from "./desk.ts";
import { type Driver, DriverError } from "./driver.ts";
import { hud } from "./hud.ts";
import { skydeckPlugin } from "./plugin.ts";

const Stored = obj({ paused: bool(), ask: Ask, apps: arr(App) });
type Stored = Static<typeof Stored>;
const FIRST: Stored = { paused: false, ask: "risky", apps: [] };

/** What people chose for a computer: kept across restarts. */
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
		...METHODS,
		/** Ahead of a person still speaking (`pilot.ts` alone calls these): the apps they may name, one opened, one thing in it. */
		appNames: method(undefined, arr(str())),
		/** Names in the window last read. */
		seenNames: method(undefined, arr(str())),
		glance: method(obj({ app: str() }), Ahead),
		nudge: method(obj({ click: opt(str()), scroll: opt(oneOf("up", "down")), site: opt(str()) }), Ahead),
	},
});

/** Serves `Work` on `host`, each with a driver of `makeDriver`'s. */
export function serveWork(host: FacetHost<PiRoamPrincipal>, makeDriver: () => Driver): void {
	host.serve(Work, ({ computer }, self) => {
		const settings = Settings.at(self, computer);
		const full = Full.at(self, computer);
		const shot = self.writable<Shot | null>(null);
		const activity = self.writable<readonly Entry[]>([]);
		const driver = self.open(
			async () => ({ driver: makeDriver(), unstop: hud.onStop(() => desk.stop()) }),
			(opened) => {
				opened.unstop();
				opened.driver.close();
			},
		);
		const desk = new Desk({
			driver: {
				call: (tool, args) => driver.value.driver.call(tool, args),
				reopen: (bundle) => driver.value.driver.reopen(bundle),
				close: () => undefined,
			},
			session: `skydeck-${computer}`,
			settings: () => ({ ...settings.value.value, full: full.value.value }),
			show: (next) => shot.set(next),
			log: (entry) => activity.set([entry, ...activity.value].slice(0, ACTIVITY_MAX)),
		});
		const allow = (app: App) => (now: Stored) =>
			now.apps.some(({ bundle }) => bundle === app.bundle) ? now : { ...now, apps: [...now.apps, app] };
		return {
			paused: self.derive([settings.value], ([value]) => value.paused),
			ask: self.derive([settings.value], ([value]) => value.ask),
			apps: self.derive([settings.value], ([value]) => value.apps),
			full: self.derive([full.value], ([value]) => value),
			shot: self.derive([shot], ([value]) => value),
			activity: self.derive([activity], ([value]) => [...value]),
			appNames: () => said(() => desk.apps()),
			seenNames: async () => desk.names(),
			glance: ({ app }) => said(() => desk.glance(app)),
			nudge: ({ click, scroll, site }) =>
				said(async () =>
					desk.nudge(
						site !== undefined ? { site } : click !== undefined ? { click } : { scroll: scroll ?? "down" },
					),
				),
			see: (args) => said(() => desk.see(args)),
			plan: (args) => said(() => desk.plan(args)),
			run: (args) => said(() => desk.run(args)),
			findApp: ({ app: name }) =>
				said(async () => {
					const app = await desk.find(name);
					const allowed =
						full.value.value || settings.value.value.apps.some(({ bundle }) => bundle === app.bundle);
					return { app, allowed, key: `app:${app.bundle}` };
				}),
			approve: async ({ key }) => {
				desk.approve(key);
				return null;
			},
			grantApp: ({ app: name }, ctx) =>
				said(async () => {
					const app = await desk.find(name);
					if (full.value.value) return app;
					if (settings.value.value.apps.some(({ bundle }) => bundle === app.bundle)) return app;
					if (!desk.take(`app:${app.bundle}`)) throw new Refused(`A person must allow ${app.name} first.`);
					await settings.update(allow(app), ctx);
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
				return full.update(() => on, ctx);
			},
			setAsk: ({ ask }, ctx) => settings.update((now) => ({ ...now, ask }), ctx),
			addApp: ({ app: name }, ctx) => said(async () => settings.update(allow(await desk.find(name)), ctx)),
			removeApp: ({ bundle }, ctx) => {
				desk.forget();
				return settings.update((now) => ({ ...now, apps: now.apps.filter((app) => app.bundle !== bundle) }), ctx);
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
