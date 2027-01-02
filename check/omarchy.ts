// Works on a real Omarchy desktop over SSH, in a page of its own: `npm run check:omarchy user@host`. For a person's own
// computer, unlocked; it opens one browser window there and closes it.
import { Desk } from "../desk.ts";
import { omarchyDriver, SESSION } from "../omarchy.ts";
import { fix, lookAt } from "../remote.ts";
import { runOn } from "../ssh.ts";

const host = process.argv[2] ?? "";
const since = (began: number) => `${((Date.now() - began) / 1000).toFixed(2)} s`;
let { state, system } = await lookAt(host);
console.log(`${host}: ${state}`);
for (let tries = 0; tries < 2 && (state === "missing" || state === "unreadable"); tries += 1) {
	const began = Date.now();
	await fix(host, { state, system });
	console.log(`did what was missing in ${since(began)}`);
	({ state, system } = await lookAt(host));
	console.log(`now: ${state}`);
}
if (state !== "ready") process.exit(1);

const PAGE = `<!doctype html><title>Skydeck check</title><h1>Orders</h1><label>Name <input id=n></label><label>Secret <input id=s type=password></label><button onclick="o.textContent='Saved for '+n.value">Save order</button><p id=o>Nothing yet</p><canvas id=c width=300 height=80 style="background:#cde"></canvas><p id=k></p><script>c.onclick=e=>{k.textContent='Point '+Math.round(e.offsetX/50)}</script>`;
await runOn(
	host,
	`mkdir -p ~/.cache/skydeck; printf %s ${Buffer.from(PAGE).toString("base64")} | base64 -d > ~/.cache/skydeck/check.html\n${SESSION}hyprctl dispatch 'hl.dsp.exec_cmd("chromium --new-window file://'$HOME'/.cache/skydeck/check.html")'`,
);
await new Promise((resolve) => setTimeout(resolve, 3_000));

let failed = 0;
const check = (ok: boolean, what: string, began: number) => {
	if (!ok) failed += 1;
	console.log(`${ok ? "✓" : "✖"} ${what} (${since(began)})`);
};
const driver = omarchyDriver(host);
const desk = new Desk({
	driver,
	session: "skydeck-check",
	elsewhere: () => true,
	settings: () => ({ paused: false, ask: "never", apps: [{ bundle: "chromium", name: "Chromium" }], full: false }),
	show: () => undefined,
	log: () => undefined,
});
const refused = (work: Promise<unknown>) =>
	work.then(
		() => "",
		(error: Error) => error.message,
	);
try {
	let began = Date.now();
	const first = await desk.see({ app: "chromium" });
	check(/Skydeck check/.test(first.title) && /Save order/.test(first.text), "reads the page", began);
	check(first.image !== null, "has its picture", began);
	if (process.argv.includes("--show")) console.log(first.text);
	began = Date.now();
	const second = await desk.run({
		view: first.view,
		steps: [
			{ do: "type", find: "Name", text: "Ada Lovelace äé€ 'x' $HOME" },
			{ do: "click", find: "Save order" },
			{ do: "until", find: "Saved for Ada", ms: 3_000 },
		],
	});
	check(/Saved for Ada Lovelace äé€ 'x' \$HOME/.test(second.look?.text ?? ""), "types and clicks", began);
	if (process.argv.includes("--show")) console.log(second.report, second.look?.text.match(/(?:Saved|Name).*/g));
	const secret = await refused(
		desk.run({ app: "chromium", steps: [{ do: "type", find: "Secret", text: "x" }] }).then((ran) => {
			if (/password/.test(ran.report)) throw new Error(ran.report);
		}),
	);
	check(/password/.test(secret), "never fills a password field", began);
	began = Date.now();
	const tabs = await desk.run({
		app: "chromium",
		steps: [
			{ do: "key", key: "cmd+t" },
			{ do: "key", key: "ctrl+w" },
		],
	});
	check(!/FAILED/.test(tabs.report), "presses shortcuts", began);
	check(/isn't allowed/.test(await refused(desk.see({ app: "foot" }))), "leaves other apps alone", began);
	check(
		/super|window manager/i.test(
			(await desk.run({ app: "chromium", steps: [{ do: "key", key: "super+q" }] })).report,
		),
		"leaves the window manager's keys alone",
		began,
	);
} finally {
	const windows = (await driver.windows?.("chromium")) ?? [];
	const own = windows.find(({ title }) => title.startsWith("Skydeck check"));
	if (own !== undefined)
		await runOn(
			host,
			`${SESSION}hyprctl dispatch 'hl.dsp.window.close({window="address:0x${own.id.toString(16)}"})'; rm -f ~/.cache/skydeck/check.html`,
		);
	driver.close();
}
process.exit(failed === 0 ? 0 : 1);
