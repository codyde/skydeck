// What a live session's agent is sent of the screens it saw before. Each look is a whole window and its picture; kept for
// a session, they made every thought slower: 0.7 s at the start of one, 4 s eight minutes later. What a window showed a
// while ago helps nobody, so older looks keep their first line, and what was done and said stays whole. Pure.
import type { Message } from "@earendil-works/pi-roam/v1/worker";
import { LIVE_MARK } from "./live-mark.ts";

/** The looks that stay whole: at least this many, and up to `STEP` more. */
const KEEP = 3;
/** Older ones go this many at a time: the service then still knows most of what it is sent from the time before. */
const STEP = 5;
const GONE = "(What the window showed then is left out. Look again if you need it.)";

type Part = { readonly type: string; readonly text?: string };
const partsOf = (message: Message): readonly Part[] =>
	typeof message.content === "string"
		? [{ type: "text", text: message.content }]
		: (message.content as readonly Part[]);

/** Where a window begins in a text: a look's first line, alone on its own. */
const VIEW = /^view s\w+ · .*$/m;

const isLook = (message: Message): boolean =>
	(message.role === "toolResult" || message.role === "user") &&
	partsOf(message).some((part) => part.type === "image" || (part.type === "text" && VIEW.test(part.text ?? "")));

/** A look's text without the window: the steps' report before it, which window it was, and what follows an `<ahead>`. */
function shortened(text: string): string {
	const view = VIEW.exec(text);
	if (view === null) return text;
	const end = view.index + view[0].length;
	const after = text.indexOf("</ahead>", end);
	return `${text.slice(0, end)}\n${GONE}${after === -1 ? "" : `\n${text.slice(after)}`}`;
}

/** The messages as they are sent: a live session's with its older looks left out, any other's as they are. */
export function withoutOldLooks(messages: readonly Message[]): readonly Message[] {
	if (!messages.some((each) => each.role === "user" && partsOf(each).some(({ text }) => text?.startsWith(LIVE_MARK))))
		return messages;
	const looks = messages.flatMap((each, index) => (isLook(each) ? [index] : []));
	const gone = Math.max(0, Math.floor((looks.length - KEEP) / STEP) * STEP);
	if (gone === 0) return messages;
	const old = new Set(looks.slice(0, gone));
	return messages.map((message, index) => {
		if (!old.has(index)) return message;
		const content = partsOf(message).flatMap((part) =>
			part.type === "image" ? [] : part.type === "text" ? [{ ...part, text: shortened(part.text ?? "") }] : [part],
		);
		return { ...message, content } as Message;
	});
}
