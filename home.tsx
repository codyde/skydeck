// The Skydeck space's own page: how to start talking, what the sessions there got done, and the window last seen.
import { type IdOf, idOf, type SelectionRow } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	ErrorLine,
	type Held,
	homePath,
	navigate,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	useSelection,
	useThing,
	useThings,
	useWorkspace,
	type WorkspaceViewProps,
} from "@earendil-works/pi-roam/v1/web";
import { Fragment, type ReactNode, useState } from "react";
import { Checklist, isReady } from "./computer-view.tsx";
import { ComputerKind, SpaceSessions, VoicePage } from "./contract.ts";
import frost from "./frost.module.css";
import { Button } from "./frost-button.tsx";
import styles from "./home.module.css";
import { hostName } from "./host-name.ts";
import { messages } from "./messages.ts";
import { useOwnFonts } from "./own-fonts.ts";
import { Preferences } from "./preferences.tsx";
import { dayOf } from "./recaps.ts";
import { RemoteNeeds } from "./remote-view.tsx";
import { PERSONS_OWN } from "./risk.ts";
import { openSettings } from "./settings.tsx";
import { isStandIn } from "./titles.ts";

const READ = [
	"paused",
	"apps",
	"shot",
	"activity",
	"full",
	"voice",
	"voiceNote",
	"setup",
	"recaps",
	"preferences",
	"host",
	"remote",
	"system",
] as const;
const VOICE = ["mine", "live"] as const;
const INFO = ["info"] as const;
const NOWHERE = {};
/** How many sessions show at first. */
const FIRST = 8;

type Computer = Held<typeof ComputerKind.contract, typeof READ>;

export function SkydeckHome({ workspace }: WorkspaceViewProps) {
	useOwnFonts();
	const things = useThings(workspace, { kind: ComputerKind, from: "here" });
	const row = things.kind === "ready" ? things.rows[0] : undefined;
	const hold = useThing(ComputerKind, workspace, row === undefined ? undefined : idOf(ComputerKind, row), READ);
	const { t } = useMessages(messages);
	if (things.kind === "ready" && row === undefined)
		return (
			<div className={`${frost.frost} ${styles.home}`} data-skydeck-home>
				<div className={styles.head}>
					<h1 className={styles.say}>{t("homeNoComputer")}</h1>
				</div>
				<Sessions recaps={[]} workspace={workspace} />
			</div>
		);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready") return null;
	return <Deck computer={idOf(ComputerKind, row!)!} held={hold.held} workspace={workspace} />;
}

