// What else a person sees on their screen beside the window in front: whose window it is, what it is called, and where it
// stands. They say "the one on the right" and "outside of it"; without this an agent knows of no other window. Pure.
import type { Box } from "./screen.ts";

export type Placed = {
	readonly id: number;
	readonly app: string;
	/** `""`: not to be told, or it has none. */
	readonly title: string;
	readonly box: Box;
	/** Higher is nearer. */
	readonly z: number;
};

const GRID = 12;
/** How much of a window must show for a person to mean it. */
const SEEN = 0.2;
const SMALL = 160;
const MOST = 6;

const has = ({ x, y, w, h }: Box, px: number, py: number) => px >= x && px < x + w && py >= y && py < y + h;

/** How much of `window` no other covers, 0 to 1. */
export function showing(window: Placed, all: readonly Placed[]): number {
	const over = all.filter(({ z, id }) => z > window.z && id !== window.id);
	let seen = 0;
	for (let row = 0; row < GRID; row += 1)
		for (let column = 0; column < GRID; column += 1) {
			const px = window.box.x + ((column + 0.5) / GRID) * window.box.w;
			const py = window.box.y + ((row + 0.5) / GRID) * window.box.h;
			if (!over.some(({ box }) => has(box, px, py))) seen += 1;
		}
	return seen / (GRID * GRID);
}

/** Where `box` stands from `front`. */
function where(box: Box, front: Box): string {
	const [dx, dy] = [box.x + box.w / 2 - (front.x + front.w / 2), box.y + box.h / 2 - (front.y + front.h / 2)];
	const apart = (d: number, a: number, b: number) => Math.abs(d) > (a + b) / 4;
	const side = apart(dx, box.w, front.w) ? (dx > 0 ? "on the right" : "on the left") : "";
	const level = apart(dy, box.h, front.h) ? (dy > 0 ? "below" : "above") : "";
	return [side, level].filter((each) => each !== "").join(", ") || "behind it";
}

/** The other windows in sight, nearest first, as a line for the agent; `""`: none. */
export function inSight(all: readonly Placed[], front: number): string {
	const first = all.find(({ id }) => id === front);
	if (first === undefined) return "";
	const others = all
		.filter(({ id, box }) => id !== front && box.w >= SMALL && box.h >= SMALL)
		.filter((each) => showing(each, all) >= SEEN)
		.sort((a, b) => b.z - a.z)
		.slice(0, MOST)
		.map(
			({ app, title, box }) => `${app}${title === "" ? "" : ` “${title.slice(0, 80)}”`} (${where(box, first.box)})`,
		);
	return others.length === 0 ? "" : `Also in sight, other windows on their screen: ${others.join("; ")}`;
}
