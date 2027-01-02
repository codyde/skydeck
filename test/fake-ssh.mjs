#!/usr/bin/env node
// An Omarchy desktop at the other end of `ssh`, for tests: no network, no window. What was run there goes to a file,
// what it says is in another (`SKYDECK_TEST_THERE`), so a test changes it as it goes.
import { appendFileSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const there = JSON.parse(readFileSync(process.env.SKYDECK_TEST_THERE, "utf8"));
const command = process.argv.at(-1);
if (there.state === "unreachable") process.exit(255);
if (command !== "bash -s") {
	const mac = {
		list_apps: {
			apps: [
				{ bundle_id: "com.apple.Notes", name: "Notes", pid: 7, running: true, active: true },
				{ bundle_id: "com.apple.finder", name: "Finder", pid: 8, running: true, active: false },
			],
		},
		list_windows: {
			windows: [{ window_id: 70, pid: 7, layer: 0, is_on_screen: true, title: "My note", z_index: 1 }],
		},
		get_window_state: {
			snapshot_id: "s1",
			window_title: "My note",
			window_bounds: { x: 0, y: 0, width: 100, height: 100 },
			screenshot_width: 1200,
			screenshot_height: 760,
			elements: [{ element_index: 1, element_token: "s1:1", role: "AXButton", label: "Groceries" }],
			tree_markdown: "- [1] AXButton (Groceries)",
		},
	};
	const linux = {
		list_apps: { apps: [{ bundle_id: "chromium", name: "Chromium", windows: [] }] },
		get_window_state: {
			snapshot_id: "s1",
			window_title: "Orders",
			window_bounds: { x: 100, y: 50, width: 1000, height: 800 },
			screenshot_width: 500,
			screenshot_height: 400,
			elements: [
				{ element_index: 0, element_token: "s1:0", role: "frame", label: "Orders" },
				{ element_index: 1, element_token: "s1:1", role: "panel", label: "" },
				{
					element_index: 2,
					element_token: "s1:2",
					role: "button",
					label: "Save",
					actions: ["press"],
					frame: { x: 200, y: 150, w: 100, h: 20 },
				},
				{
					element_index: 3,
					element_token: "s1:3",
					role: "entry",
					label: "Name",
					actions: ["activate"],
					frame: { x: 200, y: 250, w: 100, h: 20 },
				},
				{
					element_index: 4,
					element_token: "s1:4",
					role: "password text",
					label: "Secret",
					frame: { x: 200, y: 350, w: 100, h: 20 },
				},
			],
			tree_markdown:
				'- [0] frame "Orders" [actions=[doDefault]]\n  - [1] panel "" [actions=[doDefault]]\n    - [2] button "Save" [actions=[press]]\n    - [3] entry "Name" [actions=[activate]]\n    - [4] password text "Secret"\n    - static = "Nothing yet"',
		},
	};
	const answers = there.system === "mac" ? mac : linux;
	createInterface({ input: process.stdin }).on("line", (line) => {
		const { id, params } = JSON.parse(line);
		if (id === undefined) return;
		if (params?.name !== undefined && !(params.name in answers)) appendFileSync(there.log, `cua ${params.name}\n`);
		const content =
			params?.name === "get_window_state" ? [{ type: "image", mimeType: "image/jpeg", data: "AAAA" }] : [];
		const result = { structuredContent: answers[params?.name] ?? { effect: "unverifiable" }, content };
		process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
	});
} else {
	let script = "";
	for await (const piece of process.stdin) script += piece;
	if (script === "uname -n") process.stdout.write("runner\n");
	else if (script.includes("echo ready"))
		process.stdout.write(`${there.system === "mac" ? "mac\n" : ""}${there.state}\n`);
	else if (there.system === "mac") {
		if (there.state === "locked" && script.includes("CGSSessionScreenIsLocked")) process.exit(40);
		if (script.includes("'find'")) process.stdout.write('ASN:0x0-0x1d01d-"Notes":\n');
		else if (script.includes("'info'"))
			process.stdout.write('    pid = 7 !signalled type="Foreground" flavor=[ NULL ]\n');
		else if (!script.includes("caffeinate")) appendFileSync(there.log, `${script}\n`);
	} else {
		if (there.state === "locked" && script.includes("hyprctl locked")) process.exit(40);
		if (there.behind === true && script.includes("is ||")) process.exit(41);
		if (script.includes("clients -j"))
			process.stdout.write(
				JSON.stringify([
					{ address: "0x2a", class: "chromium", pid: 9, title: "Orders", focusHistoryID: 1 },
					{ address: "0x2b", class: "foot", pid: 10, title: "~", focusHistoryID: 0 },
				]),
			);
		else appendFileSync(there.log, `${script.split("\n").slice(-12).join("\n")}\n--\n`);
	}
}
