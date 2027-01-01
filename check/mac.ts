// What the tests' stand-ins can't tell: whether the driver and this Mac do what Skydeck asks of them, and how fast.
// `npm run check:mac`: it opens Calculator and a scratch file in TextEdit in front of you, reads a browser that is
// open, and closes what it opened. Uses no model. Times are in seconds.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Desk } from "../desk.ts";
import { cuaDriver, driverBinary } from "../driver.ts";
import { isBrowser } from "../scout.ts";

const driver = cuaDriver();
const settings = { paused: false, ask: "risky" as const, apps: [], full: true };
const desk = new Desk({
	driver,
	session: `skydeck-check-${process.pid}`,
	settings: () => settings,
	show: () => undefined,
	log: () => undefined,
});
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let failed = 0;
/** Runs `work` `times` times: it failed when one did; its time is the middle one. */
async function check(what: string, work: () => Promise<string | undefined>, times = 1): Promise<void> {
	const took: number[] = [];
	let wrong: string | undefined;
	for (let turn = 0; turn < times && wrong === undefined; turn += 1) {
		const began = performance.now();
		try {
			wrong = await work();
		} catch (error) {
			wrong = error instanceof Error ? error.message : String(error);
		}
		took.push((performance.now() - began) / 1000);
	}
	took.sort((a, b) => a - b);
	if (wrong !== undefined) failed += 1;
	console.log(
		`${wrong === undefined ? "✓" : "✖"} ${(took[Math.floor(took.length / 2)] ?? 0).toFixed(2)}  ${what}${wrong === undefined ? "" : `: ${wrong.slice(0, 200)}`}`,
	);
}
const running = async (bundle: string) => (await driver.running(bundle)).some(({ seen }) => seen);
const quit = (app: string) => execFileSync("/usr/bin/osascript", ["-e", `tell application "${app}" to quit`]);

console.log(
	execFileSync(driverBinary() ?? "", ["--version"])
		.toString()
		.trim(),
);
const hadCalculator = await running("com.apple.calculator");
const hadTextEdit = await running("com.apple.TextEdit");
const folder = mkdtempSync(join(tmpdir(), "skydeck-check-"));
const file = join(folder, "scratch.txt");
writeFileSync(file, "First line\n");
try {
	await check("lists the apps", async () => ((await desk.apps()).length > 5 ? undefined : "hardly any"), 3);
	await check("opens Calculator and reads it", async () => {
		const { text } = await desk.see({ app: "Calculator" });
		return /AXButton|7/.test(text) ? undefined : "no buttons in it";
	});
	const keys = async (...names: string[]) =>
		desk.run({ app: "Calculator", steps: names.map((find) => ({ do: "click" as const, find })) });
	await check("clicks by name, six in one go, and sees the answer", async () => {
		await desk.run({ app: "Calculator", steps: [{ do: "key", key: "escape" }] });
		const { report, look } = await keys("6", "Multiply", "7", "Equals");
		if (/FAILED/.test(report)) return report;
		const seen = `${look?.text ?? ""}\n${(await desk.see({ app: "Calculator" })).text}`;
		return /\b42\b/.test(seen) ? undefined : "no 42 on it";
	});
	await check("clicks the right ones after a result, when they all moved", async () => {
		// The result goes at the first digit, and every button's number with it.
		const { report, look } = await keys("7", "Multiply", "6", "Equals", "8", "Multiply", "9", "Equals");
		if (/FAILED/.test(report)) return report;
		const seen = `${look?.text ?? ""}\n${(await desk.see({ app: "Calculator" })).text}`;
		return /\b72\b/.test(seen) ? undefined : "no 72 on it";
	});
	await check("one click, to its answer", async () => ((await keys("7")).look === null ? "no look" : undefined), 5);
	execFileSync("/usr/bin/open", ["-a", "TextEdit", file]);
	await pause(1_500);
	await check("types into a document", async () => {
		const seen = await desk.see({ app: "TextEdit" });
		if (!/scratch/.test(seen.title)) return "another document is in front";
		const { report } = await desk.run({
			app: "TextEdit",
			steps: [
				{ do: "key", key: "cmd+down" },
				{ do: "type", text: "Typed by the check: äß “quotes” 42" },
				{ do: "key", key: "cmd+s" },
			],
		});
		if (/FAILED/.test(report)) return report;
		await pause(700);
		return readFileSync(file, "utf8") === "First line\nTyped by the check: äß “quotes” 42"
			? undefined
			: `the file has ${JSON.stringify(readFileSync(file, "utf8")).slice(0, 120)}`;
	});
	const browser = ["com.google.Chrome", "com.apple.Safari"].find(isBrowser) ?? "";
	if (await running(browser)) {
		await check("finds the browser the person uses", async () => {
			const { app, browser: is } = await desk.glance("Google Chrome");
			return is && app === "Google Chrome" ? undefined : "not a browser";
		});
		await check(
			"reads it, with a picture",
			async () => {
				const { image, text } = await desk.see({ app: "Google Chrome" });
				return image !== null && text.length > 100 ? undefined : "nothing in it";
			},
			5,
		);
		const [own] = (await driver.running(browser)).filter(({ seen }) => seen);
		const { structured } = await driver.call("list_apps", {});
		// A fault of the driver's Skydeck works around: worth knowing when it is gone.
		if (!(structured.apps as { pid: number }[]).some(({ pid }) => pid === own?.pid))
			console.log("– the driver's own list still leaves this browser out");
	}
} finally {
	if (!hadCalculator) quit("Calculator");
	if (!hadTextEdit) quit("TextEdit");
	rmSync(folder, { recursive: true, force: true });
	driver.close();
}
process.exit(failed > 0 ? 1 : 0);
