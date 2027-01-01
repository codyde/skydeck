// When the agent's pointer lands: a desk sends each click as it gets there, and sets it off to the next one meanwhile.
// The Mac helper draws it (`helper/Pointer.swift`); only what it must be told is here.
import type { Box } from "./screen.ts";

export type Point = { readonly x: number; readonly y: number };

/** How long before it lands the click is sent: the driver takes about that long to do it. */
export const LEAD_MS = 15;
/** After this long without work it is gone from the screen, and comes anew from close by. */
const GONE_MS = 20_000;

export const middle = (box: Box): Point => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

/** How long the way takes: longer ways longer, but never long. */
export function travelMs(from: Point | undefined, to: Point): number {
	if (from === undefined) return 160;
	const way = Math.hypot(to.x - from.x, to.y - from.y);
	return way < 3 ? 0 : Math.round(Math.min(320, 85 + way * 0.2));
}

/** Where a desk's pointer is going, and when it gets there. */
export class Way {
	#to: Point | undefined;
	#lands = 0;

	/** Sends it to `to`; how long until it is there, and whether it has to be told (it isn't on its way there already). */
	go(to: Point, now = Date.now()): { readonly ms: number; readonly tell: boolean } {
		const from = now - this.#lands < GONE_MS ? this.#to : undefined;
		if (from !== undefined && Math.hypot(from.x - to.x, from.y - to.y) < 3)
			return { ms: Math.max(0, this.#lands - now), tell: false };
		const ms = travelMs(from, to);
		this.#to = to;
		this.#lands = now + ms;
		return { ms, tell: true };
	}

	/** The run it is drawn for. */
	turn = -1;

	/** It is off the screen: it comes anew in this run. */
	anew(turn: number): void {
		this.turn = turn;
		this.#to = undefined;
	}
}
