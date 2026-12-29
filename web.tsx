// The computer on the page: its title and icon, its live view, and the two questions' forms (yes or no).
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ComputerIcon, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { composerPart, entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { COMPUTER_READ, ComputerScreen, SpokenBody } from "./computer-view.tsx";
import { AllowApp, AllowSteps, ComputerKind, ComputerView, LiveBriefing, LiveSummary, Spoken } from "./contract.ts";
import { GoLive } from "./go-live.tsx";
import { LiveBriefingLine, LiveSummaryCard } from "./live-card.tsx";
import { messages } from "./messages.ts";
import { skydeckPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	thingPage(self, ComputerKind, {
		title: messages.message("kindTitle"),
		icon: ComputerIcon,
		views: [
			{
				id: ComputerView,
				title: messages.message("view"),
				area: "main",
				component: ComputerScreen,
				read: COMPUTER_READ,
			},
		],
	});
	// What was said on the Mac, as the person's message.
	composerPart(self, { slot: "controls", part: skydeckPlugin.id("go-live"), component: GoLive });
	entryRenderer(self, Spoken, SpokenBody);
	entryRenderer(self, LiveSummary, LiveSummaryCard);
	entryRenderer(self, LiveBriefing, LiveBriefingLine);
	requestForm(self, AllowApp);
	requestForm(self, AllowSteps);
	self.contribute(Translations, messages.translations);
});
