// The rules a desk keeps whatever it is asked: allowed apps only, the current view only, nothing while stopped, no
// password fields, and risky steps only with a yes to exactly those steps, used once.
import assert from "node:assert/strict";
import { beforeEach, it } from "node:test";
import type { App, Ask, Step } from "../contract.ts";
import { Desk, isBubble, isStrip } from "../desk.ts";
import { DriverError } from "../driver.ts";
import { type HudMessage, hud } from "../hud.ts";
import { placeStep } from "../place.ts";
import { type FakeDriver, fakeDriver } from "./fake-driver.ts";

const NOTES = { bundle: "com.apple.Notes", name: "Notes" };
const SAVE: Step = { do: "click", on: 1 };
const SEND: Step = { do: "click", on: 2 };

let driver: FakeDriver;
let settings: { paused: boolean; ask: Ask; apps: App[]; full: boolean; steer?: boolean };
let desk: Desk;
beforeEach(() => {
	driver = fakeDriver();
	settings = { paused: false, ask: "risky", apps: [NOTES], full: false };
	desk = new Desk({ driver, session: "t", settings: () => settings, show: () => undefined, log: () => undefined });
});

it("looks, takes safe steps and looks again", async () => {
	const { view } = await desk.see({ app: "notes" });
	const { report, look } = await desk.run({ view, steps: [SAVE, { do: "type", on: 3, text: "hi" }] });
	assert.match(report, /1\. click “Save”: sent\n2\. type "hi"/);
	assert.equal(driver.sent.length, 2);
	assert.notEqual(look?.view, view);
});

