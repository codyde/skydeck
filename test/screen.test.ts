// A window's text and elements as the agent gets them, on what the driver really answers (0.88.0, shortened).
import assert from "node:assert/strict";
import { it } from "node:test";
import { changesOf, elementsAfter, finding, isDiff, readable, readableChanges } from "../screen.ts";

const row = (index: number, role: string, label: string, y = 10) => ({
	element_index: index,
	element_token: `s00000001:${index}`,
	role,
	label,
	frame: { x: 0, y, w: 50, h: 20 },
});
const WINDOW = { x: 0, y: 0, w: 200, h: 200 };
const FIRST = {
	snapshot_id: "s00000001",
	elements: [
		row(0, "AXWindow", "Calculator"),
		row(2, "AXButton", "7"),
		row(3, "AXButton", "All Clear"),
		row(4, "AXButton", "Far away", 900),
		row(5, "AXMenuBarItem", "File"),
	],
	tree_markdown: "",
};
const TREE = `- [0] AXWindow "Calculator" [id=main actions=[raise]]
  - AXStaticText = "0"
  - [2] AXButton (7) [id=Seven actions=[press]]
  - [3] AXButton (All Clear) [id=AllClear actions=[press] custom_actions=["Copy"]]
  - [4] AXButton (Far away) [actions=[press]]
    - AXStaticText "inside it"
- [6] AXMenuBar [actions=[cancel]] (menus collapsed)
  - [5] AXMenuBarItem "File" [actions=[cancel,press,pick]]`;
const SECOND = {
	snapshot_id: "s00000002",
	since_status: "ok",
	elements: [{ ...row(3, "AXButton", "Clear"), element_token: "s00000002:3" }],
	tree_diff:
		'since s00000001: 1 added, 1 changed, 1 removed. Use element_tokens s00000002:N\n+ [3] AXButton (Clear) [id=Clear actions=[press]]\n~ AXStaticText = "7"\n- [3] AXButton (All Clear) [id=AllClear actions=[press]]',
};

it("shows what is in sight, without action lists, and the menus as one line", () => {
	const text = readable(TREE, elementsAfter(undefined, FIRST), WINDOW);
	assert.equal(
		text,
		`- [0] Window "Calculator"
  - StaticText = "0"
  - [2] Button (7)
  - [3] Button (All Clear)
Menus: File`,
	);
});

it("keeps unchanged elements across a read of changes, named by the new snapshot", () => {
	assert.equal(isDiff(SECOND), true);
	const after = elementsAfter(elementsAfter(undefined, FIRST), SECOND);
	assert.equal(after.get(2)?.token, "s00000002:2");
	assert.equal(after.get(3)?.names[0], "Clear", "a number used again is the new element");
	assert.equal(
		readableChanges(changesOf(SECOND), after, WINDOW),
		'+ [3] Button (Clear)\n~ StaticText = "7"\n- [3] Button (All Clear)',
	);
	assert.equal(isDiff({ ...FIRST, tree_markdown: "x" }), false);
});

it("finds by words: exact first, never out of sight, and never guesses between two", () => {
	const elements = elementsAfter(undefined, {
		...FIRST,
		elements: [...FIRST.elements, row(7, "AXButton", "Clear history"), row(8, "AXLink", "Clear cache")],
	});
	const found = finding("all clear", elements, WINDOW);
	assert.equal(typeof found === "string" ? found : found.index, 3);
	assert.match(String(finding("far away", elements, WINDOW)), /nothing here says/);
	assert.match(String(finding("clear", elements, WINDOW)), /several things say/);
});
