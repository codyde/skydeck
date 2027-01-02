// The pointer on a real screen: `SKYDECK_HELPER=<Skydeck.app> node … check/pointer.ts` clicks through Calculator with
// that helper drawing, and says how long the steps take with its pointer and with the driver's. Uses no model.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Desk } from "../desk.ts";
import { cuaDriver } from "../driver.ts";
import { hud } from "../hud.ts";

const folder = mkdtempSync(join(tmpdir(), "skydeck-pointer-"));
const path = join(folder, "line");
const began = Date.now();
const driver = cuaDriver();
const settings = { paused: false, ask: "risky" as const, apps: [], full: true };
const desk = new Desk({
	driver,
	session: `skydeck-pointer-${process.pid}`,
	settings: () => settings,
	show: () => undefined,
	log: () => undefined,
	trace: (kind, ms, failed) => console.log(`  ${kind} ${ms} ms${failed === undefined ? "" : ` FAILED ${failed}`}`),
});
const line = new Promise<Socket>((resolve) => {
	createServer((socket) => {
		socket.on("error", () => undefined);
		resolve(socket);
	}).listen(path);
});
// Started by macOS: from a terminal it may not ask for the microphone, and ends.
execFileSync("/usr/bin/open", ["-n", "-g", "-a", process.env.SKYDECK_HELPER ?? "", "--args", "--socket", path]);
const socket = await line;
// What the helper takes for a hand on the Mac: the agent's own work never is.
socket.on("data", (data) => {
	for (const each of String(data).split("\n")) if (each.includes('"hand"')) console.log(`  HAND ${each}`);
});
await new Promise((resolve) => setTimeout(resolve, 1_500));
hud.connect((message) => {
	if (message.type === "glide" || message.type === "press")
		console.log(`  +${Date.now() - began} ${JSON.stringify(message)}`);
	socket.write(`${JSON.stringify(message)}\n`);
});
try {
	const steps = ["7", "Multiply", "6", "Equals"].map((find) => ({ do: "click" as const, find }));
	await desk.see({ app: "Calculator" });
	for (const version of ["0.24.0", "0.25.0", "0.24.0", "0.25.0"]) {
		// From a clear display: after a result, Calculator refuses the press of Equals.
		const clear = { do: "key" as const, key: "escape" };
		await desk.run({ app: "Calculator", steps: [clear, clear] });
		hud.hello(version);
		hud.ended();
		const at = Date.now();
		const { report } = await desk.run({ app: "Calculator", steps });
		console.log(`${version === "0.25.0" ? "its own pointer" : "the driver's"}: ${Date.now() - at} ms\n${report}`);
	}
	hud.hello("0.32.0");
	hud.tell({ type: "status", mood: "acting", text: "Typing" });
	const typed = await desk.run({
		app: "TextEdit",
		steps: [
			{ do: "type", text: "The agent types this in front of you. ", front: true },
			{ do: "key", key: "return", front: true },
			{ do: "type", text: "And this too." },
			{ do: "scroll", direction: "down", front: true },
			{ do: "click", x: 200, y: 200, front: true },
			{ do: "wait", ms: 600 },
		],
	});
	console.log(typed.report);
	const answer =
		"**This is an answer card.**\n\n- It stays until you close it\n- You can move it and copy it\n\nSee [Skydeck](https://github.com/codyde/skydeck).";
	hud.tell({ type: "answer", text: answer, top: "What is this?" });
	hud.tell({ type: "status", mood: "done", text: "Here it is", for: 3 });
	await new Promise((resolve) => setTimeout(resolve, 1_500));
	execFileSync("/usr/sbin/screencapture", ["-x", process.env.SKYDECK_SHOT ?? "/dev/null"]);
} finally {
	socket.write(`${JSON.stringify({ type: "quit" })}\n`);
	await new Promise((resolve) => setTimeout(resolve, 300));
	driver.close();
	rmSync(folder, { recursive: true, force: true });
	process.exit(0);
}
