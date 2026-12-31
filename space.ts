// A Skydeck space on the server: made in one go with its Computer, and with defaults that start its sessions in
// Skydeck's own folder on this Mac.
import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
	type FacetHost,
	type FolderPath,
	forbidden,
	type PiRoamPrincipal,
	type ThingId,
	ThingsList,
	until,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { callerOf, makeThing, OneThing, Things, workspaceServer } from "@earendil-works/pi-roam/v1/server";
import {
	machineAnswer,
	machineAvailable,
	machineTick,
	placedLocation,
} from "@earendil-works/pi-roam/v1/server/environments";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { ComputerKind, Space } from "./contract.ts";
import { FOLDER } from "./helper-app.ts";
import { messages } from "./messages.ts";

export function serveSpace(host: FacetHost<PiRoamPrincipal>): void {
	workspaceServer(host, Space, {
		making: async ({ parent, by }, ctx) => {
			const caller = callerOf(by);
			const things = await ctx.get(Things, {});
			const device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
			const answer = device === "" ? undefined : await machineAnswer(things, parent, device, caller, ctx);
			// What is made here reaches every session below it.
			if (device === "" || (caller.kind !== "server" && !machineAvailable(caller, answer)))
				throw forbidden("skydeck: no use of This device", { message: messages.message("needsDevice") });
			const folder = join(FOLDER, "Threads");
			mkdirSync(folder, { recursive: true, mode: 0o700 });
			chmodSync(FOLDER, 0o700);
			const above = await nearestDefaults(parent, ctx);
			const location = await placedLocation(
				parent,
				// This device's one thing implements the machine interface; the folder is a full path.
				{ machine: device as MachineId, folder: folder as FolderPath },
				ctx,
			);
			const defaults = { ...above, location: { kind: "folder" as const, location } };
			const tick = machineTick(caller);
			return {
				// Asked again in the commit: taken back meanwhile, nothing is made.
				requires:
					tick === undefined
						? []
						: [{ kind: "answer", workspace: parent, thing: device as ThingId, caller, tick }],
				things: [{ kind: SessionDefaultsKind, name: "Session defaults", input: { defaults }, fixed: true }],
			};
		},
		// After the commit: a Computer asks whether its maker may use this Mac there, and there must be a there.
		made: async ({ workspace, by }, ctx) => {
			// Run again after a crash: one is enough.
			const list = await ctx.get(ThingsList, { workspace, kind: ComputerKind.name, from: "here" });
			if ((await until(list.list, () => true, ctx)).rows.length > 0) return;
			const things = await ctx.get(Things, {});
			await makeThing(things, ComputerKind, { workspace, name: "Computer", input: {}, by }, ctx);
		},
	});
}
