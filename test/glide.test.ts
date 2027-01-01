// The pointer's times: a click waits for it no longer than the way takes, and not at all where it went ahead.
import assert from "node:assert/strict";
import { it } from "node:test";
import { travelMs, Way } from "../glide.ts";

it("takes longer for longer ways, and never long", () => {
	const at = { x: 0, y: 0 };
	assert.ok(travelMs(at, { x: 100, y: 0 }) < travelMs(at, { x: 600, y: 0 }));
	assert.equal(travelMs(at, { x: 5_000, y: 0 }), 320);
	assert.equal(travelMs(at, at), 0);
});

it("is waited for only as long as it still travels", () => {
	const way = new Way();
	way.go({ x: 0, y: 0 }, 1_000);
	const set = way.go({ x: 500, y: 0 }, 2_000);
	assert.deepEqual(set, { ms: 185, tell: true });
	assert.deepEqual(way.go({ x: 501, y: 0 }, 2_125), { ms: 60, tell: false });
	assert.deepEqual(way.go({ x: 500, y: 0 }, 3_000), { ms: 0, tell: false });
	assert.ok(way.go({ x: 0, y: 0 }, 3_000).tell);
	assert.deepEqual(way.go({ x: 0, y: 0 }, 60_000), { ms: 160, tell: true });
});
