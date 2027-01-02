// Where a window goes by the words for it, and on which screen.
import assert from "node:assert/strict";
import { it } from "node:test";
import { placeOf, screenOf } from "../place.ts";

const AREA = { x: 0, y: 30, w: 1800, h: 1000 };

it("knows the halves, quarters, thirds and the whole", () => {
	assert.deepEqual(placeOf("left", AREA), { x: 0, y: 30, w: 900, h: 1000 });
	assert.deepEqual(placeOf("right half", AREA), { x: 900, y: 30, w: 900, h: 1000 });
	assert.deepEqual(placeOf("top-right", AREA), { x: 900, y: 30, w: 900, h: 500 });
	assert.deepEqual(placeOf("bottom", AREA), { x: 0, y: 530, w: 1800, h: 500 });
	assert.deepEqual(placeOf("middle third", AREA), { x: 600, y: 30, w: 600, h: 1000 });
	assert.deepEqual(placeOf("fill the screen", AREA), AREA);
	assert.throws(() => placeOf("somewhere", AREA), /There is no place/);
	assert.throws(() => placeOf("left and right", AREA), /no one place/);
});

it("stays on the screen the window is on", () => {
	const other = { x: 1800, y: 0, w: 1000, h: 800 };
	assert.equal(screenOf({ x: 1700, y: 10, w: 800, h: 600 }, [AREA, other]), other);
	assert.equal(screenOf({ x: 0, y: 0, w: 10, h: 10 }, []), undefined);
});
