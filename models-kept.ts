// The session's models as last lent, asked for again when they may have changed: Pi makes a new list each time. A
// session holds only the models its conversations were set to (`aside.ts` sees to the scout's), so one it lacks now may
// be there a moment later. Pure, but for the clock it is given.

type Listed = { getModels(): readonly { readonly id: string }[] };

/** How long a list with what is needed is taken as it is. */
export const KEEP_MS = 60_000;
/** How soon one without it is asked for again: a session without that model at all isn't asked at each word. */
export const AGAIN_MS = 400;

export class KeptModels<M extends Listed> {
	#models: M | undefined;
	#at = Number.NEGATIVE_INFINITY;
	#under: Promise<void> | undefined;
	readonly #lend: () => Promise<M | undefined>;
	readonly #now: () => number;

	constructor(lend: () => Promise<M | undefined>, now: () => number = Date.now) {
		this.#lend = lend;
		this.#now = now;
	}

	get last(): M | undefined {
		return this.#models;
	}

	/** The models, with one that `wanted` says yes to if the session has any. */
	async with(wanted: (models: M) => boolean = () => true): Promise<M | undefined> {
		const models = this.#models;
		const has = models !== undefined && models.getModels().length > 0 && wanted(models);
		if (this.#now() - this.#at < (has ? KEEP_MS : AGAIN_MS)) return models;
		await this.renew();
		return this.#models;
	}

	/** Asks for them anew: once for all who ask meanwhile. */
	renew(): Promise<void> {
		this.#under ??= (async () => {
			try {
				// None lent (the session is closing): what was known stays.
				this.#models = (await this.#lend()) ?? this.#models;
				this.#at = this.#now();
			} finally {
				this.#under = undefined;
			}
		})();
		return this.#under;
	}
}
