// The live view in the whole app, as its owner uses it: Stop and Resume, and choosing what needs a yes, kept by the
// server. `SKYDECK_SHOTS=<folder>` keeps a screenshot.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { ComputerKind } from "../../contract.ts";
import { Work } from "../../live.ts";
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
	await page.browser.click('[data-skydeck-ask="every"]');
	await page.browser.wait(`${button("Every step")}.getAttribute("aria-pressed") === "true"`);
	await page.browser.click("[data-skydeck-full]");
	await page.browser.wait(`document.querySelector('[data-skydeck-full="on"]') !== null`);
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
	await page.browser.wait('document.querySelector("[data-skydeck-remote-add] input") !== null');
	await page.browser.evaluate('document.querySelector("[data-skydeck-remote-add]").scrollIntoView()');

	await page.browser.type("[data-skydeck-remote-add] input", "me@box");
	await shot("remote-add");
	await page.browser.click("[data-skydeck-remote-add] button");
	await page.browser.wait(`document.querySelector('[data-skydeck-remote="missing"]') !== null`);
	await page.browser.wait(
		`document.querySelector("[data-skydeck-home]") !== null && document.body.textContent.includes("runner")`,
	);
	await shot("remote-missing");
	is("locked");
	await page.browser.click("[data-skydeck-remote-fix]");
	await page.browser.wait(`document.querySelector('[data-skydeck-remote="locked"]') !== null`);
	await shot("remote-locked");
	is("ready");
	await page.browser.click("[data-skydeck-remote-fix]");
	await page.browser.wait(
		`document.querySelector("[data-skydeck-home]")?.textContent.includes("Type what you want done on runner")`,
	);
	await page.browser.wait('document.querySelector("[data-skydeck-remote]") === null');
	assert.equal(await page.browser.evaluate('document.querySelector("[data-skydeck-rail]") === null'), true);
	await shot("remote-ready");
	// Any chat may have it by its name, and none that nobody added.
	const { host } = page.server;
	const by = { kind: "person", person: page.as.person } as const;
	const made = (on: string) =>
		host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const { thing } = await makeThing(
				things,
				ComputerKind,
				{ workspace: pi, name: "Any", input: { on }, by },
				ctx,
			);
			return until((await ctx.get(Work, { computer: thing as never })).host, () => true, ctx);
		}, context);
	assert.equal(await made("Runner"), "me@box");
	assert.equal(await made("me@box"), "me@box");
	await assert.rejects(made("studio"), /no computer “studio” was added. There is runner;/);
	await page.browser.click("[data-skydeck-stop-asking]");
	await page.browser.wait('document.querySelector("[data-skydeck-stop-asking]") === null');
	await page.browser.click("[data-skydeck-home-type]");
	await page.browser.wait('document.querySelector("[data-coding-start]") !== null');
});