function Deck({
	held,
	computer,
	workspace,
}: {
	readonly held: Computer;
	readonly computer: IdOf<typeof ComputerKind>;
	readonly workspace: WorkspaceViewProps["workspace"];
}) {
	const { apps, shot, activity, full, setup, recaps, preferences, host, remote, system } = held.data;
	const elsewhere = host !== "";
	const { edit } = held.can;
	const editing = useAction(held);
	const links = useLinks();
	const { t } = useMessages(messages);
	const voice = useHeld(VoicePage, NOWHERE, VOICE);
	const live = !elsewhere && voice.kind === "ready" && voice.held.data.live;
	return (
		<div
			className={`${frost.frost} ${styles.home} ${live ? styles.live : ""}`}
			data-skydeck-home={live ? "live" : ""}
		>
			{elsewhere && remote !== "ready" ? (
				<div className={styles.head}>
					<RemoteNeeds fix={edit?.fixRemote} host={host} state={remote} system={system} />
				</div>
			) : elsewhere || isReady(setup) || setup.driver === "unknown" ? (
				<Head held={held} voice={voice} workspace={workspace} />
			) : (
				<div className={styles.head}>
					<Checklist
						allow={edit && ((which) => void editing.run((ctx) => edit.allowDriver({ which }, ctx)))}
						install={edit && (() => void editing.run((ctx) => edit.installDriver({}, ctx)))}
						pending={editing.pending}
						setup={setup}
					/>
					<ErrorLine text={editing.error} />
				</div>
			)}
			<div className={styles.body}>
				<Sessions elsewhere={elsewhere} live={live} recaps={recaps} workspace={workspace} />
				{shot !== null && (
					<figure className={`${frost.card} ${styles.window}`}>
						<h2 className={frost.bar}>
							{t("homeLast")}
							{live && <span className={`${frost.state} ${frost.on}`}>{t("homeLiveState")}</span>}
						</h2>
						<div className={styles.stage}>
							<div className={styles.frame}>
								<img alt={t("screenshot", shot.app)} src={`data:image/jpeg;base64,${shot.image}`} />
								{shot.mark !== null && (
									<span
										className={styles.ring}
										style={{ left: `${shot.mark.x * 100}%`, top: `${shot.mark.y * 100}%` }}
									/>
								)}
							</div>
						</div>
						<figcaption className={styles.caption}>
							{shot.title === "" ? shot.app : `${shot.app}, ${shot.title}`}
							{activity[0] !== undefined && ` · ${timeOf(activity[0].at)}`}
						</figcaption>
					</figure>
				)}
			</div>
			<div className={styles.below}>
				<Preferences edit={edit} elsewhere={elsewhere} preferences={preferences} />
			</div>
			<div className={styles.foot}>
				<span>
					{full
						? t(elsewhere ? "remoteFull" : "homeFull")
						: elsewhere
							? t("remoteAsks")
							: t(
									"homeApps",
									apps.map(({ name }) => name),
								)}
				</span>
				{elsewhere && !full && edit !== undefined && (
					<Button
						data-skydeck-stop-asking
						onClick={() => editing.run((ctx) => edit.setFull({ full: true }, ctx))}
						pending={editing.pending}
						title={PERSONS_OWN}
					>
						{t("remoteStopAsking")}
					</Button>
				)}
				<a className={frost.button} href={links.href({ kind: "thing", workspace, thing: computer })}>
					{t("activity")}
				</a>
			</div>
		</div>
	);
}

type VoiceHold = ReturnType<typeof useHeld<typeof VoicePage, typeof VOICE>>;

/** What to do now: one sentence, and the button that does it. */
function Head({
	held,
	voice,
	workspace,
}: {
	readonly held: Computer;
	readonly voice: VoiceHold;
	readonly workspace: WorkspaceViewProps["workspace"];
}) {
	const { paused, voice: on, voiceNote, host } = held.data;
	const at = useWorkspace(workspace, INFO);
	const { control, edit } = held.can;
	const action = useAction(held);
	const { t } = useMessages(messages);
	const page = voice.kind === "ready" ? voice.held : undefined;
	const { say, note, act } = ((): { say: ReactNode; note: string; act?: ReactNode } => {
		if (paused)
			return {
				say: t("homeStopped"),
				note: t("homeStoppedNote"),
				act: control && (
					<Button
						data-skydeck-home-resume
						hierarchy="primary"
						onClick={() => action.run((ctx) => control.setPaused({ paused: false }, ctx))}
						pending={action.pending}
					>
						{t("resume")}
					</Button>
				),
			};
		if (host !== "")
			return {
				say: t("remoteSay", at.kind === "ready" ? at.held.data.info.name : hostName(host)),
				note: t("remoteSayNote"),
			};
		if (page?.data.live) return { say: t("homeLive"), note: t("homeLiveNote") };
		if (!on)
			return {
				say: t("homeQuiet"),
				note: t("homeQuietNote"),
				act: edit && (
					<Button
						data-skydeck-home-voice
						hierarchy="primary"
						onClick={() => action.run((ctx) => edit.setVoice({ voice: true }, ctx))}
						pending={action.pending}
					>
						{t("voiceTurnOn")}
					</Button>
				),
			};
		if (voiceNote !== "") return { say: voiceNote === "starting" ? t("voiceStarting") : voiceNote, note: "" };
		return {
			say: <Keyed text={t("homeReady")} />,
			note: t("homeReadyNote"),
			act: page?.data.mine && (
				<Button
					data-skydeck-home-live
					hierarchy="primary"
					onClick={() => action.run((ctx) => page.plain.goLive({}, ctx))}
					pending={action.pending}
				>
					{t("homeGoLive")}
				</Button>
			),
		};
	})();
	return (
		<header className={styles.head}>
			<h1 className={styles.say}>{say}</h1>
			{note !== "" && <p className={styles.note}>{note}</p>}
			<div className={styles.actions}>
				{act}
				{(host !== "" || page?.data.live !== true) && (
					<Button
						data-skydeck-home-type
						hierarchy={host !== "" && !paused ? "primary" : "secondary"}
						onClick={() => navigate(homePath(["~new", workspace], CodingApp))}
					>
						{t(host === "" ? "homeType" : "remoteType")}
					</Button>
				)}
				<Button data-skydeck-home-settings hierarchy="tertiary" onClick={openSettings}>
					{t("homeSettings")}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</header>
	);
}

