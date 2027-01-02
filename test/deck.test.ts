// Questions on the Mac's Deck: what an agent waits on shows there whole or not at all, and the person's answer from there
// is theirs in Pi, once, and only to the question shown.
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	owner,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { askOfApp, askOfSteps } from "../asks.ts";
import { ComputerKind } from "../contract.ts";
import { helper } from "./mac.ts";
import { openThing } from "./open-thing.ts";
import { pluginCopy } from "./plugin-copy.ts";

const ROOT = await pluginCopy();

it("shows a question whole, or leaves it to Pi", () => {
	assert.deepEqual(
		askOfSteps({ app: "Messages", steps: "click “Send”, with “Running late” typed before", because: "" }),
		{
			title: "OK to do this in Messages?",
			detail: "Click “Send”, with “Running late” typed before",
			yes: "Send",
			whole: true,
		},
	);
	assert.equal(askOfSteps({ app: "Mail", steps: "click “Send”, then click “Delete”", because: "" }).yes, "Allow");
	const long = askOfSteps({ app: "Mail", steps: `type “${"word ".repeat(80)}”`, because: "" });
	assert.equal(long.whole, false);
	assert.equal(askOfSteps({ app: "Mail", steps: "type “a\nb\nc\nd\ne”", because: "" }).whole, false);
	assert.equal(askOfApp({ name: "Notes", bundle: "com.apple.Notes" }).detail, "Notes");
});

it("asks on the Mac, and takes the answer there as the person's", async (t) => {
	const folder = await mkdtemp(join(tmpdir(), "sky-"));
	process.env.SKYDECK_TEST_FOLDER = folder;
	process.env.SKYDECK_TEST_DRIVER = fileURLToPath(new URL("fake-cua.mjs", import.meta.url));
	const server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	t.after(async () => {
		await server.close(context);
		await rm(folder, { recursive: true, force: true });
	});
	const person = await owner(server, context);
	const as = <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		server.host.root(work, context, { principal: person });
	// A session with a model that asks for an app, twice, each time ending with a word.
	const { workspace, computer } = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const by = { kind: "person", person: person.person } as const;
		const keeps = callAnswer("computer_remember", { add: "Use Notes for lists" });
		const wants = callAnswer("computer_ask_app", { app: "Notes" });
		const provider = await testModelProvider(
			server,
			{ workspace: pi, by: person, script: [wants, "Done.", wants, "Done.", keeps, "Done.", keeps, "Done."] },
			ctx,
		);
		const model = { provider, model: "faux-1" as never, thinking: "off" as const };
		const made = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: pi, name: "Notes", input: { model }, by },
			ctx,
		);
		const args = { workspace: made.workspace, name: "Mac", input: {}, by };
		return { workspace: made.workspace, computer: (await makeThing(things, ComputerKind, args, ctx)).thing };
	}, context);
	const apps = () =>
		as(async (ctx) => (await openThing(workspace, computer, ctx)).apps!.value.map(({ name }) => name));
	await as(async (ctx) => (await openThing(workspace, computer, ctx)).setVoice!({ voice: true }, ctx));
	const name = (await readdir(folder)).find((each) => each.endsWith(".sock"))!;
	const mac = helper(connect(join(folder, name)));
	mac.say({ type: "ready", missing: "" });

	mac.say({ type: "said", text: "write a note" });
	const first = await mac.until(({ type }) => type === "ask");
	assert.match(first.detail ?? "", /^Notes on ./, "which computer, too");
	assert.deepEqual([first.yes, first.whole], ["Allow", true]);
	// Another question's answer is no answer to this one.
	mac.say({ type: "answer", id: "another", yes: true });
	mac.say({ type: "answer", id: first.id, yes: false });
	await mac.until(({ type }) => type === "idle");
	assert.deepEqual(await apps(), [], "a no allows nothing");

	mac.told.length = 0;
	// Typed on the Deck, it goes the same way.
	mac.say({ type: "typed", text: "write a note" });
	const second = await mac.until(({ type }) => type === "ask");
	assert.notEqual(second.id, first.id);
	mac.say({ type: "answer", id: second.id, yes: true });
	await mac.until(({ type }) => type === "idle");
	assert.deepEqual(await apps(), ["Notes"]);
	assert.ok(!mac.told.some(({ mood }) => mood === "problem"), JSON.stringify(mac.told));

	// Remembered for good, but only at their word: the agent asks for it twice, once when they said no such thing.
	const kept = () =>
		as(async (ctx) =>
			(await openThing(workspace, computer, ctx)).preferences!.value.map(({ text, how }) => `${how}: ${text}`),
		);
	mac.told.length = 0;
	mac.say({ type: "said", text: "open my notes" });
	await mac.until(({ type }) => type === "idle");
	assert.deepEqual(await kept(), [], "not because the agent, or a window, thinks so");
	mac.told.length = 0;
	mac.say({ type: "said", text: "Remember that I use Notes for lists" });
	await mac.until(({ type }) => type === "idle");
	assert.deepEqual(await kept(), ["said: Use Notes for lists"]);
	// Theirs to add to and to clear on the page.
	const [first1] = await as(async (ctx) => (await openThing(workspace, computer, ctx)).preferences!.value);
	await as(async (ctx) =>
		(await openThing(workspace, computer, ctx)).addPreference!({ text: "Short  messages" }, ctx),
	);
	await as(async (ctx) => (await openThing(workspace, computer, ctx)).addPreference!({ text: "short messages" }, ctx));
	await assert.rejects(
		as(async (ctx) =>
			(await openThing(workspace, computer, ctx)).addPreference!({ text: "my password is hunter2" }, ctx),
		),
	);
	assert.deepEqual(await kept(), ["said: Use Notes for lists", "written: Short messages"], "once each, and no secret");
	await as(async (ctx) => (await openThing(workspace, computer, ctx)).dropPreferences!({ ids: [first1!.id] }, ctx));
	assert.deepEqual(await kept(), ["written: Short messages"]);
});
