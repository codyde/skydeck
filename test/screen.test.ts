// A window's text and elements as the agent gets them, on what the driver really answers (0.88.0, shortened).
import assert from "node:assert/strict";
import { it } from "node:test";
import { isSlow, lightLook, unread } from "../pace.ts";
import { changesOf, elementsAfter, finding, isDiff, lean, moved, readable, readableChanges } from "../screen.ts";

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

it("gives each element the number it has now, when one before it went", () => {
	// As Calculator does it: the last result goes at the first digit, and every button moves up by one.
	const first = {
		snapshot_id: "s1",
		elements: ["Last Expression", "Delete", "All Clear", "Multiply", "4", "6"].map((label, index) => ({
			...row(index + 1, "AXButton", label),
			...(label === "6" ? { parent_index: 5 } : {}),
		})),
		tree_markdown: "",
	};
	const then = {
		snapshot_id: "s2",
		since_status: "diff",
		elements: [{ ...row(2, "AXButton", "Clear"), element_token: "s2:2" }],
		tree_diff:
			"since s1: 1 added\n+ [2] AXButton (Clear)\n- [1] AXButton (Last Expression)\n- [3] AXButton (All Clear)\nreindexed: [2] -> [1]\nreindexed: [4-6] -> [3-5]",
	};
	const after = elementsAfter(elementsAfter(undefined, first), then);
	assert.deepEqual(
		[...after].sort(([a], [b]) => a - b).map(([at, { index, names, token }]) => [at, index, names[0], token]),
		[
			[1, 1, "Delete", "s2:1"],
			[2, 2, "Clear", "s2:2"],
			[3, 3, "Multiply", "s2:3"],
			[4, 4, "4", "s2:4"],
			[5, 5, "6", "s2:5"],
		],
	);
	assert.equal(after.get(5)?.parent, 4);
	assert.equal(moved(then), true);
	assert.equal(moved(SECOND), false);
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

it("gives a window with less to read, and all that says something", () => {
	const tab = "A very long name of a page that goes on and on about what it holds and more";
	const words = lean(
		`- [1] Window "Mail"\n    - [2] Row\n      - [3] StaticText = "Invoice"\n    - Splitter\n    - [4] RadioButton "${tab}"\n    - [5] Cell (Unread)\nMenus: File, Edit`,
	);
	assert.deepEqual(words.split("\n"), [
		'[1] Window "Mail"',
		'   [3] StaticText = "Invoice"',
		`  [4] RadioButton "${tab.slice(0, 69)}…"`,
		"  [5] Cell (Unread)",
		"Menus: File, Edit",
	]);
});

it("spares a slow reader the picture unless it asks or the words tell too little", () => {
	const many = Array.from({ length: 12 }, (_, at) => ` [${at}] Button "Item ${at}"`).join("\n");
	assert.equal(lightLook(many, false).picture, false);
	assert.match(lightLook(many, false).text, /`picture` true/);
	assert.deepEqual(lightLook(many, true), { text: many, picture: true });
	assert.equal(lightLook(" [1] Group (Canvas)", false).picture, true);
	assert.ok(lightLook(`${many}\n${"x".repeat(9_000)}`, false).text.length < 6_300);
	// As measured: a model on a Mac Studio, and two in the cloud, one with a slow line.
	assert.ok(isSlow(330, 1_500) && !isSlow(450, 640) && !isSlow(1_900, 2_600));
	assert.notEqual(unread(1), unread(2));
});
