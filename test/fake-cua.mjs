#!/usr/bin/env node
// Cua Driver's MCP server as `driver.ts` starts it, with one app, Notes: for tests on a whole Pi, which never touch the Mac.
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

// Its two switches, as a test sets them in a file; on without one.
if (process.argv[2] === "permissions") {
	let said = '{"accessibility":true,"screen_recording":true}';
	try {
		said = readFileSync(process.env.SKYDECK_TEST_SWITCHES ?? "", "utf8");
	} catch {
		// on
	}
	process.stdout.write(said);
	process.exit(0);
}

const ANSWERS = {
	list_apps: { apps: [{ bundle_id: "com.apple.Notes", name: "Notes", pid: 7, running: true, active: false }] },
	list_windows: { windows: [{ window_id: 70, layer: 0, is_on_screen: true, title: "My note", z_index: 1 }] },
	get_window_state: {
		snapshot_id: "s00000001",
		window_title: "My note",
		window_bounds: { x: 0, y: 0, width: 100, height: 100 },
		screenshot_width: 1200,
		screenshot_height: 760,
		elements: [{ element_index: 1, element_token: "s00000001:1", role: "AXButton", label: "Groceries" }],
		tree_markdown: "- [1] AXButton (Groceries)",
	},
};
createInterface({ input: process.stdin }).on("line", (line) => {
	const { id, params } = JSON.parse(line);
	if (id === undefined) return;
	const picture = params?.name === "get_window_state" ? process.env.SKYDECK_TEST_PICTURE : undefined;
	const content =
		picture === undefined
			? []
			: [{ type: "image", mimeType: "image/jpeg", data: readFileSync(picture).toString("base64") }];
	const result = { structuredContent: ANSWERS[params?.name] ?? {}, content };
	process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
});
