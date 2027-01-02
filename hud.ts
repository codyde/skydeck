// What the Mac shows of an agent's work, as the desks tell it; `pilot.ts` hands it to the helper while one is connected.
// Also the desks at work, so a Stop from the Mac reaches them all.

export type Mood = "listening" | "thinking" | "acting" | "waiting" | "done" | "stopped" | "problem";
export type HudMessage =
	/** The agent is done with what it was told: the Deck goes, or says it still listens. */
	| { readonly type: "idle" }
	/** Beside what the person says, while they speak: what was opened already. */
	| { readonly type: "aside"; readonly text: string }
	/** The window worked in, by its number: the Mac draws a line round it. */
	| { readonly type: "window"; readonly id: number }
	/** The agent's pointer sets out for x,y and is there in `for` seconds; `next`: it goes on there. */
	| {
			readonly type: "glide";
			readonly x: number;
			readonly y: number;
			readonly next?: { readonly x: number; readonly y: number };
			readonly for: number;
	  }
	/** The agent begins to type, or is done: macOS can't tell its keys from the person's. */
	| { readonly type: "keys"; readonly on: boolean }
	/** What it found out, whole, to read on the screen; `top`: what they asked. */
	| { readonly type: "answer"; readonly text: string; readonly top: string }
	| { readonly type: "answer-gone" }
	/** The pointer clicks where it is. */
	| { readonly type: "press" }
	| { readonly type: "status"; readonly mood: Mood; readonly text: string; readonly for?: number }
	| {
			readonly type: "ring";
			readonly x: number;
			readonly y: number;
			readonly w: number;
			readonly h: number;
			readonly label?: string;
			readonly for?: number;
	  };

/** What the run under way did to the screen: `turn` counts runs, so each brings its windows forward anew. */
const screen = { turn: 0, usedAt: 0, pointed: false };

let sink: ((message: HudMessage) => void) | undefined;
/** Whether the helper on the line draws the pointer: one from before 0.25 does not. */
let draws = false;
/** Whether it shows whole answers: one from 0.32 on. */
let cards = false;
/** Whether the person uses the Mac themselves now: the agent waits. */
let held = false;
const stops = new Set<() => void>();

export const hud = {
	get turn(): number {
		return screen.turn;
	},
	/** A window was brought forward or worked in; `pointed`: the agent showed the person something in it. */
	used(pointed = false): void {
		screen.usedAt = Date.now();
		screen.pointed ||= pointed;
	},
	/** The run ended: what it did, and a new turn. */
	ended(): { readonly usedAt: number; readonly pointed: boolean } {
		const { usedAt, pointed } = screen;
		screen.turn += 1;
		screen.usedAt = 0;
		screen.pointed = false;
		return { usedAt, pointed };
	},
	/** Whether a helper shows what is told. */
	get on(): boolean {
		return sink !== undefined;
	},
	/** Whether the Mac draws the agent's pointer itself, so the driver needn't. */
	get glides(): boolean {
		return sink !== undefined && draws;
	},
	get cards(): boolean {
		return sink !== undefined && cards;
	},
	get held(): boolean {
		return sink !== undefined && held;
	},
	/** They took the Mac, or let go of it. */
	hand(on: boolean): void {
		held = on;
	},
	/** The helper said which version it is. */
	hello(version: string): void {
		const [major = 0, minor = 0] = version.split(".").map(Number);
		draws = major > 0 || minor >= 25;
		cards = major > 0 || minor >= 32;
	},
	tell(message: HudMessage): void {
		sink?.(message);
	},
	/** The helper's line, or undefined once it is gone. */
	connect(next: typeof sink): void {
		sink = next;
		draws = false;
		cards = false;
		held = false;
	},
	/** `stop` runs at a Stop from the Mac, until the answer is called. */
	onStop(stop: () => void): () => void {
		stops.add(stop);
		return () => stops.delete(stop);
	},
	stopAll(): void {
		for (const stop of stops) stop();
	},
};
