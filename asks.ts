// A question an agent waits on, as the Mac's Deck shows it: what for, exactly what, and the word on its button. Pure.
import type { Static } from "@earendil-works/pi-roam/v1";
import type { AllowApp, AllowSteps } from "./contract.ts";

export type DeckAsk = {
	readonly title: string;
	readonly detail: string;
	readonly yes: string;
	/** Whether the Deck shows all of it: else only Pi can answer, where all of it can be read. */
	readonly whole: boolean;
};

const DETAIL_MAX = 240;
const LINES_MAX = 4;

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

export function askOfSteps({ app, steps }: Static<typeof AllowSteps.input>): DeckAsk {
	const whole = steps.length <= DETAIL_MAX && steps.split("\n").length <= LINES_MAX;
	// One button and nothing else: its own word says best what a yes does.
	const [, name] = /^click “([^”]{1,14})”(?:, with |$)/.exec(steps) ?? [];
	return {
		title: `OK to do this in ${app}?`,
		detail: capital(whole ? steps : `${steps.slice(0, DETAIL_MAX)}…`),
		yes: name ?? "Allow",
		whole,
	};
}

export const askOfApp = ({ name }: Static<typeof AllowApp.input>): DeckAsk => ({
	title: "The agent wants to use an app",
	detail: name.length <= 80 ? name : `${name.slice(0, 80)}…`,
	yes: "Allow",
	whole: name.length <= 80,
});
