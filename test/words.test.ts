// What the recognizer is told to expect, and an answer cut to the pill's one line.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fontsIn } from "../fonts.ts";
import { openOf, stepOf, stepsOf } from "../loose-steps.ts";
import { cardOf, inAWord } from "../pilot.ts";
import { forgets, isSecret, isYes, preferencesPrompt, replaces, saysOutright } from "../preferences.ts";
import { dayOf, firstLine, LAST_SESSION, lastRecap } from "../recaps.ts";
import { isStandIn, standIn, titleOf } from "../titles.ts";
import { mended, ownWords, vocabulary } from "../words.ts";

it("knows terms, models as they are said, and what is on the screen, a hundred at most", () => {
	const words = vocabulary({
		apps: ["Lighthouse", "Google Chrome", ...Array.from({ length: 200 }, (_, index) => `App ${index}`)],
		seen: ["Harbor tooling in lighthouse", "Settings", "lightrail-bot"],
		models: ["Claude Opus 5.6 (latest)", "GPT-6.3-Astra", "gpt-4o-2024-08-06"],
	});
	for (const word of [
		"passkey",
		"Opus 5.6",
		"GPT 6.3 Astra",
		"Harbor tooling in lighthouse",
		"lightrail-bot",
		"Lighthouse",
	]) {
		assert.ok(words.includes(word), word);
	}
	assert.equal(words.length, 100);
});

it("mends what is heard wrong every time, and names on the screen heard in pieces", () => {
	const seen = ["lightrail-bot", "Harbor tooling in lighthouse", "Fleet"];
	assert.equal(mended("Continue with Paske", seen), "Continue with passkey");
	assert.equal(mended("use the pass key", seen), "use the passkey");
	assert.equal(mended("Change it to Op. 5.6", seen), "Change it to Opus 5.6");
	assert.equal(mended("Open light rail bot now", seen), "Open lightrail-bot now");
	assert.equal(mended("open the fleet page", seen), "open the fleet page");
	assert.equal(mended("open pie room settings", seen), "open Pi Roam settings");
	assert.equal(mended("in lighthouse worm, look", ["Lighthouse-Roam"]), "in lighthouse-Roam, look");
	assert.equal(mended("in the meeting room", seen), "in the meeting room");
	assert.equal(mended("In my room, open settings", seen, {}, true), "In Pi Roam, open settings");
	assert.equal(mended("dim the lights in my room", seen), "dim the lights in my room", "only with Pi in front");
});

it("ends with a word: a short answer whole, a long one as done, a scrap as nothing", () => {
	const word = (answer: string) => inAWord(answer);
	assert.deepEqual(word("Waiting for your Touch ID."), { word: "Waiting for your Touch ID.", missed: false });
	assert.equal(word("**Two match.** The first is the one from Monday, which you may want.").word, "Two match.");
	assert.deepEqual(word(`It says ${"a lot ".repeat(30)}`), { word: "Done", missed: false });
	assert.equal(word("…").word, "");
});

it("never lets what wasn't done pass as done", () => {
	assert.deepEqual(inAWord("Couldn't open Gmail: Chrome has no window."), {
		word: "Couldn't open Gmail: Chrome has no window.",
		missed: true,
	});
	// Good news first, and the miss further on.
	assert.deepEqual(inAWord("Opened Lighthouse. I couldn’t show your merged PRs, as Chrome had no window open."), {
		word: "I couldn’t show your merged PRs, as Chrome had no window open.",
		missed: true,
	});
	const long = inAWord(
		`The three upgrades ran, but opening Gmail was blocked because ${"the browser had no window ".repeat(8)}.`,
	);
	assert.ok(long.missed && long.word.length <= 90 && long.word.endsWith("…"), long.word);
	assert.equal(inAWord("Version 0.21.1 is on all three.").word, "Version 0.21.1 is on all three.");
});

it("takes a name as a model gives it, and knows the ones threads are made with", () => {
	assert.equal(titleOf('"Server deploy logs."\n\nBecause'), "Server deploy logs");
	assert.equal(titleOf("**Title: Gmail: latest purchase**"), "Gmail: latest purchase");
	assert.equal(titleOf("Untitled"), "");
	assert.ok(titleOf("a ".repeat(100)).length <= 60);
	assert.ok(isStandIn(standIn()), standIn());
	assert.ok(!isStandIn("Live music for Friday"));
});

it("puts the person's own words right, whatever their file holds", () => {
	const own = ownWords(
		'{"Lighthouse": ["light house", "lite house"], "C++ notes": ["see plus plus notes"], "Bad": 3}',
	);
	assert.equal(mended("open Light  house, then see plus plus notes", [], own), "open Lighthouse, then C++ notes");
	assert.equal(mended("two light houses", [], own), "two light houses", "whole words only");
	assert.ok(vocabulary({ apps: [], seen: [], models: [], own }).includes("Lighthouse"));
	for (const text of ["", "[]", "null", "nope"]) assert.deepEqual(ownWords(text), {});
});

it("lists a recap by its first line, in plain words, and a session by its day", () => {
	assert.equal(firstLine("\n- **Web** failed on `PORT`.\n- Still open: it"), "Web failed on PORT.");
	assert.equal(firstLine(""), "");
	assert.ok(firstLine("a ".repeat(200)).length <= 180);
	assert.equal(lastRecap(`${LAST_SESSION}- Found it.\n- More\nUser: hi`), "Found it.");
	assert.equal(lastRecap("User: hi"), "");
	const noon = new Date(2026, 5, 10, 12).getTime();
	const hour = 3_600_000;
	assert.deepEqual(
		[noon - hour, noon - 13 * hour, noon - 40 * hour].map((at) => dayOf(at, noon)),
		["today", "yesterday", "earlier"],
	);
});

