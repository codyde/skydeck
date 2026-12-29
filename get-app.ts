// Puts a published Mac app in its place: only the very file named by its SHA-256, only when its signature is whose it
// should be and Apple notarized it, and never at the cost of the one there. Server code only.

import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";

export const run = promisify(execFile);

export type Published = {
	readonly url: string;
	readonly sha256: string;
	/** A code requirement its signature must meet. */
	readonly signed: string;
	readonly packed: "zip" | "tgz";
	/** The folder the app is in, in the archive. */
	readonly inside?: string;
	readonly most: { readonly bytes: number; readonly ms: number };
};

/** What a test puts in the network's and the signature check's place. */
export type Means = {
	readonly get: (published: Published) => Promise<Uint8Array>;
	readonly check: (app: string, published: Published) => Promise<void>;
};

export const MEANS: Means = {
	get: async ({ url, most }) => {
		const answer = await fetch(url, { signal: AbortSignal.timeout(most.ms) });
		if (!answer.ok) throw new Error(`the download answered ${answer.status}`);
		if (Number(answer.headers.get("content-length") ?? 0) > most.bytes) throw new Error("the download is too large");
		return new Uint8Array(await answer.arrayBuffer());
	},
	check: async (app, { signed }) => {
		await run("/usr/bin/codesign", ["--verify", "--strict", "--deep", "-R", signed, app]);
		await run("/usr/sbin/spctl", ["--assess", "--type", "execute", app]);
	},
};

/** Gets `published` and puts it at `app`; throws when it can't or it isn't what it should be. */
export async function putApp(app: string, published: Published, means: Means = MEANS): Promise<void> {
	const file = await means.get(published);
	const sum = createHash("sha256").update(file).digest("hex");
	if (sum !== published.sha256) throw new Error("the download isn't the published file");
	// Beside its place, so the last step is one rename.
	const work = join(dirname(app), `.skydeck-${randomUUID()}`);
	try {
		await mkdir(work, { mode: 0o700 });
		const archive = join(work, "archive");
		await writeFile(archive, file);
		await (published.packed === "zip"
			? run("/usr/bin/ditto", ["-x", "-k", archive, work])
			: run("/usr/bin/tar", ["-xzf", archive, "-C", work]));
		const made = join(work, published.inside ?? "", basename(app));
		await means.check(made, published);
		const before = join(work, "before");
		if (existsSync(app)) await rename(app, before);
		try {
			await rename(made, app);
		} catch (error) {
			if (existsSync(before)) await rename(before, app);
			throw error;
		}
	} finally {
		await rm(work, { recursive: true, force: true });
	}
}
