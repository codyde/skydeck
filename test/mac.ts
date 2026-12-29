// A stand-in for the Mac helper at the end of its line.
import { readFile } from "node:fs/promises";
import type { Socket } from "node:net";
import { join } from "node:path";

type Told = {
	type: string;
	mood?: string;
	text?: string;
	id?: string;
	title?: string;
	detail?: string;
	yes?: string;
	whole?: boolean;
};

/** A helper's line: what it was told, and a wait for something among it. */
export function helper(socket: Socket) {
	const told: Told[] = [];
	let rest = "";
	socket.setEncoding("utf8");
	socket.on("data", (data: string) => {
		rest += data;
		const lines = rest.split("\n");
		rest = lines.pop() ?? "";
		told.push(...lines.map((line) => JSON.parse(line) as Told));
	});
	return {
		told,
		say: (message: object) => socket.write(`${JSON.stringify(message)}\n`),
		until: async (match: (each: Told) => boolean) => {
			for (let tries = 0; tries < 200; tries += 1) {
				const found = told.find(match);
				if (found !== undefined) return found;
				await new Promise((resolve) => setTimeout(resolve, 50));
			}
			throw new Error(`never told; only ${JSON.stringify(told)}`);
		},
	};
}

export async function waitFor<T>(look: () => Promise<T | undefined>): Promise<T> {
	for (let tries = 0; tries < 200; tries += 1) {
		const found = await look();
		if (found !== undefined) return found;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(
		`it never came: ${await readFile(join(process.env.SKYDECK_TEST_FOLDER ?? "", "events.log"), "utf8")}`,
	);
}
