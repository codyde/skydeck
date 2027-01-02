// Voice on the Mac: which session what is said goes to, and the line to the helper (`helper/`), which hears the shortcut,
// turns speech into text on the Mac, draws, and stops. One session at a time has the voice: the one a person last turned
// it on for, from their own page. What is said goes in as that person's message; the helper itself decides nothing.
//
// The line is a Unix socket in a folder only this user can open, one per Pi. The helper app is started while voice is on
// and told to quit when it goes off.
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer, type Server as NetServer, type Socket } from "node:net";
import { join } from "node:path";
import {
	allow,
	arr,
	BACKGROUND_CONTEXT,
	bool,
	type Ctx,
	callerKeyOf,
	constant,
	contribute,
	deny,
	type FacetHost,
	forbidden,
	idOf,
	int,
	invalid,
	method,
	nul,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	Request,
	type RequestId,
	RequestInbox,
	SelectionList,
	SessionId,
	type Static,
	sessionOf,
	str,
	ThingsList,
	union,
	until,
	Workspace,
	WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	makeWorkspace,
	ServerRuntime,
	SessionAccess,
	serveSelections,
	Things,
} from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { askOfApp, askOfSteps, type DeckAsk } from "./asks.ts";
import { finished, onlyOpens, restOf, wishes } from "./clauses.ts";
import {
	type Ahead,
	AllowApp,
	AllowSteps,
	ComputerId,
	ComputerKind,
	HomeView,
	Space,
	SpaceSessions,
	Spoken,
	VoicePage,
} from "./contract.ts";
import { codeOf, log } from "./events.ts";
import { APP, FOLDER, haveHelper, helperInstalled, TEST } from "./helper-app.ts";
import { hostName } from "./host-name.ts";
import { type HudMessage, hud } from "./hud.ts";
import { Work } from "./live.ts";
import { Lookout, NOT_OFFERED } from "./lookout-contract.ts";
import { messages } from "./messages.ts";
import { LIGHT_TEXT } from "./pace.ts";
import { skydeckPlugin } from "./plugin.ts";
import { forgets, replaces, saysOutright } from "./preferences.ts";
import { firstLine, lastRecap } from "./recaps.ts";
import { type Failure, refusalOf } from "./refusals.ts";
import { PI } from "./risk.ts";
import { appSaid, isNamed, isOnly, mayOpen, scoutAsk, scoutStep, siteMeant, siteSaid } from "./scout.ts";
import { isHost, runOn } from "./ssh.ts";
import { isStandIn, standIn, titleAsk } from "./titles.ts";
import { mended, type OwnWords, ownWords, vocabulary } from "./words.ts";

/** Whose voice goes to which session, through which computer. */
const Voice = obj({
	computer: ComputerId,
	person: PersonId,
	name: str(),
	/** The chat it is for, or the space each live session gets a thread in: one of the two. */
	session: opt(SessionId),
	space: opt(WorkspaceId),

	/** Its space was given Skydeck's page. */
	home: opt(bool()),
});
type Voice = Static<typeof Voice>;

export const Pilot = skydeckPlugin.local("pilot", {
	version: 1,
	params: {},
	members: {
		voice: union([Voice, nul()]),
		connected: bool(),
		/** What a person must do before it hears them; `""`: nothing. */
		missing: str(),
		turnOn: method(Voice),
		turnOff: method(obj({ computer: ComputerId })),
		/** Makes Skydeck's own space for an owner, moves computer `from`'s choices and the voice there; its id. */
		setUpSpace: method(obj({ from: ComputerId, person: PersonId, name: str() }), WorkspaceId),
		/** Makes a Skydeck space whose computer is `host`, over SSH; its id. */
		addRemote: method(obj({ host: str(), person: PersonId }), WorkspaceId),
		/** Sends words to a chat of the voice's person by its name, when they just said so. */
		sendTo: method(obj({ computer: ComputerId, chat: str(), text: str() }), obj({ chat: str() })),
		/** Remembers how voice's person likes something, or forgets some of it by number, when they just said so. */
		remember: method(
			obj({ computer: ComputerId, add: opt(str()), remove: opt(arr(int({ min: 1 }))) }),
			obj({ count: int() }),
		),
		live: bool(),
		/** The chat the live session is for; `""`: none. */
		tied: str(),
		show: obj({ session: str(), count: int() }),
		/** Starts a live session for chat `session`, for the voice's person. */
		goLive: method(obj({ session: opt(SessionId), person: PersonId })),
		/** Shows how session `session`'s run ends, while voice is on. */
		follow: method(obj({ session: SessionId })),
	},
});

const FOLLOW_MS = 400;
/** How long after its last step in an app a typed request still brings Pi back. */
const BACK_MS = 60_000;
/** How long what was begun ahead may take to end once they finished speaking. */
const SETTLE_MS = 1_500;
/** How long a live session's last work may still take before it is summed up as it is. */
const WORK_MS = 15 * 60_000;
const SUMMARY = `The live session is over. Write its summary for the main chat, for the user and the agent there. One to eight lines, each beginning "- ", of what was done and found, plainly, with the names and numbers that matter. Say what failed. Then a line "- Still open: …" for each thing unfinished or waiting for the user. No codes, passwords or sign-in links, and nothing private they didn't ask about. Nothing but those lines, and no tools.`;
const UNSAID = `You stopped without a word: your last step may not have been understood. If what they asked isn't done, go on with it now, in simpler steps. If it is, say in a few words where it stands: done, or what it waits for ("Waiting for your Touch ID.").`;
/** How long after a live session the next one goes on in its thread. */
const SAME_THREAD_MS = 10 * 60_000;
const FRESH =
	/^(?:please )?(?:(?:start|open|begin|make)(?: up)? )?(?:a )?(?:new|fresh) (?:live session|skydeck (?:thread|session))[.!]?$/i;
/** How long after they said it a send to a chat still is what they asked for. */
const SEND_MS = 90_000;
/** What closes an answer on the screen: said of it by name, as "close that" may mean a window. */
const PUT_AWAY =
	/^(?:(?:ok(?:ay)?|thanks|thank you|please|you can)[,.]? )*(?:close|clear|hide|dismiss|remove|put away) (?:the |that |this |your )?(?:answer|card|note|message)(?: please| now)?[.!]?$/i;
const GET_READY =
	"Getting ready: there is nothing to do yet, so use no tools and answer only “…”. What the user says comes next.";
/** How long they pause after an app's name until it is all they meant to say of it. */
const PAUSE_MS = 300;
/** How long a person's first words wait at most for a model to get ready. */
const WARM_MS = 15_000;
/** How long nothing new on the Deck is no worry yet. */
const QUIET_LONG_MS = 5_000;
const MODEL_GONE = "Your chosen model isn't available. Pick one in Skydeck settings.";
const SENDS = /\b(?:send|share|pass|post|put|give|forward|drop|add|tell|message)\b/i;
const CHATS_MAX = 500;
const RECAPS_BEFORE = 20;
const LINE_MAX = 64 * 1024;

const NOTHING = { session: "", count: 0 };

/** Every chat in Pi, for a send to one by its name. */
const Chats = skydeckPlugin.selection("chats", { kinds: [SessionWorkspace], depth: "everything", sort: [] });

/** The words of a name that tell it apart. */
const plainWords = (name: string): string[] =>
	name
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter((each) => each !== "" && !/^(the|a|an|my|chat|thread|session|pi)$/.test(each));

/** Calls a session `name`, as the server, which may. */
export async function renameSession(session: SessionId, name: string, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const at = withTicks(await ctx.get(Workspace, { workspace: session }), "rename");
	if (at === undefined) throw new Error("no rename there");
	await at.setName({ name }, ctx);
}

/** Has a space open with Skydeck's page. */
async function opensHome(space: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const at = withTicks(await ctx.get(Workspace, { workspace: space }), "rename");
	await at?.setOpensWith({ opensWith: { kind: "view", view: HomeView } }, ctx);
}

