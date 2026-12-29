// The live view in the whole app, as its owner uses it: Stop and Resume, and choosing what needs a yes, kept by the
// server. `SKYDECK_SHOTS=<folder>` keeps a screenshot.
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { ComputerKind } from "../../contract.ts";
import { pluginCopy } from "../plugin-copy.ts";

const ROOT = await pluginCopy();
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
	await page.browser.click("[data-skydeck-stop]");
	await page.browser.wait(`${button("Resume")} !== undefined`);
	await page.browser.click("[data-skydeck-stop]");
	await page.browser.wait(`${button("Stop")} !== undefined`);
	await page.browser.click('[data-skydeck-ask="every"]');
	await page.browser.wait(`${button("Every step")}.getAttribute("aria-pressed") === "true"`);
	await page.browser.click("[data-skydeck-full]");
	await page.browser.wait(`document.querySelector('[data-skydeck-full="on"]') !== null`);
	// Made in Pi, not in a chat: it is a space's computer, and offers no other.
	await page.browser.wait(
		`document.querySelector("[data-skydeck]").textContent.includes("Each live session gets a thread")`,
	);
	const folder = process.env.SKYDECK_SHOTS;
	if (folder !== undefined) await page.browser.screenshot(join(folder, "view.png"));
});
