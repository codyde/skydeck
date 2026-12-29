// Getting the Mac helper: only the file asked for, only when it is needed, and never at the cost of the one there.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { installHelper, older } from "../helper-app.ts";
import { switchesOf } from "../setup.ts";

const appIn = (folder: string, version: string) => {
	mkdirSync(join(folder, "Skydeck.app/Contents"), { recursive: true });
	writeFileSync(
		join(folder, "Skydeck.app/Contents/Info.plist"),
		`<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>`,
	);
};
const folder = () => mkdtempSync(join(tmpdir(), "skydeck-helper-"));
const has = (at: string) =>
	/<string>(.*)<\/string>/.exec(readFileSync(join(at, "Skydeck.app/Contents/Info.plist"), "utf8"))?.[1];
const zipped = (version: string) => {
	const at = folder();
	appIn(at, version);
	execFileSync("/usr/bin/ditto", ["-c", "-k", "--keepParent", join(at, "Skydeck.app"), join(at, "it.zip")]);
	return readFileSync(join(at, "it.zip"));
};

it("tells versions apart as numbers", () => {
	assert.ok(older("0.9.0", "0.10.0"));
	assert.ok(!older("0.10.0", "0.10.0"));
	assert.ok(!older("1.0.0", "0.10.0"));
});

it(
	"gets the helper when there is none or an older one, and leaves one as new alone",
	{ skip: process.platform !== "darwin" },
	async () => {
		const file = zipped("0.10.0");
		const wanted = { version: "0.10.0", sha256: createHash("sha256").update(file).digest("hex") };
		const at = folder();
		let got = 0;
		const means = {
			get: async () => {
				got += 1;
				return file;
			},
			check: async () => {},
		};
		assert.equal(await installHelper(wanted, at, means), true);
		assert.equal(has(at), "0.10.0");
		assert.equal(await installHelper(wanted, at, means), false);
		assert.equal(got, 1);
		appIn(at, "0.9.0");
		assert.equal(await installHelper(wanted, at, means), true);
		assert.equal(has(at), "0.10.0");
		assert.deepEqual(readdirSync(at), ["Skydeck.app"], "nothing left beside it");
	},
);

it(
	"refuses another file or a wrong signature, and keeps the one there",
	{ skip: process.platform !== "darwin" },
	async () => {
		const file = zipped("0.10.0");
		const wanted = { version: "0.10.0", sha256: createHash("sha256").update(file).digest("hex") };
		const at = folder();
		appIn(at, "0.9.0");
		const means = { get: async () => file, check: async () => {} };
		await assert.rejects(installHelper({ ...wanted, sha256: "0".repeat(64) }, at, means), /isn't the published file/);
		await assert.rejects(
			installHelper(wanted, at, { ...means, check: () => Promise.reject(new Error("not signed by them")) }),
			/not signed by them/,
		);
		await assert.rejects(installHelper({ ...wanted, sha256: "" }, at, means), /no helper is published/);
		assert.equal(has(at), "0.9.0");
		assert.deepEqual(readdirSync(at), ["Skydeck.app"]);
	},
);

it("reads Cua Driver's switches, and takes nothing it doesn't know for an answer", () => {
	assert.deepEqual(switchesOf('{"accessibility": true, "screen_recording": false, "more": 1}'), {
		accessibility: true,
		screen: false,
	});
	for (const text of ["", "null", "{}", '{"accessibility": "yes", "screen_recording": true}'])
		assert.equal(switchesOf(text), undefined, text);
});
