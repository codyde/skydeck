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

/** Why a step was refused, without the names in it. */
const REASONS: readonly (readonly [RegExp, string])[] = [
	[/no longer the current/, "old view"],
	[/no element \[|something else since/, "no such number"],
	[/nothing here says/i, "words not found"],
	[/several things say/i, "words found twice"],
	[/needs `|needs a|There is no step/, "step incomplete"],
	[/Steer Pi|only a person|Only a person/, "a person's to do"],
	[/password/i, "password"],
	[/must approve/, "needs a yes"],
	[/isn't allowed|never operated|shows Pi/, "app off limits"],
	[/No app called/, "no such app"],
	[/can't be read/, "window unreadable"],
	[/has no window/, "no window"],
	[/stopped this computer/, "stopped by a person"],
	[/screen is locked/, "locked"],
	[/can't be reached/, "unreachable"],
	[/shows a password manager/, "password manager"],
];

/** What went wrong as one of the driver's codes or a plain word: its message may name what was on the screen. */
export function codeOf(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	const code = /\b[a-z]+(?:_[a-z]+)+\b/.exec(message)?.[0];
	if (code !== undefined) return code;
	if (/no window open/.test(message)) return "no window";
	if (/call is in progress/i.test(message)) return "driver busy";
	if (/in time/.test(message)) return "timeout";
	for (const [words, says] of REASONS) if (words.test(message)) return says;
	return "refused or failed";
}
