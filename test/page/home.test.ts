// The Skydeck space's page in the whole app: a space opens with it, it lists the sessions with what came of them, and
// says what to do now. `SKYDECK_SHOTS=<folder>` keeps screenshots.
import { cpSync, mkdtempSync, readdirSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, ThingsList, until, Workspace } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { ComputerKind } from "../../contract.ts";
import { Work } from "../../live.ts";
import { openThing } from "../open-thing.ts";
import { pluginCopy } from "../plugin-copy.ts";

process.env.SKYDECK_TEST_FOLDER = mkdtempSync(join(tmpdir(), "skydeck-home-"));
process.env.SKYDECK_TEST_DRIVER = fileURLToPath(new URL("../fake-cua.mjs", import.meta.url));
// Typefaces of the person's own, when a look at the screenshots wants them.
if (process.env.SKYDECK_FONTS !== undefined)
	cpSync(process.env.SKYDECK_FONTS, join(process.env.SKYDECK_TEST_FOLDER, "fonts"), { recursive: true });
const ROOT = await pluginCopy();

const DONE = [
	[
		"Railway deploy logs",
		"- **Web** failed on a missing `DATABASE_URL`; the other two services are healthy.\n- Still open: set it",
	],
	["Release notes draft", "- Wrote the 2.4 notes in Notion and linked the four merged pull requests."],
	["Gmail: flight receipt", "- Found the receipt from Alaska Airlines and saved it to Downloads."],
] as const;

