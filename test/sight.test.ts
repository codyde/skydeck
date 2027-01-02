// The other windows a person can point at with words: those they see, where they stand, and none that is covered.
import assert from "node:assert/strict";
import { it } from "node:test";
import { inSight, type Placed } from "../sight.ts";

const at = (id: number, app: string, title: string, z: number, x: number, y: number, w: number, h: number): Placed => ({
	id,
	app,
	title,
	z,
	box: { x, y, w, h },
});

it("names the windows in sight and where they are, never a covered one", () => {
	const all = [
		at(1, "Pi Roam", "MacBook", 13, 0, 34, 1004, 1083),
		at(2, "Device Hub", "iPhone Duo", 12, 1005, 34, 723, 1083),
		at(3, "Editor", "Covered by both", 11, 304, 115, 1120, 760),
		at(4, "Slack", "Behind all", 1, 0, 34, 1728, 1083),
		at(5, "Menu", "", 14, 900, 0, 60, 30),
	];
	assert.equal(
		inSight(all, 1),
		"Also in sight, other windows on their screen: Device Hub “iPhone Duo” (on the right)\nOpen too, but covered or on another desktop: Editor; Slack",
	);
	assert.match(inSight(all, 2), /Pi Roam “MacBook” \(on the left\)$/m);
});

it("says what peeks out from behind, and nothing where there is nothing", () => {
	const all = [at(1, "Notes", "", 2, 300, 200, 400, 400), at(2, "Chrome", "", 1, 0, 0, 1000, 800)];
	assert.match(inSight(all, 1), /Chrome \(behind it\)/);
	assert.equal(inSight([all[0]!], 1), "");
	assert.equal(inSight(all, 9), "");
});

it("still knows the others once one is in full screen, on a desktop of its own", () => {
	const met = new Set<number>();
	const [pi, hub, browser] = [
		at(1, "Pi Roam", "MacBook", 13, 0, 34, 1004, 1083),
		at(2, "Device Hub", "iPhone Duo", 12, 1005, 34, 723, 1083),
		at(3, "Browser", "Dashboard", 11, 0, 33, 1728, 1084),
	];
	inSight([pi, hub, browser], 1, met);
	const away = [{ ...pi, z: -1 }, { ...hub, z: -1 }, browser];
	assert.equal(
		inSight(away, 3, met),
		"Open too, but covered or on another desktop: Pi Roam “MacBook”; Device Hub “iPhone Duo”",
	);
});
