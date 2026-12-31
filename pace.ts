// How fast a model reads, measured and never guessed from its name: one on a computer of its own may take seconds over a
// screen that another reads at once. Slow readers get their screens without the picture unless they ask for it, and have
// their instructions read before the person's first words.

/** Text nobody sent before, so no model has it in memory: about 1,500 tokens. */
export const unread = (seed: number): string =>
	Array.from({ length: 150 }, (_, at) => `${at}: item ${(seed * (at + 7) * 7919) % 1_000_003} of ${seed + at}`).join(
		"\n",
	);

/** Whether `long` ms for that text, against `short` ms for a word, is slow. */
export const isSlow = (short: number, long: number): boolean => long - short > 600 && long > short * 1.5;

const keyOf = (choice: { readonly provider: string; readonly model: string }) => `${choice.provider}/${choice.model}`;
const known = new Map<string, boolean>();

/** What was measured of a model in this process; undefined: nothing yet. */
export const slowOf = (choice: { readonly provider: string; readonly model: string } | null | undefined) =>
	choice === null || choice === undefined ? undefined : known.get(keyOf(choice));
export const setSlow = (choice: { readonly provider: string; readonly model: string }, slow: boolean) =>
	void known.set(keyOf(choice), slow);

/** How much of a window's text a slow reader gets. */
export const LIGHT_TEXT = 6_000;
/** With fewer named controls than this the words tell too little: the picture comes along. */
const FEW = 8;

/** A look as a slow reader gets it: less text, and whether the picture goes along. */
export function lightLook(text: string, asked: boolean): { readonly text: string; readonly picture: boolean } {
	const picture = asked || (text.match(/^\W*\[\d+\] \w+ ["(]/gm) ?? []).length < FEW;
	const cut =
		text.length > LIGHT_TEXT ? `${text.slice(0, LIGHT_TEXT)}\n… cut: \`find\` also finds what isn't listed` : text;
	return {
		text: picture
			? cut
			: `${cut}\n(Without its picture, for speed: look with \`picture\` true when the words don't tell.)`,
		picture,
	};
}
