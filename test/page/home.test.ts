// The Skydeck space's page in the whole app: a space opens with it, it lists the sessions with what came of them, and
// says what to do now. `SKYDECK_SHOTS=<folder>` keeps screenshots.
import { mkdtempSync, readdirSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { ComputerKind } from "../../contract.ts";
import { Work } from "../../live.ts";
import { openThing } from "../open-thing.ts";
import { pluginCopy } from "../plugin-copy.ts";

process.env.SKYDECK_TEST_FOLDER = mkdtempSync(join(tmpdir(), "skydeck-home-"));
process.env.SKYDECK_TEST_DRIVER = fileURLToPath(new URL("../fake-cua.mjs", import.meta.url));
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
	const { pi, first } = await host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const top = await things.pi({}, ctx);
		const { thing } = await makeThing(things, ComputerKind, { workspace: top, name: "Mac", input: {}, by }, ctx);
		return { pi: top, first: thing };
	}, context);
	const space = (await host.root(async (ctx) => (await openThing(pi, first, ctx)).setUpSpace!({}, ctx), context, {
		principal: page.as,
	})) as WorkspaceId;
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
	// Its own icon in the sidebar; another project keeps Pi's folder, closed and open.
	const other = await host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const input = { folder: tmpdir() as never };
		const { workspace } = await makeWorkspace(things, Project, { workspace: pi, name: "webshop", input, by }, ctx);
		await makeWorkspace(things, SessionWorkspace, { workspace, name: "Fix checkout", input: {}, by }, ctx);
		return workspace;
	}, context);
	await page.browser.wait(`document.querySelector('[data-coding-fold="${space}"] [data-skydeck-icon]') !== null`);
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
		const { ThingsList, until } = await import("@earendil-works/pi-roam/v1");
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
	await new Promise((resolve) => setTimeout(resolve, 600));
	await shot("home");
	await page.browser.wait('document.querySelector("[data-skydeck-home-live]") !== null');
	await page.browser.colorScheme("light");
	await shot("home-light");
	await page.browser.colorScheme("dark");
	await page.browser.size({ width: 390, height: 844, phone: true });
	await new Promise((resolve) => setTimeout(resolve, 500));
	await shot("home-phone");
	await page.browser.size(viewport);
	say({ type: "live", on: true });
	await reads("Listening");
	await page.browser.wait(`document.querySelector('[data-skydeck-icon="live"]') !== null`);
	await shot("home-live");
	say({ type: "live", on: false });
	await reads("and say what you want done");
	await page.browser.click("[data-skydeck-home-session]");
	await page.browser.wait('document.querySelector("[data-skydeck-home]") === null');
});
