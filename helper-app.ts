// The Mac helper's app: where it is, which one this version of the plugin wants, and getting it. Only the very file
// published for this version is taken (its SHA-256 is here), signed by who makes Skydeck and notarized by Apple.
// Server code only.

import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

/** `helper/release.sh` writes these two. */
export const HELPER = {
	version: "0.10.0",
	sha256: "07e384fb2eb71e70feb000b1f56b62807fd6cd6cdc44705d7e019bd0aa34c265",
};

const urlOf = (version: string) =>
	`https://github.com/codyde/skydeck/releases/download/helper-v${version}/Skydeck-${version}.zip`;
/** What its signature must say. A helper someone built is theirs, and never checked against this. */
const SIGNED = '=anchor apple generic and identifier "skydeck.helper" and certificate leaf[subject.OU] = "6NCJTNDL43"';
const DOWNLOAD_MS = 60_000;
const SIZE_MAX = 20 * 1024 * 1024;

const run = promisify(execFile);

/** A test gives a folder of its own, and connects by itself instead of the app. */
export const TEST = process.env.SKYDECK_TEST_FOLDER;
export const FOLDER = TEST ?? join(homedir(), "Library/Application Support/Skydeck");
export const APP = join(FOLDER, "Skydeck.app");

/** Whether `a` is an earlier version than `b`. */
export function older(a: string, b: string): boolean {
	const [left, right] = [a, b].map((each) => each.split(".").map((part) => Number.parseInt(part, 10) || 0));
	for (let at = 0; at < 3; at += 1) {
		const difference = (left![at] ?? 0) - (right![at] ?? 0);
		if (difference !== 0) return difference < 0;
	}
	return false;
}

const versionOf = async (app: string): Promise<string> =>
	(
		await run("/usr/bin/plutil", [
			"-extract",
			"CFBundleShortVersionString",
			"raw",
			"-o",
			"-",
			join(app, "Contents/Info.plist"),
		])
	).stdout.trim();

export type Wanted = { readonly version: string; readonly sha256: string };
/** What a test puts in the network's and the signature check's place. */
export type Means = {
	readonly folder: string;
	readonly get: (url: string) => Promise<Uint8Array>;
	readonly check: (app: string) => Promise<void>;
};

const MEANS: Means = {
	folder: FOLDER,
	get: async (url) => {
		const answer = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_MS) });
		if (!answer.ok) throw new Error(`the download answered ${answer.status}`);
		if (Number(answer.headers.get("content-length") ?? 0) > SIZE_MAX) throw new Error("the download is too large");
		return new Uint8Array(await answer.arrayBuffer());
	},
	check: async (app) => {
		await run("/usr/bin/codesign", ["--verify", "--strict", "--deep", "-R", SIGNED, app]);
		await run("/usr/sbin/spctl", ["--assess", "--type", "execute", app]);
	},
};

/**
 * Puts the helper this version wants in its place, unless one at least as new is there. Answers whether it did; throws
 * when there is none to get or it isn't what it should be, and then leaves what was there.
 */
export async function installHelper(wanted: Wanted = HELPER, means: Means = MEANS): Promise<boolean> {
	const app = join(means.folder, "Skydeck.app");
	if (existsSync(app)) {
		const has = await versionOf(app).catch(() => "0");
		if (!older(has, wanted.version)) return false;
	}
	if (wanted.sha256 === "") throw new Error("no helper is published for this version");
	const file = await means.get(urlOf(wanted.version));
	const sum = createHash("sha256").update(file).digest("hex");
	if (sum !== wanted.sha256) throw new Error("the download isn't the published file");
	await mkdir(means.folder, { recursive: true, mode: 0o700 });
	await chmod(means.folder, 0o700);
	// In the same folder, so the last step is one rename.
	const work = join(means.folder, `.new-${randomUUID()}`);
	try {
		await mkdir(work, { mode: 0o700 });
		await writeFile(join(work, "helper.zip"), file);
		await run("/usr/bin/ditto", ["-x", "-k", join(work, "helper.zip"), work]);
		const made = join(work, "Skydeck.app");
		await means.check(made);
		if (existsSync(app)) await rename(app, join(work, "before.app"));
		try {
			await rename(made, app);
		} catch (error) {
			if (existsSync(join(work, "before.app"))) await rename(join(work, "before.app"), app);
			throw error;
		}
	} finally {
		await rm(work, { recursive: true, force: true });
	}
	return true;
}

export const helperInstalled = () => TEST !== undefined || existsSync(APP);

let under: Promise<void> | undefined;
/** Has the helper there and new enough; one at a time. An old one stays in use when the new one can't be had. */
export function haveHelper(): Promise<void> {
	if (TEST !== undefined) return Promise.resolve();
	under ??= (async () => {
		try {
			// The one running is the one before: the next start is the new one's.
			if (await installHelper()) await run("/usr/bin/pkill", ["-x", "Skydeck"]).catch(() => undefined);
		} catch (error) {
			console.warn("skydeck: the Mac helper wasn't installed", error);
			if (!helperInstalled()) throw error;
		}
	})().finally(() => {
		under = undefined;
	});
	return under;
}
