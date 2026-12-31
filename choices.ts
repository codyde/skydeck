// Which of the models a session may use directs the Mac, and which one looks ahead while the person speaks. Pure.
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";

type Wanted = readonly { readonly id: RegExp; readonly thinking: ModelChoice["thinking"] }[];

/** A test names models of its own provider. */
const own = (name: string): Wanted | undefined => {
	// On a page there is no process.
	const id = globalThis.process?.env?.[name];
	return id === undefined ? undefined : [{ id: new RegExp(`^${id}$`), thinking: "off" }];
};

/** Direct the Mac fast and right enough in the cases tried; in order. None offered: the session's own model does. */
export const DIRECTED: Wanted = own("SKYDECK_TEST_DIRECTED") ?? [
	{ id: /^claude-sonnet-5-6$/, thinking: "low" },
	{ id: /^claude-sonnet-5-5$/, thinking: "low" },
	{ id: /^gpt-6\.1-terra$/, thinking: "low" },
];

/** Fast enough to keep up with speech (0.6 s measured for the first), and right on the cases tried; in order. */
export const SCOUTS: Wanted = own("SKYDECK_TEST_SCOUT") ?? [
	{ id: /^claude-haiku-5-5$/, thinking: "off" },
	{ id: /^gpt-6-luna$/, thinking: "off" },
];

/** The first of `wanted` that is offered: by `near` when it has it, the provider the session's own model is from. */
export function pick(rows: readonly ProviderRows[], wanted: Wanted, near: string | undefined): ModelChoice | undefined {
	const order = [...rows].sort((a, b) => Number(b.provider === near) - Number(a.provider === near));
	for (const { id, thinking } of wanted) {
		for (const { provider, models } of order) {
			const found = models.find(({ model }) => id.test(model));
			if (found !== undefined) return { provider, model: found.model, thinking };
		}
	}
	return undefined;
}
