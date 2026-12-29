// What happened when, to find out what went wrong: never what was said, seen, typed or opened. Server code only.
import { appendFileSync, existsSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { FOLDER } from "./helper-app.ts";

export function log(what: string): void {
	try {
		const file = join(FOLDER, "events.log");
		if (existsSync(file) && statSync(file).size > 200_000) rmSync(file);
		appendFileSync(file, `${new Date().toISOString()} ${what}\n`, { mode: 0o600 });
	} catch {
		// only a help
	}
}

/** What went wrong as one of the driver's codes or a plain word: its message may name what was on the screen. */
export function codeOf(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	const code = /\b[a-z]+(?:_[a-z]+)+\b/.exec(message)?.[0];
	if (code !== undefined) return code;
	if (/no window open/.test(message)) return "no window";
	if (/call is in progress/i.test(message)) return "driver busy";
	if (/in time/.test(message)) return "timeout";
	return "refused or failed";
}
