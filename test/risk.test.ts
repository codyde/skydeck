// What needs a person's yes: the cases that must ask, the everyday ones that must not, and the apps never operated.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Step } from "../contract.ts";
import { type Element, elementAt, neverAllowed, normalKey, reasonToAsk } from "../risk.ts";

const element = (index: number, role: string, ...names: string[]): Element => ({
	index,
	token: `s:${index}`,
	role,
	subrole: "",
	names,
	value: "",
	screen: undefined,
	box: { x: index * 100, y: 0, w: 90, h: 20 },
});
const ELEMENTS = [
	element(1, "AXButton", "Send"),
	element(2, "AXButton", "Bold"),
	element(3, "AXButton"),
	element(4, "AXTextArea"),
	element(5, "AXButton", "Icon", "Delete this message"),
];
const asks = (...steps: Step[]) => reasonToAsk("risky", steps, ELEMENTS, "com.example.app", false) !== "";

it("asks before what sends, removes, confirms or can't be read", () => {
	for (const step of [
		{ do: "click", on: 1 },
		{ do: "click", on: 3 },
		{ do: "click", on: 5 },
		{ do: "click", x: 110, y: 10 }, // Send, by its place
		{ do: "click", x: 5, y: 400 }, // nothing there
		{ do: "click", on: 99 },
		{ do: "type", on: 4, text: "hello\n" },
		{ do: "key", key: "Return" },
		{ do: "key", key: "cmd+enter" },
		{ do: "key", key: "cmd+q" },
		{ do: "key", key: "space" },
		{ do: "key", key: "e" },
		{ do: "menu", path: ["File", "Move to Trash"] },
	] satisfies Step[]) {
		assert.ok(asks(step), JSON.stringify(step));
	}
	assert.ok(asks({ do: "click", on: 2 }, { do: "click", on: 1 }), "one risky step among safe ones");
});

it("doesn't ask for everyday steps", () => {
	for (const step of [
		{ do: "click", on: 2 },
		{ do: "click", on: 4 },
		{ do: "type", on: 4, text: "please send it" },
		{ do: "key", key: "Cmd+A" },
		{ do: "key", key: "tab" },
		{ do: "scroll", direction: "down" },
		{ do: "menu", path: ["Format", "Bold"] },
		{ do: "wait" },
	] satisfies Step[]) {
		assert.ok(!asks(step), JSON.stringify(step));
	}
});

it("follows the person's choice, and the agent's own warning", () => {
	const safe: Step[] = [{ do: "click", on: 2 }];
	assert.notEqual(reasonToAsk("every", safe, ELEMENTS, "a", false), "");
	assert.notEqual(reasonToAsk("risky", safe, ELEMENTS, "a", true), "");
	assert.equal(reasonToAsk("never", [{ do: "click", on: 1 }], ELEMENTS, "a", true), "");
});

it("never operates Pi, the driver, password managers or System Settings", () => {
	for (const bundle of [
		"com.earendil.pi-roam",
		"com.trycua.driver",
		"skydeck.helper",
		"com.1password.1password",
		"com.apple.systempreferences",
		"com.apple.Passwords",
		"",
	]) {
		assert.ok(neverAllowed(bundle), bundle);
	}
	assert.ok(!neverAllowed("com.apple.TextEdit"));
	assert.ok(!neverAllowed("com.earendil.pi-roam", true), "once a person lets it steer Pi");
	assert.ok(neverAllowed("com.earendil.other", true) && neverAllowed("skydeck.helper", true));
});

it("reads keys in any spelling, and finds the smallest element at a point", () => {
	assert.equal(normalKey("Shift+Command+Enter"), "cmd+shift+return");
	const big: Element = { ...element(9, "AXGroup", "Big"), box: { x: 0, y: 0, w: 900, h: 900 } };
	assert.equal(elementAt([big, ...ELEMENTS], 210, 5)?.index, 2);
});
