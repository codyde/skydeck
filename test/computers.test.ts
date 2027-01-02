// The list of computers: which one a name means, and which ones are near.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { changeKnown, fresh, type Known, meant, nearby } from "../computers.ts";

const ALL = [
	{ name: "Cody’s MacBook Pro", host: "" },
	{ name: "studio.home.local", host: "me@studio-box" },
	{ name: "runner", host: "runner.example.com" },
];

it("knows the one that is meant by its name, its host, or the first part of either", () => {
	for (const said of ["studio", "Studio", "studio.home.local", "me@studio-box", "studio-box"])
		assert.equal(meant(said, ALL)?.host, "me@studio-box", said);
	for (const said of ["cody's macbook pro", "this mac", "my computer"]) assert.equal(meant(said, ALL)?.host, "", said);
	for (const said of ["", "Computer", "stud", "me"]) assert.equal(meant(said, ALL), undefined, said);
});

it("offers the hosts of the SSH config, and no pattern or code host", async () => {
	const file = join(mkdtempSync(join(tmpdir(), "skydeck-ssh-")), "config");
	writeFileSync(
		file,
		"Host *\n  User me\nHost studio box-2\n  HostName 192.0.2.1\nhost github.com\nHost !no a?b\nHost studio\n",
	);
	assert.deepEqual(await nearby(file), ["studio", "box-2"]);
	assert.deepEqual(await nearby(join(tmpdir(), "no-such-file")), []);
});

it("loses no app when two chats allow one at once", async () => {
	const list: { value: Known[] } = { value: [fresh("", "Mac")] };
	const computers = {
		list,
		write: async ({ known }: { known: Known }) => {
			await new Promise((resolve) => setTimeout(resolve, 5));
			list.value = [known];
		},
	};
	const add = (name: string) =>
		changeKnown(computers, "", ({ apps }) => ({ apps: [...apps, { bundle: name, name }] }), {} as never);
	await Promise.all([add("a"), add("b"), assert.rejects(changeKnown(computers, "gone", () => ({}), {} as never))]);
	assert.deepEqual(
		list.value[0]?.apps.map(({ name }) => name),
		["a", "b"],
	);
});