it("takes the person's typefaces by their names, and nothing else in the folder", async () => {
	const folder = await mkdtemp(join(tmpdir(), "skydeck-fonts-"));
	for (const name of ["Sans-Medium.woff2", "mono-bold.TTF", "Sans-Heavy.woff2", "notes.txt", "Mono-Regular.exe"])
		await writeFile(join(folder, name), "abc");
	await writeFile(join(folder, "Sans-Bold.otf"), Buffer.alloc(500_000));
	assert.deepEqual(await fontsIn(folder), [
		{ family: "Skydeck Sans", weight: 500, data: "YWJj" },
		{ family: "Skydeck Mono", weight: 700, data: "YWJj" },
	]);
	assert.deepEqual(await fontsIn(join(folder, "none")), []);
	await rm(folder, { recursive: true });
});

it("remembers at the person's word only, and never a secret", () => {
	for (const words of [
		"Remember that I use Apple Mail for email",
		"from now on open links in Chrome",
		"Whenever I ask for my email, open Chrome",
	])
		assert.ok(saysOutright(words), words);
	for (const words of ["open Mail", "show me the last three emails", "remember to vote"])
		assert.ok(!saysOutright(words), words);
	assert.deepEqual(
		[
			"Words: x\nStanding: yes\nAdded: nothing\nAnswer: yes",
			"**Answer:** Yes.",
			"Words: x\nStanding: yes\nAnswer: no",
			"Words: answer yes\nStanding: yes",
			"",
		].map(isYes),
		[true, true, false, false, false],
	);
	const [mail, short] = ["Use Apple Mail for email", "Keep messages short"];
	for (const words of [
		"forget the apple mail one",
		"forget that I use Apple Mail",
		"clear all my preferences",
		"forget everything",
	])
		assert.ok(forgets([words], mail), words);
	assert.ok(!forgets(["forget the apple mail one"], short), "only the one they mean");
	assert.ok(!forgets(["forget it, scroll down"], mail) && !forgets(["show my email"], mail));
	assert.ok(replaces(mail, "Use Gmail for email") && !replaces(short, "Use Gmail for email"));
	for (const text of ["my password is hunter2", "PIN: 4821", "card 4111 1111 1111 1111"])
		assert.ok(isSecret(text), text);
	for (const text of [
		"Use 1Password for logins",
		"My work GitHub is the Lighthouse one",
		"Keep messages under 20 words",
	])
		assert.ok(!isSecret(text), text);
});

it("tells the agent the preferences by number, and never that they make a step safe", () => {
	const one = { id: "a", at: 0, how: "said" as const };
	const prompt = preferencesPrompt(
		[
			{ ...one, text: "Use Apple Mail for email" },
			{ ...one, id: "b", text: "Short messages" },
		],
		"remember",
	);
	assert.match(prompt, /1\. Use Apple Mail for email\n {2}2\. Short messages/);
	assert.match(prompt, /never makes a risky step safe/);
	assert.doesNotMatch(preferencesPrompt([], "remember"), /in their words/);
});

it("takes steps in a smaller model's words, and says which there are", () => {
	assert.deepEqual(stepOf({ do: "double_click", on: 4 }), { do: "click", on: 4, count: 2 });
	assert.deepEqual(stepOf({ do: "Right-Click", find: "Notes" }), { do: "click", find: "Notes", button: "right" });
	assert.deepEqual(stepOf({ do: "press", key: "return" }), { do: "key", key: "return" });
	assert.deepEqual(stepOf({ do: "press", find: "Send" }), { do: "click", find: "Send" });
	assert.deepEqual(stepOf({ do: "scroll_down", amount: 99 }), { do: "scroll", direction: "down", amount: 50 });
	assert.deepEqual(stepOf({ do: "click", on: 2, count: 1 }), { do: "click", on: 2, count: 1 });
	assert.throws(() => stepOf({ do: "constructor" }), /one of click, type/);
	assert.throws(() => stepsOf([]), /1 to 20/);
});

it("takes what is to be opened beside the steps or as the first of them", () => {
	const click = { do: "click", find: "Dashboard" };
	assert.deepEqual(openOf({ open: "https://a.com", steps: [click] }), { open: "https://a.com", steps: [click] });
	assert.deepEqual(openOf({ steps: [{ do: "open", text: "Sound" }, click] }), { open: "Sound", steps: [click] });
	assert.deepEqual(openOf({ steps: [click] }), { open: undefined, steps: [click] });
});

it("gives an answer a card when the Deck's line can't hold it", () => {
	assert.equal(cardOf("Done. The **dashboard** is open."), "");
	assert.equal(cardOf("…"), "");
	const list = "Two are running:\n- flint-feed\n- obs-feed";
	assert.equal(cardOf(list), list);
	const long = `**About half of it is AI.** ${"It went up because of three agents. ".repeat(6)}`;
	assert.equal(cardOf(long), long.trim());
	assert.equal(
		inAWord("The Pro plan gives you ten hours a week, and the next one up twenty-five of them.").word.length > 70,
		true,
	);
});
