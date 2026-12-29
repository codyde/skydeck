// What this Mac needs before agents can use it, and getting it: Cua Driver, and its two switches in System Settings.
// One for the whole Pi. It looks every few seconds while something is missing, so the list ticks itself off; what is
// there it only reads (`cua-driver permissions status` asks for nothing).

import { spawn } from "node:child_process";
import { type FacetHost, forbidden, method, obj, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { SetupState, Switch } from "./contract.ts";
import { driverBinary } from "./driver.ts";
import { type Published, putApp, run } from "./get-app.ts";
import { messages } from "./messages.ts";
import { skydeckPlugin } from "./plugin.ts";

const APP = "/Applications/CuaDriver.app";
/** The release Skydeck was built with, as Cua published it. */
export const CUA: Published = {
	url: "https://github.com/trycua/cua/releases/download/cua-driver-rs-v0.88.0/cua-driver-rs-0.88.0-darwin-universal.tar.gz",
	sha256: "ce88f109fd9ae6bcaf5f10ae53bfb59ae750c35761b1546c363513f8dffb22c1",
	signed: '=anchor apple generic and identifier "com.trycua.driver" and certificate leaf[subject.OU] = "YCK386LBJ7"',
	packed: "tgz",
	inside: "cua-driver-rs-0.88.0-darwin-universal",
	most: { bytes: 200 * 1024 * 1024, ms: 10 * 60_000 },
};
const PANES = {
	accessibility: "Privacy_Accessibility",
	screen: "Privacy_ScreenCapture",
} as const;
const LOOK_MS = 3_000;
const READY_LOOK_MS = 60_000;

const TEST = process.env.SKYDECK_TEST_DRIVER !== undefined;

/** The two switches in what the driver says of them; `undefined`: it said nothing of use. */
export function switchesOf(text: string): Pick<SetupState, Switch> | undefined {
	try {
		const { accessibility, screen_recording } = JSON.parse(text) as Record<string, unknown>;
		if (typeof accessibility !== "boolean" || typeof screen_recording !== "boolean") return undefined;
		return { accessibility, screen: screen_recording };
	} catch {
		return undefined;
	}
}

export const Setup = skydeckPlugin.local("setup", {
	version: 1,
	params: {},
	members: { now: SetupState, install: method(), allow: method(obj({ which: Switch })) },
});

export function serveSetup(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Setup, (_params, self) => {
		const now = self.writable<SetupState>({ driver: "unknown", accessibility: false, screen: false });
		let ended = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let guide: ReturnType<typeof spawn> | undefined;
		const set = (next: SetupState) => {
			const was = now.value;
			if (
				ended ||
				(was.driver === next.driver && was.accessibility === next.accessibility && was.screen === next.screen)
			)
				return;
			now.set(next);
		};
		const installing = () => now.value.driver === "installing";
		const look = async () => {
			if (installing()) return;
			if (process.platform !== "darwin") return set({ driver: "unsupported", accessibility: false, screen: false });
			const binary = driverBinary();
			if (binary === undefined) return set({ driver: "missing", accessibility: false, screen: false });
			const said = await run(binary, ["permissions", "status", "--json"], { timeout: 10_000 }).catch(
				() => undefined,
			);
			const switches = said === undefined ? undefined : switchesOf(said.stdout);
			// Nothing of use said once is no news; what was known stays.
			if (switches !== undefined && !installing()) set({ driver: "ready", ...switches });
		};
		const ready = () => now.value.driver === "ready" && now.value.accessibility && now.value.screen;
		const again = async () => {
			clearTimeout(timer);
			await look().catch((error: unknown) => console.warn("skydeck: the setup wasn't read", error));
			if (ended || now.value.driver === "unsupported") return;
			clearTimeout(timer);
			timer = setTimeout(() => void again(), ready() ? READY_LOOK_MS : LOOK_MS);
		};
		self.open(
			async () => {
				// Beside: a computer opens without waiting for it.
				void again();
			},
			() => {
				ended = true;
				clearTimeout(timer);
				guide?.kill();
			},
		);
		return {
			now: self.derive([now], ([value]) => value),
			install: async () => {
				if (now.value.driver !== "missing" || TEST) return null;
				set({ ...now.value, driver: "installing" });
				try {
					await putApp(APP, CUA);
				} catch (error) {
					console.warn("skydeck: Cua Driver wasn't installed", error);
					throw forbidden("skydeck: no Cua Driver", { message: messages.message("setupFailed") });
				} finally {
					set({ ...now.value, driver: "unknown" });
					await again();
				}
				return null;
			},
			allow: async ({ which }) => {
				const binary = driverBinary();
				if (binary === undefined || TEST) return null;
				// Cua Driver's own guide asks macOS, which puts the app in the list; then the right page is in front.
				if (guide === undefined || guide.exitCode !== null || guide.signalCode !== null) {
					guide = spawn(binary, ["permissions", "grant"], { stdio: "ignore" });
					guide.on("error", (error) => console.warn("skydeck: Cua Driver's guide didn't start", error));
				}
				await run("/usr/bin/open", [`x-apple.systempreferences:com.apple.preference.security?${PANES[which]}`]);
				void again();
				return null;
			},
		};
	});
}
