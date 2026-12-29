// The person's own typefaces for Skydeck, `Sans-*` and `Mono-*` in its `fonts` folder on this Mac: the page asks for
// them once. None there: Pi's and the Mac's own do. Server code only.
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { allow, constant, deny, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { type OwnFont, OwnFonts } from "./contract.ts";

const NAME = /^(sans|mono)-(regular|medium|semibold|bold)\.(woff2|ttf|otf)$/i;
const WEIGHTS = { regular: 400, medium: 500, semibold: 600, bold: 700 } as const;
const SIZE_MAX = 400_000;

export async function fontsIn(folder: string): Promise<OwnFont[]> {
	const names = await readdir(folder).catch(() => []);
	const found: OwnFont[] = [];
	for (const name of names.sort()) {
		const [, family, weight] = NAME.exec(name) ?? [];
		if (family === undefined || weight === undefined) continue;
		const file = join(folder, name);
		if ((await stat(file)).size > SIZE_MAX) continue;
		found.push({
			family: family.toLowerCase() === "sans" ? "Skydeck Sans" : "Skydeck Mono",
			// The pattern's own words.
			weight: WEIGHTS[weight.toLowerCase() as keyof typeof WEIGHTS],
			data: (await readFile(file)).toString("base64"),
		});
	}
	return found;
}

export function serveFonts(host: FacetHost<PiRoamPrincipal>, folder: string): void {
	host.serve(OwnFonts, () => ({ all: () => fontsIn(folder) }), {
		admit: (_params, principal) => constant(principal.kind === "person" ? allow({}) : deny("skydeck: people only")),
	});
}
