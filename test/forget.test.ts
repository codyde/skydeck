// What an agent is sent of old screens: less and less of them, all of what was said and done, in a live session only.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Message } from "@earendil-works/pi-roam/v1/worker";
import { withoutOldLooks } from "../forget.ts";
import { LIVE_MARK } from "../live-mark.ts";

const user = (text: string) => ({ role: "user", content: [{ type: "text", text }], timestamp: 0 }) as Message;
const look = (n: number) =>
	({
		role: "toolResult",
		toolCallId: `c${n}`,
		toolName: "computer_act",
		content: [
			{
				type: "text",
				text: `1. click “Save ${n}”: sent\n\nview s${n} · Notes · Note ${n}\n[0] Window\n [1] Button "Save"`,
			},
			{ type: "image", data: "x", mimeType: "image/jpeg" },
		],
		timestamp: 0,
	}) as unknown as Message;
const said = (messages: readonly Message[]) => JSON.stringify(messages);
const pictures = (messages: readonly Message[]) => (said(messages).match(/"image"/g) ?? []).length;

it("leaves out old screens, in steps, and keeps what was done", () => {
	const session = (count: number) => [
		user(`${LIVE_MARK} the user directs you`),
		...Array.from({ length: count }, (_, index) => look(index)),
	];
	assert.equal(pictures(withoutOldLooks(session(7))), 7);
	assert.equal(pictures(withoutOldLooks(session(8))), 3);
	assert.equal(pictures(withoutOldLooks(session(12))), 7);
	assert.equal(pictures(withoutOldLooks(session(13))), 3);
	const sent = withoutOldLooks(session(40));
	assert.equal(sent.length, 41, "every result is still there for its call");
	assert.match(said(sent), /click “Save 0”: sent.{0,8}view s0 · Notes · Note 0/);
	assert.ok(!said(sent.slice(0, 10)).includes("Button"));
	// The same beginning twice in a row: what the service remembers stays good.
	assert.equal(said(withoutOldLooks(session(9)).slice(0, 8)), said(withoutOldLooks(session(12)).slice(0, 8)));
});

it("shortens what was opened ahead, never the words said, and leaves other chats alone", () => {
	const spoken = user(
		'<spoken live="true">go on</spoken>\n<ahead>\nThey spoke with this window in front:\nview s1 · Notes · A\n[0] Window\n</ahead>',
	);
	const rest = Array.from({ length: 12 }, (_, index) => look(index));
	const [, first] = withoutOldLooks([user(LIVE_MARK), spoken, ...rest]);
	assert.match(said([first!]), /go on<\/spoken>.*view s1.*left out.*<\/ahead>/);
	const chat = [user("hello"), spoken, ...rest];
	assert.equal(withoutOldLooks(chat), chat);
});
