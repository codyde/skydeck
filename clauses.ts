// What a person has finished asking for while they still speak: "open railway.com and then go to the …" has one thing
// done with and another begun. The first is handed to the agent at once; the rest follows when they are through. Pure.
import { RISKY } from "./risk.ts";
import { mayOpen } from "./scout.ts";

const LEAD =
	"(?:(?:ok(?:ay)?|so|um+|uh+|hey|now|please|then|and|also|can you|could you|would you|i want you to|i need you to|let's|lets|go ahead and|just)[,\\s]+)*";
/** What only brings something up: done early it can do no harm, should they change their mind. */
const SHOWS = new RegExp(
	`^${LEAD}(?:go|open|pull up|bring up|show|look|check|scroll|switch(?=\\s+(?:back\\s+|over\\s+)?to\\b)|jump|head|navigate|visit|find|click|select|expand)\\b`,
	"i",
);
/** A new wish begins: a joint with a verb after it, and something after that. */
const JOINT =
	/(?:[,;.]\s*)?\b(?:and then|then|and)\s+(?:(?:please|also|just|i want you to|can you|could you)\s+)*(?=(?:go|open|pull|bring|show|look|check|scroll|switch|jump|head|navigate|visit|find|click|select|expand|make|turn|set|change|type|write|ask|tell|send|search|read|see|start|create|close|play|put|move|add|enable|disable|press|run|get|give|take|use|copy|paste|zoom|summarize|compare)\b\s+\S+)/gi;
/** It may yet be unsaid, or hangs on something else. */
const HELD = /\b(?:don.?t|do not|not|never|wait|actually|if|when|unless|until|before|after|instead|except|no)\b/i;

const count = (words: string) => words.split(/\s+/).filter((each) => each !== "").length;

/** A wish has more to it than its verb and a word that leads on: "go in" isn't one yet. */
const LEADS_ON =
	/\b(?:in|into|to|onto|at|the|a|an|my|your|our|this|that|these|those|of|for|with|from|through|over|some)$/i;

/** Each wish in `words`, without the joints between them. */
export const wishes = (words: string): string[] =>
	words
		.split(JOINT)
		.map((each) => each.trim())
		.filter((each) => each !== "");

const SMALL = new Set(
	"ok okay so um uh hey now please then and also can could would you i want need to let's lets go ahead just open up pull bring show switch launch visit navigate check look head jump over at me my the a app website site page for in into on it".split(
		" ",
	),
);

/** Whether all a wish asks for is to bring `name` up, and nothing in it or about it. */
export function onlyOpens(wish: string, name: string): boolean {
	const squeezed = (text: string) => text.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, "");
	const names = new Set([squeezed(name), ...name.split(/[\s.]+/).map(squeezed), squeezed(name.replace(/^www\./, ""))]);
	return wish
		.replaceAll(/\s+dot\s+/gi, ".")
		.split(/\s+/)
		.every((word) => SMALL.has(word.toLowerCase().replaceAll(/[^a-z']/g, "")) || names.has(squeezed(word)));
}

/** The part of `words` that is a whole wish by now, from their beginning; `""`: none yet. */
export function finished(words: string): string {
	let end = 0;
	let from = 0;
	for (const joint of words.matchAll(JOINT)) {
		const part = words.slice(from, joint.index).trim();
		if (
			count(part) < 2 ||
			LEADS_ON.test(part) ||
			!SHOWS.test(part) ||
			HELD.test(part) ||
			RISKY.test(part) ||
			!mayOpen(part)
		)
			break;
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
