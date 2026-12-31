// A recap as a list shows it: its first line, in plain words. Pure.

/** What stands before a live session's summary in what a chat was about lately. */
export const LAST_SESSION = "The last live session: ";

export function firstLine(summary: string): string {
	const line = summary
		.split("\n")
		.map((each) => each.replace(/^\s*[-*•]\s+/, "").trim())
		.find((each) => each !== "");
	const plain = (line ?? "").replaceAll(/\*\*|`/g, "");
	return plain.length > 180 ? `${plain.slice(0, 179).trimEnd()}…` : plain;
}

/** The last live session's first line in what a chat was about lately (`aside.ts`'s `recently`); `""`: none. */
export function lastRecap(about: string): string {
	const [, summary] = about.split(LAST_SESSION);
	return summary === undefined ? "" : firstLine(summary);
}

/** The day something was, as a list groups it. */
export function dayOf(at: number, now: number): "today" | "yesterday" | "earlier" {
	const start = new Date(now);
	start.setHours(0, 0, 0, 0);
	if (at >= start.getTime()) return "today";
	start.setDate(start.getDate() - 1);
	return at >= start.getTime() ? "yesterday" : "earlier";
}