/** A sentence with the shortcut in it (`{keys}`) drawn as keys. */
function Keyed({ text }: { readonly text: string }) {
	const [before, after] = text.split("{keys}");
	return (
		<>
			{before}
			<span className={styles.keys}>
				<kbd title="Control">⌃</kbd>
				<kbd title="Option">⌥</kbd>
				<kbd>Space</kbd>
			</span>
			{after}
		</>
	);
}

type Recap = Computer["data"]["recaps"][number];

/** The sessions here, newest first, each with what came of it. */
function Sessions({
	workspace,
	recaps,
	live = false,
	elsewhere = false,
}: {
	/** Whether its computer is another than this Mac. */
	readonly elsewhere?: boolean;
	/** Whether a live session runs: its thread is the newest. */
	readonly live?: boolean;
	readonly workspace: WorkspaceViewProps["workspace"];
	readonly recaps: readonly Recap[];
}) {
	const hold = useSelection(SpaceSessions, { workspace });
	const links = useLinks();
	const action = useAction();
	const { t } = useMessages(messages);
	const [whole, setWhole] = useState(false);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready") return null;
	const now = Date.now();
	// The rest at a press: what is below stays in reach.
	const shown = whole ? hold.rows : hold.rows.slice(0, FIRST);
	const more = hold.moreAfter || shown.length < hold.rows.length;
	const days = (["today", "yesterday", "earlier"] as const)
		.map((day) => ({ day, rows: shown.filter((row) => dayOf(row.touchedAt, now) === day) }))
		.filter(({ rows }) => rows.length > 0);
	return (
		<section className={frost.card}>
			<h2 className={frost.bar}>{t("homeSessions")}</h2>
			{days.length === 0 && (
				<div className={styles.empty}>
					<h3>{t("homeFirst")}</h3>
					<p className={styles.note}>{t(elsewhere ? "remoteFirstNote" : "homeFirstNote")}</p>
				</div>
			)}
			{days.map(({ day, rows }) => (
				<Fragment key={day}>
					<h3 className={styles.day}>{t(day)}</h3>
					<ul className={styles.list}>
						{rows.map((row) => (
							<Session
								day={day}
								href={links.href({ kind: "workspace", workspace: row.row as WorkspaceViewProps["workspace"] })}
								key={row.row}
								name={
									isStandIn(row.name) ? t(live && row === hold.rows[0] ? "homeThis" : "homeUnnamed") : row.name
								}
								recap={recaps.find(({ session }) => session === (row.row as string))}
								row={row}
							/>
						))}
					</ul>
				</Fragment>
			))}
			{more && (
				<div className={styles.more}>
					<Button
						onClick={() => {
							if (whole) void action.run((ctx) => hold.more(ctx));
							else setWhole(true);
						}}
						pending={action.pending}
					>
						{t("homeMore")}
					</Button>
				</div>
			)}
		</section>
	);
}

function Session({
	row,
	name,
	recap,
	href,
	day,
}: {
	readonly row: Pick<SelectionRow, "touchedAt">;
	readonly name: string;
	readonly recap: Recap | undefined;
	readonly href: string;
	readonly day: "today" | "yesterday" | "earlier";
}) {
	return (
		<li>
			<a className={styles.row} data-skydeck-home-session href={href}>
				<span className={styles.name}>{name}</span>
				<time className={styles.time} dateTime={new Date(row.touchedAt).toISOString()}>
					{day === "earlier" ? dateOf(row.touchedAt) : timeOf(row.touchedAt)}
				</time>
				{recap !== undefined && recap.line !== "" && <span className={styles.recap}>{recap.line}</span>}
			</a>
		</li>
	);
}

const timeOf = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const dateOf = (at: number) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
