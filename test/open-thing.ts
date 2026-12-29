// A computer as the calling person holds it.
import type { Ctx, PiRoamPrincipal, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ComputerKind } from "../contract.ts";

export const openThing = (workspace: WorkspaceId, thing: ThingId, ctx: Ctx<PiRoamPrincipal>) =>
	ctx.get(ComputerKind.contract, { workspace, thing: thing as never });
