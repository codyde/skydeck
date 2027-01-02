// Skydeck's settings where a person looks for settings: a section of their own, under "Your preferences", with the same
// controls as the Computer's page. The command menu, the sidebar, Skydeck's page and Pi's Settings all open it.
import { type IdOf, idOf, PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	type Command,
	ErrorLine,
	MonitoringIcon,
	SettingsIcon,
	useAction,
	useCommand,
	useHeld,
	useMessages,
	useThing,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { MeModalRoute, meRoute } from "@earendil-works/pi-roam/v1/web/chrome";
import { openModalRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { ComputerSettings, SETTINGS_READ } from "./computer-view.tsx";
import { ComputersCard } from "./computers-view.tsx";
import { ComputerKind, Space, VoicePage } from "./contract.ts";
import frost from "./frost.module.css";
import { messages } from "./messages.ts";
import { useOwnFonts } from "./own-fonts.ts";
import { skydeckPlugin } from "./plugin.ts";
import styles from "./settings.module.css";
import { SkydeckIcon } from "./space-icon.tsx";

/** The section's name: its piece of the address (`?modal=pi.chrome.me/skydeck`). */
export const SECTION = "skydeck";
export const openSettings = () => openModalRoute(MeModalRoute, [...meRoute.format({ kind: "section", name: SECTION })]);

const CHILDREN = ["children"] as const;
const VOICE = ["mine", "live", "space"] as const;
const NOWHERE = {};

/** The places Skydeck works from: the one live sessions go to first. */
function usePlaces(): { readonly ready: boolean; readonly places: readonly WorkspaceId[] } {
	const pi = useWorkspace(PI_WORKSPACE, CHILDREN);
	const voice = useHeld(VoicePage, NOWHERE, VOICE);
	const talks = voice.kind === "ready" ? voice.held.data.space : "";
	const rows = pi.kind === "ready" ? pi.held.data.children.rows : [];
	const spaces = rows.filter(({ kind, workspace }) => kind === Space.name || workspace === talks);
	return {
		ready: pi.kind === "ready" && voice.kind !== "loading",
		places: spaces.map(({ workspace }) => workspace).sort((a, b) => Number(b === talks) - Number(a === talks)),
	};
}

export function SkydeckSettings() {
	useOwnFonts();
	const { t } = useMessages(messages);
	const { ready, places } = usePlaces();
	if (!ready) return null;
	return (
		<div className={`${frost.frost} ${styles.section}`} data-skydeck-settings>
			{places.length === 0 && <p className={styles.none}>{t("settingsNone")}</p>}
			<ComputersCard settings />
			{places[0] !== undefined && <Place key={places[0]} workspace={places[0]} />}
		</div>
	);
}

/** What goes for the person rather than a computer: their voice, preferences and models. */
function Place({ workspace }: { readonly workspace: WorkspaceId }) {
	const things = useThings(workspace, { kind: ComputerKind, from: "here" });
	const row = things.kind === "ready" ? things.rows[0] : undefined;
	if (row === undefined) return null;
	return (
		<section className={styles.place}>
			<Computer computer={idOf(ComputerKind, row)!} workspace={workspace} />
		</section>
	);
}

function Computer({
	workspace,
	computer,
}: {
	readonly workspace: WorkspaceId;
	readonly computer: IdOf<typeof ComputerKind>;
}) {
	const hold = useThing(ComputerKind, workspace, computer, SETTINGS_READ);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready") return null;
	return <ComputerSettings held={hold.held} workspace={workspace} />;
}

/** Its row in Pi's Settings, for who looks there. */
export function SettingsRow() {
	const { t } = useMessages(messages);
	return <ActionRow Icon={SkydeckIcon} label={t("settingsOpen")} onChoose={openSettings} />;
}

export const OpenSettings: Command = {
	id: skydeckPlugin.id("settings"),
	title: messages.message("settingsOpen"),
	searchTerms: [messages.message("settingsTerms"), messages.message("preferences")],
	icon: SettingsIcon,
};
export const GoLiveNow: Command = {
	id: skydeckPlugin.id("go-live"),
	title: messages.message("commandGoLive"),
	searchTerms: [messages.message("homeGoLive")],
	icon: MonitoringIcon,
};

/** Runs them on every page: each only where it can be done. */
export function CommandsHold() {
	const action = useAction();
	const voice = useHeld(VoicePage, NOWHERE, VOICE);
	const page = voice.kind === "ready" ? voice.held : undefined;
	useCommand(OpenSettings, openSettings);
	useCommand(
		GoLiveNow,
		page?.data.mine === true && !page.data.live ? () => action.run((ctx) => page.plain.goLive({}, ctx)) : undefined,
	);
	return null;
}
