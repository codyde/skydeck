// What a person has finished asking for while they still speak: "open railway.com and then go to the …" has one thing
// done with and another begun. The first is handed to the agent at once; the rest follows when they are through. Pure.
import { RISKY } from "./risk.ts";
import { mayOpen } from "./scout.ts";

const LEAD =
	"(?:(?:ok(?:ay)?|so|um+|uh+|hey|now|please|then|and|also|can you|could you|would you|i want you to|i need you to|let's|lets|go ahead and|just)[,\\s]+)*";
/** What only brings something up: done early it can do no harm, should they change their mind. */
const SHOWS = new RegExp(
	`^${LEAD}(?:go|open|pull up|bring up|show|look|check|scroll|switch|jump|head|navigate|visit|find|click|select|expand)\\b`,
	"i",
);
/** A new wish begins: a joint with a verb after it, and something after that. */
const JOINT =
	/(?:[,;.]\s*)?\b(?:and then|then|and)\s+(?:(?:please|also|just|i want you to|can you|could you)\s+)*(?=(?:go|open|pull|bring|show|look|check|scroll|switch|jump|head|navigate|visit|find|click|select|expand|make|turn|set|change|type|write|ask|tell|send|search|read|see|start|create|close|play|put|move|add|enable|disable|press|run|get|give|take|use|copy|paste|zoom|summarize|compare)\b\s+\S+)/gi;
/** It may yet be unsaid, or hangs on something else. */
const HELD = /\b(?:don.?t|do not|not|never|wait|actually|if|when|unless|until|before|after|instead|except|no)\b/i;

const count = (words: string) => words.split(/\s+/).filter((each) => each !== "").length;

/** The part of `words` that is a whole wish by now, from their beginning; `""`: none yet. */
export function finished(words: string): string {
	let end = 0;
	let from = 0;
	for (const joint of words.matchAll(JOINT)) {
		const part = words.slice(from, joint.index).trim();
		if (count(part) < 2 || !SHOWS.test(part) || HELD.test(part) || RISKY.test(part) || !mayOpen(part)) break;
		end = joint.index;
		from = joint.index + joint[0].length;
	}
	// Taken back at once: "open Notes and then no, wait".
	return end === 0 || HELD.test(words.slice(end).slice(0, 40)) ? "" : words.slice(0, end).trim();
}

const plain = (word: string) => word.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, "");

/** What follows `part` in `whole`; undefined: the recognizer has since heard its beginning as something else. */
export function restOf(whole: string, part: string): string | undefined {
	if (part === "") return whole;
	const [all, had] = [whole, part].map((each) => each.split(/\s+/).filter((word) => word !== "")) as [
		string[],
		string[],
	];
	if (all.length < had.length) return undefined;
	const same = had.filter((word, index) => plain(word) === plain(all[index] ?? "")).length;
	if (same / had.length < 0.75) return undefined;
	return all
		.slice(had.length)
		.join(" ")
		.replace(/^(?:[,;.]?\s*(?:and then|then|and)\b[,\s]*)/i, "")
		.trim();
}
