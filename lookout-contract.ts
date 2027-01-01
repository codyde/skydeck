// The scout's contract: served on a session's worker, where its models are (`lookout.ts`), and asked by the server
// (`pilot.ts`), which is why it stands apart from the worker's code.
import {
	arr,
	bool,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	Session,
	SessionId,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { skydeckPlugin } from "./plugin.ts";

const SUMMED = {
	conversation: ConversationKey,
	name: str({ max: 100 }),
	summary: str({ max: 20_000 }),
	minutes: int({ min: 0 }),
	directions: int({ min: 0 }),
};

/** Said when the model a person chose isn't offered: no other takes its place, as what is seen would go elsewhere. */
export const NOT_OFFERED = "the chosen model isn't offered here";

export const Lookout = skydeckPlugin.remote("lookout", {
	version: 4,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		/** Gets the models ready: a person began to speak. */
		warm: method(),
		/** A name for what `ask` tells, by a small cheap model; `""`: none. */
		title: method(obj({ ask: str({ max: 20_000 }) }), str()),
		/** Whether the person's words ask for `rule` to be kept, by the small model; `"unknown"`: none could say. */
		keeps: method(obj({ said: arr(str()), rule: str() }), oneOf("yes", "no", "unknown")),
		/** How the session's models are called, newest first. */
		terms: method(undefined, arr(str())),
		/** Opens a live session's own conversation, named `name`, with the model the person chose; refused when it isn't offered. */
		openAside: method(
			obj({ name: str({ max: 100 }), about: str({ max: 6_000 }), choice: opt(ModelChoice) }),
			/** `provider`: what the account its model is asked through is called. */
			obj({ conversation: ConversationKey, model: union([ModelChoice, nul()]), provider: str() }),
		),
		/** Measures whether a model reads slowly (`pace.ts`), or is told what was measured before. */
		pace: method(obj({ choice: ModelChoice, slow: opt(bool()) }), bool()),
		/** Why the newest run of a conversation (the main one without) ended without an answer; null: it didn't, or was stopped. */
		failure: method(
			obj({ conversation: opt(ConversationKey) }),
			union([obj({ id: str(), reason: str(), detail: str() }), nul()]),
		),
		/** What the main chat was about lately, for a live session held elsewhere. */
		recent: method(undefined, str()),
		/** Puts a live session's summary in the main chat, waking nobody. */
		tell: method(obj({ ...SUMMED, session: SessionId })),
		/** Ends it: its summary goes to the main chat (`""`: none), and it is archived. */
		closeAside: method(obj(SUMMED)),
		/** The model's answer to one ask of the scout; `""`: no model, or none in time. */
		think: method(obj({ ask: str({ max: 20_000 }) }), str()),
	},
});
