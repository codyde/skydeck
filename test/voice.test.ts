// Voice on a whole Pi, with a stand-in for the Mac helper: a person turns it on in a session, what is said becomes their
// message there, the pill goes when the answer is there, and turning it off ends the helper.
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type SessionId,
	until,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { type ConversationKey, conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { owner, TEST_MODEL_PROVIDER, testHarness, testServer } from "@earendil-works/pi-roam/v1/testing";
import { ROOT_CONVERSATION_ID } from "@earendil-works/pi-roam/v1/worker";
import { ComputerKind, LiveBriefing, LiveSummary, Spoken, VoicePage } from "../contract.ts";
import { Lookout } from "../lookout-contract.ts";
import { renameSession } from "../pilot.ts";
import { isStandIn, titleAsk } from "../titles.ts";
import { openThing } from "./open-thing.ts";
import { pluginCopy } from "./plugin-copy.ts";

const ROOT = await pluginCopy();

type Told = { type: string; mood?: string; text?: string };

/** A helper's line: what it was told, and a wait for something among it. */
function helper(socket: Socket) {
	const told: Told[] = [];
	let rest = "";
	socket.setEncoding("utf8");
	socket.on("data", (data: string) => {
		rest += data;
		const lines = rest.split("\n");
		rest = lines.pop() ?? "";
		told.push(...lines.map((line) => JSON.parse(line) as Told));
	});
	return {
		told,
		say: (message: object) => socket.write(`${JSON.stringify(message)}\n`),
		until: async (match: (each: Told) => boolean) => {
			for (let tries = 0; tries < 200; tries += 1) {
				const found = told.find(match);
				if (found !== undefined) return found;
				await new Promise((resolve) => setTimeout(resolve, 50));
			}
			throw new Error(`never told; only ${JSON.stringify(told)}`);
		},
	};
}

async function waitFor<T>(look: () => Promise<T | undefined>): Promise<T> {
	for (let tries = 0; tries < 200; tries += 1) {
		const found = await look();
		if (found !== undefined) return found;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(
		`it never came: ${await readFile(join(process.env.SKYDECK_TEST_FOLDER ?? "", "events.log"), "utf8")}`,
	);
}

it("sends what is said as the person's message, clears the screen when it is answered, and goes off", async (t) => {
	const folder = await mkdtemp(join(tmpdir(), "sky-"));
	process.env.SKYDECK_TEST_FOLDER = folder;
	process.env.SKYDECK_TEST_DRIVER = fileURLToPath(new URL("fake-cua.mjs", import.meta.url));
	const server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	const h = await testHarness(server, { plugins: [ROOT], settings: "agent thing" }, context);
	t.after(async () => {
		await h.close(context);
		await server.close(context);
		await rm(folder, { recursive: true, force: true });
	});
	const person = await owner(server, context);
	const as = <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		server.host.root(work, context, { principal: person });
	const computer = await as(async (ctx) => {
		const at = await ctx.get(Workspace, { workspace: h.workspace });
		return (await at.makeThing!({ kind: ComputerKind.name, name: "Mac", input: {} }, ctx)).thing;
	});
	const entriesOf = (session: SessionId) =>
		as(async (ctx) => {
			const talk = await ctx.get(AgentConversation, {
				session,
				conversation: conversationKey(ROOT_CONVERSATION_ID),
			});
			return ((await talk.entries!({ limit: 100, order: "ascending" }, ctx)) as { items: { kind: string }[] }).items;
		});
	const events = () => readFile(join(folder, "events.log"), "utf8");
	/** A conversation's entries, oldest first: the main one's, or another's. */
	const entries = (conversation?: ConversationKey) =>
		as(async (ctx) => {
			const main = conversationKey(ROOT_CONVERSATION_ID);
			const talk = await ctx.get(AgentConversation, { session: h.session, conversation: conversation ?? main });
			const page = (await talk.entries!({ limit: 100, order: "ascending" }, ctx)) as { items: { kind: string }[] };
			return page.items;
		});
	const setVoice = (voice: boolean) =>
		as(async (ctx) => (await openThing(h.workspace, computer, ctx)).setVoice!({ voice }, ctx));
	await setVoice(true);

	const name = (await readdir(folder)).find((each) => each.endsWith(".sock"));
	assert.ok(name !== undefined, "it listens");
	const mac = helper(connect(join(folder, name)));
	mac.say({ type: "ready", missing: "" });
	// While they speak: the app they name comes up, once, before they are done.
	await as(async (ctx) => (await openThing(h.workspace, computer, ctx)).addApp!({ app: "Notes" }, ctx));
	mac.say({ type: "listening" });
	mac.say({ type: "heard", text: "can you open" });
	mac.say({ type: "heard", text: "can you open notes and" });
	assert.equal((await mac.until(({ type }) => type === "aside")).text, "Opened Notes");
	mac.say({ type: "heard", text: "can you open notes and tell me" });
	mac.say({ type: "said", text: "what's the weather <b>" });
	await mac.until(({ type }) => type === "idle");
	assert.ok(!mac.told.some(({ mood }) => mood === "done"), "the answer is Pi's to show, never the pill's");

	assert.equal(mac.told.filter(({ type }) => type === "aside").length, 1);
	assert.ok(!mac.told.some(({ mood }) => mood === "problem"), JSON.stringify(mac.told));

	// A live session: its directions go to a conversation of its own, and one summary comes back.
	const before = await entries();
	mac.say({ type: "live", on: true });
	mac.say({ type: "listening" });
	mac.say({ type: "heard", text: "look at" });
	mac.say({ type: "said", text: "look at the weather page" });
	mac.say({ type: "listening" });
	mac.say({ type: "said", text: "and scroll down" });
	mac.say({ type: "live", on: false });
	const after = await waitFor(async () => {
		const now = await entries();
		return now.some(({ kind }) => kind === LiveSummary.kind) ? now : undefined;
	}).catch(async (error: unknown) => {
		throw new Error(`${error}: ${await readFile(join(folder, "events.log"), "utf8")}`);
	});
	const added = after.slice(before.length);
	assert.deepEqual(
		added.map(({ kind }) => kind),
		[LiveSummary.kind],
		"the main chat gets the summary alone, and its agent isn't woken",
	);
	const { data } = added[0]! as unknown as { data: { summary: string; directions: number; conversation: string } };
	assert.equal(data.directions, 2);
	assert.equal(data.summary, "ok");
	const aside = await entries(data.conversation as ConversationKey);
	assert.equal(aside[0]?.kind, LiveBriefing.kind);
	assert.equal(aside.filter(({ kind }) => kind === Spoken.kind).length, 2);
	assert.match(JSON.stringify(aside[0]), /what's the weather/, "it is told what the chat was about");

	// Its own space: one press makes it, and moves the voice there.
	const space = await as(async (ctx) => (await openThing(h.workspace, computer, ctx)).setUpSpace!({}, ctx));
	assert.notEqual(space, h.workspace);
	// The chat gives its live session a thread there, and gets the summary too.
	const page = <T>(work: (voice: Awaited<ReturnType<typeof voicePage>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		as(async (ctx) => work(await voicePage(ctx), ctx));
	const voicePage = (ctx: Ctx<PiRoamPrincipal>) => ctx.get(VoicePage, {});
	assert.equal(await page((voice, ctx) => until(voice.mine, (mine) => mine, ctx)), true);
	await page((voice, ctx) => voice.goLive({ session: h.session }, ctx));
	await mac.until(({ type }) => type === "go-live");
	const had = (await entries()).length;
	mac.say({ type: "live", on: true });
	mac.say({ type: "listening" });
	mac.say({ type: "heard", text: "look at" });
	mac.say({ type: "said", text: "look at the fleet" });
	mac.say({ type: "live", on: false });
	const told = (
		await waitFor(async () => {
			const now = (await entries()).slice(had);
			return now.length > 0 ? now : undefined;
		})
	)[0] as unknown as { kind: string; data: { session?: string } };
	assert.equal(told.kind, LiveSummary.kind);
	assert.ok(told.data.session !== undefined && told.data.session !== h.session, "held in a thread of the space");
	const own = await entriesOf(told.data.session as SessionId);
	assert.deepEqual(
		own.map(({ kind }) => kind),
		[LiveSummary.kind],
		"which has the summary too",
	);
	// A model gives a name where there is one (the harness gives models to its own chat only), and the server may
	// call the thread by it.
	const asServer = <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server.host.root(work, context);
	const title = await asServer(async (ctx) =>
		(await ctx.get(Lookout, { session: h.session })).title({ ask: titleAsk(["look at the fleet"], "") }, ctx),
	);
	assert.equal(title, "ok");
	const thread = told.data.session as SessionId;
	const called = () =>
		asServer(async (ctx) => {
			const { info } = await ctx.get(Workspace, { workspace: thread });
			return (await until(info, () => true, ctx)).name;
		});
	assert.ok(isStandIn(await called()), "made with a stand-in");
	await asServer((ctx) => renameSession(thread, "Fleet", ctx));
	assert.equal(await called(), "Fleet");
	mac.say({ type: "live", on: true });
	mac.say({ type: "said", text: "New live session." });
	await waitFor(async () => (/new thread[\s\S]*new thread/.test(await events()) ? true : undefined));
	mac.say({ type: "live", on: false });
	await waitFor(async () => (/empty thread removed/.test(await events()) ? true : undefined));

	mac.say({ type: "off" });
	await mac.until(({ type }) => type === "quit");
	await waitFor(async () => ((await readdir(folder)).some((each) => each.endsWith(".sock")) ? undefined : true));
	assert.deepEqual(
		(await readdir(folder)).filter((each) => !/^(events\.log|Threads|thread-.*)$/.test(each)),
		[],
		"nothing else is kept once it is off",
	);
	const log = await readFile(join(folder, "events.log"), "utf8");
	assert.match(log, /listening[\s\S]*ahead: an app[\s\S]*said \d+ words[\s\S]*sent, with what was opened ahead/);
	assert.doesNotMatch(log, /weather|notes/i, "never the words");
});
