// Acting ahead in a thread just made, on a whole Pi: its worker holds only the models its conversations were set to, so
// a live session has to bring the small one that looks ahead, and still do its work with the other.
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner, TEST_MODEL_PROVIDER, testModelProvider, testServer } from "@earendil-works/pi-roam/v1/testing";
import { ComputerKind } from "../contract.ts";
import { helper, waitFor } from "./mac.ts";
import { openThing } from "./open-thing.ts";
import { pluginCopy } from "./plugin-copy.ts";

process.env.SKYDECK_TEST_DIRECTED = "faux-1";
process.env.SKYDECK_TEST_SCOUT = "faux-thinking";
const ROOT = await pluginCopy();

it("has the small model that looks ahead in a session just made", async (t) => {
	const folder = await mkdtemp(join(tmpdir(), "sky-"));
	process.env.SKYDECK_TEST_FOLDER = folder;
	process.env.SKYDECK_TEST_DRIVER = fileURLToPath(new URL("fake-cua.mjs", import.meta.url));
	const server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	t.after(async () => {
		await server.close(context);
		await rm(folder, { recursive: true, force: true });
	});
	const person = await owner(server, context);
	const { pi, workspace, computer, provider } = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const by = { kind: "person", person: person.person } as const;
		const provider = await testModelProvider(server, { workspace: pi, by: person }, ctx);
		// Its own model is the one that works: the small one is on offer, and nothing uses it yet.
		const model = { provider, model: "faux-1" as never, thinking: "off" as const };
		const made = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: pi, name: "New", input: { model }, by },
			ctx,
		);
		const args = { workspace: made.workspace, name: "Mac", input: {}, by };
		return {
			pi,
			workspace: made.workspace,
			provider,
			computer: (await makeThing(things, ComputerKind, args, ctx)).thing,
		};
	}, context);
	const as = <T>(work: Parameters<typeof server.host.root<T>>[0]) =>
		server.host.root(work, context, { principal: person });
	await as(async (ctx) => {
		const at = await openThing(workspace, computer, ctx);
		await at.addApp!({ app: "Notes" }, ctx);
		await at.setVoice!({ voice: true }, ctx);
	});
	const mac = helper(connect(join(folder, (await readdir(folder)).find((each) => each.endsWith(".sock"))!)));
	mac.say({ type: "ready", missing: "" });
	mac.say({ type: "listening" });
	mac.say({ type: "live", on: true });
	mac.say({ type: "heard", text: "open notes" });
	mac.say({ type: "heard", text: "open notes and" });
	const events = () => readFile(join(folder, "events.log"), "utf8").catch(() => "");
	await waitFor(async () => (/live conversation opened/.test(await events()) ? true : undefined));
	let words = "open notes and show me the";
	const said = await waitFor(async () => {
		words += " list";
		mac.say({ type: "heard", text: words });
		const log = await events();
		return /the scout (waits|names)/.test(log) ? log : undefined;
	}).catch(async () => events());
	assert.match(said, /the scout waits/, said);
	mac.say({ type: "said", text: "open notes and show me the list" });
	await waitFor(async () => (/done [\d.]+ s after they finished/.test(await events()) ? true : undefined));
	mac.say({ type: "live", on: false });
	// A model the person chose that isn't there: nothing they say goes to another one instead.
	const choose = (model: string) =>
		as(async (ctx) =>
			(await openThing(workspace, computer, ctx)).setModel!(
				{ model: { provider, model: model as never, thinking: "off" } },
				ctx,
			),
		);
	const times = async (what: RegExp) => ((await events()).match(what) ?? []).length;
	await choose("gone");
	await waitFor(async () => (/live session ended/.test(await events()) ? true : undefined));
	const sent = await times(/ sent/g);
	mac.say({ type: "live", on: true });
	mac.say({ type: "said", text: "scroll down" });
	await waitFor(async () => (/live conversation not opened: .*chosen model/.test(await events()) ? true : undefined));
	await new Promise((resolve) => setTimeout(resolve, 1500));
	assert.equal(await times(/ sent/g), sent, "nothing went out");
	// Chosen again: the same live session goes on with it.
	await choose("faux-1");
	mac.say({ type: "said", text: "scroll down again" });
	await waitFor(async () => ((await times(/ sent/g)) > sent ? true : undefined));
	assert.match(await events(), /live model: faux-1, off\n/);
	await waitFor(async () => (/live model ready after/.test(await events()) ? true : undefined)).catch(async () =>
		assert.fail(
			(await events())
				.split("\n")
				.filter((each) => /model/.test(each))
				.join("\n"),
		),
	);

	await waitFor(async () => ((await times(/ done /g)) === 2 ? true : undefined));
	// An account that refuses: said on the Deck at once, not waited for, and never passed off as done.
	const broke = await testModelProvider(
		server,
		{ workspace: pi, by: person, name: "Beacon", script: ["\u0001calls insufficient_balance"] },
		context,
	);
	mac.say({ type: "live", on: false });
	await waitFor(async () => ((await times(/live session ended/g)) === 2 ? true : undefined));
	await as(async (ctx) =>
		(await openThing(workspace, computer, ctx)).setModel!(
			{ model: { provider: broke, model: "faux-1" as never, thinking: "off" } },
			ctx,
		),
	);
	const [done, out] = [await times(/ done /g), await times(/ sent/g)];
	const began = Date.now();
	mac.say({ type: "live", on: true });
	const told = await mac.until(({ text }) => /Beacon is out of credit/.test(text ?? ""));
	assert.equal(told.mood, "problem");
	assert.ok(Date.now() - began < 8_000, `${Date.now() - began} ms`);
	mac.told.length = 0;
	mac.say({ type: "said", text: "scroll down once more" });
	await mac.until(({ text }) => /Beacon is out of credit/.test(text ?? ""));
	assert.equal(await times(/ sent/g), out, "nothing went to an account that refuses");
	assert.equal(await times(/ done /g), done);
	assert.ok((await times(/the model refused: insufficient_balance/g)) >= 1, await events());
	// Another model chosen: the same live session goes on with it.
	await choose("faux-1");
	mac.say({ type: "said", text: "and scroll up" });
	await waitFor(async () => ((await times(/ sent/g)) > out ? true : undefined));
	await waitFor(async () => ((await times(/ done /g)) > done ? true : undefined));

	// A wish they are done with goes out while they still say the next, and only the rest of it after.
	const before = await times(/ sent/g);
	mac.say({ type: "listening" });
	for (const text of [
		"show me the list",
		"show me the list and then",
		"show me the list and then scroll down",
		"show me the list and then scroll down to the",
	]) {
		mac.say({ type: "heard", text });
		await new Promise((resolve) => setTimeout(resolve, 120));
	}
	await waitFor(async () => ((await times(/ahead: a part of it sent/g)) === 1 ? true : undefined));
	mac.say({ type: "said", text: "show me the list and then scroll down to the end" });
	await waitFor(async () => ((await times(/ sent/g)) >= before + 2 ? true : undefined));
	assert.equal(await times(/ahead: a part of it sent/g), 1, "once");
	assert.equal(await times(/a part not sent/g), 0, await events());

	// Handed on once, also when the agent is through with it before they are.
	await waitFor(async () =>
		(await events()).trimEnd().split("\n").at(-1)?.includes(" done ") ? true : undefined,
	).catch(() => undefined);
	mac.say({ type: "listening" });
	const say = async (text: string) => {
		mac.say({ type: "heard", text });
		await new Promise((resolve) => setTimeout(resolve, 150));
	};
	for (const text of ["look at the list", "look at the list and go to the", "look at the list and go to the end"])
		await say(text);
	await waitFor(async () => ((await times(/ahead: a part of it sent/g)) === 2 ? true : undefined));
	await new Promise((resolve) => setTimeout(resolve, 1_500));
	for (const text of ["look at the list and go to the end of", "look at the list and go to the end of it"])
		await say(text);
	await new Promise((resolve) => setTimeout(resolve, 600));
	assert.equal(await times(/ahead: a part of it sent/g), 2, await events());
	mac.say({ type: "said", text: "look at the list and go to the end of it" });
	await new Promise((resolve) => setTimeout(resolve, 800));

	// What they asked to know stands on their screen whole, until they close it.
	const teller = await testModelProvider(
		server,
		{ workspace: pi, by: person, name: "Teller", script: ["…", "**Two are running.**\n\n- flint-feed\n- obs-feed"] },
		context,
	);
	const ends = await times(/live session ended/g);
	mac.say({ type: "live", on: false });
	await waitFor(async () => ((await times(/live session ended/g)) > ends ? true : undefined));
	await as(async (ctx) =>
		(await openThing(workspace, computer, ctx)).setModel!(
			{ model: { provider: teller, model: "faux-1" as never, thinking: "off" } },
			ctx,
		),
	);
	mac.say({ type: "hello", version: "0.32.0" });
	mac.say({ type: "live", on: true });
	mac.say({ type: "said", text: "what is running" });
	const card = await mac.until(({ type }) => type === "answer");
	assert.match(card.text ?? "", /flint-feed\n- obs-feed/);
	mac.say({ type: "said", text: "close the answer" });
	await mac.until(({ type }) => type === "answer-gone");
});