it("sees and operates allowed apps only", async () => {
	await assert.rejects(desk.see({ app: "Mail" }), /isn't allowed here/);
	const { view } = await desk.see({ app: "Notes" });
	settings.apps = [];
	await assert.rejects(desk.run({ view, steps: [SAVE] }), /isn't allowed here/);
	settings.apps = [{ bundle: "com.1password.1password", name: "1Password" }];
	await assert.rejects(desk.see({ app: "1Password" }), /isn't allowed here/);
	await assert.rejects(desk.find("1Password"), /never operated/);
	assert.deepEqual(driver.sent, []);
});

it("takes risky steps only with a yes to exactly those, once", async () => {
	const { view } = await desk.see({ app: "Notes" });
	await assert.rejects(desk.run({ view, steps: [SEND] }), /must approve/);
	desk.approve((await desk.plan({ view, steps: [SAVE] })).key);
	await assert.rejects(desk.run({ view, steps: [SEND] }), /must approve/);
	desk.approve((await desk.plan({ view, steps: [SEND] })).key);
	const { look } = await desk.run({ view, steps: [SEND] });
	assert.equal(driver.sent.length, 1);
	await assert.rejects(desk.run({ view, steps: [SEND] }), /no longer the current/);
	await assert.rejects(desk.run({ view: look!.view, steps: [SEND] }), /must approve/);
	assert.equal(driver.sent.length, 1);
});

it("stops between steps, and does nothing while stopped", async () => {
	const { view } = await desk.see({ app: "Notes" });
	driver.onSend = () => {
		settings.paused = true;
	};
	const { report, look } = await desk.run({ view, steps: [SAVE, SAVE, SAVE] });
	assert.equal(driver.sent.length, 1);
	assert.match(report, /2\. not done: a person pressed Stop/);
	assert.equal(look, null);
	await assert.rejects(desk.see({ app: "Notes" }), /stopped this computer/);
});

it("never fills a password field, by number, by place or by focus", async () => {
	const { view } = await desk.see({ app: "Notes" });
	settings.ask = "never";
	for (const at of [{ on: 4 }, { x: 410, y: 5 }, {}]) {
		await assert.rejects(desk.run({ view, steps: [SAVE, { do: "type", text: "x", ...at }] }), /password field/);
	}
	assert.deepEqual(driver.sent, [], "a refused batch takes no step");
});

it("never shows a window of Pi, where approvals are given", async () => {
	driver.title = "Approve steps - Pi Roam";
	await assert.rejects(desk.see({ app: "Notes" }), /shows Pi/);
});

it("stops a batch at the first step that fails", async () => {
	const { view } = await desk.see({ app: "Notes" });
	driver.onSend = () => {
		throw new Error("no such element");
	};
	const { report } = await desk.run({ view, steps: [SAVE, SAVE] });
	assert.equal(driver.sent.length, 1);
	assert.match(report, /FAILED, the steps after it were not taken/);
});

it("with full control uses any app and asks nothing, but keeps every other rule", async () => {
	settings.full = true;
	settings.ask = "every";
	settings.apps = [];
	const { view } = await desk.see({ app: "Mail" });
	assert.equal((await desk.plan({ view, steps: [SEND], sensitive: true })).because, "");
	const { look } = await desk.run({ view, steps: [SEND] });
	assert.equal(driver.sent.length, 1);
	await assert.rejects(desk.see({ app: "1Password" }), /never operated/);
	await assert.rejects(desk.run({ view: look!.view, steps: [{ do: "type", on: 4, text: "x" }] }), /password field/);
	// Taken back: the app seen under it is closed to the agent again.
	settings.full = false;
	await assert.rejects(desk.run({ view: look!.view, steps: [SAVE] }), /isn't allowed here any more/);
	settings.full = true;
	settings.paused = true;
	await assert.rejects(desk.see({ app: "Mail" }), /stopped this computer/);
	assert.equal(driver.sent.length, 1);
});

it("looks past a tip in front to its window, never at an empty view", async () => {
	driver.tip = "hosted";
	const { view, title } = await desk.see({ app: "Notes" });
	assert.notEqual(view, "");
	assert.equal(title, "My note");
	driver.title = "Pi Roam";
	await assert.rejects(desk.see({ app: "Notes" }), /shows Pi/);
	driver.tip = "unreadable";
	await assert.rejects(desk.see({ app: "Notes" }), /shows Pi/);
	driver.title = "My note";
	assert.equal((await desk.see({ app: "Notes" })).title, "My note", "the one under a cover nobody can read");
	await assert.rejects(desk.run({ view: "", steps: [SAVE] }), /no longer the current/);
});

it("finds what a step names when its turn comes, in a window nobody looked at", async () => {
	const { report, look } = await desk.run({
		app: "Notes",
		steps: [
			{ do: "click", find: "save" },
			{ do: "type", find: "Body", text: "hi" },
		],
	});
	assert.match(report, /1\. click “Save”: sent\n2\. type "hi" into “Body”/);
	assert.match(driver.sent[0]!, /:1"/, "the Save button's element");
	assert.notEqual(look, null);
});

it("asks about a risky step by its words, and stops at one it meets on the way", async () => {
	await assert.rejects(desk.run({ app: "Notes", steps: [{ do: "click", find: "Send" }] }), /must approve/);
	assert.deepEqual(driver.sent, []);
	// Nothing says "Later" yet: it comes with the first step, and what comes deletes.
	driver.onSend = () => {
		driver.extra = [{ label: "Later", help: "Delete this note" }];
	};
	const steps: Step[] = [SAVE, { do: "click", find: "Later" }];
	const { report } = await desk.run({ app: "Notes", steps: [{ do: "click", find: "Save" }, steps[1]!] });
	assert.match(report, /2\. .*not done, it needs a person's yes/);
	assert.equal(driver.sent.length, 1);
});

it("never types into a password field it found by its words", async () => {
	settings.full = true;
	const { report } = await desk.run({ app: "Notes", steps: [{ do: "type", find: "Password", text: "x" }] });
	assert.match(report, /FAILED.*never fill password fields/);
	assert.deepEqual(driver.sent, []);
});

it("won't type blindly into a window it can't read whole", async () => {
	settings.full = true;
	driver.partial = true;
	driver.extra = [];
	const { view } = await desk.see({ app: "Mail" });
	await assert.rejects(
		desk.run({ view, steps: [{ do: "type", x: 900, y: 400, text: "x" }] }),
		/password field|too busy/,
	);
	assert.deepEqual(driver.sent, []);
});

it("waits until words show, and says when they never did", async () => {
	setTimeout(() => {
		driver.extra = [{ label: "Finished" }];
	}, 300);
	const until: Step = { do: "until", find: "finished", ms: 3_000 };
	assert.match((await desk.run({ app: "Notes", steps: [until] })).report, /“finished” shows: done/);
	const never: Step = { do: "until", find: "nowhere", ms: 200 };
	const { report } = await desk.run({ app: "Notes", steps: [never, SAVE] });
	assert.match(report, /still waiting/);
	assert.equal(driver.sent.length, 0, "what follows isn't done");
});

it("stops at once from the Mac, also while it waits, and works again after", async () => {
	setTimeout(() => desk.stop(), 200);
	const started = Date.now();
	const { report, look } = await desk.run({
		app: "Notes",
		steps: [{ do: "until", find: "nowhere", ms: 20_000 }, SAVE],
	});
	assert.match(report, /a person pressed Stop/);
	assert.equal(look, null);
	assert.ok(Date.now() - started < 2_000);
	assert.match((await desk.run({ app: "Notes", steps: [{ do: "click", find: "Save" }] })).report, /sent/);
});

it("brings the window forward once a run, and again in the next", async () => {
	// Another app is in front, whatever is asked of this one.
	driver.front = async () => "com.apple.finder";
	hud.ended();
	await desk.see({ app: "Notes" });
	await desk.run({ app: "Notes", steps: [{ do: "click", find: "Save" }] });
	assert.equal(driver.opened.length, 1);
	hud.ended();
	await desk.see({ app: "Notes" });
	assert.equal(driver.opened.length, 2);
	// In front already: left as it is.
	driver.front = async () => "com.apple.Notes";
	hud.ended();
	await desk.see({ app: "Notes" });
	assert.equal(driver.opened.length, 2);
});

// As Chrome shows it: a frame named 1Password inside the page that asks for the sign-in.
const SIGN_IN = [
	{ label: "Sign in to Lighthouse", role: "AXWebArea" }, // 5
	{ label: "Continue with passkey", parent: 5 }, // 6
	{ label: "1Password", role: "AXWebArea", parent: 5 }, // 7
	{ label: "Unlock 1Password to sign in Unlock", parent: 7 }, // 8
	{ label: "Dismiss banner", parent: 7 }, // 9
];

it("goes on with a sign-in, but leaves a password manager's prompt on the page to the user", async () => {
	settings.full = true;
	driver.extra = [...SIGN_IN];
	const click = async (find: string) => (await desk.run({ app: "Notes", steps: [{ do: "click", find }] })).report;
	assert.match(await click("Continue with passkey"), /sent/);
	assert.match(await click("Unlock 1Password to sign in"), /FAILED.*1Password's prompt: only the user/);
	const { view } = await desk.see({ app: "Notes" });
	await assert.rejects(desk.run({ view, steps: [{ do: "click", on: 8 }] }), /only the user/);
	await assert.rejects(
		desk.run({ view, steps: [{ do: "click", x: 810, y: 5 }] }),
		/only the user/,
		"nor by its place",
	);
	await assert.rejects(desk.run({ view, steps: [{ do: "key", key: "return" }] }), /may take this key/);
	assert.equal(driver.sent.length, 1);
	assert.match(await click("Dismiss banner"), /sent/);
});

it("never shows a tab that is a password manager's, but a page about one", async () => {
	settings.full = true;
	driver.extra = [{ label: "1Password", role: "AXWebArea" }];
	await assert.rejects(desk.see({ app: "Notes" }), /shows a password manager/);
	driver.extra = [
		{ label: "1Password - Google Search", role: "AXWebArea" },
		{ label: "Images", parent: 5 },
	];
	assert.match((await desk.run({ app: "Notes", steps: [{ do: "click", find: "Images" }] })).report, /sent/);
});

it("clicks a menu's item once when it worked, though the item is gone then", async () => {
	settings.full = true;
	driver.extra = [{ label: "GPT-6.3-Astra", role: "AXGroup" }];
	driver.onSend = () => {
		driver.extra = [];
	};
	const { report } = await desk.run({ app: "Notes", steps: [{ do: "click", find: "GPT-6.3-Astra" }] });
	assert.match(report, /sent$/);
	assert.equal(driver.sent.length, 1);
	// Nothing happened at all: tried once more, in front.
	driver.sent.length = 0;
	driver.onSend = () => undefined;
	driver.extra = [{ label: "Deaf row", role: "AXGroup" }];
	assert.match((await desk.run({ app: "Notes", steps: [{ do: "click", find: "Deaf row" }] })).report, /in front/);
	assert.equal(driver.sent.length, 2);
});

it("opens a real window when the app runs only without a screen, or has none", async () => {
	// Only a program's test browser runs: another process of the app is started, for the person.
	driver.windowless = true;
	driver.unseen = [7];
	assert.equal((await desk.see({ app: "notes" })).app, "Notes");
	assert.deepEqual(driver.opened, [{ bundle: "com.apple.Notes", fresh: true }]);
	// It runs, and every window of it is closed: opened as its Dock icon would.
	driver = Object.assign(fakeDriver(), { windowless: true });
	desk = new Desk({ driver, session: "t", settings: () => settings, show: () => undefined, log: () => undefined });
	assert.equal((await desk.see({ app: "notes" })).app, "Notes");
	assert.deepEqual(driver.opened, [{ bundle: "com.apple.Notes", fresh: false }]);
	assert.ok(
		!driver.sent.some((each) => each.startsWith("launch_app")),
		"not asked for behind the others, where it can't",
	);
});

it("gives up soon while the person still speaks, so the agent's own work isn't held up", async () => {
	driver.windowless = true;
	driver.opens = false;
	const began = Date.now();
	await assert.rejects(desk.glance("notes"), /no window open/);
	assert.ok(Date.now() - began < 4_000, `${Date.now() - began} ms`);
});

it("opens an address in front where there is no window for it", async () => {
	driver.windowless = true;
	await desk.see({ app: "notes", open: "https://example.com/" });
	assert.deepEqual(driver.opened[0], { bundle: "com.apple.Notes", url: "https://example.com/", fresh: false });
});

it("steers Pi only when a person let it, and never presses what is theirs there", async () => {
	settings.full = true;
	await assert.rejects(desk.see({ app: "Pi" }), /Steer Pi/);
	settings = { ...settings, full: false, steer: true };
	driver.title = "Pi Roam";
	const { view } = await desk.see({ app: "Pi" });
	settings.ask = "never";
	// Nothing of theirs on this page: it writes and sends as in any app.
	const { look } = await desk.run({
		view,
		steps: [
			{ do: "type", on: 3, text: "hi" },
			{ do: "key", key: "return" },
		],
	});
	assert.equal(driver.sent.length, 2);
	assert.ok(look !== null);
	for (const label of ["Approve", "Allow", "Yes", "Turn on full control"]) {
		driver.extra = [{ label }, { label: "Inbox" }];
		const at = (await desk.see({ app: "Pi Roam" })).view;
		await assert.rejects(desk.run({ view: at, steps: [{ do: "click", on: 5 }] }), /Only a person/, label);
		await assert.rejects(desk.run({ view: at, steps: [{ do: "key", key: "return" }] }), /only a person/, label);
		await assert.rejects(desk.run({ view: at, steps: [{ do: "key", key: "tab" }] }), /only a person/, label);
		const { report } = await desk
			.run({ view: at, steps: [{ do: "click", find: label }] })
			.catch((error: Error) => ({ report: `FAILED ${error.message}` }));
		assert.match(report, /FAILED.*Only a person/, label);
	}
	assert.equal(driver.sent.length, 2);
	driver.extra = [{ label: "Add", help: "Only you can change this" }, { label: "Inbox" }];
	const at = (await desk.see({ app: "Pi" })).view;
	await assert.rejects(desk.run({ view: at, steps: [{ do: "click", on: 5 }] }), /Only a person/);
	await desk.run({ view: at, steps: [{ do: "click", on: 6 }] });
	assert.equal(driver.sent.length, 3, "goes elsewhere in Pi");
	settings.steer = false;
	await assert.rejects(desk.see({}), /Steer Pi|isn't allowed/);
});

it("never reads Pi in another app's window, also when it may steer Pi", async () => {
	settings.steer = true;
	driver.title = "Pi Roam";
	await assert.rejects(desk.see({ app: "Notes" }), /shows Pi/);
});

it("looks past the empty strip macOS lays over a window in full screen", () => {
	const at = (title: string, x: number, y: number, width: number, height: number) => ({
		title,
		bounds: { x, y, width, height },
	});
	const [strip, main] = [at("", 0, 33, 1038, 52), at("Pi Roam", 0, 33, 1038, 1084)];
	const [tip, sheet] = [at("", 40, 60, 200, 40), at("", 0, 33, 1038, 600)];
	const all = [strip, main, tip, sheet];
	assert.deepEqual(
		all.map((each) => isStrip(each, all)),
		[true, false, false, false],
	);
	const [above, phone] = [at("", 1105, 33, 678, 52), at("Real Pi", 1105, 85, 678, 1032)];
	assert.ok(isStrip(above, [above, phone]) && !isStrip(phone, [above, phone]));
	assert.ok(!isStrip(strip, [strip]), "alone, it is all there is");
	// A browser in full screen with its bookmarks bar: a taller one.
	const [cover, page] = [at("", 0, 33, 1728, 124), at("Dashboard", 0, 33, 1728, 1084)];
	assert.ok(isStrip(cover, [cover, page]) && !isStrip(page, [cover, page]));
});

it("takes a new picture before a point, when the last read had none", async () => {
	settings.ask = "never";
	const { view } = await desk.see({ app: "Notes" });
	const pictures: boolean[] = [];
	const call = driver.call.bind(driver);
	driver.call = (tool, args) => {
		if (tool === "get_window_state")
			pictures.push((args as { include_screenshot?: boolean }).include_screenshot === true);
		if (tool === "drag") assert.equal(pictures.at(-1), true);
		return call(tool, args);
	};
	const { report } = await desk.run({
		view,
		steps: [
			{ do: "until", find: "Save" },
			{ do: "drag", x: 10, y: 10, toX: 20, toY: 20 },
		],
	});
	assert.doesNotMatch(report, /FAILED/);
	assert.ok(pictures.includes(false));
});

it("takes a step in front where the app takes none behind the others, and ends a short wait once the window is still", async () => {
	settings.ask = "never";
	const { view } = await desk.see({ app: "Notes" });
	const call = driver.call.bind(driver);
	const typed: (string | undefined)[] = [];
	driver.call = async (tool, args) => {
		if (tool !== "type_text") return call(tool, args);
		const { delivery_mode } = args as { delivery_mode?: string };
		typed.push(delivery_mode);
		if (delivery_mode === undefined) throw new DriverError("background_unavailable: nothing was done");
		return call(tool, args);
	};
	const began = Date.now();
	const { report } = await desk.run({
		view,
		steps: [
			{ do: "type", on: 3, text: "hi" },
			{ do: "wait", ms: 1_200 },
		],
	});
	assert.deepEqual(typed, [undefined, "foreground"]);
	assert.match(report, /1\. type "hi".*in front\n2\. wait 1200 ms: done/);
	assert.ok(Date.now() - began < 1_150, `${Date.now() - began} ms`);
});

it("ends a wait for words at once when the person says something new, and goes no further", async () => {
	settings.ask = "never";
	const { view } = await desk.see({ app: "Notes" });
	const began = Date.now();
	setTimeout(() => desk.hurry(), 300);
	const { report } = await desk.run({ view, steps: [{ do: "until", find: "never there" }, SAVE] });
	assert.ok(Date.now() - began < 3_000, `${Date.now() - began} ms`);
	assert.match(report, /left, as the user said something new/);
	assert.deepEqual(driver.sent, []);
});

it("gives up on words in a window that stands still", async () => {
	settings.ask = "never";
	const { view } = await desk.see({ app: "Notes" });
	const began = Date.now();
	const { report } = await desk.run({ view, steps: [{ do: "until", find: "never there" }, SAVE] });
	const took = Date.now() - began;
	assert.ok(took > 5_500 && took < 9_000, `${took} ms`);
	assert.match(report, /stands still/);
});

it("clicks as the pointer lands, and sends it on to the next step's at once", async () => {
	const told: HudMessage[] = [];
	hud.ended();
	hud.connect((message) => told.push(message));
	hud.hello("0.24.0");
	try {
		await desk.run({ app: "Notes", steps: [SAVE] });
		assert.equal(told.filter(({ type }) => type === "glide").length, 0);
		hud.hello("0.25.0");
		hud.ended();
		told.length = 0;
		await desk.run({ app: "Notes", steps: [SAVE, { do: "type", on: 3, text: "hi" }] });
		const moves = told.flatMap((each) => (each.type === "glide" || each.type === "press" ? [each] : []));
		assert.deepEqual(
			moves.map(({ type }) => type),
			["glide", "press", "glide", "press"],
		);
		const [first, , second] = moves;
		assert.ok(first?.type === "glide" && second?.type === "glide");
		assert.deepEqual(first.next, { x: second.x, y: second.y });
	} finally {
		hud.connect(undefined);
	}
});

it("ends a long wait once the window has answered and settled, and never before it answered", async () => {
	const waits = async (ms: number) => {
		const started = Date.now();
		const { report } = await desk.run({ app: "Notes", steps: [SAVE, { do: "wait", ms }] });
		assert.match(report, /2\. wait.*: done/);
		return Date.now() - started;
	};
	// It answers after a while: not taken for done before.
	driver.onSend = () => {
		setTimeout(() => {
			driver.extra = [{ label: "Saved" }];
		}, 900);
	};
	const answered = await waits(5_000);
	assert.ok(answered > 1_300 && answered < 3_000, `${answered} ms`);
	// It never does: still not waited for to the end.
	driver.onSend = () => undefined;
	const silent = await waits(5_000);
	assert.ok(silent > 1_900 && silent < 3_200, `${silent} ms`);
	assert.ok((await waits(400)) < 1_500);
});

it("holds back once from an app they only said in another thing's name", async () => {
	settings.full = true;
	await desk.see({ app: "Notes" });
	desk.hurry("go into the Mail theme plug-in and enable it");
	await assert.rejects(desk.see({ app: "Mail" }), /didn't ask for the app Mail.*in Notes/);
	await desk.see({ app: "Mail" });
	await desk.see({ app: "Notes" });
	desk.hurry("open Mail");
	await desk.see({ app: "Mail" });
	await desk.see({ app: "Notes" });
	desk.hurry("find the fleet");
	await desk.see({ app: "Mail" });
});

it("steers Pi in a browser as in its own app: only when let, and never what is theirs", async () => {
	settings = { ...settings, full: true, steer: false };
	driver.title = "Pi Roam · Studio - Google Chrome";
	await assert.rejects(desk.see({ app: "Google Chrome" }), /Steer Pi/);
	settings.steer = true;
	const { view } = await desk.see({ app: "Google Chrome" });
	assert.match((await desk.run({ view, steps: [SAVE] })).report, /sent/);
	for (const label of ["Approve", "Allow", "Turn on full control"]) {
		driver.extra = [{ label }];
		const at = (await desk.see({ app: "Google Chrome" })).view;
		await assert.rejects(desk.run({ view: at, steps: [{ do: "click", on: 5 }] }), /Only a person/, label);
		await assert.rejects(desk.run({ view: at, steps: [{ do: "key", key: "return" }] }), /only a person/, label);
	}
	// Any other page may have an Allow of its own.
	driver.title = "Cookies - Google Chrome";
	const { view: other } = await desk.see({ app: "Google Chrome" });
	assert.match((await desk.run({ view: other, steps: [{ do: "click", on: 5 }] })).report, /sent/);
	// Nor in an app that is no browser.
	driver.title = "Pi Roam";
	await assert.rejects(desk.see({ app: "Notes" }), /shows Pi/);
});

it("places a window by the words for where, and another app's in the same go", async () => {
	settings.full = true;
	driver.screens = async () => [{ x: 0, y: 30, w: 1400, h: 800 }];
	const frames: object[] = [];
	const call = driver.call.bind(driver);
	driver.call = async (tool, args) => {
		if (tool === "set_window_frame") {
			frames.push(args);
			return { structured: {}, text: "", image: undefined };
		}
		const answer = await call(tool, args);
		if (tool !== "list_windows") return answer;
		const windows = (answer.structured.windows as object[]).map((each) => ({
			...each,
			bounds: { x: 10, y: 40, width: 500, height: 400 },
		}));
		return { ...answer, structured: { windows } };
	};
	const { report } = await desk.run({
		app: "Notes",
		steps: [placeStep("left half", undefined), placeStep("right", "Mail")],
	});
	assert.match(report, /1\. place the window left half: done\n2\. place Mail right: done/);
	assert.deepEqual(
		frames.map((each) => ({ ...each, session: undefined, pid: undefined, window_id: undefined })),
		[0, 700].map((x) => ({
			x,
			y: 30,
			width: 700,
			height: 800,
			session: undefined,
			pid: undefined,
			window_id: undefined,
		})),
	);
	assert.match(
		(await desk.run({ app: "Notes", steps: [placeStep("nowhere", undefined)] })).report,
		/FAILED.*no place/,
	);
});

it("takes no notice of the small thing a browser shows for a link", () => {
	const at = (title: string, pid: number, height: number) => ({
		title,
		pid,
		bounds: { x: 0, y: 0, width: 360, height },
	});
	const [bubble, page, other] = [at("", 1, 22), at("Home", 1, 900), at("", 2, 22)];
	assert.ok(isBubble(bubble, [bubble, page, other]));
	assert.ok(!isBubble(page, [bubble, page]) && !isBubble(other, [other, page]), "all there is of its app");
});

it("takes a number without a view for what it was in the window it showed last", async () => {
	settings.ask = "never";
	driver.extra = [{ label: "Inbox" }, { label: "Drafts" }];
	await desk.see({ app: "Notes" });
	// One came before it meanwhile: 6 is another now.
	driver.extra = [{ label: "New" }, { label: "Inbox" }, { label: "Drafts" }];
	const { report } = await desk.run({ app: "Notes", steps: [{ do: "click", on: 6 }] });
	assert.match(report, /click “Drafts”: sent/);
});

it("waits while the person is at the Mac, goes on after, and never types where they left the keyboard", async () => {
	settings.ask = "never";
	hud.connect(() => undefined);
	hud.hello("0.32.0");
	try {
		const { view } = await desk.see({ app: "Notes" });
		hud.hand(true);
		setTimeout(() => hud.hand(false), 500);
		const began = Date.now();
		const { report } = await desk.run({ view, steps: [SAVE, { do: "type", on: 3, text: "hi" }] });
		assert.ok(Date.now() - began >= 480);
		assert.match(
			report,
			/\(The user used the computer themselves for 1 s here\.\)\n1\. click “Save”: sent\n2\. type/,
		);
		driver.onSend = () => {
			driver.onSend = () => undefined;
			hud.hand(true);
			setTimeout(() => hud.hand(false), 200);
		};
		const clicks = () => driver.sent.filter((each) => each.startsWith("click")).length;
		const before = clicks();
		const second = await desk.run({ app: "Notes", steps: [SAVE, { do: "key", key: "tab" }] });
		assert.match(second.report, /2\. not done: look where the keyboard goes now/);
		assert.equal(clicks(), before + 1);
		hud.hand(true);
		const stopped = desk.run({ app: "Notes", steps: [SAVE] });
		setTimeout(() => {
			settings.paused = true;
		}, 150);
		assert.match((await stopped).report, /a person pressed Stop/);
	} finally {
		hud.connect(undefined);
	}
});
