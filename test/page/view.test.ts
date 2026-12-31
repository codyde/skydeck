// The live view in the whole app, as its owner uses it: Stop and Resume, and choosing what needs a yes, kept by the
// server. `SKYDECK_SHOTS=<folder>` keeps a screenshot.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { ComputerKind } from "../../contract.ts";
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
	await page.browser.wait('document.querySelector("[data-skydeck-model]") !== null');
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
