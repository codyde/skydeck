// What a model's refusal means to the person, in a line for the Deck: what is wrong, and what they can do. Pure.

/** Why a run ended without an answer, as Pi keeps it. */
export type Failure = { readonly id: string; readonly reason: string; readonly detail: string };
export type Refusal = {
	readonly text: string;
	/** It will refuse the next request too: nothing more is sent there until the person has done something about it. */
	readonly stays: boolean;
};

const KINDS: readonly [RegExp, (who: string) => string, boolean][] = [
	[
		/insufficient|out of credit|credit balance|no credits|billing|payment required|quota|\b402\b/i,
		(who) => `${who} is out of credit. Pick another model in Skydeck settings.`,
		true,
	],
	[
		/\b(?:401|403)\b|unauthori[sz]ed|forbidden|invalid (?:x-)?api.?key|authentication|sign(?:ed)? in|expired token|token (?:has )?expired/i,
		(who) => `${who} needs you to sign in again. Until then, pick another model in Skydeck settings.`,
		true,
	],
	[
		/\b(?:429|503|529)\b|rate.?limit|too many requests|overloaded|capacity/i,
		(who) => `${who} is too busy right now. Try again in a moment.`,
		false,
	],
	[
		/econnrefused|enotfound|econnreset|etimedout|fetch failed|network|connection (?:error|refused)|timed? ?out/i,
		(who) => `${who} can't be reached right now.`,
		false,
	],
];

/** `provider`: what the person calls the account it was asked through; `""`: not known. */
export function refusalOf({ reason, detail }: Pick<Failure, "reason" | "detail">, provider: string): Refusal {
	if (reason === "no_model") return { text: "Your model isn't available. Pick one in Skydeck settings.", stays: true };
	const who = provider === "" ? "Your model's account" : provider;
	// A limit of the minute may speak of a quota too: what passes by itself goes first where it says so.
	const order = /\b(?:429|529)\b|rate.?limit/i.test(detail) && !/balance|credit|billing/i.test(detail);
	const found = (order ? [...KINDS].reverse() : KINDS).find(([words]) => words.test(detail));
	if (found !== undefined) return { text: found[1](who), stays: found[2] };
	return {
		text: `${provider === "" ? "The model" : `The model at ${provider}`} didn't answer. Try again, or pick another in Skydeck settings.`,
		stays: false,
	};
}
