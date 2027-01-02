// Another Mac over SSH: the same driver and rules as here, its line and macOS's programs reached by `ssh`, and nothing
// done behind a locked screen or shown on this Mac. No network here: a stand-in answers for `ssh`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Desk } from "../desk.ts";
import { hud } from "../hud.ts";
import { macDriver } from "../mac-there.ts";
import { lookAt, SCRIPTS, systemSaid } from "../remote.ts";

const folder = mkdtempSync(join(tmpdir(), "skydeck-mac-there-"));
process.env.SKYDECK_TEST_SSH = fileURLToPath(new URL("fake-ssh.mjs", import.meta.url));
process.env.SKYDECK_TEST_THERE = join(folder, "there.json");
const LOG = join(folder, "log");
const there = (now: object) =>
	writeFileSync(process.env.SKYDECK_TEST_THERE!, JSON.stringify({ log: LOG, state: "ready", system: "mac", ...now }));
const done = () => readFileSync(LOG, "utf8");
beforeEach(() => {
	there({});
	writeFileSync(LOG, "");
});
const work = (t: { after(fn: () => void): void }) => {
	const driver = macDriver("me@studio");
	t.after(() => driver.close());
	const desk = new Desk({
		driver,
		session: "t",
		elsewhere: () => true,
		settings: () => ({
			paused: false,
			ask: "risky",
			apps: [{ bundle: "com.apple.Notes", name: "Notes" }],
			full: false,
		}),
		show: () => undefined,
		log: () => undefined,
	});
	return { driver, desk };
};

it("tells a Mac from a Linux desktop", async () => {
	assert.deepEqual(await lookAt("me@studio"), { state: "ready", system: "mac" });
	there({ system: "linux", state: "missing" });
	assert.deepEqual(await lookAt("me@studio"), { state: "missing", system: "linux" });
	there({ state: "unreachable" });
	assert.deepEqual(await lookAt("me@studio"), { state: "unreachable", system: "" });
	assert.equal(systemSaid({ code: 0, out: "mac\nlocked\n" }), "mac");
});

it("has scripts a shell can read", () => {
	for (const script of SCRIPTS) execFileSync("/bin/bash", ["-n"], { input: script });
});

it("works a window there as it does here, and shows nothing on this Mac", async (t) => {
	const told: string[] = [];
	hud.connect((message) => told.push(message.type));
	t.after(() => hud.connect(undefined));
	const { driver, desk } = work(t);
	const { view, text, image } = await desk.see({ app: "Notes" });
	assert.equal(image, "AAAA");
	assert.match(text, /Groceries/);
	const { report } = await desk.run({ view, steps: [{ do: "click", on: 1 }] });
	assert.doesNotMatch(report, /FAILED/);
	assert.match(done(), /cua click/);
	await assert.rejects(desk.see({ app: "Finder" }), /isn't allowed/);
	assert.equal(await driver.front(), "com.apple.Notes");
	assert.deepEqual(await driver.running("com.apple.Notes"), [{ pid: 7, seen: true }]);
	// Each word stays one word for the shell there.
	await driver.open("com.apple.Notes", { url: "https://a.b/?q='$(x)'" });
	assert.ok(done().includes(`'/usr/bin/open' '-b' 'com.apple.Notes' 'https://a.b/?q='\\''$(x)'\\'''`), done());
	assert.deepEqual(told, []);
});

it("does nothing behind a locked screen", async (t) => {
	there({ state: "locked" });
	const { driver, desk } = work(t);
	await assert.rejects(desk.see({ app: "Notes" }), /screen is locked/);
	await assert.rejects(driver.call("click", {}), /screen is locked/);
	await assert.rejects(driver.open("com.apple.Notes"), /screen is locked/);
	assert.equal(done(), "");
	there({ state: "unreachable" });
	await assert.rejects(desk.see({ app: "Notes" }), /can't be reached/);
});
