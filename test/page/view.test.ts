// The live view in the whole app, as its owner uses it: Stop and Resume, and choosing what needs a yes, kept by the
// server. `SKYDECK_SHOTS=<folder>` keeps a screenshot.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, ThingsList, until } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { Computers } from "../../computers.ts";
import { ComputerKind } from "../../contract.ts";
import { Work } from "../../live.ts";
import { openThing } from "../open-thing.ts";
import { pluginCopy } from "../plugin-copy.ts";

const ROOT = await pluginCopy();
// A stand-in for Cua Driver, its switches off at first.
const SWITCHES = join(mkdtempSync(join(tmpdir(), "skydeck-switches-")), "switches.json");
const switches = (accessibility: boolean, screen_recording: boolean) =>
	writeFileSync(SWITCHES, JSON.stringify({ accessibility, screen_recording }));
switches(false, false);
process.env.SKYDECK_TEST_SWITCHES = SWITCHES;
process.env.SKYDECK_TEST_FOLDER = mkdtempSync(join(tmpdir(), "skydeck-view-"));
process.env.SKYDECK_TEST_DRIVER = fileURLToPath(new URL("../fake-cua.mjs", import.meta.url));

const button = (name: string) =>
	`[...document.querySelectorAll("[data-skydeck] button")].find((each) => each.textContent.trim() === "${name}")`;

it("stops, resumes, and keeps what needs a yes", async (t) => {
	const viewport = { width: 1100, height: 800, phone: false };
	const page = await openPage({ plugins: [ROOT], as: owner, viewport }, context);
	t.after(() => page.close(context));
	const path = await page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const by = { kind: "person", person: page.as.person } as const;
		const { thing } = await makeThing(things, ComputerKind, { workspace: pi, name: "Mac", input: {}, by }, ctx);
		return `/w/${pi}/t/${thing}`;
	}, context);
	await page.open(path);
	await page.browser.wait(`${button("Stop")} !== undefined`);
	// What the Mac still needs, one thing at a time, ticked off by itself.
	const step = (id: string) => `document.querySelector('[data-skydeck-setup-step="${id}"]') !== null`;
	await page.browser.wait(`${step("accessibility")} && !${step("screen")} && !${step("driver")}`);
	const shots = process.env.SKYDECK_SHOTS;
	if (shots !== undefined) await page.browser.screenshot(join(shots, "setup.png"));
	switches(true, false);
	await page.browser.wait(`${step("screen")} && !${step("accessibility")}`);
	switches(true, true);
	await page.browser.wait('document.querySelector("[data-skydeck-setup]") === null');
	await page.browser.click("[data-skydeck-stop]");
	await page.browser.wait(`${button("Resume")} !== undefined`);
	await page.browser.click("[data-skydeck-stop]");
	await page.browser.wait(`${button("Stop")} !== undefined`);
	// What few need is folded away.
	await page.browser.evaluate(
		'for (const each of document.querySelectorAll("[data-skydeck-more], [data-skydeck-advanced]")) each.open = true',
	);
	await page.browser.click("[data-skydeck-steer]");
	await page.browser.wait(`document.querySelector('[data-skydeck-steer="on"]') !== null`);
	await page.browser.wait(
		`document.querySelector("[data-skydeck-model-menu]")?.options[0]?.textContent.startsWith("Default model")`,
	);
	// Shared by every chat: it offers the space, with its page.
	await page.browser.wait('document.querySelector("[data-skydeck-space]") !== null');
	const folder = process.env.SKYDECK_SHOTS;
	if (folder !== undefined) await page.browser.screenshot(join(folder, "view.png"));
});

it("can be made to share with every chat, from the whole list", async (t) => {
	const viewport = { width: 1100, height: 800, phone: false };
	const page = await openPage({ plugins: [ROOT], as: owner, viewport }, context);
	t.after(() => page.close(context));
	const path = await page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const by = { kind: "person", person: page.as.person } as const;
		const { thing } = await makeThing(things, ComputerKind, { workspace: pi, name: "First", input: {}, by }, ctx);
		return `/w/${pi}/t/${thing}`;
	}, context);
	await page.open(path);
	const shot = async (name: string) => {
		const folder = process.env.SKYDECK_SHOTS;
		if (folder !== undefined) await page.browser.screenshot(join(folder, `${name}.png`));
	};
	await page.browser.wait('document.querySelector("[data-coding-new-more]") !== null');
	await page.browser.click("[data-coding-new-more]");
	// The whole list has it too.
	await page.browser.wait(`document.querySelector('[data-coding-new-entry="any"]') !== null`);
	await page.browser.click('[data-coding-new-entry="any"]');
	await page.browser.wait(
		`[...document.querySelectorAll('[role="dialog"] *')].some((each) => each.textContent.trim() === "Computer")`,
	);
	await shot("any");
});