export function servePilot(host: FacetHost<PiRoamPrincipal>): void {
	serveSelections(host, [Chats, SpaceSessions]);
	host.serve(
		VoicePage,
		(_params, principal, _admitted, self) => {
			const pilot = self.get(Pilot, {});
			const person = principal.kind === "person" ? principal.person : undefined;
			const mine = (value: Voice | null) => value !== null && value.person === person;
			return {
				mine: self.derive([pilot.voice, pilot.connected], ([value, connected]) => mine(value) && connected),
				live: self.derive([pilot.voice, pilot.live], ([value, live]) => mine(value) && live),
				tied: self.derive([pilot.voice, pilot.tied], ([value, tied]) => (mine(value) ? tied : "")),
				space: self.derive([pilot.voice], ([value]) => (mine(value) ? (value?.space ?? "") : "")),
				show: self.derive([pilot.voice, pilot.show], ([value, show]) => (mine(value) ? show : NOTHING)),
				goLive: ({ session }, ctx) => {
					if (person === undefined) throw forbidden("skydeck: people only");
					return pilot.goLive({ ...(session === undefined ? {} : { session }), person }, ctx);
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "person" ? allow({}) : deny("skydeck: people only")),
		},
	);
	host.serve(Pilot, (_params, self) => {
		const runtime = self.registry(ServerRuntime);
		const voice = self.writable<Voice | null>(null);
		const connected = self.writable(false);
		const missing = self.writable("");
		let line: Socket | undefined;
		let server: NetServer | undefined;
		let ended = false;
		const paths = () => {
			const id = createHash("sha256").update(runtime.value.dataDir).digest("hex").slice(0, 8);
			return {
				thread: join(FOLDER, `thread-${id}.json`),
				kept: join(FOLDER, `voice-${id}.json`),
				socket: join(FOLDER, `${id}.sock`),
				aside: join(FOLDER, `live-${id}.json`),
				pace: join(FOLDER, `pace-${id}.json`),
			};
		};
		/** When the Deck was last told something, and when that was more than that it still thinks. */
		let toldAt = 0;
		let busyAt = 0;
		const tell = (
			message:
				| HudMessage
				| { readonly type: "quit" | "go-live" }
				| ({ readonly type: "ask"; readonly id: string } & DeckAsk)
				| { readonly type: "asked"; readonly id: string }
				| { readonly type: "words"; readonly words: string[] },
		) => {
			if (message.type === "status") {
				if (!/^Still thinking/.test(message.text)) busyAt = Date.now();
				toldAt = Date.now();
			}
			if (line !== undefined && !line.destroyed) line.write(`${JSON.stringify(message)}\n`);
			if (message.type === "status" && message.mood === "acting" && direction?.stepped === false) {
				direction.stepped = true;
				log(`first step ${since(direction.at)} after they finished`);
			}
		};
		/** The direction under way, for its times in the log: when they finished saying it, and whether a step was taken. */
		let direction: { readonly at: number; stepped: boolean } | undefined;
		const since = (at: number) => `${((Date.now() - at) / 1000).toFixed(1)} s`;
		const asServer = <T>(work: (ctx: Parameters<Parameters<typeof runtime.value.host.root>[0]>[0]) => Promise<T>) =>
			runtime.value.host.root(work, BACKGROUND_CONTEXT);

		/** As a person whose voice this is, at their own Mac: only what their page could do. */
		const asPerson = <T>({ person, name }: Voice, work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
			runtime.value.host.root(work, BACKGROUND_CONTEXT, { principal: { kind: "person", person, name } });

		/** The question the Deck shows, and the session it is from. */
		let asking: { readonly request: RequestId; readonly session: SessionId } | undefined;
		/** Shows the question an agent in `session` waits on, or takes one away that was answered elsewhere. */
		const offer = async (session: SessionId) => {
			const now = voice.value;
			if (now === null || line === undefined) return;
			const { rows } = await asPerson(now, async (ctx) =>
				(await ctx.get(RequestInbox, {})).actionablePage({ limit: 20 }, ctx),
			);
			const waits = rows.find(
				(row) =>
					row.conversation?.session === session &&
					row.canAnswer &&
					(row.type === AllowSteps.name || row.type === AllowApp.name),
			);
			if (asking !== undefined && asking.session === session && asking.request !== waits?.request) {
				tell({ type: "asked", id: asking.request });
				asking = undefined;
			}
			if (waits === undefined || asking !== undefined) return;
			asking = { request: waits.request, session };
			// Checked by the request's own schema when it was raised.
			const shown =
				waits.type === AllowSteps.name
					? askOfSteps(waits.input as Static<typeof AllowSteps.input>)
					: askOfApp(waits.input as Static<typeof AllowApp.input>);
			tell({ type: "ask", id: waits.request, ...shown });
			log("asked on the Mac");
		};
		/** Their answer from the Deck: only to what it shows now. */
		const answered = async (id: string, yes: boolean) => {
			const now = voice.value;
			const asked = asking;
			if (now === null || asked === undefined || asked.request !== id) return;
			asking = undefined;
			await asPerson(now, async (ctx) => {
				const request = withTicks(await ctx.get(Request, { request: asked.request }), "respond");
				if (request === undefined) throw new Error("no answer from them there");
				if (yes) await request.answer({ answer: { allow: true } }, ctx);
				else await request.decline({}, ctx);
			});
			log(yes ? "allowed on the Mac" : "declined on the Mac");
		};

		/** What was said and isn't in the session yet. */
		let sending = 0;
		/** Whether the agent has the screen: nothing is done ahead then. */
		const busy = () => follows.size > 0 || sending > 0;

		/** Names the window in front showed last. */
		let shown: readonly string[] = [];
		let own: OwnWords = {};
		/** Tells the recognizer what it may hear: terms, models, apps, and what the window in front shows. */
		const teach = async () => {
			const now = voice.value;
			if (now === null || line === undefined) return;
			const [apps, seen, models] = await Promise.all([
				asServer(async (ctx) => (await ctx.get(Work, { computer: now.computer })).appNames(ctx)).catch(() => []),
				asServer(async (ctx) => (await ctx.get(Work, { computer: now.computer })).seenNames(ctx)).catch(() => []),
				lately === undefined
					? []
					: asServer(async (ctx) => (await ctx.get(Lookout, { session: lately! })).terms(ctx)).catch(() => []),
			]);
			shown = seen;
			own = ownWords(await readFile(join(FOLDER, "words.json"), "utf8").catch(() => "{}"));
			tell({ type: "words", words: vocabulary({ apps, seen, models, own }) });
		};

		/** Whether a live session runs: they watch the apps, and Pi stays behind. */
		const liveNow = self.writable(false);
		let live = false;
		const setLive = (on: boolean) => {
			live = on;
			if (!ended) liveNow.set(on);
		};
		const tied = self.writable("");
		const show = self.writable({ session: "", count: 0 });

		// Where what is said goes

		/** The thread of the space live sessions go on in, while the last one is not long ago. */
		type Thread = {
			readonly session: SessionId;
			readonly space: WorkspaceId;
			at: number;
			name: string;
			used: boolean;
		};
		let thread: Thread | undefined;
		let making: Promise<SessionId> | undefined;
		/** The session last said something in, for what needs one without making it. */
		let lately: SessionId | undefined;
		const keepThread = () => {
			try {
				if (thread === undefined) rmSync(paths().thread, { force: true });
				else writeFileSync(paths().thread, JSON.stringify(thread), { mode: 0o600 });
			} catch {
				// only a help
			}
		};
		const maySend = async (session: SessionId, person: PersonId, ctx: Ctx<PiRoamPrincipal>) => {
			const access = await ctx.get(SessionAccess, { session, callerKey: callerKeyOf({ kind: "person", person }) });
			return (await until(access.answer, () => true, ctx))?.ticks.includes("send") === true;
		};
		/** The session for what is said now: the chat's, the space's thread of late, or a new one there. */
		const sessionFor = (now: Voice, fresh = false): Promise<SessionId> => {
			if (now.session !== undefined) {
				lately = now.session;
				return Promise.resolve(now.session);
			}
			// One being opened goes first, so a new one asked for meanwhile is really another.
			const under = making;
			if (under !== undefined && !fresh) return under;
			const mine = (async () => {
				await under?.catch(() => undefined);
				const space = now.space!;
				// One nothing was said in yet is as good as new.
				if (fresh && thread?.used === true) thread = undefined;
				const recent = thread;
				if (recent !== undefined && recent.space === space && Date.now() - recent.at < SAME_THREAD_MS) {
					if (await asServer((ctx) => maySend(recent.session, now.person, ctx)).catch(() => false))
						return recent.session;
				}
				const session = await asServer(async (ctx) => {
					const things = await ctx.get(Things, {});
					const key = callerKeyOf({ kind: "person", person: now.person });
					const answer = await things.answerOf({ workspace: space, thing: now.computer, callerKey: key }, ctx);
					if (answer?.ticks.includes("edit") !== true)
						throw new Error("the person may not use the space any more");
					const made = await makeWorkspace(
						things,
						SessionWorkspace,
						{ workspace: space, name: standIn(), input: {}, by: { kind: "person", person: now.person } },
						ctx,
					);
					return sessionOf(made.workspace);
				});
				thread = { session, space, at: Date.now(), name: "", used: false };
				keepThread();
				log("new thread");
				return session;
			})();
			making = mine;
			mine.then(
				(session) => {
					if (making !== mine) return;
					lately = session;
					making = undefined;
				},
				(error: unknown) => {
					log(`no thread: ${why(error)}`);
					if (making === mine) making = undefined;
				},
			);
			return mine;
		};
		const used = (session: SessionId) => {
			if (thread?.session !== session) return;
			thread.at = Date.now();
			thread.used = true;
			keepThread();
		};

		const removeThread = (space: WorkspaceId, session: SessionId) =>
			asServer(async (ctx) => {
				const at = withTicks(await ctx.get(Workspace, { workspace: space }), "move");
				if (at === undefined) throw new Error("no removal there");
				// A session's workspace has its id.
				await at.removeWorkspace({ workspace: session as string as WorkspaceId }, ctx);
			});

		/** Takes a thread nothing was said in away again: a tap by mistake leaves nothing. */
		const tidy = async () => {
			await making?.catch(() => undefined);
			const mine = thread;
			if (mine === undefined || mine.used || live || busy()) return;
			thread = undefined;
			if (lately === mine.session) lately = undefined;
			keepThread();
			await removeThread(mine.space, mine.session).then(
				() => log("empty thread removed"),
				(error: unknown) => log(`empty thread left: ${why(error)}`),
			);
		};

		/** Where something is said: a session's main conversation, or a live session's own beside it. */
		type Target = { readonly session: SessionId; readonly conversation?: ConversationKey };
		const at = ({ conversation }: Target) => (conversation === undefined ? {} : { conversation });
		const stateOf = (target: Target) =>
			asServer(async (ctx) =>
				(await ctx.get(SessionControl, { session: target.session })).answer({ ...at(target), entries: 10 }, ctx),
			);
		const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
		/** Why `target`'s newest run ended without an answer, if it did. */
		const failureAt = ({ session, conversation }: Target) =>
			asServer(async (ctx) =>
				(await ctx.get(Lookout, { session })).failure(conversation === undefined ? {} : { conversation }, ctx),
			);
		/** Tells them their model refused; one that will again isn't asked until they did something about it. */
		const refuse = (failure: Failure, mine: Aside | undefined): void => {
			const { text: words, stays } = refusalOf(failure, mine?.provider ?? "");
			log(`the model refused: ${codeOf(new Error(failure.detail || failure.reason))}`);
			if (mine !== undefined) mine.refusal = words;
			if (mine !== undefined && stays) mine.refused = true;
			tell({ type: "status", mood: "problem", text: words, for: 15 });
		};

		/** Each conversation's follow under way: a new one ends it. */
		const follows = new Map<string, { readonly target: Target }>();
		/** Counts the stops: what was on its way at one is dropped. */
		let stops = 0;
		const follow = async (target: Target, spoken: boolean, stay = live, before?: string) => {
			const { session } = target;
			// The live session's own follow covers what its agent does on the Mac.
			if (
				!spoken &&
				(aside !== undefined || [...follows.values()].some((each) => each.target.session === session))
			) {
				return;
			}
			const key = `${session}/${target.conversation ?? ""}`;
			const mine = { target };
			follows.set(key, mine);
			try {
				let worked = false;
				let asked = false;
				const started = Date.now();
				// One from before isn't this run's.
				const old = before ?? (await failureAt(target).catch(() => null))?.id;
				while (!ended && follows.get(key) === mine) {
					await wait(FOLLOW_MS);
					const { state, answers } = await stateOf(target);
					if (state === "working") {
						worked = true;
						// A long thought says so: silence looks like a hang.
						const quiet = Date.now() - Math.max(toldAt, started);
						if (stay && speech === undefined && quiet > QUIET_LONG_MS)
							tell({
								type: "status",
								mood: "thinking",
								text: `Still thinking… ${Math.round((Date.now() - Math.max(busyAt, started)) / 1000)} s`,
							});
						await offer(session).catch((error: unknown) => log(`not asked on the Mac: ${why(error)}`));
					}
					// The newest answer since: a quick run may end between two reads, never seen at work.
					const answer = answers.filter((each) => each.at >= started - 250).at(-1);
					if (state !== "working" && answer === undefined) {
						const failure = await failureAt(target).catch(() => null);
						if (follows.get(key) !== mine) return;
						if (failure !== null && failure.id !== old) {
							if (direction !== undefined) log(`failed ${since(direction.at)} after they finished`);
							direction = undefined;
							hud.ended();
							refuse(failure, target.conversation === undefined ? undefined : aside);
							return;
						}
					}
					if (state !== "working" && (worked || answer !== undefined || Date.now() - started > 8_000)) {
						if (follows.get(key) !== mine) return;
						// The answer is Pi's to show: the Deck goes, and Pi comes forward again. Not over something the agent
						// pointed at, nor long after a typed request left the screen alone, nor while they direct live.
						// In a live session they see no chat: it ends with a word on the Deck, asked for if the agent gave none.
						if (target.conversation !== undefined && worked && answer === undefined && !asked) {
							asked = true;
							worked = false;
							await asServer(async (ctx) =>
								(await ctx.get(SessionControl, { session })).send(
									{
										...at(target),
										text: UNSAID,
										author: { kind: "plugin", plugin: skydeckPlugin.name, name: "Skydeck" },
										requestId: randomUUID(),
									},
									ctx,
								),
							);
							continue;
						}
						if (answer !== undefined && aside !== undefined && aside.conversation === target.conversation)
							aside.answered = true;
						if (asked && worked) log("agent: went on after it stopped without a word");
						if (direction !== undefined) log(`done ${since(direction.at)} after they finished`);
						direction = undefined;
						const { usedAt, pointed } = hud.ended();
						const { word, missed } =
							target.conversation === undefined ? { word: "", missed: false } : inAWord(answer?.text ?? "");
						if (missed) log("it says something wasn't done");
						const whole = target.conversation === undefined || !hud.cards ? "" : cardOf(answer?.text ?? "");
						if (whole !== "") {
							answering = true;
							tell({ type: "answer", text: whole, top: lastSaid.words.slice(0, 200) });
							log("an answer on the screen");
						}
						if (word !== "")
							tell({ type: "status", mood: missed ? "problem" : "done", text: word, for: missed ? 12 : 5 });
						else tell({ type: "idle" });
						void teach();
						if (stay || live) return;
						if (!pointed && (spoken || Date.now() - usedAt < BACK_MS)) showPi();
						return;
					}
				}
			} catch (error) {
				tell({ type: "status", mood: "problem", text: "Lost the session", for: 4 });
				log(`lost the session: ${why(error)}`);
			} finally {
				if (follows.get(key) === mine) {
					follows.delete(key);
					if (asking?.session === session) {
						tell({ type: "asked", id: asking.request });
						asking = undefined;
					}
					// The window is another now: what they say next starts from it.
					if (follows.size === 0) speech = undefined;
				}
			}
		};

		// Live sessions

		/** A live session's own conversation: opened at its first words, closed with a summary in the main chat. */
		type Aside = {
			session: SessionId | undefined;
			readonly name: string;
			readonly startedAt: number;
			directions: number;
			/** What was asked in it. */
			readonly said: string[];
			/** The chat it is for besides: its briefing comes from there, its summary goes there too. */
			readonly tied: string;
			/** Undefined once it couldn't be opened: what is said goes to the main chat then. */
			opening: Promise<ConversationKey | undefined>;
			conversation: ConversationKey | undefined;
			/** Its model is reading its instructions: what is said meanwhile waits for that, as it would anyway. */
			warming?: Promise<void>;
			/** Whether its model reads slowly, as measured before. */
			slow?: boolean;
			/** Its model isn't offered, or refuses: nothing said goes to any other. */
			refused?: boolean;
			/** Whether its model answered them at least once. */
			answered?: boolean;
			/** What they were told of its last refusal. */
			refusal?: string;
			/** What the account its model is asked through is called. */
			provider?: string;
		};
		let aside: Aside | undefined;
		/** Conversations whose summary is being written: no stop is meant for that. */
		const summing = new Set<ConversationKey>();

		/** How fast each model a person chose reads, as measured: kept, so it is measured once. */
		const paces = (): Record<string, boolean> => {
			try {
				return JSON.parse(readFileSync(paths().pace, "utf8")) as Record<string, boolean>;
			} catch {
				return {};
			}
		};
		/**
		 * Readies a model a person chose before they have said their first words. One that reads slowly reads its
		 * instructions now, by a turn of its own; what comes after goes on from there.
		 */
		const warmUp = async (mine: Aside, session: SessionId, conversation: ConversationKey, choice: ModelChoice) => {
			const began = Date.now();
			const key = `${choice.provider}/${choice.model}`;
			const before = paces()[key];
			const pace = (slow?: boolean) =>
				asServer(async (ctx) =>
					(await ctx.get(Lookout, { session })).pace({ choice, ...(slow === undefined ? {} : { slow }) }, ctx),
				);
			if (before !== undefined) await pace(before);
			if (before !== false) {
				const target = { session, conversation };
				await asServer(async (ctx) =>
					(await ctx.get(SessionControl, { session })).send(
						{
							...at(target),
							text: GET_READY,
							author: { kind: "plugin", plugin: skydeckPlugin.name, name: "Skydeck" },
							requestId: randomUUID(),
						},
						ctx,
					),
				);
				while (!ended && Date.now() - began < WARM_MS) {
					await wait(150);
					const { state, answers } = await stateOf(target);
					if (state === "working") continue;
					if (answers.some((each) => each.at >= began)) break;
					const failure = await failureAt(target).catch(() => null);
					if (failure !== null) return refuse(failure, mine);
				}
			}
			log(`live model ready after ${since(began)}`);
			if (before !== undefined) return;
			// After what the person may be waiting for.
			const measured = pace().then((slow) => {
				writeFileSync(paths().pace, JSON.stringify({ ...paces(), [key]: slow }), { mode: 0o600 });
				log(`live model reads ${slow ? "slowly: light screens" : "fast"}`);
			});
			measured.catch((error: unknown) => log(`live model not measured: ${codeOf(error)}`));
		};

		const openAside = (where: Promise<SessionId>): Aside => {
			const now = new Date();
			const two = (each: number) => String(each).padStart(2, "0");
			const name = `Live ${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;
			const mine: Aside = {
				session: undefined,
				tied: tied.value,
				name,
				startedAt: now.getTime(),
				directions: 0,
				said: [],
				opening: Promise.resolve(undefined),
				conversation: undefined,
			};
			const open = async () => {
				const session = await where;
				mine.session = session;
				const about =
					mine.tied === ""
						? ""
						: await asServer(async (ctx) =>
								(await ctx.get(Lookout, { session: mine.tied as SessionId })).recent(ctx),
							).catch(() => "");
				const computer = voice.value?.computer;
				return asServer(async (ctx) => {
					const choice =
						computer === undefined
							? null
							: await until((await ctx.get(Work, { computer })).model, () => true, ctx);
					const lookout = await ctx.get(Lookout, { session });
					const { conversation, model, provider } = await lookout.openAside(
						{ name, about: about.slice(0, 6_000), ...(choice === null ? {} : { choice }) },
						ctx,
					);
					log(
						`live model: ${model === null ? "the session's own" : `${model.model}, ${model.thinking}`}${choice === null ? " (automatic)" : ""}`,
					);
					mine.provider = provider;
					if (choice !== null) {
						mine.slow = paces()[`${choice.provider}/${choice.model}`] === true;
						mine.warming = warmUp(mine, session, conversation, choice).catch((error: unknown) =>
							log(`live model not warmed: ${codeOf(error)}`),
						);
					}
					return conversation;
				});
			};
			mine.opening = open().then(
				(conversation) => {
					mine.conversation = conversation;
					keepAside(mine);
					log("live conversation opened");
					return conversation;
				},
				(error: unknown) => {
					log(`live conversation not opened: ${why(error)}`);
					if (why(error).includes(NOT_OFFERED)) {
						mine.refused = true;
						mine.refusal = MODEL_GONE;
						tell({ type: "status", mood: "problem", text: MODEL_GONE, for: 12 });
					}
					return undefined;
				},
			);
			return mine;
		};

		/** Kept on disk while open: a restart in the middle still ends it with its summary. */
		const keepAside = ({ session, name, startedAt, directions, conversation, tied, said }: Aside) => {
			try {
				writeFileSync(
					paths().aside,
					JSON.stringify({ session, name, startedAt, directions, conversation, tied, said }),
					{
						mode: 0o600,
					},
				);
			} catch {
				// only a help
			}
		};

		/** Waits until `target`'s run ended; the newest answer since `since`. */
		const quiet = async (target: Target, since: number, most: number) => {
			for (const until = Date.now() + most; !ended && Date.now() < until; await wait(500)) {
				const { state, answers } = await stateOf(target);
				if (state === "working" || sending > 0) continue;
				return answers.filter((each) => each.at >= since).at(-1)?.text;
			}
			return undefined;
		};

		/** Ends a live session's conversation once its work is done: what came of it goes to its chat. */
		const finish = async (mine: Aside) => {
			const conversation = await mine.opening;
			const { session, name, startedAt, directions } = mine;
			if (conversation === undefined || session === undefined) return;
			const target = { session, conversation };
			const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60_000));
			try {
				let summary = "";
				// A model that refuses writes no summary either: what it did before is in the conversation, and nothing is nothing.
				if (mine.refused === true)
					summary = mine.answered === true ? `- It stopped partway: ${mine.refusal ?? MODEL_GONE}` : "";
				else if (directions > 0) {
					await quiet(target, 0, WORK_MS);
					if (ended) return; // the next start goes on from what is kept
					summing.add(conversation);
					let said: string | undefined;
					// Asked again once: a stop that was on its way may have ended the first.
					for (let turn = 0; said === undefined && turn < 2 && !ended; turn += 1)
						said = await summed(target, turn);
					if (ended) return;
					summary = said?.trim() || "- It ended without a summary: its conversation has what was done.";
					// Beside: the summary never waits for a name.
					void entitle(session, mine.said, said ?? "");
				}
				const closing = { conversation, name, summary: summary.slice(0, 20_000), minutes, directions };
				await asServer(async (ctx) => (await ctx.get(Lookout, { session })).closeAside(closing, ctx));
				if (summary !== "" && mine.tied !== "" && mine.tied !== session) {
					await asServer(async (ctx) =>
						(await ctx.get(Lookout, { session: mine.tied as SessionId })).tell({ ...closing, session }, ctx),
					);
				}
				used(session);
				const { value } = voice;
				if (summary !== "" && value !== null) {
					const recap = { session, line: firstLine(summary), at: Date.now() };
					await asServer(async (ctx) =>
						(await ctx.get(Work, { computer: value.computer })).addRecap(recap, ctx),
					).catch((error: unknown) => log(`recap not listed: ${why(error)}`));
				}
				log(summary !== "" ? "live summary in the chat" : "live conversation closed, nothing said");
				// Another may have begun meanwhile, and be what is kept now.
				if (aside === undefined) rmSync(paths().aside, { force: true });
			} catch (error) {
				log(`live summary failed: ${why(error)}`);
			} finally {
				summing.delete(conversation);
			}
		};

		const summed = async (target: Target & { readonly conversation: ConversationKey }, turn: number) => {
			const since = Date.now() - 250;
			await asServer(async (ctx) =>
				(await ctx.get(SessionControl, { session: target.session })).send(
					{
						conversation: target.conversation,
						text: SUMMARY,
						author: { kind: "plugin", plugin: skydeckPlugin.name, name: "Skydeck" },
						requestId: `summary:${target.conversation}:${turn}:${since}`,
					},
					ctx,
				),
			);
			await wait(500);
			let said: string | undefined;
			for (let tries = 0; said === undefined && tries < 10 && !ended; tries += 1) {
				said = await quiet(target, since, 120_000);
				if (said === undefined) await wait(500);
			}
			return said;
		};

		/** What a workspace is called now, and calling it something else: as the server, which may. */
		const nameOf = (session: SessionId) =>
			asServer(
				async (ctx) => (await until((await ctx.get(Workspace, { workspace: session })).info, () => true, ctx)).name,
			);
		const rename = (session: SessionId, name: string) => asServer((ctx) => renameSession(session, name, ctx));

		/**
		 * Names a thread by what was asked in it and, once known, what was done: at its first words, and again at the end
		 * of each live session. A name the person gave it stays.
		 */
		const entitle = async (session: SessionId, said: readonly string[], done: string) => {
			const mine = thread?.session === session ? thread : undefined;
			if (said.length === 0 && done === "") return;
			try {
				const called = await nameOf(session);
				if (!isStandIn(called) && called !== mine?.name) return;
				const before = isStandIn(called) ? [] : [`(so far it is named “${called}”)`];
				const title = await asServer(async (ctx) =>
					(await ctx.get(Lookout, { session })).title({ ask: titleAsk([...before, ...said], done) }, ctx),
				);
				if (title === "") throw new Error("no model gave a name");
				if (title === called) return;
				await rename(session, title);
				if (mine !== undefined) {
					mine.name = title;
					keepThread();
				}
				log("thread named");
			} catch (error) {
				log(`thread not named: ${why(error)}`);
			}
		};

		/** Names the threads of the space that still have the name they were made with, and removes the empty ones. */
		const entitleOld = async (space: WorkspaceId) => {
			const chats = await asServer((ctx) => chatsIn(space, ctx)).catch(() => []);
			for (const { session, name } of chats) {
				if (ended || !isStandIn(name) || live || busy()) continue;
				const about = await asServer(async (ctx) => (await ctx.get(Lookout, { session })).recent(ctx)).catch(
					() => undefined,
				);
				if (about === undefined) continue;
				if (about !== "") await entitle(session, [], about);
				// Left by a tap: nothing was ever said in it.
				else if (session !== thread?.session) await removeThread(space, session).catch(() => undefined);
			}
		};

		/** Lists what came of the sessions had before recaps were kept: once, the newest of them. */
		const recapOld = async (space: WorkspaceId, computer: Voice["computer"]) => {
			const chats = await asServer((ctx) => chatsIn(space, ctx)).catch(() => []);
			for (const { session } of chats.slice(0, RECAPS_BEFORE)) {
				while (!ended && (live || busy())) await wait(5_000);
				if (ended) return;
				await asServer(async (ctx) => {
					const work = await ctx.get(Work, { computer });
					if (work.recaps.value.some((each) => each.session === session)) return;
					const line = lastRecap(await (await ctx.get(Lookout, { session })).recent(ctx));
					if (line !== "") await work.addRecap({ session, line, at: 0 }, ctx);
				}).catch((error: unknown) => log(`recap not listed: ${why(error)}`));
			}
		};

		/** Ends the live session under way, if one is. */
		const endAside = () => {
			const over = aside;
			aside = undefined;
			if (over !== undefined && !ended) void finish(over);
		};

		/** What a person is saying now, and what was done ahead of its end. */
		type Speech = {
			words: string;
			apps: readonly string[];
			readonly opened: Set<string>;
			readonly done: string[];
			ahead: Ahead | undefined;
			/** The words the scout was last asked about. */
			asked: string;
			/** Set once they finished or gave up: nothing more is begun. */
			over: boolean;
			running: Promise<void> | undefined;
			/** Something is being opened, not only thought about. */
			acting: boolean;
		};
		let speech: Speech | undefined;

		/** They began to speak: the apps' names, the models and the session's worker are got ready meanwhile. */
		const begin = () => {
			const now = voice.value;
			if (speech !== undefined) speech.over = true;
			speech = undefined;
			// A run under way uses the screen: what they say then steers it.
			if (now === null || busy()) return;
			const mine: Speech = {
				words: "",
				apps: [],
				opened: new Set(),
				done: [],
				ahead: undefined,
				asked: "",
				over: false,
				running: undefined,
				acting: false,
			};
			speech = mine;
			asServer(async (ctx) => {
				const work = await ctx.get(Work, { computer: now.computer });
				// Pi itself is in front as often as not, and never read: then there is nothing to go on from yet.
				mine.ahead = await work.glance({ app: "" }, ctx).catch(() => undefined);
				// Last: with the names known an app may be opened, and the window read then stays the one gone on from.
				mine.apps = await work.appNames(ctx);
				void teach();
				advance(mine, now);
			}).catch((error: unknown) => console.warn("skydeck: no apps to open ahead", error));
			sessionFor(now)
				.then((session) => asServer(async (ctx) => (await ctx.get(Lookout, { session })).warm(ctx)))
				.catch((error: unknown) => log(`no scout: ${why(error)}`));
		};

		/** Whether Pi was in front as they began to speak, or came there since. */
		const inPi = () => speech?.ahead?.app === PI.name;

		/** The browser last seen in front. */
		let browsed = "";

		/** What of the sentence they are in was handed to the agent already, and what looked finished at the last word. */
		let handed = "";
		let about = "";
		let handing: Promise<void> = Promise.resolve();
		/** Hands on what they are done asking for while they go on: in a live session, with its agent ready. */
		/** Sites they were on since Skydeck runs, by the browser's address bar. */
		const visited = new Set<string>();
		const goesTo = (host: string) => visited.has(host.replace(/^www\./, ""));
		const notice = ({ browser, text: shows }: Ahead) => {
			if (!browser) return;
			for (const [, host] of shows.matchAll(/= "(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?=[/?"])/gi))
				visited.add(host!.toLowerCase());
		};
		/** Whether all that was asked so far was done ahead by itself: then there is nothing in it for the agent. */
		const isDone = (part: string): boolean => {
			const mine = speech;
			if (mine === undefined) return false;
			return wishes(part).every((wish) => [...mine.opened].some((name) => onlyOpens(wish, name)));
		};
		const handOn = (words: string) => {
			const part = finished(words);
			// Heard the same twice: a word may still change as the next comes.
			const steady = part !== "" && part === about;
			about = part;
			if (!steady || !live || aside === undefined || aside.refused === true) return;
			const next = restOf(part, handed);
			if (next === undefined || next === "" || isDone(next)) return;
			const [now, mine, had] = [voice.value, aside, handed];
			if (now === null) return;
			handed = part;
			const before = stops;
			handing = handing.then(async () => {
				const conversation = await mine.opening;
				await mine.warming;
				if (conversation === undefined || mine.refused === true || stops !== before) {
					handed = had;
					return;
				}
				sending += 1;
				try {
					const opened = await settle();
					mine.directions += had === "" ? 1 : 0;
					direction = { at: Date.now(), stepped: false };
					await direct(
						now,
						{ session: await sessionFor(now), conversation },
						next,
						opened,
						' live="true" unfinished="true"',
					);
					log("ahead: a part of it sent");
				} catch (error) {
					handed = had;
					log(`ahead: a part not sent: ${why(error)}`);
				} finally {
					sending -= 1;
				}
			});
		};

		/** Sends what they said as theirs, and follows what comes of it. */
		const direct = async (
			now: Voice,
			target: Target,
			words: string,
			more: string,
			how: string,
			stay = true,
			typed = false,
		) => {
			const { session } = target;
			const old = (await failureAt(target).catch(() => null))?.id ?? "";
			await asServer(async (ctx) => {
				// Asked at each send: the person may have lost the session since they turned voice on.
				if (!(await maySend(session, now.person, ctx))) throw new Error("the person may not write in the session");
				await (await ctx.get(SessionControl, { session })).send(
					{
						...at(target),
						text: `<spoken${how}>${words.replaceAll("<", "&lt;")}</spoken>${more}`,
						author: { kind: "person", person: now.person, name: now.name },
						entry: { kind: Spoken.kind, data: typed ? { text: words, typed } : { text: words } },
						requestId: randomUUID(),
						whenBusy: "steer",
					},
					ctx,
				);
			});
			void follow(target, true, stay, old);
		};

		const advance = (mine: Speech, now: Voice) => {
			if (mine.over || mine.running !== undefined) return;
			mine.running = ahead(mine, now)
				.catch((error: unknown) => log(`ahead: ${why(error)}`))
				.finally(() => {
					mine.running = undefined;
				});
		};

		/** Does what the words so far already say, until they say nothing new. */
		const acting = async <T>(mine: Speech, work: () => Promise<T>): Promise<T> => {
			mine.acting = true;
			try {
				return await work();
			} finally {
				mine.acting = false;
			}
		};
		const ahead = async (mine: Speech, now: Voice): Promise<void> => {
			// Not before the window in front was read (`begin`).
			while (!mine.over && !busy() && mine.apps.length > 0) {
				const heard = appSaid(mine.words, mine.apps, (name) =>
					isOnly(name, [...shown, ...(mine.ahead?.items ?? [])]),
				);
				if (heard !== undefined && !heard.sure && !mine.opened.has(heard.name)) {
					// "Open Lighthouse" may go on to "boxes": opened once they pause there.
					const so = mine.words;
					await wait(PAUSE_MS);
					if (mine.words !== so) continue;
				}
				const app = heard?.name;
				if (app !== undefined && !mine.opened.has(app)) {
					if (mine.over || busy()) return;
					mine.opened.add(app);
					mine.ahead = await acting(mine, () =>
						asServer(async (ctx) => (await ctx.get(Work, { computer: now.computer })).glance({ app }, ctx)),
					);
					mine.done.push(`opened ${mine.ahead.app}`);
					log("ahead: an app");
					tell({ type: "aside", text: `Opened ${mine.ahead.app}` });
					continue;
				}
				const { words } = mine;
				if (mine.ahead !== undefined) notice(mine.ahead);
				if (mine.ahead?.browser === true) browsed = mine.ahead.app;
				const site = mine.ahead?.browser === true ? siteSaid(words, goesTo) : siteMeant(words, mine.apps, goesTo);
				if (site !== undefined && mine.ahead?.browser !== true && !mine.opened.has(site)) {
					// In the browser they used last: none known, and the agent opens it.
					const app = browsed;
					if (app === "" || !mayOpen(words)) return;
					mine.opened.add(app);
					mine.ahead = await acting(mine, () =>
						asServer(async (ctx) => (await ctx.get(Work, { computer: now.computer })).glance({ app }, ctx)),
					);
					if (!mine.ahead.browser) return;
					continue;
				}
				if (site !== undefined && !mine.opened.has(site)) {
					mine.opened.add(site);
					mine.ahead = await acting(mine, () =>
						asServer(async (ctx) => (await ctx.get(Work, { computer: now.computer })).nudge({ site }, ctx)),
					);
					mine.done.push(`opened ${site}`);
					log("ahead: a site");
					tell({ type: "aside", text: `Opened ${site.replace(/^www\./, "")}` });
					continue;
				}
				if (
					mine.ahead === undefined ||
					(mine.ahead.items.length === 0 && !mine.ahead.browser) ||
					words === mine.asked ||
					!mayOpen(words)
				)
					return;
				mine.asked = words;
				const { items, app: front, browser } = mine.ahead;
				if (lately === undefined) return;
				const scout = lately;
				const askedAt = Date.now();
				const answer = await asServer(async (ctx) =>
					(await ctx.get(Lookout, { session: scout })).think(
						{ ask: scoutAsk(words, front, items, mine.done, browser) },
						ctx,
					),
				);
				const step = scoutStep(answer, items, browser);
				log(
					`ahead: the scout ${answer === "" ? "gave no answer" : step === undefined ? "waits" : "names something"} (${since(askedAt)})`,
				);
				if (step === undefined || mine.over || busy()) continue;
				if ("site" in step && !goesTo(step.site) && !isNamed(step.site)) continue;
				const name =
					"site" in step
						? `opened ${step.site}`
						: "click" in step
							? `opened “${step.click}”`
							: `scrolled ${step.scroll}`;
				if (mine.done.at(-1) === name || ("site" in step && mine.done.includes(name))) continue;
				try {
					mine.ahead = await acting(mine, () =>
						asServer(async (ctx) => (await ctx.get(Work, { computer: now.computer })).nudge(step, ctx)),
					);
				} catch {
					continue; // gone, or no plain opening after all: the agent decides once they finished
				}
				mine.done.push(name);
				if ("site" in step) mine.opened.add(step.site);
				log(`ahead: a ${Object.keys(step)[0]}`);
				tell({ type: "aside", text: name.charAt(0).toUpperCase() + name.slice(1) });
			}
		};

		/** They finished: what is being done ends, nothing more begins, and what was done goes with their words. */
		const settle = async (): Promise<string> => {
			const mine = speech;
			speech = undefined;
			if (mine === undefined) return "";
			mine.over = true;
			// A thought is let go at once; what is being opened gets a moment, then the agent looks for itself.
			if (mine.acting) await Promise.race([mine.running, wait(SETTLE_MS)]);
			if (mine.acting)
				return "\n(Something you began to open while they spoke is still coming up: give `app`, not a view from before.)";
			if (mine.ahead === undefined) return "";
			const { view, app, title } = mine.ahead;
			const text = live && aside?.slow === true ? mine.ahead.text.slice(0, LIGHT_TEXT) : mine.ahead.text;
			return `\n<ahead>\n${mine.done.length === 0 ? "They spoke with this window in front:" : `While they spoke you ${mine.done.join(", then ")}. The window now:`}\nview ${view} · ${app} · ${title}\n${text}\n</ahead>`;
		};

		/** What they said last: a send to another chat has to be what they just asked for. */
		let lastSaid = { words: "", at: 0 };
		/** Whether an answer stands on their screen. */
		let answering = false;
		/** What they said lately, oldest first: one wish may come in two directions. */
		let recently: { readonly words: string; readonly at: number }[] = [];
		const said = async (words: string, typed = false) => {
			const now = voice.value;
			if (now === null || words.trim() === "") return;
			// As it is when they say it: the session may end while this is on its way.
			const directed = live;
			const before = stops;
			if (directed && FRESH.test(words.trim())) {
				// The one so far ends with its summary; what they say next begins a thread of its own.
				endAside();
				void sessionFor(now, true).catch(() => undefined);
				tell({ type: "status", mood: "done", text: "New live session", for: 3 });
				return;
			}
			if (answering && PUT_AWAY.test(words.trim())) {
				answering = false;
				tell({ type: "answer-gone" });
				tell({ type: "idle" });
				return;
			}
			lastSaid = { words, at: Date.now() };
			recently = [...recently, lastSaid].slice(-3);
			direction = { at: Date.now(), stepped: false };
			if (directed)
				// The rest of a sentence under way adds to it: nothing of it is cut short.
				void asServer(async (ctx) =>
					(await ctx.get(Work, { computer: now.computer })).hurry({ said: words, cut: handed === "" }, ctx),
				).catch(() => undefined);
			if (directed) {
				// Refused before: they may have chosen another meanwhile, or paid.
				if (aside?.refused === true) endAside();
				aside ??= openAside(sessionFor(now));
				if (handed === "") aside.directions += 1;
				if (aside.said.length < 60) aside.said.push(words.slice(0, 300));
			}
			const mine = directed ? aside : undefined;
			sending += 1;
			try {
				// What they were done with was handed on while they spoke: this is the rest of it.
				await handing;
				const had = handed;
				handed = "";
				about = "";
				const left = restOf(words, had);
				if (left === "") return;
				const text = left ?? words;
				const known =
					had === ""
						? ""
						: left === undefined
							? `\n(You have the beginning of this already: “${had.replaceAll("<", "&lt;")}”. Do what is new in it.)`
							: "\n(The rest of the sentence you are at work on.)";
				const opened = await settle();
				const conversation = await mine?.opening;
				await mine?.warming;
				if (mine?.refused === true) {
					// Asked for again at their next words.
					tell({ type: "status", mood: "problem", text: mine.refusal ?? MODEL_GONE, for: 15 });
					direction = undefined;
					return;
				}
				if (mine?.conversation !== undefined) keepAside(mine);
				// Stopped while it was on its way: not said any more.
				if (stops !== before) return;
				const target: Target = {
					session: await sessionFor(now),
					...(conversation === undefined ? {} : { conversation }),
				};
				const session = target.session;
				const how = `${directed ? ' live="true"' : ""}${typed ? ' typed="true"' : ""}`;
				await direct(now, target, text, `${known}${opened}`, how, directed, typed);
				log(`sent${opened === "" ? "" : ", with what was opened ahead"}`);
				used(session);
				// At once by its first words, so it never stands there as a time.
				if (thread?.session === session && thread.name === "") void entitle(session, [words], "");
				if (!directed && now.space !== undefined) show.set({ session, count: show.value.count + 1 });
			} catch (error) {
				log(`not sent: ${why(error)}`);
				tell({
					type: "status",
					mood: "problem",
					text: "That didn't reach Pi. Is the session still there?",
					for: 5,
				});
			} finally {
				sending -= 1;
			}
		};

		const forget = () => {
			handed = "";
			about = "";
			if (speech !== undefined) speech.over = true;
			speech = undefined;
		};

		const stop = async () => {
			forget();
			hud.stopAll();
			stops += 1;
			direction = undefined;
			asking = undefined;
			const targets = [...follows.values()]
				.map(({ target }) => target)
				.filter(({ conversation }) => conversation === undefined || !summing.has(conversation));
			if (aside?.conversation !== undefined && aside.session !== undefined)
				targets.push({ session: aside.session, conversation: aside.conversation });
			follows.clear();
			hud.ended();
			await Promise.allSettled(
				targets.map((target) =>
					asServer(async (ctx) =>
						(await ctx.get(SessionControl, { session: target.session })).stop(at(target), ctx),
					),
				),
			);
		};

		const count = (words: string) => words.split(/\s+/).filter((each) => each !== "").length;

		const took = (message: {
			readonly type?: unknown;
			readonly text?: unknown;
			readonly missing?: unknown;
			readonly on?: unknown;
			readonly id?: unknown;
			readonly yes?: unknown;
			readonly near?: unknown;
			readonly version?: unknown;
			readonly kept?: unknown;
		}) => {
			if (message.type === "said" && typeof message.text === "string") {
				log(`said ${count(message.text)} words`);
				void said(mended(message.text.slice(0, 8_000), shown, own, inPi()));
			} else if (message.type === "typed" && typeof message.text === "string") {
				log(`typed ${count(message.text)} words`);
				void said(message.text.slice(0, 8_000), true);
			} else if (message.type === "answer" && typeof message.id === "string") {
				answered(message.id, message.yes === true).catch((error: unknown) => {
					log(`not answered: ${why(error)}`);
					tell({ type: "status", mood: "problem", text: "That didn't reach Pi. Answer it there", for: 5 });
				});
			} else if (message.type === "see") {
				if (asking === undefined || asking.request !== message.id) return;
				show.set({ session: asking.session, count: show.value.count + 1 });
				showPi();
			} else if (message.type === "listening") {
				log(follows.size > 0 ? "listening, a run under way" : "listening");
				begin();
			} else if (message.type === "heard" && typeof message.text === "string") {
				if (voice.value === null) return;
				const words = mended(message.text.slice(0, 2_000), shown, own, inPi());
				// Its conversation is opened while they still say the first thing.
				if (live) aside ??= openAside(sessionFor(voice.value));
				handOn(words);
				// The run that held the screen may have ended since they began.
				if (speech === undefined && !busy()) begin();
				if (speech === undefined) return;
				speech.words = restOf(words, handed) ?? words;
				advance(speech, voice.value);
			} else if (message.type === "live") {
				setLive(message.on === true);
				log(live ? "live session" : "live session ended");
				if (voice.value === null) return;
				if (live) {
					// Opened now, not at their first word: that takes seconds in a thread just made.
					aside ??= openAside(sessionFor(voice.value));
				} else {
					endAside();
					tied.set("");
					void tidy();
				}
			} else if (message.type === "hand") {
				hud.hand(message.on === true);
				if (message.on === true) log("they took over");
			} else if (message.type === "answer-closed") {
				answering = false;
			} else if (message.type === "hello") {
				hud.hello(typeof message.version === "string" ? message.version : "");
			} else if (message.type === "halt") {
				log("halt");
				void stop();
			} else if (message.type === "forgot") {
				log("nothing said, or cancelled");
				forget();
				if (!live) void tidy();
			} else if (message.type === "stop") {
				log("stop");
				void stop();
			} else if (message.type === "ready") {
				missing.set(typeof message.missing === "string" ? message.missing : "");
				void teach();
			} else if (message.type === "mic") {
				// Numbers only: how loud they are, and how much of the sound counted.
				const [near, kept] = [message.near, message.kept].map((each) =>
					typeof each === "number" ? each : undefined,
				);
				log(
					`mic: ${near === undefined ? "not tuned" : `tuned to ${near.toFixed(0)} dB`}, ${Math.round((kept ?? 1) * 100)}% counted`,
				);
			} else if (message.type === "off") {
				// Ended meanwhile (a reload): the next start finds the voice off by its file.
				off().catch((error: unknown) => log(`off: ${why(error)}`));
			}
		};

		const accept = (socket: Socket) => {
			line?.destroy();
			line = socket;
			let buffer = "";
			socket.setEncoding("utf8");
			socket.on("data", (data: string) => {
				buffer += data;
				if (buffer.length > LINE_MAX) return socket.destroy();
				for (let end = buffer.indexOf("\n"); end >= 0; end = buffer.indexOf("\n")) {
					const text = buffer.slice(0, end);
					buffer = buffer.slice(end + 1);
					try {
						took(JSON.parse(text));
					} catch {
						// no message
					}
				}
			});
			socket.on("error", () => socket.destroy());
			socket.on("close", () => {
				if (line !== socket) return;
				line = undefined;
				setLive(false);
				if (aside !== undefined) {
					endAside();
				}
				hud.connect(undefined);
				if (!ended) connected.set(false);
			});
			hud.connect(tell);
			connected.set(true);
		};

		const listen = async () => {
			if (server !== undefined) return;
			const { socket } = paths();
			mkdirSync(FOLDER, { recursive: true, mode: 0o700 });
			chmodSync(FOLDER, 0o700);
			rmSync(socket, { force: true });
			const made = createServer(accept);
			server = made;
			await new Promise<void>((resolve, reject) => {
				made.once("error", reject);
				made.listen(socket, () => resolve());
			});
			chmodSync(socket, 0o600);
			// Started by macOS, not by Pi: the microphone permission is then Skydeck's own.
			if (TEST === undefined) execFile("/usr/bin/open", ["-g", "-a", APP, "--args", "--socket", socket]);
		};

		const close = () => {
			line?.destroy();
			line = undefined;
			hud.connect(undefined);
			server?.close();
			server = undefined;
		};

		/** Holds the computer while it has the voice: its driver runs, and what was opened ahead is still its view later. */
		let letGo: (() => void) | undefined;
		const keep = (computer: Voice["computer"]) => {
			letGo?.();
			const done = new Promise<void>((resolve) => {
				letGo = resolve;
			});
			asServer(async (ctx) => {
				await ctx.get(Work, { computer });
				await done;
			}).catch((error: unknown) => console.warn("skydeck: the computer wasn't kept", error));
		};

		const off = async () => {
			forget();
			letGo?.();
			follows.clear();
			lately = undefined;
			voice.set(null);
			missing.set("");
			rmSync(paths().kept, { force: true });
			tell({ type: "quit" });
			await new Promise((resolve) => setTimeout(resolve, 150));
			close();
			connected.set(false);
		};

		self.open(
			async () => {
				const { kept, aside: left, thread: last } = paths();
				if (existsSync(last)) {
					try {
						thread = JSON.parse(readFileSync(last, "utf8")) as Thread;
					} catch {
						rmSync(last, { force: true });
					}
				}
				if (existsSync(left)) {
					try {
						const { conversation, ...rest } = JSON.parse(readFileSync(left, "utf8")) as Omit<Aside, "opening">;
						// Once the server is up: its worker is reached through it.
						setTimeout(() => {
							if (!ended) void finish({ ...rest, conversation, opening: Promise.resolve(conversation) });
						}, 2_000);
					} catch {
						rmSync(left, { force: true });
					}
				}
				if (existsSync(kept) && helperInstalled()) {
					try {
						voice.set(JSON.parse(readFileSync(kept, "utf8")) as Voice);
						await haveHelper();
						if (ended) return;
						await listen();
						if (voice.value !== null) keep(voice.value.computer);
						const space = voice.value?.space;
						if (space !== undefined) setTimeout(() => void entitleOld(space), 4_000);
						// A space from before it had a page: given it once, so another choice since stays.
						if (space !== undefined && voice.value?.home !== true)
							setTimeout(() => {
								const now = voice.value;
								if (ended || now === null || now.space !== space) return;
								asServer((ctx) => opensHome(space, ctx)).then(
									() => {
										if (voice.value !== now) return;
										const next = { ...now, home: true };
										voice.set(next);
										writeFileSync(kept, JSON.stringify(next), { mode: 0o600 });
										log("the space has its page");
										void recapOld(space, next.computer);
									},
									(error: unknown) => log(`the space kept its page: ${why(error)}`),
								);
							}, 2_000);
					} catch (error) {
						console.warn("skydeck: voice didn't start again", error);
					}
				}
			},
			() => {
				ended = true;
				forget();
				letGo?.();
				close();
			},
		);

		/** Every chat at or below `workspace`, with its name. */
		const chatsIn = async (workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>) => {
			const list = await ctx.get(SelectionList, {
				screen: skydeckPlugin.id("chats"),
				selection: Chats.name,
				workspace,
			});
			const followed = await list.list.watch(ctx);
			followed.start(async () => {});
			while (followed.value.moreAfter && followed.value.rows.length < CHATS_MAX) await list.more(ctx);
			return followed.value.rows.map(({ row, name }) => ({ session: sessionOf(row as WorkspaceId), name }));
		};

		/** The one chat of theirs whose name has all the words of `chat`; refused with what there is otherwise. */
		const chatNamed = async (chat: string, person: PersonId, ctx: Ctx<PiRoamPrincipal>) => {
			const mine: { session: SessionId; name: string }[] = [];
			const words = plainWords(chat);
			const things = await ctx.get(Things, {});
			for (const { session, name } of await chatsIn(await things.pi({}, ctx), ctx)) {
				const has = plainWords(name);
				if (!words.every((word) => has.some((each) => each.startsWith(word)))) continue;
				if (await maySend(session, person, ctx)) mine.push({ session, name });
			}
			const exact = mine.filter(({ name }) => plainWords(name).join(" ") === words.join(" "));
			const [one, ...more] = exact.length > 0 ? exact : mine;
			if (one === undefined) throw invalid("args", `skydeck: no chat in Pi is called “${chat}”`);
			if (more.length > 0) {
				const names = [one, ...more].slice(0, 6).map(({ name }) => `“${name.slice(0, 80)}”`);
				throw invalid("args", `skydeck: several chats fit: ${names.join(", ")}. Ask which`);
			}
			return one;
		};

		return {
			voice: self.derive([voice], ([value]) => value),
			connected: self.derive([connected], ([value]) => value),
			missing: self.derive([missing], ([value]) => value),
			turnOn: async (next) => {
				const now = voice.value;
				// It would leave the space without a word, and its sessions with it: a chat is spoken to from there too.
				if (now?.space !== undefined && next.session !== undefined && now.person === next.person)
					throw invalid("args", "skydeck: voice is on in the Skydeck space", {
						message: messages.message("voiceInSpace"),
					});
				await listen();
				voice.set(next);
				keep(next.computer);
				writeFileSync(paths().kept, JSON.stringify(next), { mode: 0o600 });
				return null;
			},
			turnOff: async ({ computer }) => {
				if (voice.value?.computer === computer) await off();
				return null;
			},
			live: self.derive([liveNow], ([value]) => value),
			tied: self.derive([tied], ([value]) => value),
			show: self.derive([show], ([value]) => value),
			goLive: async ({ session, person }, ctx) => {
				const now = voice.value;
				if (now === null || now.person !== person) throw invalid("args", "skydeck: the voice isn't yours");
				if (line === undefined) throw invalid("args", "skydeck: the Mac helper isn't connected");
				if (session !== undefined && !(await maySend(session, person, ctx)))
					throw invalid("args", "skydeck: you may not write in that chat");
				tied.set(session === undefined || session === now.session ? "" : session);
				tell({ type: "go-live" });
				return null;
			},
			setUpSpace: async ({ from, person, name }, ctx) => {
				const things = await ctx.get(Things, {});
				const pi = await things.pi({}, ctx);
				const by = { kind: "person", person } as const;
				const { workspace: space } = await makeWorkspace(
					things,
					Space,
					{ workspace: pi, name: "Skydeck", input: {}, by },
					ctx,
				);
				const list = await ctx.get(ThingsList, { workspace: space, kind: ComputerKind.name, from: "here" });
				const { rows } = await until(list.list, (each) => each.rows.length > 0, ctx);
				const computer = idOf(ComputerKind, rows[0]!)!;
				const [old, own] = [await ctx.get(Work, { computer: from }), await ctx.get(Work, { computer })];
				await own.setAsk({ ask: old.ask.value }, ctx);
				for (const { text, how } of old.preferences.value)
					await own.prefer({ text, how }, ctx).catch(() => undefined);
				for (const { bundle } of old.apps.value) await own.addApp({ app: bundle }, ctx).catch(() => undefined);
				await own.setModel({ model: old.model.value }, ctx);
				if (old.steer.value) {
					await own.setSteer({ steer: true }, ctx);
					await old.setSteer({ steer: false }, ctx);
				}
				if (old.full.value) {
					await own.setFull({ full: true }, ctx);
					await old.setFull({ full: false }, ctx);
				}
				// The voice goes along when it is this computer's; else it is turned on there, which gets the Mac's app first.
				const now = voice.value;
				if (now !== null && now.computer === from) {
					const next: Voice = { computer, person, name, space, home: true };
					voice.set(next);
					keep(computer);
					writeFileSync(paths().kept, JSON.stringify(next), { mode: 0o600 });
				}
				log("space set up");
				return space;
			},
			addRemote: async ({ host: at, person }, ctx) => {
				if (!isHost(at))
					throw invalid("args", "skydeck: no SSH host", { message: messages.message("remoteNoHost") });
				// Called what it calls itself, where it answers.
				const own = await runOn(at, "uname -n", 8_000);
				const name = own.code === 0 && /^[\w.-]{1,60}$/.test(own.out.trim()) ? own.out.trim() : hostName(at);
				const things = await ctx.get(Things, {});
				const pi = await things.pi({}, ctx);
				const { workspace: space } = await makeWorkspace(
					things,
					Space,
					{ workspace: pi, name, input: {}, by: { kind: "person", person } },
					ctx,
				);
				const list = await ctx.get(ThingsList, { workspace: space, kind: ComputerKind.name, from: "here" });
				const { rows } = await until(list.list, (each) => each.rows.length > 0, ctx);
				await (await ctx.get(Work, { computer: idOf(ComputerKind, rows[0]!)! })).setHost({ host: at }, ctx);
				log("a computer over SSH added");
				return space;
			},
			remember: async ({ computer, add, remove }, ctx) => {
				const now = voice.value;
				// Their own words, by voice or typed on the Deck: what stays for good is never a window's to say.
				const own = recently.filter(({ at }) => Date.now() - at < SEND_MS).map(({ words }) => words);
				if (now === null || now.computer !== computer || own.length === 0) {
					throw invalid(
						"args",
						"skydeck: only right after the user said so over their apps. Here they can write it under Preferences on the Skydeck page",
					);
				}
				const work = await ctx.get(Work, { computer });
				const before = await until(work.preferences, () => true, ctx);
				const removed = [...new Set(remove ?? [])].flatMap((at) => before[at - 1] ?? []);
				if (add !== undefined) {
					const judged =
						lately === undefined
							? "unknown"
							: await (await ctx.get(Lookout, { session: lately })).keeps({ said: own, rule: add }, ctx);
					if (judged === "no" || (judged === "unknown" && !own.some(saysOutright))) {
						log(
							`preference refused: ${judged === "no" ? "their words don't ask for it" : "nobody could judge it"}`,
						);
						throw invalid(
							"args",
							"skydeck: this wasn't kept, as it doesn't match what they said. If the rule says more than they did, try once more with only what they said. Else tell them it wasn't kept, and to say the whole wish in one sentence or write it under Preferences on the Skydeck page",
						);
					}
				}
				const wrong = removed.find(
					({ text }) => !forgets(own, text) && (add === undefined || !replaces(text, add)),
				);
				if (wrong !== undefined) {
					log("preference kept: their words don't ask to forget it");
					throw invalid("args", `skydeck: they didn't ask to forget “${wrong.text}”. Nothing was changed`);
				}
				if (removed.length > 0) await work.dropPreferences({ ids: removed.map(({ id }) => id) }, ctx);
				if (add !== undefined) await work.prefer({ text: add, how: "said" }, ctx);
				return { count: (await until(work.preferences, () => true, ctx)).length };
			},
			sendTo: async ({ computer, chat, text }, ctx) => {
				const now = voice.value;
				if (now === null || now.computer !== computer) throw invalid("args", "skydeck: only in a live session");
				// The person's own words, not what a window may have talked the agent into.
				if (Date.now() - lastSaid.at > SEND_MS || !SENDS.test(lastSaid.words)) {
					throw invalid("args", "skydeck: only right after the user told you to send something to a chat");
				}
				const found = await chatNamed(chat, now.person, ctx);
				await (await ctx.get(SessionControl, { session: found.session })).send(
					{
						text: `From a live session, sent here because ${now.name} asked for it:\n${text}`,
						author: { kind: "plugin", plugin: skydeckPlugin.name, name: "Skydeck" },
						requestId: randomUUID(),
						whenBusy: "followUp",
					},
					ctx,
				);
				log("sent to a chat");
				return { chat: found.name };
			},
			follow: async ({ session }) => {
				void follow({ session }, false);
				return null;
			},
		};
	});
	// Held as long as the plugin runs: voice works with no page open.
	contribute(host, skydeckPlugin.id("pilot-kept"), (self) => {
		self.get(Pilot, {});
	});
}

