// The computers as the pages show them: each with how it stands, and what a person changes of it. For who may use This
// device, where Skydeck runs; anyone else sees none.
import {
	allow,
	BACKGROUND_CONTEXT,
	type Ctx,
	callerKeyOf,
	constant,
	deny,
	type FacetHost,
	forbidden,
	idOf,
	type PersonId,
	type PiRoamPrincipal,
	type ThingId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
	makeThing,
	makeWorkspace,
	OneThing,
	ServerRuntime,
	SessionAccess,
	Things,
} from "@earendil-works/pi-roam/v1/server";
import { machineAnswer, machineAvailable } from "@earendil-works/pi-roam/v1/server/environments";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Computers, changeKnown, nearby } from "./computers.ts";
import { ComputerKind, ComputersPage, type RemoteState } from "./contract.ts";
import { Work } from "./live.ts";
import { messages } from "./messages.ts";
import { Pilot } from "./pilot.ts";
import { fix, lookAt, type There } from "./remote.ts";
import { Setup } from "./setup.ts";

const LOOK_MS = 6_000;
const READY_LOOK_MS = 60_000;

/** Whether a person may use This device at the top of the Pi: what is set here goes for every chat. */
export async function mayUse(person: PersonId, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const things = await ctx.get(Things, {});
	const device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
	if (device === "") return false;
	const caller = { kind: "person", person } as const;
	return machineAvailable(caller, await machineAnswer(things, await things.pi({}, ctx), device, caller, ctx));
}

/** Refuses who may not. */
export async function checkUse(ctx: Ctx<PiRoamPrincipal>): Promise<PersonId> {
	const who = ctx.principal;
	if (who?.kind !== "person") throw forbidden("skydeck: a person changes what agents may do");
	if (!(await mayUse(who.person, ctx)))
		throw forbidden("skydeck: no use of This device", { message: messages.message("needsDevice") });
	return who.person;
}

/** Whether a chat's computer may become another one: its own, and not the one its voice works through. */
export async function movable(workspace: WorkspaceId, thing: ThingId, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const list = await ctx.get(ThingsList, { workspace, kind: ComputerKind.name, from: "here" });
	if (!(await until(list.list, () => true, ctx)).rows.some((row) => row.thing === thing)) return false;
	const { info } = await ctx.get(Workspace, { workspace });
	if ((await until(info, () => true, ctx)).kind !== SessionWorkspace.name) return false;
	const voice = await until((await ctx.get(Pilot, {})).voice, () => true, ctx);
	return voice?.computer !== (thing as string);
}

