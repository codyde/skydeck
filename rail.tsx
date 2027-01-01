// Skydeck's own group in Pi's sidebar: Go live, and under its fold the Skydeck folder as "Session logs" with its newest
// sessions. The rows are Pi's own, so their menus work as everywhere; the folder's usual row among the places is hidden,
// as this one stands for it. Without a Skydeck space nothing shows, and any further ones stay folders.
import { SideNavigation } from "@earendil-works/elanor-react";
import { bool, idOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
	ChevronRightIcon,
	ErrorLine,
	KeyboardArrowDownIcon,
	MonitoringIcon,
	plugin,
	SettingsIcon,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	usePageSlot,
	useThing,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import {
	type CodingRailSection,
	type RailModel,
	type RailRow,
	RailRowView,
} from "@earendil-works/pi-roam/v1/web/coding";
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { ComputerKind, HomeView, Space, VoicePage } from "./contract.ts";
import { messages } from "./messages.ts";
import { skydeckPlugin } from "./plugin.ts";
import styles from "./rail.module.css";
import { openSettings } from "./settings.tsx";
import { InGroup, SpaceIcon } from "./space-icon.tsx";

/** How many sessions show; the folder's page has them all. */
const FIRST = 8;
const NOWHERE = {};
const VOICE = ["mine", "live", "space"] as const;
const Open = plugin("skydeck").pageSlot<boolean>("rail", { initial: false, stored: { version: 1, schema: bool() } });

type Row = Extract<RailRow, { readonly kind: "workspace" }>;
const isPlace = (row: RailRow): row is Row => row.kind === "workspace" && row.presence.kind === "present";
/** A session has no icon: its name starts under the folder's. */
const NAMES = 2.4;
const depth = (of: number): CSSProperties => ({ "--rail-depth": of }) as CSSProperties;

export const SKYDECK_SECTION: CodingRailSection = {
	slot: "body",
	part: skydeckPlugin.id("rail"),
	// Under the pinned sessions, above Pi's own places, after the groups other plugins put there.
	order: 32,
	component: SkydeckRail,
};

function SkydeckRail({ root, model }: { readonly root: WorkspaceId; readonly model: RailModel }) {
	const answer = model.source.useLevel(root, model.rootPath);
	const voice = useHeld(VoicePage, NOWHERE, VOICE);
	const [ours, setOurs] = useState<ReadonlySet<WorkspaceId>>(new Set());
	const found = useCallback(
		(space: WorkspaceId, is: boolean) =>
			setOurs((now) => {
				if (now.has(space) === is) return now;
				const next = new Set(now);
				if (is) next.add(space);
				else next.delete(space);
				return next;
			}),
		[],
	);
	const places = answer.kind === "ready" ? model.level(answer.value).places.filter(isPlace) : [];
	// Its own spaces say so once their computer is known: one over SSH stays a folder, as nobody goes live there.
	const spaces = places.filter(({ workspace }) => ours.has(workspace));
	const talks = voice.kind === "ready" ? voice.held.data.space : "";
	const row = spaces.find(({ workspace }) => workspace === talks) ?? spaces[0];
	return (
		<>
			{places
				.filter(({ workspaceKind }) => workspaceKind === Project.name)
				.map(({ workspace }) => (
					<IsOld found={found} key={workspace} model={model} space={workspace} />
				))}
			{places
				.filter(({ workspaceKind }) => workspaceKind === Space.name)
				.map(({ workspace }) => (
					<IsHere found={found} key={workspace} space={workspace} />
				))}
			{row !== undefined && <Group key={row.workspace} model={model} row={row} voice={voice} />}
		</>
	);
}

/** Says whether a project is a Skydeck space from before 0.13: one that opens with Skydeck's page. */
function IsOld({
	space,
	model,
	found,
}: {
	readonly space: WorkspaceId;
	readonly model: RailModel;
	readonly found: (space: WorkspaceId, is: boolean) => void;
}) {
	const facts = model.source.useFacts(space);
	const opens = facts.kind === "ready" ? facts.value.opensWith : undefined;
	useEffect(() => {
		if (opens !== undefined) found(space, opens?.kind === "view" && opens.view === HomeView);
	}, [opens, found, space]);
	useEffect(() => () => found(space, false), [found, space]);
	return null;
}

const HOST = ["host"] as const;

/** Says whether a space's computer is this Mac. */
function IsHere({
	space,
	found,
}: {
	readonly space: WorkspaceId;
	readonly found: (space: WorkspaceId, is: boolean) => void;
}) {
	const things = useThings(space, { kind: ComputerKind, from: "here" });
	const row = things.kind === "ready" ? things.rows[0] : undefined;
	const hold = useThing(ComputerKind, space, row === undefined ? undefined : idOf(ComputerKind, row), HOST);
	// Without a computer it is still the space it was made as.
	const here =
		hold.kind === "ready"
			? hold.held.data.host === ""
			: things.kind === "ready" && row === undefined
				? true
				: undefined;
	useEffect(() => {
		if (here !== undefined) found(space, here);
	}, [here, found, space]);
	useEffect(() => () => found(space, false), [found, space]);
	return null;
}

function Group({
	row,
	model,
	voice,
}: {
	readonly row: Row;
	readonly model: RailModel;
	readonly voice: ReturnType<typeof useHeld<typeof VoicePage, typeof VOICE>>;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const action = useAction();
	const [open, setOpen] = usePageSlot(Open, row.workspace);
	const { workspace } = row;
	// A sheet of the script's own: the page's policy takes no inline style element.
	useLayoutEffect(() => {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(`[data-coding-item="${CSS.escape(workspace)}"] { display: none; }`);
		document.adoptedStyleSheets.push(sheet);
		return () => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== sheet);
		};
	}, [workspace]);
	const unfold = (next: boolean) => {
		setOpen(next);
		// One press shows the sessions: the folder in it opens along.
		if (next) model.toggle(workspace, true);
	};
	const page = voice.kind === "ready" ? voice.held : undefined;
	const live = page?.data.live === true;
	const ready = page?.data.mine === true;
	const goLive = () => {
		// Without voice, where it is turned on.
		if (page === undefined || !ready) return links.open({ kind: "workspace", workspace });
		void action.run((ctx) => page.plain.goLive({}, ctx));
	};
	return (
		<nav aria-label="Skydeck" className={styles.group} data-skydeck-rail={open ? "open" : "folded"}>
			<div className={`${styles.row} ${styles.head}`}>
				<button
					className={styles.title}
					data-skydeck-rail-home
					onClick={() => {
						if (!open) unfold(true);
						links.open({ kind: "workspace", workspace });
					}}
					type="button"
				>
					<span className={styles.lead}>
						<SpaceIcon />
					</span>
					<span className={styles.name}>Skydeck</span>
				</button>
				<button
					aria-label={t("settingsOpen")}
					className={`${styles.tool} ${styles.gear}`}
					data-skydeck-rail-settings
					onClick={openSettings}
					title={t("settingsOpen")}
					type="button"
				>
					<SettingsIcon />
				</button>
				<button
					aria-expanded={open}
					aria-label={t(open ? "railUnfold" : "railFold")}
					className={styles.tool}
					data-skydeck-rail-fold
					onClick={() => unfold(!open)}
					type="button"
				>
					{open ? <KeyboardArrowDownIcon /> : <ChevronRightIcon />}
				</button>
			</div>
			<button
				className={`${styles.row} ${styles.under} ${live ? styles.live : ""}`}
				data-skydeck-rail-live={live ? "on" : ""}
				disabled={live || action.pending}
				onClick={goLive}
				title={t(live ? "railLiveNote" : ready ? "railGoLiveNote" : "homeQuiet")}
				type="button"
			>
				<span className={styles.lead}>
					<MonitoringIcon />
				</span>
				<span className={styles.name}>{t(live ? "homeLiveState" : "railGoLive")}</span>
			</button>
			<ErrorLine text={action.error} />
			<Logs model={model} onArrive={() => unfold(true)} open={open} row={row} />
		</nav>
	);
}

