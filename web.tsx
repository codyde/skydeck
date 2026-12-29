// The computer on the page: its title and icon, its live view, and the two questions' forms (yes or no).
import { defineFacet, Pi, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ComputerIcon, Recommended, requestForm, thingPage, workspaceView } from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows } from "@earendil-works/pi-roam/v1/web/coding";
import { composerPart, entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { COMPUTER_READ, ComputerScreen, SpokenBody } from "./computer-view.tsx";
import {
	AllowApp,
	AllowSteps,
	ComputerKind,
	ComputerView,
	HomeView,
	LiveBriefing,
	LiveSummary,
	Spoken,
} from "./contract.ts";
import { GoLive } from "./go-live.tsx";
import { SkydeckHome } from "./home.tsx";
import { LiveBriefingLine, LiveSummaryCard } from "./live-card.tsx";
import { messages } from "./messages.ts";
import { skydeckPlugin } from "./plugin.ts";
import { ProjectIcon } from "./space-icon.tsx";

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
	workspaceView(self, {
		id: HomeView,
		title: messages.message("home"),
		component: SkydeckHome,
		kinds: [Project],
	});
	self.contribute(CodingRailRows, [{ kind: Project.name, icon: ProjectIcon }]);
	// "New Computer" in the sidebar's ⋯, and first in a chat's New…: the way in for someone who just installed this.
	self.contribute(Recommended, [
		{ place: Pi, kinds: [ComputerKind] },
		{ place: SessionWorkspace, kinds: [ComputerKind] },
	]);
	// What was said on the Mac, as the person's message.
	composerPart(self, { slot: "controls", part: skydeckPlugin.id("go-live"), component: GoLive });
	entryRenderer(self, Spoken, SpokenBody);
	entryRenderer(self, LiveSummary, LiveSummaryCard);
	entryRenderer(self, LiveBriefing, LiveBriefingLine);
	requestForm(self, AllowApp);
	requestForm(self, AllowSteps);
	self.contribute(Translations, messages.translations);
});
