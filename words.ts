// What the speech recognizer is told it may hear, so it writes "Opus 5.6" and not "Op. 56": at most a hundred phrases
// (macOS's bound), what matters most first. Pure.

/** Said to agents often, and unknown to a dictionary. */
const TERMS = [
	"passkey",
	"Touch ID",
	"Claude",
	"Opus",
	"Sonnet",
	"Haiku",
	"GPT",
	"Astra",
	"Terra",
	"Luna",
	"Codex",
	"Gemini",
	"Pi Roam",
	"Earendil",
	"Radius",
	"plug-in",
	"Skydeck",
	"1Password",
	"GitHub",
	"Gmail",
	"pull request",
	"merged PRs",
	"merged",
	"repository",
	"commit",
	"branch",
	"sandbox",
	"subagent",
	"CUA",
	"repo",
	"deploy logs",
	"preview URL",
];

const MAX = 100;

/** A model's name as it is said: "Opus 5.6" for "Claude Opus 5.6 (latest)". */
const spoken = (name: string): string =>
	name
		.replace(/\s*\(.*\)\s*$/, "")
		.replace(/^Claude\s+/i, "")
		.replaceAll("-", " ")
		.trim();

export function vocabulary({
	apps,
	seen,
	models,
	own = {},
}: {
	readonly apps: readonly string[];
	readonly seen: readonly string[];
	readonly models: readonly string[];
	readonly own?: OwnWords;
}): string[] {
	const said = models
		.map(spoken)
		.filter(
			(each) =>
				/^(Opus|Sonnet|Haiku|Fable|GPT|Gemini|Grok|Kimi|GLM|DeepSeek)\b/i.test(each) &&
				!/\d{6}|healthcare|preview/i.test(each),
		);
	// A name with a word a dictionary lacks, or a capital inside, needs it more than "Settings" does.
	const rare = (name: string) => (/[A-Z].*[A-Z]|\d|[-_./]/.test(name) ? 0 : 1);
	const all = [
		...Object.keys(own).slice(0, 20),
		...TERMS,
		...[...new Set(said)].sort().reverse().slice(0, 22),
		...[...seen].sort((a, b) => rare(a) - rare(b)).slice(0, 34),
		...apps.filter((each) => each.length > 2),
	];
	return [...new Set(all)].slice(0, MAX);
}

/** What the recognizer writes for these every time, whatever it is told to expect. */
const ALWAYS: readonly (readonly [RegExp, string])[] = [
	[/\b(?:paske|paskey|pass key|passky)\b/gi, "passkey"],
	[/\b(?:Op|Opes|Opis)\.? (?=\d)/g, "Opus "],
	[/\b(?:pie|pi|pyro?) ?(?:rome|roam|rone|room|worm)\b|\bpyrone\b/gi, "Pi Roam"],
];

/** The person's own words, each with what is heard for it: `words.json` in Skydeck's folder. */
export type OwnWords = Readonly<Record<string, readonly string[]>>;

/** What `words.json` holds, as far as it is what it should be. */
export function ownWords(text: string): OwnWords {
	let read: unknown;
	try {
		read = JSON.parse(text);
	} catch {
		return {};
	}
	if (typeof read !== "object" || read === null || Array.isArray(read)) return {};
	return Object.fromEntries(
		Object.entries(read)
			.filter(([right]) => right.trim() !== "")
			.map(([right, heard]) => [
				right,
				(Array.isArray(heard) ? heard : []).filter(
					(each): each is string => typeof each === "string" && each.trim() !== "",
				),
			]),
	);
}

const asPattern = (heard: string) =>
	heard
		.trim()
		.split(/\s+/)
		.map((word) => word.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&"))
		.join("\\s+");

const squeeze = (text: string) => text.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, "");

/** What was heard, with what is known to come out wrong put right: `seen` are the names the window shows, `pi`: it is Pi's. */
export function mended(heard: string, seen: readonly string[], own: OwnWords = {}, pi = false): string {
	let text = heard;
	// "Roam" is heard as a word people know: put right where the two make a name the window shows ("Lighthouse-Roam"), and
	// "my room" where the window is Pi's own.
	const shown = new Set(seen.map(squeeze));
	text = text.replaceAll(/([\p{L}\p{N}]+)[ -](?:worm|room|rome|rum|roam)\b/giu, (whole, before: string) =>
		shown.has(squeeze(`${before}roam`)) ? `${before}-Roam` : whole,
	);
	if (pi)
		text = text.replaceAll(/\b(?:my|by|high|hi) (?:room|rome|roam|worm)\b|\b(?:pyro|pyrome|pirome)\b/gi, "Pi Roam");
	for (const [wrong, right] of ALWAYS) text = text.replaceAll(wrong, right);
	for (const [right, wrongs] of Object.entries(own)) {
		for (const wrong of wrongs)
			text = text.replaceAll(
				new RegExp(`(?<![\\p{L}\\p{N}])${asPattern(wrong)}(?![\\p{L}\\p{N}])`, "giu"),
				() => right,
			);
	}
	// A name written in one piece ("lightrail-bot") is heard as the words in it.
	const pieces = seen.filter((name) => /^[\p{L}\p{N}]+(?:[-_./][\p{L}\p{N}]+)+$/u.test(name) && name.length >= 6);
	for (const name of pieces) {
		const words = text.split(" ");
		for (let from = 0; from < words.length; from += 1) {
			for (let count = 4; count >= 2; count -= 1) {
				if (from + count > words.length || squeeze(words.slice(from, from + count).join("")) !== squeeze(name))
					continue;
				words.splice(from, count, name);
				break;
			}
		}
		text = words.join(" ");
	}
	return text;
}
