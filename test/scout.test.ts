// Acting ahead of a person still speaking: which app their words already say, what may be opened, and what never is.
import assert from "node:assert/strict";
import { beforeEach, it } from "node:test";
import type { App, Ask } from "../contract.ts";
import { Desk } from "../desk.ts";
import { appSaid, isOnly, mayOpen, onlyNamed, openable, scoutStep, siteMeant, siteSaid, withoutApp } from "../scout.ts";
import { elementsAfter } from "../screen.ts";
import { type FakeDriver, fakeDriver } from "./fake-driver.ts";

const APPS = ["Lighthouse", "Messages", "Notes", "Google Chrome", "Visual Studio Code", "Calculator"];

it("hears an app as soon as it is named after a verb, however it is spelled", () => {
	for (const [said, app] of [
		["can you open up the lighthouse", "Lighthouse"],
		["Can you open up the Light house desktop and", "Lighthouse"],
		["look at messages from", "Messages"],
		["in lighthouse go to", "Lighthouse"],
		["switch over to Chrome", "Google Chrome"],
		["open visual studio code", "Visual Studio Code"],
		["open notes, no wait, open calculator", "Calculator"],
	] as const) {
		assert.equal(appSaid(said, APPS)?.name, app, said);
	}
});

it("tells an app asked for from one only named in something else", () => {
	for (const said of [
		"In my room, heading into the settings and enable the Lighthouse theme plug-in",
		"go into the Lighthouse theme plugin and enable it",
		"In Lighthouse worm head into the settings and enable the Lighthouse theme plug-in",
	])
		assert.equal(onlyNamed(said, "Lighthouse"), true, said);
	for (const said of [
		"open Lighthouse and look at the Lighthouse theme",
		"in Lighthouse, find the fleet",
		"use Lighthouse to start it",
		"what is new in Lighthouse",
		"turn on dark mode",
		"lighthouse",
	])
		assert.equal(onlyNamed(said, "Lighthouse"), false, said);
});

it("waits for the rest where the next word may make it another thing", () => {
	assert.deepEqual(appSaid("open lighthouse", APPS), { name: "Lighthouse", sure: false });
	assert.deepEqual(appSaid("open lighthouse and", APPS), { name: "Lighthouse", sure: true });
	assert.deepEqual(appSaid("check lighthouse, then", APPS), { name: "Lighthouse", sure: true });
	assert.equal(appSaid("check lighthouse", APPS), undefined);
});

it("takes a name that can only be the app at once, and one that may be more with care", () => {
	const only = (name: string) => isOnly(name, ["Lighthouse theme", "Inbox"]);
	assert.deepEqual(appSaid("open chrome", APPS, only), { name: "Google Chrome", sure: true });
	assert.deepEqual(appSaid("find the logs in chrome", APPS, only), { name: "Google Chrome", sure: true });
	assert.equal(appSaid("open the lighthouse theme", APPS, only), undefined);
	assert.equal(siteMeant("go to railway.com and", []), "railway.com");
	assert.equal(siteMeant("open gmail and", []), "mail.google.com");
	assert.equal(siteMeant("check linear and", ["Linear"]), undefined);
	const known = (host: string) => host === "example.com";
	assert.equal(siteSaid("go to example.com and", known), "example.com");
	assert.equal(siteSaid("go to radius.erindale.com and", known), undefined, "never an address nobody knows");
	assert.equal(siteSaid("go to railway.com and", known), "railway.com");
});

it("opens nothing for an app only mentioned, half named, or refused", () => {
	for (const said of [
		"tell Shannon the notes are ready",
		"can you open",
		"open light",
		"don't open messages",
		"do not go to Chrome",
		"never look at my notes",
		// Something of that name, not the app.
		"check my lighthouse boxes",
		"open the lighthouse repo on github",
		"look at the Lighthouse pull requests",
		"how many boxes do I have in lighthouse",
		"see what is running on lighthouse",
		"what does lighthouse cost",
		"go to lighthouse.run",
		"open lighthouse's website",
		"show me the messages",
	]) {
		assert.equal(appSaid(said, APPS), undefined, said);
	}
});

const button = (index: number, label: string, role = "AXButton", more: object = {}) => ({
	element_index: index,
	element_token: `s:${index}`,
	role,
	label,
	frame: { x: 0, y: 10, w: 50, h: 20 },
	...more,
});
const names = (...elements: object[]) => [
	...openable(elementsAfter(undefined, { elements }), { x: 0, y: 0, w: 500, h: 500 }).keys(),
];

it("doesn't take the app's own name for something in it", () => {
	assert.equal(
		withoutApp("open up the lighthouse desktop application and look at machines", "Lighthouse"),
		"open up it and look at machines",
	);
	assert.equal(withoutApp("open chrome and", "Google Chrome"), "open it and");
	assert.equal(withoutApp("look at the machines list", "Lighthouse"), "look at the machines list");
});

it("hears a website by its name or its address", () => {
	for (const [said, site] of [
		["open chrome and go to gmail", "mail.google.com"],
		["open chrome and goto gmail, lets look", "mail.google.com"],
		["go to google calendar and", "calendar.google.com"],
		["go to example dot com and", "example.com"],
		["go to example.co", undefined],
		["go to google", undefined],
		["don't go to gmail", undefined],
		["tell me about gmail", undefined],
		["open the door", undefined],
	] as const) {
		assert.equal(siteSaid(said), site, said);
	}
});