/** An answer that says it didn't get done, or not all of it. */
const MISSED =
	/\b(?:couldn['’]t|could not|can['’]t|cannot|unable to|wasn['’]t able|weren['’]t able|didn['’]t work|failed|blocked|not possible|no luck|still open|isn['’]t allowed)\b/i;

const clipped = (words: string, most: number) =>
	words.length <= most ? words : `${words.slice(0, most - 1).replace(/\s+\S*$/, "")}…`;

/**
 * An answer as the Deck's one line: its first sentence when that is short, else that it is done. One that says
 * something wasn't done never reads as done: its sentence saying so is the line, and `missed`.
 */
export function inAWord(answer: string): { readonly word: string; readonly missed: boolean } {
	const plain = answer
		.replaceAll(/[*_`#>]+/g, "")
		.replaceAll(/\s+/g, " ")
		.trim();
	if (plain === "" || /^[….]+$/.test(plain)) return { word: "", missed: false };
	const sentences = plain.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]*(?=\s|$)/g)?.map((each) => each.trim()) ?? [
		plain,
	];
	const miss = sentences.find((each) => MISSED.test(each));
	if (miss !== undefined) return { word: clipped(miss.replace(/^[-•]\s*/, ""), 90), missed: true };
	const first = sentences[0] ?? plain;
	return { word: first.length <= 70 ? first : plain.length <= 120 ? plain : "Done", missed: false };
}

/** An answer to be read whole on the screen; `""`: the Deck's own line says all of it. */
export function cardOf(answer: string): string {
	const text = answer.trim();
	const plain = text
		.replaceAll(/[*_`#>]+/g, "")
		.replaceAll(/\s+/g, " ")
		.trim();
	const laid = /^\s*(?:[-*•]|\d+[.)])\s+\S.*\n\s*(?:[-*•]|\d+[.)])\s+\S/m.test(text);
	if (plain.length <= 120 && !laid) return "";
	return text.length > 6_000 ? `${text.slice(0, 6_000)}…` : text;
}

const why = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Brings Pi's app forward, when that is where Pi is used: never starts it. */
function showPi(): void {
	if (TEST !== undefined) return;
	execFile("/usr/bin/pgrep", ["-f", "Pi Roam.app/Contents/MacOS/Pi Roam"], (missing) => {
		if (missing === null) execFile("/usr/bin/open", ["-b", "com.earendil.pi-roam"]);
	});
}