it("is what the space opens with: what to do, and what the sessions got done", async (t) => {
	const viewport = { width: 1280, height: 860, phone: false };
	const page = await openPage({ plugins: [ROOT], as: owner, viewport }, context);
	t.after(() => page.close(context));
	const by = { kind: "person", person: page.as.person } as const;
	const { host } = page.server;
	// Made as a person makes it: New Skydeck, one click, from any page with the sidebar.
	const { pi, path } = await host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const top = await things.pi({}, ctx);
		const { workspace } = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: top, name: "A chat", input: {}, by },
			ctx,
		);
		return { pi: top, path: `/w/${top}/${workspace}` };
	}, context);
	await page.open(path);
	await page.browser.wait('document.querySelector("[data-coding-new-more]") !== null');
	await page.browser.click("[data-coding-new-more]");
	const entry = '[data-coding-new-entry="skydeck.space"]';
	await page.browser.wait(`document.querySelector('${entry}')?.textContent.includes("New Skydeck")`);
	await page.browser.click(entry);
	await new Promise((resolve) => setTimeout(resolve, 1500));
	if (process.env.SKYDECK_SHOTS !== undefined)
		await page.browser.screenshot(join(process.env.SKYDECK_SHOTS, "made.png"));
	await page.browser.wait(`document.querySelector("[data-skydeck-home]")?.textContent.includes("Voice is off")`);
	const { space, computer } = await host.root(async (ctx) => {
		const { workspaces } = { workspaces: await (await ctx.get(Workspace, { workspace: pi })).children };
		const { rows } = await until(workspaces, (each) => each.rows.some(({ name }) => name === "Skydeck"), ctx);
		const at = rows.find(({ name }) => name === "Skydeck")!.workspace;
		const list = await ctx.get(ThingsList, { workspace: at, kind: ComputerKind.name, from: "here" });
		return { space: at, computer: (await until(list.list, (each) => each.rows.length > 0, ctx)).rows[0]!.thing };
	}, context);
	await host.root(async (ctx) => (await openThing(space, computer, ctx)).setVoice!({ voice: true }, ctx), context, {
		principal: page.as,
	});
	const shot = async (name: string) => {
		const folder = process.env.SKYDECK_SHOTS;
		if (folder !== undefined) await page.browser.screenshot(join(folder, `${name}.png`));
	};
	// A stand-in for the Mac helper.
	const at = process.env.SKYDECK_TEST_FOLDER!;
	const mac = connect(join(at, readdirSync(at).find((each) => each.endsWith(".sock"))!));
	t.after(() => mac.destroy());
	const say = (message: object) => mac.write(`${JSON.stringify(message)}\n`);
	const reads = (words: string) =>
		page.browser.wait(
			`document.querySelector("[data-skydeck-home]")?.textContent.includes(${JSON.stringify(words)})`,
		);
	say({ type: "hello", version: "0" });
	await page.open(`/w/${pi}/${space}`);
	await reads("and say what you want done");
	await page.browser.wait(`document.querySelector("[data-skydeck-home]").textContent.includes("Nothing here yet")`);
	await shot("home-empty");
	// A group of its own in the sidebar, in place of the folder; another project keeps Pi's folder, closed and open.
	const other = await host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const input = { folder: tmpdir() as never };
		const { workspace } = await makeWorkspace(things, Project, { workspace: pi, name: "webshop", input, by }, ctx);
		await makeWorkspace(things, SessionWorkspace, { workspace, name: "Fix checkout", input: {}, by }, ctx);
		return workspace;
	}, context);
	await page.browser.wait(`document.querySelector('[data-skydeck-rail] [data-skydeck-icon]') !== null`);
	await page.browser.wait(
		`(() => { const at = document.querySelector('[data-coding-item="${space}"]'); return at !== null && getComputedStyle(at).display === "none"; })()`,
	);
	const fold = `[data-coding-fold="${other}"]`;
	// One of the two shows, and it is the one of the row's fold.
	const folder = (open: boolean) =>
		page.browser.wait(
			`(() => { const at = document.querySelector('${fold}'); const shown = [...(at?.querySelectorAll("[data-skydeck-folder]") ?? [])].filter((each) => getComputedStyle(each).display !== "none"); return at?.getAttribute("aria-expanded") === "${open}" && shown.length === 1 && shown[0].dataset.skydeckFolder === "${open ? "open" : "folded"}"; })()`,
		);
	await folder(false);
	await page.browser.click(fold);
	await folder(true);
	await page.browser.click(fold);
	await folder(false);
	await host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const list = await ctx.get(ThingsList, { workspace: space, kind: ComputerKind.name, from: "here" });
		const { rows } = await until(list.list, (each) => each.rows.length > 0, ctx);
		const work = await ctx.get(Work, { computer: rows[0]!.thing as never });
		for (const [name, recap] of DONE.toReversed()) {
			const { workspace } = await makeWorkspace(
				things,
				SessionWorkspace,
				{ workspace: space, name, input: {}, by },
				ctx,
			);
			const { firstLine } = await import("../../recaps.ts");
			await work.addRecap({ session: String(workspace), line: firstLine(recap), at: Date.now() }, ctx);
		}
		await work.addApp({ app: "Notes" }, ctx);
		if (process.env.SKYDECK_TEST_PICTURE !== undefined) {
			await work.setAsk({ ask: "never" }, ctx);
			const { view } = await work.see({ app: "Notes" }, ctx);
			await work.run({ view, steps: [{ do: "click", x: 700, y: 390 }] }, ctx);
		}
	}, context);
	await page.browser.wait(`document.querySelectorAll("[data-skydeck-home-session]").length === 3`);
	await page.browser.wait(
		`document.querySelector("[data-skydeck-home-session]").textContent.includes("Web failed on a missing DATABASE_URL")`,
	);
	if ((await page.browser.evaluate(`document.querySelector("[data-skydeck-rail]").dataset.skydeckRail`)) === "folded")
		await page.browser.click("[data-skydeck-rail-fold]");
	await page.browser.wait(`document.querySelectorAll("[data-skydeck-rail-session]").length === 3`);
	await page.browser.wait(`document.querySelector("[data-skydeck-rail-logs]").textContent.includes("Session logs")`);
	await new Promise((resolve) => setTimeout(resolve, 600));
	await shot("home");
	await page.browser.wait('document.querySelector("[data-skydeck-home-live]") !== null');
	await page.browser.colorScheme("light");
	await new Promise((resolve) => setTimeout(resolve, 400));
	await shot("home-light");
	await page.browser.colorScheme("dark");
	await page.browser.size({ width: 390, height: 844, phone: true });
	await new Promise((resolve) => setTimeout(resolve, 500));
	await shot("home-phone");
	await page.browser.size(viewport);
	say({ type: "live", on: true });
	await reads("Listening");
	await page.browser.wait(`document.querySelector('[data-skydeck-icon="live"]') !== null`);
	await page.browser.wait(`document.querySelector('[data-skydeck-rail-live="on"]')?.disabled === true`);
	await shot("home-live");
	say({ type: "live", on: false });
	await reads("and say what you want done");
	// What it was told to remember: written here, taken away one by one, and cleared at a second press.
	const prefers = (count: number) =>
		page.browser.wait(`document.querySelectorAll("[data-skydeck-preference]").length === ${count}`);
	await host.root(
		async (ctx) => {
			const at = await openThing(space, computer, ctx);
			for (const text of [
				"Use Apple Mail for email",
				"My work GitHub is the Lighthouse one",
				"Keep messages short and friendly",
			])
				await at.addPreference!({ text }, ctx);
		},
		context,
		{ principal: page.as },
	);
	await prefers(3);
	await shot("preferences");
	await page.browser.click("[data-skydeck-preference] button");
	await prefers(2);
	await page.browser.click("[data-skydeck-clear]");
	await page.browser.wait('document.querySelector("[data-skydeck-clear-sure]") !== null');
	await prefers(2);
	await shot("preferences-sure");
	await page.browser.click("[data-skydeck-clear-sure]");
	await prefers(0);
	// The settings: from the sidebar over whatever page shows, as a section of the person's own, and from the command menu.
	const settings = (shown: boolean) =>
		page.browser.wait(
			`(document.querySelector("[data-skydeck-settings] [data-skydeck-full]") !== null) === ${shown}`,
		);
	await page.browser.click("[data-skydeck-rail-settings]");
	await settings(true);
	await new Promise((resolve) => setTimeout(resolve, 600));
	await shot("settings");
	await page.browser.click("[data-skydeck-settings] [data-skydeck-full]");
	await page.browser.wait(`document.querySelector('[data-skydeck-settings] [data-skydeck-full="on"]') !== null`);
	await page.open(`/w/${pi}/${other}`);
	await page.browser.wait('document.querySelector("[data-skydeck-rail-home]") !== null');
	await settings(false);
	await page.browser.evaluate(
		`document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", metaKey: true, ctrlKey: false, bubbles: true }))`,
	);
	await new Promise((resolve) => setTimeout(resolve, 500));
	const search = '[role="dialog"] input';
	await page.browser.type(search, "skydeck");
	await page.browser.wait(
		`["Skydeck settings", "Go live with Skydeck"].every((each) => document.querySelector('[role="dialog"]')?.textContent.includes(each))`,
	);
	await shot("menu");
	await page.browser.escape();
	await page.browser.wait(`document.querySelector('${search}') === null`);
	// The way the agent is told to Pi's plug-ins (`worker.ts`, STEER).
	await page.browser.evaluate(
		`document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", metaKey: true, ctrlKey: false, bubbles: true }))`,
	);
	await page.browser.wait(`document.querySelector('${search}') !== null`);
	await page.browser.type(search, "Plugins");
	await page.browser.wait(
		`document.querySelector('[role="dialog"] [role="option"]')?.textContent.trim() === "Plugins"`,
	);
	await new Promise((resolve) => setTimeout(resolve, 400));
	await page.browser.enter();
	await page.browser.wait(`document.querySelectorAll('[role="switch"]').length > 3`);
	await shot("plugins");
	await page.open(`/w/${pi}/${other}`);
	await page.browser.wait('document.querySelector("[data-coding-pi-settings]") !== null');
	await page.browser.click("[data-coding-pi-settings]");
	const row = `[...document.querySelectorAll("button")].find((each) => each.textContent.trim() === "Skydeck settings")`;
	await page.browser.wait(`${row} !== undefined`);
	await shot("pi-settings");
	await page.browser.evaluate(`${row}.click()`);
	await settings(true);
	await page.browser.escape();
	await settings(false);
	await page.browser.click("[data-skydeck-rail-home]");
	await page.browser.wait('document.querySelector("[data-skydeck-home]") !== null');
	// Typing starts a session here, in Pi's own composer, on this Mac.
	await page.browser.click("[data-skydeck-home-type]");
	await page.browser.wait(
		`document.querySelector("[data-coding-start]") !== null && location.pathname.includes("~new/${space}")`,
	);
	await new Promise((resolve) => setTimeout(resolve, 800));
	await shot("type");
	await page.open(`/w/${pi}/${space}`);
	await page.browser.wait('document.querySelector("[data-skydeck-home-session]") !== null');
	await page.browser.click("[data-skydeck-home-session]");
	await page.browser.wait('document.querySelector("[data-skydeck-home]") === null');
});
