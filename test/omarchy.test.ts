// A Linux desktop over SSH: what is said there is put in the Mac's words, so the desk's rules hold; nothing is done
// behind a locked screen, nor typed into a window that isn't in front. No network here: a stand-in answers for `ssh`.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { Ask } from "../contract.ts";
import { Desk } from "../desk.ts";
import { hud } from "../hud.ts";
import { addressOf, keyArgs, launchLine, omarchyDriver, roleOf, treeOf, typing } from "../omarchy.ts";
import { stateSaid } from "../remote.ts";
import { neverAllowed } from "../risk.ts";
import { isHost, quoted } from "../ssh.ts";

const folder = mkdtempSync(join(tmpdir(), "skydeck-there-"));
process.env.SKYDECK_TEST_SSH = fileURLToPath(new URL("fake-ssh.mjs", import.meta.url));
process.env.SKYDECK_TEST_THERE = join(folder, "there.json");
const LOG = join(folder, "log");
const there = (now: object) =>
	writeFileSync(process.env.SKYDECK_TEST_THERE!, JSON.stringify({ log: LOG, state: "ready", ...now }));
const done = () => readFileSync(LOG, "utf8");
let settings: { paused: boolean; ask: Ask; apps: { bundle: string; name: string }[]; full: boolean };
beforeEach(() => {
	there({});
	writeFileSync(LOG, "");
	settings = { paused: false, ask: "risky", apps: [{ bundle: "chromium", name: "Chromium" }], full: false };
});
const work = async (t: { after(fn: () => void): void }) => {
	const driver = omarchyDriver("me@box");
	t.after(() => driver.close());
	return new Desk({
		driver,
		session: "t",
		elsewhere: () => true,
		settings: () => settings,
		show: () => undefined,
		log: () => undefined,
	});
};

it("takes a host, and nothing ssh or a shell would take for more", () => {
	for (const host of ["box", "me@box", "codyde@100.119.73.59", "a-b.example.com"]) assert.ok(isHost(host), host);
	for (const host of ["", "-oProxyCommand=x", "me@-x", "a b", "box;rm", "$(x)", "me@@box", "a\nb"])
		assert.ok(!isHost(host), host);
	assert.equal(quoted("it's"), `'it'\\''s'`);
	assert.equal(launchLine("chromium", "https://a.b/?q='$(x)'"), "gtk-launch chromium 'https://a.b/?q=%27$(x)%27'");
	assert.throws(() => launchLine("x; rm"), /can't be opened/);
	assert.throws(() => launchLine("--help"), /can't be opened/);
	assert.equal(addressOf(109893543909456), "0x63f295a5d850");
});

it("puts what Linux says in the Mac's words", () => {
	assert.deepEqual(["button", "password text", "document web", "some new part"].map(roleOf), [
		"AXButton",
		"AXSecureTextField",
		"AXWebArea",
		"AXSomeNewPart",
	]);
	const roles = new Map([
		[1, "panel"],
		[2, "button"],
	]);
	assert.equal(
		treeOf('- [1] panel "" [actions=[x]]\n  - [2] button "Save" [actions=[press]]\n  - static = "Hi"', roles),
		'  - [2] AXButton "Save" [actions=[press]]\n  - AXStaticText = "Hi"',
	);
	assert.equal(keyArgs("cmd+shift+t"), "-M ctrl -M shift -k t -m shift -m ctrl");
	assert.equal(keyArgs("return"), "-k Return");
	assert.throws(() => keyArgs("super+q"), /window manager/);
	assert.throws(() => keyArgs("a;b"), /no key/);
	// `wtype` alone loses the fourteenth character it hasn't typed before.
	assert.match(typing("example.com"), /wtype -\n$/);
	assert.match(typing("the quick brown fox"), /wl-copy[\s\S]*-k Insert/);
	assert.match(typing("ls\n"), /wtype -\nwtype -k Return\n$/);
	for (const bundle of ["1password", "org.gnome.seahorse.Application", "org.gnome.Settings", "hyprpolkitagent"])
		assert.ok(neverAllowed(bundle), bundle);
	assert.ok(!neverAllowed("chromium") && !neverAllowed("foot"));
	assert.equal(stateSaid({ code: 0, out: "locked\n" }), "locked");
	assert.equal(stateSaid({ code: 255, out: "" }), "unreachable");
});

it("reads and works a window there, with the desk's rules", async (t) => {
	const desk = await work(t);
	const { view, text, image } = await desk.see({ app: "Chromium" });
	assert.equal(image, "AAAA");
	assert.match(text, /\[2\] Button "Save"/);
	assert.doesNotMatch(text, /Group|panel/);
	// What says it can be pressed is pressed where it is; the pointer goes to the rest, in the screen's own pixels.
	await desk.run({ view, steps: [{ do: "click", on: 2 }] });
	assert.match(done(), /cua click/);
	const again = await desk.see({ app: "Chromium" });
	await desk.run({ view: again.view, steps: [{ do: "type", on: 3, text: "Ada" }] });
	assert.match(done(), /cursor\.move\(\{x=250,y=260\}\)/);
	assert.match(done(), /wtype -/);
	const third = await desk.see({ app: "Chromium" });
	await assert.rejects(desk.run({ view: third.view, steps: [{ do: "type", on: 4, text: "x" }] }), /password/);
	await assert.rejects(desk.run({ view: third.view, steps: [{ do: "key", key: "return" }] }), /must approve/);
	await assert.rejects(desk.see({ app: "foot" }), /isn't allowed/);
});

it("does nothing behind a locked screen or in a window that isn't in front, and shows nothing on this Mac", async (t) => {
	const told: string[] = [];
	hud.connect((message) => told.push(message.type));
	t.after(() => hud.connect(undefined));
	settings.ask = "never";
	const desk = await work(t);
	const { view } = await desk.see({ app: "Chromium" });
	there({ behind: true });
	const { report } = await desk.run({ view, steps: [{ do: "key", key: "ctrl+t" }] });
	assert.match(report, /FAILED.*nothing was typed/);
	there({ state: "locked" });
	await assert.rejects(desk.see({ app: "Chromium" }), /screen is locked/);
	there({ state: "unreachable" });
	await assert.rejects(desk.see({ app: "Chromium" }), /can't be reached/);
	assert.deepEqual(told, []);
	assert.doesNotMatch(done(), /-k t/);
});
