// Cua Driver takes one call at a time and refuses the next: ours wait their turn, and one refused for another program's
// is asked again.
import assert from "node:assert/strict";
import { it } from "node:test";
import { DriverError, oneAtATime, runningOf } from "../driver.ts";
import { codeOf } from "../events.ts";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it("makes calls wait for each other, a failed one too", async () => {
	let under = 0;
	let most = 0;
	const call = (fails: boolean) =>
		oneAtATime(async () => {
			under += 1;
			most = Math.max(most, under);
			await pause(5);
			under -= 1;
			if (fails) throw new Error("no such window");
			return "done";
		});
	const all = await Promise.allSettled([call(false), call(true), call(false)]);
	assert.equal(most, 1);
	assert.deepEqual(
		all.map(({ status }) => status),
		["fulfilled", "rejected", "fulfilled"],
	);
});

it("asks again while another program's call is under way, and gives up after a while", async () => {
	let times = 0;
	const busy = new DriverError("A call is in progress. No actions queued.");
	const starting = new DriverError(
		"permissions_pending: no action started, retry after the permission gate completes",
	);
	const answer = await oneAtATime(async () => {
		times += 1;
		if (times < 3) throw times === 1 ? starting : busy;
		return "opened";
	});
	assert.deepEqual([answer, times], ["opened", 3]);
	await assert.rejects(
		oneAtATime(async () => {
			throw busy;
		}, 100),
		/call is in progress/,
	);
	times = 0;
	await assert.rejects(
		oneAtATime(async () => {
			times += 1;
			throw new DriverError("The window is gone.");
		}),
		/gone/,
	);
	assert.equal(times, 1, "anything else is said at once");
});

it("knows a browser run by tests from a person's", () => {
	assert.deepEqual(runningOf('"pid"=50278\n"ApplicationType"="Foreground"\n'), [{ pid: 50278, seen: true }]);
	assert.deepEqual(runningOf('"pid"=1451\n"ApplicationType"="BackgroundOnly"\n'), [{ pid: 1451, seen: false }]);
	// One in the menu bar has windows too.
	assert.deepEqual(runningOf('"pid"=8 "ApplicationType"="UIElement"'), [{ pid: 8, seen: true }]);
	// Over SSH, in macOS's other words.
	assert.deepEqual(runningOf('    pid = 512 !cgsConnection !signalled type="Foreground" flavor=[ NULL ]'), [
		{ pid: 512, seen: true },
	]);
	assert.deepEqual(runningOf('pid = 9 !signalled type="BackgroundOnly"'), [{ pid: 9, seen: false }]);
	assert.deepEqual(runningOf(""), []);
});

it("logs what went wrong by its kind, never what was on the screen", () => {
	assert.equal(codeOf(new DriverError("background_unavailable: “Shannon” is behind")), "background_unavailable");
	assert.equal(codeOf(new Error("Google Chrome has no window open, and opening one didn't work.")), "no window");
	assert.equal(codeOf(new Error("“Dinner with Shannon” isn't there")), "refused or failed");
});
