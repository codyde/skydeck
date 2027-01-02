// The computer on the page: its title and icon, its live view, and the two questions' forms (yes or no).
import { defineFacet, Pi, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ComputerIcon,
	command,
	PiSettings,
	pageHold,
	Recommended,
	requestForm,
	thingPage,
	workspacePage,
	workspaceView,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows, CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { composerPart, entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { COMPUTER_READ, ComputerScreen, SpokenBody } from "./computer-view.tsx";
import { UsesComputer } from "./computers-view.tsx";
import {
	AllowApp,
	AllowSteps,
	ComputerKind,
	ComputerView,
	HomeView,
	LiveBriefing,
	LiveSummary,
	Space,
	Spoken,
} from "./contract.ts";
import { GoLive } from "./go-live.tsx";
import { SkydeckHome } from "./home.tsx";
import { LiveBriefingLine, LiveSummaryCard } from "./live-card.tsx";
import { messages } from "./messages.ts";
import { skydeckPlugin } from "./plugin.ts";
import { SKYDECK_SECTION } from "./rail.tsx";
import { CommandsHold, GoLiveNow, OpenSettings, SECTION, SettingsRow, SkydeckSettings } from "./settings.tsx";
import { ProjectIcon, SkydeckIcon, SpaceIcon } from "./space-icon.tsx";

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
		kinds: [Project, Space],
	});
	workspacePage(self, Space, { title: messages.message("home"), icon: SpaceIcon, views: [{ id: HomeView }] });
	self.contribute(CodingRailSections, [SKYDECK_SECTION]);
	self.contribute(CodingRailRows, [{ kind: Project.name, icon: ProjectIcon }]);
	// "New Skydeck" in the sidebar's ⋯, and a Computer first in a chat's New…: the way in for someone who just installed this.
	self.contribute(Recommended, [
		{ place: Pi, kinds: [Space] },
		{ place: SessionWorkspace, kinds: [ComputerKind] },
	]);
	preferenceSection(self, {
		name: SECTION,
		title: messages.message("settingsTitle"),
		icon: SkydeckIcon,
		component: SkydeckSettings,
	});
	self.contribute(PiSettings, [
		{ slot: "this-pi", part: skydeckPlugin.id("settings"), order: 40, component: SettingsRow },
	]);
	for (const each of [OpenSettings, GoLiveNow]) command(self, each);
	pageHold(self, CommandsHold);
	// What was said on the Mac, as the person's message.
	composerPart(self, { slot: "footer", part: skydeckPlugin.id("uses"), component: UsesComputer });
	composerPart(self, { slot: "controls", part: skydeckPlugin.id("go-live"), component: GoLive });
	entryRenderer(self, Spoken, SpokenBody);
	entryRenderer(self, LiveSummary, LiveSummaryCard);
	entryRenderer(self, LiveBriefing, LiveBriefingLine);
	requestForm(self, AllowApp);
	requestForm(self, AllowSteps);
	self.contribute(Translations, messages.translations);
});
