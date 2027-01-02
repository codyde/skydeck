// What is acted on while a person still speaks: a wish they are done with, only if it merely shows something, and what
// is left of their sentence after it.
import assert from "node:assert/strict";
import { it } from "node:test";
import { finished, restOf } from "../clauses.ts";

it("hands on a wish once the next has begun", () => {
	for (const [said, part] of [
		["open railway.com and then go to the", "open railway.com"],
		["Open up Chrome, and go to the dashboard", "Open up Chrome"],
		[
			"okay can you go to the lightrail project and look at the logs and tell me",
			"okay can you go to the lightrail project and look at the logs",
		],
		["scroll down and click the first", "scroll down"],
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
