// The plugin's sources in a folder of their own, for tests on a whole Pi (`testServer`). Pi Roam 1.12's builder refuses
// its own published contracts (`/v1/environments`) when it is installed in the plugin's node_modules, as here; a Pi
// runs from elsewhere and takes them.

import { cp, mkdtemp, readdir, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { fileURLToPath } from "node:url";

/** The sources, or an unpacked npm package of them, to test what is published. */
const ROOT = process.env.SKYDECK_TEST_PACKAGE ?? fileURLToPath(new URL("../", import.meta.url));

/** The plugin copied into a new folder, removed after the file's tests: its path. */
export async function pluginCopy(): Promise<string> {
	const dir = await realpath(await mkdtemp(join(tmpdir(), "skydeck-plugin-")));
	after(() => rm(dir, { recursive: true, force: true }));
	for (const name of await readdir(ROOT, { recursive: true })) {
		if (/^(node_modules|test|\.git)\b/.test(name) || !/\.(ts|tsx|json|css)$/.test(name)) continue;
		await cp(join(ROOT, name), join(dir, name));
	}
	return dir;
}
