// Works on another Mac over SSH: `npm run check:mac-there host`. For a person's own Mac, unlocked; it uses Calculator
// and a scratch file in TextEdit there, and quits them when they weren't open.
import { Desk } from "../desk.ts";
import { macDriver } from "../mac-there.ts";
import { lookAt } from "../remote.ts";
import { runOn } from "../ssh.ts";

const host = process.argv[2] ?? "";
const { state, system } = await lookAt(host);
console.log(`${host}: ${system} ${state}`);
if (state !== "ready" || system !== "mac") process.exit(1);

let failed = 0;
const check = async (what: string, work: () => Promise<boolean>) => {
	const began = Date.now();
	const ok = await work().catch((error: Error) => {
		console.log(`  ${error.message}`);
		return false;
	});
	if (!ok) failed += 1;
	console.log(`${ok ? "✓" : "✖"} ${what} (${((Date.now() - began) / 1000).toFixed(2)} s)`);
};
const driver = macDriver(host);
const app = "com.apple.calculator";
const desk = new Desk({
	driver,
	session: "skydeck-check",
	elsewhere: () => true,
	settings: () => ({
		paused: false,
		ask: "never",
		apps: [
			{ bundle: app, name: "Calculator" },
			{ bundle: "com.apple.TextEdit", name: "TextEdit" },
		],
		full: false,
	}),
	show: () => undefined,
	log: () => undefined,
});
const had = (await driver.running(app)).length > 0;
const hadTextEdit = (await driver.running("com.apple.TextEdit")).length > 0;
try {
	await check("opens Calculator and reads it, with a picture", async () => {
		const { image, text } = await desk.see({ app: "Calculator" });
		return image !== null && /Button/.test(text);
	});
	await check("clicks by name, and sees the answer", async () => {
		const { report, look } = await desk.run({
			app: "Calculator",
			steps: [
				{ do: "key", key: "escape" },
				...["6", "Multiply", "7", "Equals"].map((find) => ({ do: "click" as const, find })),
			],
		});
		if (/FAILED/.test(report)) throw new Error(report);
		const seen = `${look?.text ?? ""}\n${(await desk.see({ app: "Calculator" })).text}`;
		if (!/\b42\b/.test(seen)) throw new Error(seen.slice(0, 600));
		return true;
	});
	await runOn(host, "printf '' > /tmp/skydeck-check.txt; open -a TextEdit /tmp/skydeck-check.txt; sleep 1.5");
	await check("types into a document, saves it and moves its window", async () => {
		const { report } = await desk.run({
			app: "TextEdit",
			steps: [
				{ do: "type", text: "Typed by the check: äß “quotes” 42" },
				{ do: "key", key: "cmd+s" },
				{ do: "menu", path: ["Skydeck", "Place window", "left half"] },
			],
		});
		if (/FAILED/.test(report)) throw new Error(report);
		await new Promise((resolve) => setTimeout(resolve, 700));
		const { out } = await runOn(host, "cat /tmp/skydeck-check.txt");
		if (!out.includes("Typed by the check: äß “quotes” 42")) throw new Error(JSON.stringify(out));
		return true;
	});
	await check("knows the app in front", async () => (await driver.front()) === "com.apple.TextEdit");
	await check("leaves other apps alone", () =>
		desk.see({ app: "Finder" }).then(
			() => false,
			(error: Error) => /isn't allowed/.test(error.message),
		),
	);
} finally {
	if (!had) await runOn(host, "osascript -e 'quit app id \"com.apple.calculator\"'");
	if (!hadTextEdit) await runOn(host, "osascript -e 'quit app id \"com.apple.TextEdit\"'");
	await runOn(host, "rm -f /tmp/skydeck-check.txt");
	driver.close();
}
process.exit(failed > 0 ? 1 : 0);
