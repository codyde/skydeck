// The computers over SSH a person added, each in a Skydeck space of its own right below the Pi: an agent may have one of
// them in its chat by its name, and no other. One whose space was archived or removed is none of them.
import { type Ctx, idOf, type PiRoamPrincipal, ThingsList, until, Workspace } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { ComputerKind, Space } from "./contract.ts";
import { hostName } from "./host-name.ts";
import { Work } from "./live.ts";

export type Added = { readonly name: string; readonly host: string };

const short = (name: string) => name.split(".")[0] ?? name;

/** The one that is meant, by its name, its host, or the first part of either. */
export function meant(said: string, all: readonly Added[]): Added | undefined {
	const word = said.trim().toLowerCase();
	const ways: readonly ((each: Added) => readonly string[])[] = [
		({ name, host }) => [name, host, hostName(host)],
		({ name, host }) => [short(name), short(hostName(host))],
	];
	for (const way of ways) {
		const found = all.find((each) => way(each).some((one) => one.toLowerCase() === word));
		if (found !== undefined) return found;
	}
	return undefined;
}

export async function added(ctx: Ctx<PiRoamPrincipal>): Promise<Added[]> {
	const pi = await (await ctx.get(Things, {})).pi({}, ctx);
	const { rows } = await until((await ctx.get(Workspace, { workspace: pi })).children, () => true, ctx);
	const found = await Promise.all(
		rows
			.filter(({ kind }) => kind === Space.name)
			.map(async ({ workspace, name }) => {
				const list = await ctx.get(ThingsList, { workspace, kind: ComputerKind.name, from: "here" });
				const things = (await until(list.list, () => true, ctx)).rows;
				return Promise.all(
					things.map(async (row) => {
						const work = await ctx.get(Work, { computer: idOf(ComputerKind, row)! });
						return { name, host: await until(work.host, () => true, ctx) };
					}),
				);
			}),
	);
	return found.flat().filter(({ host }) => host !== "");
}