it("leaves a request to do something to the agent, and goes on once they ask to see something", () => {
	for (const said of [
		"open lighthouse and start a new",
		"send Shannon",
		"open the thread and stop it",
		"tell Shannon hi",
	]) {
		assert.equal(mayOpen(said), false, said);
	}
	for (const said of ["look at the fleet page", "stop that, show me the fleet", "open the thread and tell me"]) {
		assert.equal(mayOpen(said), true, said);
	}
});

it("offers what opens, never what may do more", () => {
	assert.deepEqual(
		names(
			button(1, "Harbor tooling in lighthouse"),
			button(2, "Fleet", "AXButton", { help: "Your sandboxes: status, usage, start/stop/delete" }),
			button(3, "Inbox", "AXRow"),
		),
		["Harbor tooling in lighthouse", "Fleet", "Inbox"],
	);
	for (const label of [
		"New thread",
		"Send",
		"Stop the turn",
		"Archive chat",
		"Delete",
		"Start",
		"Shannon, Unread, hi",
	]) {
		assert.deepEqual(names(button(1, label)), [], label);
	}
	assert.deepEqual(names(button(1, "Trash can icon", "AXButton", { help: "Delete this" })), [], "by its help too");
	assert.deepEqual(
		names(button(1, "On", "AXCheckBox"), button(2, "Name", "AXTextField")),
		[],
		"no switches, no fields",
	);
	assert.deepEqual(
		names(button(1, "Threads on runner, collapse"), button(2, "RUNNER", "AXStaticText")),
		[],
		"nor its label",
	);
	assert.deepEqual(names(button(1, "Open"), button(2, "Open")), [], "two of one name are a guess");
	assert.deepEqual(names(button(1, "Far", "AXButton", { frame: { x: 0, y: 900, w: 5, h: 5 } })), [], "out of sight");
});

it("takes from the scout only a step on the list", () => {
	assert.deepEqual(scoutStep('{"click":"Fleet"}', ["Fleet"]), { click: "Fleet" });
	assert.deepEqual(scoutStep('{"click":"Fleet"}{"click":"Fleet"}', ["Fleet"]), { click: "Fleet" });
	assert.deepEqual(scoutStep('{"scroll":"down"}', []), { scroll: "down" });
	assert.deepEqual(scoutStep('{"site":"mail.google.com"}', [], true), { site: "mail.google.com" });
	assert.equal(scoutStep('{"site":"mail.google.com"}', [], false), undefined, "only in a browser");
	for (const site of ["https://evil.com", "a.com/pay?to=me", "localhost", "a.com:80", "me@a.com"]) {
		assert.equal(scoutStep(JSON.stringify({ site }), [], true), undefined, site);
	}
	for (const answer of ['{"click":"Send"}', '{"wait":true}', "sure!", "", '{"type":"rm -rf"}', "{bad}"]) {
		assert.equal(scoutStep(answer, ["Fleet"]), undefined, answer);
	}
});

let driver: FakeDriver;
let settings: { paused: boolean; ask: Ask; apps: App[]; full: boolean };
let desk: Desk;
beforeEach(() => {
	driver = fakeDriver();
	settings = { paused: false, ask: "risky", apps: [{ bundle: "com.apple.Notes", name: "Notes" }], full: true };
	desk = new Desk({ driver, session: "t", settings: () => settings, show: () => undefined, log: () => undefined });
});

it("opens ahead only what is harmless, even under full control, and leaves a view to go on from", async () => {
	driver.extra = [{ label: "Groceries" }, { label: "Shared note", help: "Delete it" }];
	const { items } = await desk.glance("Notes");
	assert.deepEqual(items, ["Groceries"], "Save and Send aren't offered");
	const { view } = await desk.nudge({ click: "Groceries" });
	assert.equal(driver.sent.length, 1);
	for (const click of ["Send", "Save", "Shared note", "Nowhere"]) {
		await assert.rejects(desk.nudge({ click }), /does more than open/, click);
	}
	assert.equal(driver.sent.length, 1);
	assert.match(
		(await desk.run({ view, steps: [{ do: "click", on: 1 }] })).report,
		/sent/,
		"the agent goes on from it",
	);
});

it("keeps to the allowed apps, does nothing while stopped, and asks nothing ahead when every step is asked", async () => {
	settings.full = false;
	await assert.rejects(desk.glance("Mail"), /isn't allowed/);
	driver.extra = [{ label: "Groceries" }];
	await desk.glance("Notes");
	settings.ask = "every";
	await assert.rejects(desk.nudge({ click: "Groceries" }), /Every step/);
	settings.paused = true;
	await assert.rejects(desk.glance("Notes"), /stopped/);
	assert.deepEqual(driver.sent, []);
});

it("never offers a password manager's prompt to open ahead", async () => {
	driver.extra = [
		{ label: "Page", role: "AXWebArea" },
		{ label: "1Password", role: "AXWebArea", parent: 5 },
		{ label: "My login", parent: 6 },
		{ label: "Groceries", parent: 5 },
	];
	assert.deepEqual((await desk.glance("Notes")).items, ["Groceries"]);
});
