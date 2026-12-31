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
	tell(message: HudMessage): void {
		sink?.(message);
	},
	/** The helper's line, or undefined once it is gone. */
	connect(next: typeof sink): void {
		sink = next;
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
