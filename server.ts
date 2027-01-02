// The computer kind on the server. Making one hands this Mac to a session, so only who may use This device makes one.
// What each caller gets of the computer's work is the kind's ticks'; the work's own rules are `desk.ts`'s.
import { join } from "node:path";
import {
	type Context,
	type Ctx,
	callerKeyOf,
	defineFacet,
	type FacetHost,
	type FacetSelf,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	sessionOf,
	type ThingId,
	until,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
	callerOf,
	OneThing,
	SessionAccess,
	serveRequestTypes,
	Things,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { machineAnswer, machineAvailable } from "@earendil-works/pi-roam/v1/server/environments";
import { Computers, type Known, meant, serveList } from "./computers.ts";
import { checkUse, movable, serveComputersPage } from "./computers-page.ts";
import { AllowApp, AllowSteps, ComputerKind, type RemoteSystem } from "./contract.ts";
import { cuaDriver, type Driver } from "./driver.ts";
import { serveFonts } from "./fonts.ts";
import { FOLDER, haveHelper } from "./helper-app.ts";
import { hostName } from "./host-name.ts";
import { Full, Host, Model, Preferences, Recaps, Settings, Steer, serveWork, Work } from "./live.ts";
import { macDriver } from "./mac-there.ts";
import { messages } from "./messages.ts";
import { omarchyDriver } from "./omarchy.ts";
import { Pilot, servePilot } from "./pilot.ts";
import { Setup, serveSetup } from "./setup.ts";
import { serveSpace } from "./space.ts";

export default defineFacet((host, self) =>
	serveComputers(host, self, (at, system) =>
		at === "" ? cuaDriver() : system === "mac" ? macDriver(at) : omarchyDriver(at),
	),
);

/** The server side, its computers using `makeDriver`'s driver (a test's own). */
export function serveComputers(
	host: FacetHost<PiRoamPrincipal>,
	self: FacetSelf,
	makeDriver: (host: string, system: RemoteSystem) => Driver,
): void {
	serveRequestTypes(self, [AllowApp, AllowSteps]);
	servePilot(host);
	serveList(host);
	serveWork(host, makeDriver);
	serveComputersPage(host);
	serveSetup(host);
	serveSpace(host);
	serveFonts(host, join(FOLDER, "fonts"));
	thingServer(host, ComputerKind, {
		values: [Settings, Full, Recaps, Preferences, Steer, Model, Host],
		implement: ({ thing, workspace, caller, self }) => {
			const work = self.get(Work, { computer: thing });
			const pilot = self.get(Pilot, {});
			const setup = self.get(Setup, {});
			// A session's id is its workspace's: no answer, no session, so a space whose live sessions get threads.
			const access = self.get(SessionAccess, { session: sessionOf(workspace), callerKey: callerKeyOf(caller) });
			/** The Mac shows when the run that uses it ends. */
			const followed = async (ctx: Context) => {
				// Another computer's work is nothing this Mac shows.
				if (caller.kind === "agent" && (await until(work.host, () => true, ctx)) === "")
					await pilot.follow({ session: caller.session }, ctx);
			};
			return {
				paused: () => work.paused,
				setup: () => setup.now,
				installDriver: async (_args, ctx) => {
					if (ctx.principal?.kind !== "person") throw forbidden("skydeck: a person installs Cua Driver");
					return setup.install(ctx);
				},
				allowDriver: async ({ which }, ctx) => {
					if (ctx.principal?.kind !== "person") throw forbidden("skydeck: a person allows Cua Driver");
					return setup.allow({ which }, ctx);
				},
				ask: () => work.ask,
				apps: () => work.apps,
				full: () => work.full,
				steer: () => work.steer,
				host: () => work.host,
				remote: () => work.remote,
				system: () => work.system,
				called: () => work.called,
				addRemote: async ({ host: at }, ctx) => {
					await checkUse(ctx);
					await (await ctx.get(Computers, {})).add({ host: at.trim() }, ctx);
					return workspace;
				},
				fixRemote: async (_args, ctx) => {
					if (ctx.principal?.kind !== "person") throw forbidden("skydeck: a person sets a computer up");
					return work.fixRemote(ctx);
				},
				model: () => work.model,
				recaps: () => work.recaps,
				preferences: () => work.preferences,
				shot: () => work.shot,
				activity: () => work.activity,
				voice: () => self.derive([pilot.voice], ([value]) => value?.computer === thing),
				voiceNote: () =>
					self.derive([pilot.voice, pilot.connected, pilot.missing], ([value, connected, missing]) =>
						value?.computer !== thing ? "" : connected ? missing : "starting",
					),
				place: () =>
					self.derive([access.answer], ([answer]) => (answer === null ? ("space" as const) : ("chat" as const))),
				setUpSpace: async (_args, ctx) => {
					const who = ctx.principal;
					if (who?.kind !== "person") throw forbidden("skydeck: a person sets the space up, from their own page");
					return pilot.setUpSpace({ from: thing, person: who.person, name: who.name }, ctx);
				},
				addPreference: async ({ text }, ctx) => {
					if (ctx.principal?.kind !== "person") throw forbidden("skydeck: a person writes preferences");
					return work.prefer({ text, how: "written" }, ctx);
				},
				dropPreferences: async (args, ctx) => {
					if (ctx.principal?.kind !== "person") throw forbidden("skydeck: a person clears preferences");
					return work.dropPreferences(args, ctx);
				},
				moveTo: async ({ on, machine, label }, ctx) => {
					const there = await wanted({ on, machine, label }, ctx);
					if (!(await movable(workspace, thing, ctx))) return { moved: false };
					await work.setHost({ host: there }, ctx);
					const name = (await until(work.called, () => true, ctx)).slice(0, 200);
					await (await ctx.get(Things, {})).rename({ thing, name }, ctx).catch(() => undefined);
					return { moved: true };
				},
				remember: (args, ctx) => pilot.remember({ ...args, computer: thing }, ctx),
				sendTo: (args, ctx) => pilot.sendTo({ ...args, computer: thing }, ctx),
				setVoice: async ({ voice }, ctx) => {
					if (!voice) return pilot.turnOff({ computer: thing }, ctx);
					if ((await until(work.host, () => true, ctx)) !== "")
						throw forbidden("skydeck: voice is this Mac's", { message: messages.message("remoteNoVoice") });
					const who = ctx.principal;
					if (who?.kind !== "person") throw forbidden("skydeck: a person turns voice on, from their own page");
					const answer = await until(access.answer, () => true, ctx);
					if (answer !== null && !answer.ticks.includes("send")) {
						throw forbidden("skydeck: may not write here", { message: messages.message("voiceNeedsSession") });
					}
					await haveHelper().catch(() => {
						throw forbidden("skydeck: no helper", { message: messages.message("noHelper") });
					});
					const where = answer === null ? { space: workspace } : { session: sessionOf(workspace) };
					return pilot.turnOn({ computer: thing, person: who.person, name: who.name, ...where }, ctx);
				},
				see: async (args, ctx) => {
					await followed(ctx);
					return work.see(args, ctx);
				},
				plan: (args, ctx) => work.plan(args, ctx),
				findApp: (args, ctx) => work.findApp(args, ctx),
				approve: (args, ctx) => work.approve(args, ctx),
				grantApp: (args, ctx) => work.grantApp(args, ctx),
				run: async (args, ctx) => {
					await followed(ctx);
					return work.run(args, ctx);
				},
				setPaused: (args, ctx) => work.setPaused(args, ctx),
				// These go for the computer in every chat: for who may use This device, not every editor of a chat.
				setFull: async (args, ctx) => {
					await checkUse(ctx);
					return work.setFull(args, ctx);
				},
				setSteer: async (args, ctx) => {
					await checkUse(ctx);
					return work.setSteer(args, ctx);
				},
				setModel: async (args, ctx) => {
					if (ctx.principal?.kind !== "person") throw forbidden("skydeck: a person chooses the model");
					return work.setModel(args, ctx);
				},
				setAsk: async (args, ctx) => {
					await checkUse(ctx);
					return work.setAsk(args, ctx);
				},
				addApp: async (args, ctx) => {
					await checkUse(ctx);
					return work.addApp(args, ctx);
				},
				removeApp: async (args, ctx) => {
					await checkUse(ctx);
					return work.removeApp(args, ctx);
				},
			};
		},
		making: async ({ thing, workspace, by, input: { on, machine, label } }, ctx) => {
			const caller = callerOf(by);
			const place = async () => {
				if (on === undefined && machine === undefined && label === undefined) return;
				const there = await wanted({ on, machine, label }, ctx);
				if (there !== "") await (await ctx.get(Work, { computer: thing })).setHost({ host: there }, ctx);
			};
			if (caller.kind === "server") return place();
			const device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
			const answer =
				device === "" ? undefined : await machineAnswer(await ctx.get(Things, {}), workspace, device, caller, ctx);
			if (machineAvailable(caller, answer)) return place();
			throw forbidden("skydeck: a computer operates this Mac, and the maker may not use This device here", {
				message: messages.message("needsDevice"),
			});
		},
	});
}

/** The host of the computer an agent wants; "": this Mac. Refuses a name that is none's. */
async function wanted(
	{ on, machine, label }: { readonly [K in "on" | "machine" | "label"]: string | undefined },
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string> {
	const computers = await ctx.get(Computers, {});
	await until(computers.ready, (ready) => ready, ctx);
	const all = await until(computers.list, () => true, ctx);
	const there =
		on !== undefined
			? meant(on, all)
			: ((label === undefined ? undefined : meant(label, all)) ?? (await beside(machine, all, ctx)));
	if (on !== undefined && there === undefined)
		throw invalid(
			"args",
			`skydeck: no computer “${on}” is in Skydeck. There is ${all.map(({ name }) => name).join(", ")}; a person adds one on the Skydeck page`,
		);
	return there?.host ?? "";
}

/** The computer that is the machine a chat's files and commands are on; undefined: none in the list. */
async function beside(machine: string | undefined, all: readonly Known[], ctx: Ctx<PiRoamPrincipal>) {
	if (machine === undefined) return undefined;
	const device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
	if (machine === device) return all.find(({ host }) => host === "");
	const said = await (await ctx.get(Things, {})).nameOf({ thing: machine as ThingId }, ctx);
	return typeof said !== "string" ? undefined : (meant(said, all) ?? meant(hostName(said), all));
}