it("adds a computer over SSH, says what it needs, and takes requests by typing", async (t) => {
	const there = join(mkdtempSync(join(tmpdir(), "skydeck-there-")), "there.json");
	const is = (state: string) => writeFileSync(there, JSON.stringify({ state, log: `${there}.log` }));
	process.env.SKYDECK_TEST_SSH = fileURLToPath(new URL("../fake-ssh.mjs", import.meta.url));
	process.env.SKYDECK_TEST_THERE = there;
	is("missing");
	const viewport = { width: 1100, height: 800, phone: false };
	const page = await openPage({ plugins: [ROOT], as: owner, viewport }, context);
	t.after(() => page.close(context));
	const path = await page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const by = { kind: "person", person: page.as.person } as const;
		const { thing } = await makeThing(things, ComputerKind, { workspace: pi, name: "Mac", input: {}, by }, ctx);
		return `/w/${pi}/t/${thing}`;
	}, context);
	const shot = async (name: string) => {
		const folder = process.env.SKYDECK_SHOTS;
		if (folder !== undefined) await page.browser.screenshot(join(folder, `${name}.png`));
	};
	await page.open(path);
	// A space's page has the list.
	const { host } = page.server;
	const as = <T>(work: Parameters<typeof host.root<T>>[0]) => host.root(work, context, { principal: page.as });
	await page.browser.wait('document.querySelector("[data-skydeck-view-settings]") !== null');
	await page.browser.click("[data-skydeck-view-settings]");
	await page.browser.wait('document.querySelector("[data-skydeck-add-computer]") !== null');
	await page.browser.click("[data-skydeck-add-computer]");
	await page.browser.wait('document.querySelector("[data-skydeck-remote-add]") !== null');
	await page.browser.evaluate(
		'(() => { const at = document.querySelector("[data-skydeck-remote-pick]"); if (at === null) return; at.value = "\\n"; at.dispatchEvent(new Event("change", { bubbles: true })); })()',
	);
	await page.browser.wait('document.querySelector("[data-skydeck-remote-add] input") !== null');
	await page.browser.type("[data-skydeck-remote-add] input", "me@box");
	await shot("remote-add");
	await page.browser.click('[data-skydeck-remote-add] button[type="submit"]');
	const row = '[data-skydeck-computer="me@box"]';
	const stands = (state: string) =>
		page.browser.wait(`document.querySelector('${row} [data-skydeck-computer-state="${state}"]') !== null`);
	await stands("missing");
	assert.match(await page.browser.evaluate(`document.querySelector('${row}').textContent`), /runner/);
	await shot("remote-missing");
	is("locked");
	await page.browser.click(`${row} [data-skydeck-computer-fix]`);
	await stands("locked");
	is("ready");
	await page.browser.click(`${row} [data-skydeck-computer-fix]`);
	await stands("ready");
	await shot("remote-ready");
	const list = () => as(async (ctx) => until((await ctx.get(Computers, {})).list, () => true, ctx));
	// Once is enough, however it is written.
	await as(async (ctx) => (await ctx.get(Computers, {})).add({ host: "box" }, ctx));
	assert.deepEqual(
		(await list()).map(({ host: at }) => at),
		["", "me@box"],
	);
	// Any chat may have it by its name, and none that nobody added.
	const by = { kind: "person", person: page.as.person } as const;
	const made = (input: object) =>
		host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const { thing } = await makeThing(things, ComputerKind, { workspace: pi, name: "Any", input, by }, ctx);
			return { pi, thing };
		}, context);
	const hostOf = async (input: object) => {
		const { thing } = await made(input);
		return host.root(
			async (ctx) => until((await ctx.get(Work, { computer: thing as never })).host, () => true, ctx),
			context,
		);
	};
	assert.equal(await hostOf({ on: "Runner" }), "me@box");
	assert.equal(await hostOf({ on: "me@box" }), "me@box");
	assert.equal(await hostOf({ label: "Runner" }), "me@box", "a name that is one's is no mere label");
	assert.equal(await hostOf({ label: "Computer", machine: "gone" }), "");
	await assert.rejects(made({ on: "studio" }), /no computer “studio” is in Skydeck. There is .*runner;/);
	// What is set for a computer goes in every chat, and not for the others.
	await page.browser.evaluate(
		`(() => { const at = document.querySelector('${row} [data-skydeck-computer-ask]'); at.value = "never"; at.dispatchEvent(new Event("change", { bubbles: true })); })()`,
	);
	await page.browser.wait(`document.querySelector('${row} [data-skydeck-computer-sure="never"]') !== null`);
	assert.equal((await list())[1]?.ask, "risky", "not before a yes");
	await shot("sure");
	await page.browser.click(`${row} [data-skydeck-computer-yes]`);
	await page.browser.wait(`document.querySelector('${row} [data-skydeck-computer-sure]') === null`);
	const [far, here] = [await made({ on: "runner" }), await made({})];
	const full = ({ pi, thing }: typeof here) =>
		as(async (ctx) => until((await openThing(pi, thing, ctx)).full!, () => true, ctx));
	assert.deepEqual([await full(far), await full(here)], [true, false]);
	// A chat of its own there, whose composer says so; then the chat is moved.
	await page.browser.click(`${row} [data-skydeck-computer-chat]`);
	await page.browser.wait('document.querySelector("[data-skydeck-uses]")?.dataset.skydeckUses === "me@box"');
	await shot("uses");
	await page.browser.evaluate(
		'(() => { const at = document.querySelector("[data-skydeck-uses] select"); at.value = ""; at.dispatchEvent(new Event("change", { bubbles: true })); })()',
	);
	await page.browser.wait('document.querySelector("[data-skydeck-uses]")?.dataset.skydeckUses === ""');
	const chat = String(await page.browser.evaluate("location.pathname"))
		.split("/")
		.at(-1);
	const own = await as(async (ctx) => {
		const at = await ctx.get(ThingsList, { workspace: chat as never, kind: ComputerKind.name, from: "here" });
		return (await until(at.list, () => true, ctx)).rows.length;
	});
	assert.equal(own, 1, "the one it has is moved");
	// Taken out, no chat has it any more.
	await as(async (ctx) => (await ctx.get(Computers, {})).remove({ host: "me@box" }, ctx));
	await assert.rejects(
		as(async (ctx) => (await ctx.get(Work, { computer: far.thing as never })).see({ app: "Chromium" }, ctx)),
		/isn't in Skydeck any more/,
	);
});