/** The folder and its newest sessions. */
function Logs({
	row,
	model,
	open,
	onArrive,
}: {
	readonly row: Row;
	readonly model: RailModel;
	readonly open: boolean;
	readonly onArrive: () => void;
}) {
	const { t } = useMessages(messages);
	const answer = model.source.useLevel(row.workspace, row.path);
	const opening = model.state.useOpening(row.workspace);
	// Named for what it holds here, until the person calls it something else.
	const name = row.name === "Skydeck" ? t("railLogs") : row.name;
	const folder = useMemo(() => ({ ...row, name }), [row, name]);
	const sessions = answer.kind === "ready" ? model.level(answer.value).sessions : [];
	return (
		<>
			{sessions.map((each) => (
				<Arrival key={each.workspace} model={model} onArrive={onArrive} row={each} />
			))}
			{open && (
				<SideNavigation.Root style={depth(1)}>
					<SideNavigation.List>
						<SideNavigation.Item data-skydeck-rail-logs="">
							<InGroup value={true}>
								<RailRowView model={model} row={folder} />
							</InGroup>
							{opening !== "folded" && (
								<SideNavigation.Root style={depth(NAMES)}>
									<SideNavigation.List>
										{sessions.slice(0, FIRST).map((each) => (
											<SideNavigation.Item data-skydeck-rail-session="" key={each.workspace}>
												<RailRowView model={model} row={each} />
											</SideNavigation.Item>
										))}
									</SideNavigation.List>
								</SideNavigation.Root>
							)}
							{opening !== "folded" && answer.kind === "ready" && sessions.length === 0 && (
								<p className={styles.none}>{t("homeFirst")}</p>
							)}
						</SideNavigation.Item>
					</SideNavigation.List>
				</SideNavigation.Root>
			)}
		</>
	);
}

/** Opens the group when a session in it comes up on the page: its usual row is hidden. */
function Arrival({
	row,
	model,
	onArrive,
}: {
	readonly row: RailRow;
	readonly model: RailModel;
	readonly onArrive: () => void;
}) {
	const shown = model.state.useSelected(row);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only as it comes up, so a person may fold it after.
	useEffect(() => {
		if (shown) onArrive();
	}, [shown]);
	return null;
}
