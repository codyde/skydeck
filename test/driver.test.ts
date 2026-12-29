// Cua Driver takes one call at a time and refuses the next: ours wait their turn, and one refused for another program's
// is asked again.
import assert from "node:assert/strict";
import { it } from "node:test";
import { DriverError, oneAtATime } from "../driver.ts";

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
	const answer = await oneAtATime(async () => {
		times += 1;
		if (times < 3) throw busy;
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
