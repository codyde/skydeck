// A live session's own conversation, on the session's worker: opened beside the main chat with a short briefing, on a fast
// model and with the computer's tools alone; closed with one summary in the main chat, itself kept among the session's
// archived subagents. To Pi it is a subagent (its tab, its transcript, its stop), directed by the person and not by the
// main agent.
import { type Context, until, withTicks } from "@earendil-works/pi-roam/v1";
import {
	type ConversationKey,
	conversationId,
	conversationKey,
	type ModelChoice,
} from "@earendil-works/pi-roam/v1/harness";
import { type ConversationId, defineTask, type EntryRecord, LiveDoc } from "@earendil-works/pi-roam/v1/worker";
import type { KnownSettings, OpenHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { LiveBriefing, LiveSummary } from "./contract.ts";
import { LIVE_MARK } from "./live-mark.ts";
import { skydeckPlugin } from "./plugin.ts";
import { LAST_SESSION } from "./recaps.ts";
import type { Failure } from "./refusals.ts";

/** All it has: what isn't done in an app goes to the main chat (`computer_pass_on`). */
const TOOLS = [
	"computer_look",
	"computer_act",
	"computer_ask_app",
	"computer_pass_on",
	"computer_send_to",
	"computer_remember",
];

const BRIEFING = `${LIVE_MARK} the user directs you out loud, one thing after another, and watches the app, not this chat. Their words come as <spoken live="true">.
- Take each direction at once, with as few turns as you can, and leave things where it led. The next one may go on from there or be about something else entirely, in another app or window.
- Do the work yourself, in the app they named, else the one the thing lives in: repos, pull requests and issues on github.com in the browser, mail in their mail. Never write it as a request to another AI app or agent (Hatchway, ChatGPT, Claude, a chat in Pi), also when one is open or was used just before: only when they name it as the one to ask.
- \`unfinished="true"\`: they are still speaking, and are done with this much. Do just that, at once; the rest of the sentence comes as the next message.
- Don't report, but always end with a word or two: they see it over their screen ("Done.", "Two match.", "Waiting for your Touch ID."). More only when they asked to know something: then your words are what they get, on a card on their screen that stays. The answer first, in one line, then what matters, up to about 120 words or a short list, with **bold** for what counts and links where there are some. Never that the answer is in a window, or in the chat: say it. Ask back only when you can't go on.
- On a screen you haven't seen yet, wait until it is quiet rather than for words you guess.
- “The user used the computer themselves” in an answer: they stepped in. What they changed is how they want it: go on from there, and never put it back.
- When something wasn't done, that is the word: start with "Couldn't" and what ("Couldn't open Gmail: Chrome has no window."). Never let it pass as done, also when the rest of it worked.
- When what they ask for isn't there, say in the same few words what would bring it up ("Astra needs the studio location.").
- Recognition gets names wrong: go by what is on the screen and what it sounds like. A direction that adds to the one before ("and things like that") belongs to it.
- When they say the same again, or where it is, you were in the wrong place: leave it at once for the window they mean ("Also in sight"), and don't search the old one further. Never say it is done because something of a like name is open.
- A new direction while you are at work comes on top of what you do: finish that first, or drop it only when the new one takes its place. Never leave one silently: your last word covers all that was asked, also what is left undone.
- Something not meant for you (talk to someone else, a scrap) needs nothing done: answer "…".
- Work that isn't done in an app on screen (fixing code, writing something long, research) belongs to the main chat: hand it over with computer_pass_on, in their words, say so in a few words, and stay ready.
- "Send this to the … chat" means one of their chats in Pi: computer_send_to, with what it needs, written out. Only when they say so.
- "Remember that I …", "when I ask for …, do …", "from now on …", "forget that …": computer_remember, then say what you will remember.
- When the session ends you are asked for a summary for the main chat.`;

const CONTEXT_MAX = 4_000;
const PIECE_MAX = 500;
const ENTRIES = 80;

/** Holds the side conversation as the subagents plugin holds its own: done at once, there while the conversation works. */
export const Beside = defineTask<null, { phase: "done" }, null>({
	name: skydeckPlugin.id("beside"),
	version: 1,
	initial: () => ({ phase: "done" }),
	phases: {
		done: (_task, runtime, context) =>
			runtime.commit(() => ({ status: "terminal", outcome: { status: "completed", result: null } }), context),
	},
	abort: (_task, runtime, context) =>
		runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
});

/** What the side conversation is opened and closed with. */
export type Beginning = {
	readonly open: OpenHarness;
	readonly settings: { readonly value: SessionSettings | undefined | null };
};

type Watched = Parameters<typeof until<SessionSettings | undefined | null>>[0];

const known = (settings: SessionSettings | undefined | null): KnownSettings => {
	if (settings?.known !== true || settings.ended) throw new Error("the session's settings aren't known");
	return settings;
};

const user = (text: string) => ({
	role: "user" as const,
	content: [{ type: "text" as const, text }],
	timestamp: Date.now(),
});

/** The models a live session is had with: `directed` does the work, `scout` looks ahead. */
export type Cast = {
	readonly directed: ModelChoice | undefined;
	readonly scout: ModelChoice | undefined;
	/** Resolves once the session holds `scout`. */
	readonly held: (scout: ModelChoice) => Promise<void>;
};

const same = (a: ModelChoice | null | undefined, b: ModelChoice) => a?.provider === b.provider && a.model === b.model;

/** The session's main conversation's model, once its settings are there: one just made has none for a moment. */
export const mainModel = async ({ open, settings }: Beginning, context: Context): Promise<ModelChoice | undefined> => {
	await open.ready(context);
	await until(settings as Watched, (now) => now?.known === true, context);
	const now = known(settings.value);
	return now.conversations.get(now.main)?.model ?? now.model ?? undefined;
};

export async function openAside(
	{ open, settings }: Beginning,
	name: string,
	from: string,
	{ directed, scout, held }: Cast,
	context: Context,
): Promise<ConversationKey> {
	await open.ready(context);
	const main = conversationId(known(settings.value).main);
	const own = await recently(open, main, context);
	const about = [own, from === "" ? "" : `The chat this session is for:\n${from}`]
		.filter((each) => each !== "")
		.join("\n\n");
	const { conversation, anchor } = await open.durable.commit(async (tx) => {
		const task = await tx.createTask(Beside, null, {
			ownership: { kind: "conversation" },
			conversationId: main,
			background: true,
		});
		const child = await tx.createConversation({ ownership: { kind: "task", taskId: task } });
		return { conversation: child.id, anchor: task };
	}, context);
	const key = conversationKey(conversation);
	// A session holds only models one of its conversations was set to, and then for as long as its worker lives. So this
	// one begins on the scout's, before it is asked anything, and goes on with the one that does the work.
	const works = directed ?? (await mainModel({ open, settings }, context));
	const first = scout !== undefined && works !== undefined ? scout : directed;
	try {
		const agent = open.objects === undefined ? undefined : withTicks(open.objects.agent, "spawn");
		if (agent === undefined) throw new Error("the session's agents may open no conversation");
		await agent.addAgent(
			{ conversation: key, name, tools: TOOLS, ...(first === undefined ? {} : { model: first }) },
			context,
		);
	} catch (error) {
		await open.durable.abortTask(anchor, context);
		throw error;
	}
	if (first === scout && scout !== undefined && works !== undefined) {
		await held(scout);
		const row = open.objects === undefined ? undefined : withTicks(open.objects.agent, "configure");
		await row?.setModel({ conversation: key, model: works }, context);
		await until(
			settings as Watched,
			(now) => now?.known === true && same(now.conversations.get(key)?.model, works),
			context,
		);
	}
	// Its model and tools apply before its first request.
	await until(settings as Watched, (now) => now?.known === true && now.conversations.get(key)?.name === name, context);
	await open.ready(context);
	const text =
		about === ""
			? BRIEFING
			: `${BRIEFING}\n\nWhat the main chat was about lately, for what they may refer to:\n${about}`;
	await open.durable.commit(
		(tx) => tx.appendEntry(LiveBriefing, conversation, { data: { about }, model: [user(text)] }),
		context,
	);
	return key;
}

export type Closing = {
	readonly conversation: ConversationKey;
	readonly name: string;
	readonly summary: string;
	readonly minutes: number;
	readonly directions: number;
};

/** What the main chat was about lately. */
export const recent = async ({ open, settings }: Beginning, context: Context): Promise<string> => {
	await open.ready(context);
	return recently(open, conversationId(known(settings.value).main), context);
};

/** Why the newest run of a conversation ended without an answer; null: it did answer, or a person stopped it. */
export async function failureOf(
	{ open, settings }: Beginning,
	conversation: ConversationKey | undefined,
	context: Context,
): Promise<Failure | null> {
	await open.ready(context);
	const id = conversationId(conversation ?? known(settings.value).main);
	return open.durable.commit(async (tx) => {
		const failure = (await tx.doc(LiveDoc, id)).runFailure;
		if (failure === undefined || failure.reason === "aborted" || failure.reason === "reset") return null;
		return { id: String(failure.taskId), reason: failure.reason, detail: (failure.detail ?? "").slice(0, 1_000) };
	}, context);
}

/** Puts a summary in the main chat, waking nobody; `session`: where its conversation is, when elsewhere. */
export async function placeSummary(
	{ open, settings }: Beginning,
	{ summary, ...rest }: Closing & { readonly session?: string },
	context: Context,
): Promise<void> {
	await open.ready(context);
	const main = conversationId(known(settings.value).main);
	const text = `<live-session name="${rest.name}" minutes="${rest.minutes}">\n${summary}\n</live-session>`;
	for (;;) {
		// Between two runs only: inside one it would stand between a call and its result.
		const placed = await open.durable.commit(async (tx) => {
			if ((await tx.doc(LiveDoc, main)).run !== undefined) return false;
			await tx.appendEntry(LiveSummary, main, { data: { summary, ...rest }, model: [user(text)] });
			return true;
		}, context);
		if (placed) return;
		await new Promise((resolve) => setTimeout(resolve, 1_000));
	}
}

/** Ends the side conversation: its summary goes to the main chat (an empty one doesn't), and it is archived. */
export async function closeAside(beginning: Beginning, closing: Closing, context: Context): Promise<void> {
	if (closing.summary !== "") await placeSummary(beginning, closing, context);
	const { objects } = beginning.open;
	const agent = objects === undefined ? undefined : withTicks(objects.agent, "archive");
	await agent?.archiveAgent({ conversation: closing.conversation, archived: true }, context);
}

/** What was said in the main chat lately, oldest first, and the last live session's summary whole: texts only. */
async function recently(open: OpenHarness, main: ConversationId, context: Context): Promise<string> {
	const page = await open.durable.commit(
		(tx) => tx.scanEntries({ conversationId: main, order: "descending" }, ENTRIES),
		context,
	);
	const last = page.items.find((entry) => LiveSummary.is(entry));
	const kept = last !== undefined && LiveSummary.is(last) ? `${LAST_SESSION}${last.data.summary}` : "";
	const lines: string[] = [];
	let room = CONTEXT_MAX - kept.length;
	for (const entry of page.items) {
		const line = LiveSummary.is(entry) ? "" : pieceOf(entry);
		if (line === "") continue;
		room -= line.length;
		if (room < 0) break;
		lines.push(line);
	}
	return [kept, ...lines.reverse()].filter((each) => each !== "").join("\n");
}

/** One entry as a line: who said what, without what windows showed; `""` for a tool's work. */
function pieceOf(entry: EntryRecord): string {
	const message = entry.model?.[0];
	if (message?.role !== "user" && message?.role !== "assistant") return "";
	const parts = typeof message.content === "string" ? [{ type: "text", text: message.content }] : message.content;
	const text = parts
		.map((part) => (part.type === "text" && "text" in part ? String(part.text) : ""))
		.join(" ")
		.replaceAll(/<ahead>[\s\S]*?(<\/ahead>|$)/g, "")
		.replaceAll(/<sender[^>]*\/>|<\/?spoken[^>]*>/g, "")
		.replaceAll(/\s+/g, " ")
		.trim();
	if (text === "") return "";
	return `${message.role === "user" ? "User" : "Agent"}: ${text.length > PIECE_MAX ? `${text.slice(0, PIECE_MAX)}…` : text}`;
}
