// What a refusal says to the person, from what accounts really answer: what is wrong, and whether trying again helps.
import assert from "node:assert/strict";
import { it } from "node:test";
import { refusalOf } from "../refusals.ts";

it("says what is wrong in the person's words, and knows what passes by itself", () => {
	for (const [detail, words, stays] of [
		[
			"402 : gateway account balance is insufficient: $0.00 available (insufficient_balance)",
			/Beacon is out of credit/,
			true,
		],
		["400 Your credit balance is too low to access the API", /out of credit/, true],
		["429 You exceeded your current quota, please check your plan and billing details", /out of credit/, true],
		["401 invalid x-api-key", /sign in again/, true],
		["429 rate_limit_error: requests per minute quota reached", /too busy/, false],
		["529 overloaded_error", /too busy/, false],
		["connect ECONNREFUSED 127.0.0.1:1234", /can't be reached/, false],
		["something else", /The model at Beacon didn't answer/, false],
	] as const) {
		const found = refusalOf({ reason: "model_error", detail }, "Beacon");
		assert.match(found.text, words, detail);
		assert.equal(found.stays, stays, detail);
		assert.ok(!found.text.includes("$"), "never the account's own words");
	}
	assert.match(refusalOf({ reason: "no_model", detail: "x" }, "").text, /isn't available/);
});
