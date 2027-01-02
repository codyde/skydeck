// The scout on a session's worker: where the session's models are. `think` asks the fastest model known to do this well
// among those the session's agents may use; none held: it answers nothing, and only the reflexes act ahead.
import {
	type Admission,
	allow,
	BACKGROUND_CONTEXT,
	type Context,
	constant,
	deny,
	type FacetHost,
	invalid,
	type PiRoamPrincipal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import {
	defineExtension,
	defineTask,
	GenerationTask,
	hook,
	ROOT_CONVERSATION_ID,
} from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { Beside, closeAside, failureOf, mainModel, openAside, placeSummary, recent } from "./aside.ts";
import { DIRECTED, pick, SCOUTS } from "./choices.ts";
import { withoutOldLooks } from "./forget.ts";
import { Lookout, NOT_OFFERED } from "./lookout-contract.ts";
import { KeptModels } from "./models-kept.ts";
import { isSlow, setSlow, unread } from "./pace.ts";
import { skydeckPlugin } from "./plugin.ts";
import { isYes, KEEP_PROMPT, keepAsk } from "./preferences.ts";
import { SCOUT_PROMPT } from "./scout.ts";
import { TITLE_PROMPT, titleOf } from "./titles.ts";

/** How long a live session waits for its scout before it goes on without. */
const HOLD_MS = 2_000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const THINK_MS = 2_500;
const TITLE_MS = 15_000;
/** A model on a machine of its own may take long to load. */
const READY_MS = 60_000;
const KEEP_MS = 6_000;

type ModelsNow = Parameters<Parameters<typeof defineTask>[0]["phases"][string]>[1]["models"];

/** The session's models, as the harness lends them to a task: the one way a plugin gets them outside a run. */
let lent: ModelsNow | undefined;
const Lend = defineTask<null, { phase: "lend" }, null>({
	name: skydeckPlugin.id("lend-models"),
	version: 1,
	initial: () => ({ phase: "lend" }),
	phases: {
		lend: (_task, runtime, context) => {
			lent = runtime.models;
			return runtime.commit(() => ({ status: "terminal", outcome: { status: "completed", result: null } }), context);
		},
	},
	abort: (_task, runtime, context) =>
		runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
});

/** Installed in every conversation: the two tasks, and what a live session forgets of old screens. */
export const LENDING = defineExtension({
	name: skydeckPlugin.id("lending"),
	tasks: [Lend, Beside],
	hooks: [hook(GenerationTask, { beforeRequest: ({ messages }) => ({ messages: withoutOldLooks(messages) }) })],
});

type AnyOf = ReturnType<ModelsNow["getModels"]>[number];

const scoutOf = (models: ModelsNow | undefined): AnyOf | undefined => {
	const all = models?.getModels() ?? [];
	return SCOUTS.map((each) => all.find(({ id }) => each.id.test(id))).find((each) => each !== undefined);
};

/** The cheapest there is: a name needs no more. */
const cheapest = (models: ModelsNow | undefined): AnyOf | undefined =>
	[...(models?.getModels() ?? [])].sort((a, b) => a.cost.input - b.cost.input)[0];

/** One short answer, without thinking; `""`: no model, or none in time. */
async function answerOf(
	models: ModelsNow | undefined,
	model: AnyOf | undefined,
	prompt: string,
	ask: string,
	most: number,
	context: Context,
	maxTokens = 120,
): Promise<string> {
	if (models === undefined || model === undefined) return "";
	const now = Date.now();
	const signal = AbortSignal.any([
		AbortSignal.timeout(most),
		...(context.abortSignal === undefined ? [] : [context.abortSignal]),
	]);
	const answer = await models.completeSimple(
		model,
		{
			messages: [
				{ role: "system", content: prompt, timestamp: now },
				{ role: "user", content: ask, timestamp: now },
			],
		},
		{ maxTokens, signal },
	);
	if (answer.stopReason === "error") throw new Error(`${model.id}: ${answer.errorMessage ?? "it failed"}`);
	return answer.content.map((part) => (part.type === "text" ? part.text : "")).join("");
}

const SERVER: Admission<Record<string, never>> = allow({});
const NOT_SERVER: Admission<never> = deny("skydeck: the lookout takes the server only");

export function serveLookout(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		Lookout,
		({ session }, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const models = async (context: Context) => {
				const open = harness.value;
				if (open === undefined || open.closing) return undefined;
				lent = undefined;
				await open.ready(context);
				await open.durable.commit(
					(tx) =>
						tx.createTask(Lend, null, {
							ownership: { kind: "conversation" },
							conversationId: ROOT_CONVERSATION_ID,
							background: true,
						}),
					context,
				);
				for (let tries = 0; lent === undefined && tries < 100; tries += 1) {
					await new Promise((resolve) => setTimeout(resolve, 10));
				}
				return lent as ModelsNow | undefined;
			};
			// Lent within a call's own context, but kept for the next ones.
			const kept = new KeptModels<ModelsNow>(() => models(BACKGROUND_CONTEXT));
			const settings = self.registry(SessionSettings);
			const beginning = () => {
				const open = harness.value;
				if (open === undefined || open.closing) throw invalid("args", "skydeck: the session isn't ready");
				return { open, settings };
			};
			return {
				warm: async () => {
					await kept.renew();
					return null;
				},
				terms: async () => ((await kept.with())?.getModels() ?? []).map(({ name, id }) => name || id),
				openAside: async ({ name, about, choice }, ctx) => {
					const at = beginning();
					const models = await ctx.get(SessionModels, { workspace: session, agents: "own" });
					const rows = await withTicks(models, "worker")?.list({}, ctx);
					const offered = (rows ?? []).some(
						({ provider, models }) =>
							provider === choice?.provider && models.some(({ model }) => model === choice.model),
					);
					if (choice !== undefined && !offered) throw invalid("args", `skydeck: ${NOT_OFFERED}`);
					const main = await mainModel(at, ctx);
					const near = main?.provider;
					const directed = choice ?? pick(rows ?? [], DIRECTED, near);
					const scout = pick(rows ?? [], SCOUTS, near);
					const conversation = await openAside(
						at,
						name,
						about,
						{
							directed,
							scout: scoutOf(kept.last) === undefined ? scout : undefined,
							held: async () => {
								for (const by = Date.now() + HOLD_MS; Date.now() < by; await pause(40)) {
									await kept.renew();
									if (scoutOf(kept.last) !== undefined) return;
								}
							},
						},
						ctx,
					);
					const model = directed ?? main ?? null;
					const its = (rows ?? []).find(({ provider }) => provider === model?.provider);
					return { conversation, model, provider: its?.name ?? "" };
				},
				pace: async ({ choice, slow }, ctx) => {
					if (slow !== undefined) {
						setSlow(choice, slow);
						return slow;
					}
					// Its conversation was just set to it, so the session holds it by now or in a moment.
					const its = ({ id, provider }: AnyOf) =>
						id === choice.model && (provider as string) === (choice.provider as string);
					const now = await kept.with((each) => each.getModels().some(its));
					const model = now?.getModels().find(its);
					if (model === undefined) throw new Error("the model isn't held");
					const timed = async (ask: string) => {
						const began = Date.now();
						await answerOf(now, model, "Answer with one word.", ask, READY_MS, ctx, 16);
						return Date.now() - began;
					};
					const seed = Date.now() % 100_000;
					const found = isSlow(await timed(`${seed}. Ready?`), await timed(`${unread(seed)}\nReady?`));
					setSlow(choice, found);
					return found;
				},
				failure: async ({ conversation }, ctx) => failureOf(beginning(), conversation, ctx),
				recent: async (ctx) => recent(beginning(), ctx),
				tell: async (summed, ctx) => {
					await placeSummary(beginning(), summed, ctx);
					return null;
				},
				closeAside: async (closing, ctx) => {
					await closeAside(beginning(), closing, ctx);
					return null;
				},
				think: async ({ ask }, ctx) => {
					const now = await kept.with((each) => scoutOf(each) !== undefined);
					const scout = scoutOf(now);
					// Said, not left as a silent nothing: that went unseen for a day.
					if (scout === undefined) throw new Error(`no scout among ${now?.getModels().length ?? 0} models`);
					return answerOf(now, scout, SCOUT_PROMPT, ask, THINK_MS, ctx);
				},
				keeps: async ({ said, rule }, ctx) => {
					const now = await kept.with((each) => scoutOf(each) !== undefined);
					const scout = scoutOf(now);
					if (scout === undefined) return "unknown";
					const answer = await answerOf(now, scout, KEEP_PROMPT, keepAsk(said, rule), KEEP_MS, ctx, 300).catch(
						() => "",
					);
					return answer === "" ? "unknown" : isYes(answer) ? "yes" : "no";
				},
				title: async ({ ask }, ctx) => {
					const now = await kept.with((each) => scoutOf(each) !== undefined);
					return titleOf(await answerOf(now, scoutOf(now) ?? cheapest(now), TITLE_PROMPT, ask, TITLE_MS, ctx));
				},
			};
		},
		{ admit: (_params, principal) => constant(principal.kind === "server" ? SERVER : NOT_SERVER) },
	);
}
