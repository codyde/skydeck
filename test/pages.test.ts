// Which pages of System Settings agents may use, and that the ones under Privacy are not taken for others of their name.
import assert from "node:assert/strict";
import { it } from "node:test";
import { everyday } from "../pages.ts";

it("lets in the everyday ones, and nothing that gives a permission", () => {
	for (const title of ["Sound", "Wi\u2011Fi", "Displays", "Desktop & Dock", "Appearance"])
		assert.ok(everyday(title, ""), title);
	for (const title of [
		"Privacy & Security",
		"Accessibility",
		"Full Disk Access",
		"Screen & System Audio Recording",
		"Automation",
		"Focus",
		"Network",
		"Sharing",
		"Login Items & Extensions",
		"Users & Groups",
		"Touch ID & Password",
		"Apple Account",
		"Lock Screen",
		"Ton",
		"",
	])
		assert.ok(!everyday(title, ""), title);
	assert.ok(everyday("Bluetooth", "AXHeading (My Devices)"));
	assert.ok(!everyday("Bluetooth", "Google Chrome\nZoom"), "who may use it, under Privacy");
});
