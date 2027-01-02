// What is acted on while a person still speaks: a wish they are done with, only if it merely shows something, and what
// is left of their sentence after it.
import assert from "node:assert/strict";
import { it } from "node:test";
import { finished, onlyOpens, restOf, wishes } from "../clauses.ts";

it("hands on a wish once the next has begun", () => {
	for (const [said, part] of [
		["open railway.com and then go to the", "open railway.com"],
		["Open up Chrome, and go to the dashboard", "Open up Chrome"],
		[
			"okay can you go to the lightrail project and look at the logs and tell me",
			"okay can you go to the lightrail project and look at the logs",
		],
		["scroll down and click the first", "scroll down"],
		["switch back to Chrome and find the", "switch back to Chrome"],
	] as const)
		assert.equal(finished(said), part, said);
});

it("waits with everything else", () => {
	for (const said of [
		"open railway.com",
		"open railway.com and then",
		"open railway.com and then go",
		"find the cats and dogs page",
		"send it to Shannon and then open the logs",
		"delete the draft and go to the inbox",
		"don't open the logs and go to the inbox",
		"open the logs and then no wait go to",
		"if it crashed open the logs and tell me",
		"make a new thread and open the logs",
		"click send and go to the inbox",
		"go in and tell me what",
		"switch my account over to work and open the inbox",
		"open the and then go to",
	])
		assert.equal(finished(said), "", said);
});

it("knows what is left, also when the beginning is heard a little otherwise", () => {
	assert.equal(restOf("Open railway.com and then go to the dashboard", "open railway.com"), "go to the dashboard");
	assert.equal(restOf("Open the rail way page and scroll down", "open the real way page"), "scroll down");
	assert.equal(restOf("open railway.com", "open railway.com"), "");
	assert.equal(restOf("close the window", "open railway.com and"), undefined);
	assert.equal(restOf("anything at all", ""), "anything at all");
});

it("knows a wish that was no more than to open something", () => {
	assert.deepEqual(wishes("open Chrome and then go to railway.com"), ["open Chrome", "go to railway.com"]);
	assert.ok(onlyOpens("Open up Google Chrome", "Google Chrome") && onlyOpens("open chrome", "Google Chrome"));
	assert.ok(
		onlyOpens("go to railway dot com", "railway.com") &&
			onlyOpens("go to the gmail website", "mail.google.com") === false,
	);
	assert.ok(
		!onlyOpens("open a new Chrome window", "Google Chrome") &&
			!onlyOpens("open the chrome settings", "Google Chrome"),
	);
});