export function serveComputersPage(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		ComputersPage,
		(_params, principal, _admitted, self) => {
			const computers = self.get(Computers, {});
			const setup = self.get(Setup, {});
			const runtime = self.registry(ServerRuntime);
			const able = self.writable(false);
			const near = self.writable<readonly string[]>([]);
			const stands = self.writable<Readonly<Record<string, There>>>({});
			const looked = new Map<string, number>();
			let ended = false;
			let timer: ReturnType<typeof setTimeout> | undefined;
			const lookOne = async (at: string) => {
				looked.set(at, Date.now());
				const found = await lookAt(at).catch((): There => ({ state: "unreachable", system: "" }));
				if (ended) return;
				const before = stands.value[at];
				if (before?.state === "installing") return;
				stands.set({ ...stands.value, [at]: { ...found, system: found.system || (before?.system ?? "") } });
			};
			const round = async () => {
				clearTimeout(timer);
				if (ended) return;
				const due = computers.list.value.filter(
					({ host: at }) =>
						at !== "" &&
						Date.now() - (looked.get(at) ?? 0) >=
							(stands.value[at]?.state === "ready" ? READY_LOOK_MS : LOOK_MS) - 500,
				);
				await Promise.all(due.map(({ host: at }) => lookOne(at)));
				if (!ended) timer = setTimeout(() => void round(), LOOK_MS);
			};
			self.open(
				async () => {
					void (async () => {
						if (principal.kind !== "person") return;
						const may = await runtime.value.host.root((ctx) => mayUse(principal.person, ctx), BACKGROUND_CONTEXT);
						if (ended || !may) return;
						near.set(await nearby());
						able.set(true);
						// The list may still be on its way.
						timer = setTimeout(() => void round(), 50);
					})().catch((error: unknown) => console.warn("skydeck: the computers weren't shown", error));
				},
				() => {
					ended = true;
					clearTimeout(timer);
				},
			);
			const stateOf = (at: string, there: There | undefined, ready: boolean): RemoteState =>
				at === "" ? (ready ? "ready" : "unreadable") : (there?.state ?? "looking");
			return {
				able: self.derive([able], ([value]) => value),
				near: self.derive([able, near, computers.list], ([may, names, list]) =>
					may ? names.filter((each) => !list.some(({ host: at }) => at === each || at.endsWith(`@${each}`))) : [],
				),
				list: self.derive([able, computers.list, stands, setup.now], ([may, list, there, mac]) =>
					!may
						? []
						: list.map(({ host: at, name, ask, apps, steer }) => ({
								host: at,
								name,
								ask,
								apps,
								steer,
								state: stateOf(at, there[at], mac.driver === "ready" && mac.accessibility && mac.screen),
								system: at === "" ? ("mac" as const) : (there[at]?.system ?? ""),
							})),
				),
				add: async ({ host: at }, ctx) => {
					await checkUse(ctx);
					const name = await computers.add({ host: at.trim() }, ctx);
					void round();
					return name;
				},
				remove: async ({ host: at }, ctx) => {
					await checkUse(ctx);
					return computers.remove({ host: at }, ctx);
				},
				setAsk: async ({ host: at, ask }, ctx) => {
					await checkUse(ctx);
					return changeKnown(computers, at, () => ({ ask }), ctx);
				},
				setSteer: async ({ host: at, steer }, ctx) => {
					await checkUse(ctx);
					return changeKnown(computers, at, () => ({ steer }), ctx);
				},
				removeApp: async ({ host: at, bundle }, ctx) => {
					await checkUse(ctx);
					return changeKnown(
						computers,
						at,
						({ apps }) => ({ apps: apps.filter((app) => app.bundle !== bundle) }),
						ctx,
					);
				},
				fix: async ({ host: at }, ctx) => {
					await checkUse(ctx);
					if (!computers.list.value.some((each) => each.host === at) || at === "") return null;
					const there = stands.value[at];
					if (there !== undefined && (there.state === "missing" || there.state === "unreadable")) {
						stands.set({ ...stands.value, [at]: { ...there, state: "installing" } });
						try {
							await fix(at, there);
						} catch (error) {
							console.warn("skydeck: the computer over SSH wasn't set up", error);
							throw forbidden("skydeck: it didn't work there", { message: messages.message("remoteFailed") });
						} finally {
							stands.set({ ...stands.value, [at]: { ...there, state: "looking" } });
						}
					}
					await lookOne(at);
					return null;
				},
				start: async ({ host: at }, ctx) => {
					const person = await checkUse(ctx);
					const known = computers.list.value.find((each) => each.host === at);
					if (known === undefined) throw forbidden("skydeck: no such computer");
					const things = await ctx.get(Things, {});
					const by = { kind: "person", person } as const;
					const { workspace } = await makeWorkspace(
						things,
						SessionWorkspace,
						{ workspace: await things.pi({}, ctx), name: `On ${known.name}`, input: {}, by },
						ctx,
					);
					await makeThing(
						things,
						ComputerKind,
						{ workspace, name: known.name, input: { on: at === "" ? known.name : at }, by },
						ctx,
					);
					return workspace;
				},
				use: async ({ session, host: at }, ctx) => {
					const person = await checkUse(ctx);
					const access = await ctx.get(SessionAccess, {
						session,
						callerKey: callerKeyOf({ kind: "person", person }),
					});
					if ((await until(access.answer, () => true, ctx))?.ticks.includes("configure") !== true)
						throw forbidden("skydeck: may not configure that chat", {
							message: messages.message("voiceNeedsSession"),
						});
					const known = computers.list.value.find((each) => each.host === at);
					if (known === undefined) throw forbidden("skydeck: no such computer");
					const workspace = session as string as WorkspaceId;
					const list = await ctx.get(ThingsList, { workspace, kind: ComputerKind.name, from: "here" });
					const own = (await until(list.list, () => true, ctx)).rows.at(-1);
					if (own !== undefined && (await movable(workspace, own.thing, ctx))) {
						await (await ctx.get(Work, { computer: idOf(ComputerKind, own)! })).setHost({ host: at }, ctx);
						await (await ctx.get(Things, {}))
							.rename({ thing: own.thing, name: known.name } as never, ctx)
							.catch(() => undefined);
						return null;
					}
					await makeThing(
						await ctx.get(Things, {}),
						ComputerKind,
						{
							workspace,
							name: known.name,
							input: { on: at === "" ? known.name : at },
							by: { kind: "person", person },
						},
						ctx,
					);
					return null;
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "person" ? allow({}) : deny("skydeck: people only")),
		},
	);
}
