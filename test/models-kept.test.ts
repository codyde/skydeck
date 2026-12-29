// The models a session has, as they come: a list from its first moment is never kept for good.
import assert from "node:assert/strict";
import { it } from "node:test";
import { AGAIN_MS, KEEP_MS, KeptModels } from "../models-kept.ts";

const list = (...ids: string[]) => ({ getModels: () => ids.map((id) => ({ id })) });
type List = ReturnType<typeof list>;
const has = (id: string) => (models: List) => models.getModels().some((each) => each.id === id);

it("asks again while the model it needs is missing, and keeps the list once it is there", async () => {
	// A new session holds its own model alone; another joins once a conversation is set to it, in a new list.
	let now = 0;
	let lent: List | undefined = list("big");
	let times = 0;
	const kept = new KeptModels<List>(
		async () => {
			times += 1;
			return lent;
		},
		() => now,
	);
	assert.ok(!has("small")((await kept.with(has("small")))!));
	lent = list("big", "small");
	// Not at every word: a session may not have it at all.
	await kept.with(has("small"));
	assert.equal(times, 1);
	now += AGAIN_MS;
	assert.ok(has("small")((await kept.with(has("small")))!), "found once it is there");
	assert.equal(times, 2);
	now += KEEP_MS - 1;
	await kept.with(has("small"));
	assert.equal(times, 2, "kept while it has what is needed");
	now += 1;
	await kept.with(has("small"));
	assert.equal(times, 3, "and read again now and then: a provider may have left");
});

it("asks once for all who ask at once, and keeps what it had when none are lent", async () => {
	let times = 0;
	let lent: List | undefined = list("small");
	const kept = new KeptModels<List>(async () => {
		times += 1;
		await new Promise((resolve) => setTimeout(resolve, 5));
		return lent;
	});
	await Promise.all([kept.renew(), kept.with(), kept.with()]);
	assert.equal(times, 1);
	lent = undefined;
	await kept.renew();
	assert.ok(has("small")(kept.last!));
});
