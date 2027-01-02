// A computer's live view: Stop always at the top, what the agent last saw with a dot where it last clicked, the allowed
// apps, what needs a yes, and what it did.
import { Stack, Text } from "@earendil-works/elanor-react";
import { Pi } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	type Held,
	navigate,
	type ThingViewProps,
	useAction,
	useMessages,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { MeModalRoute, meRoute } from "@earendil-works/pi-roam/v1/web/chrome";
import { openModalRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import type { CSSProperties } from "react";
import type { ComputerKind, SetupState, Switch } from "./contract.ts";
import frost from "./frost.module.css";
import { Button } from "./frost-button.tsx";
import { messages } from "./messages.ts";
import { ModelMenu } from "./model-menu.tsx";
import { useOwnFonts } from "./own-fonts.ts";
import { Preferences } from "./preferences.tsx";
import { RemoteNeeds } from "./remote-view.tsx";
import { PERSONS_OWN } from "./risk.ts";

export const COMPUTER_READ = [
	"paused",
	"ask",
	"apps",
	"shot",
	"activity",
	"full",
	"voice",
	"voiceNote",
	"place",
	"setup",
	"preferences",
	"steer",
	"model",
	"host",
	"remote",
	"system",
	"called",
] as const;

export const SETTINGS_READ = [
	"ask",
	"apps",
	"full",
	"voice",
	"voiceNote",
	"place",
	"preferences",
	"steer",
	"model",
	"host",
] as const;

const INFO = ["info"] as const;

const PAGE: CSSProperties = {
	height: "100%",
	overflow: "auto",
	padding: "16px max(16px, 100% - 760px) 16px 16px",
	boxSizing: "border-box",
};
const ROW: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" };
const FRAME: CSSProperties = { position: "relative", alignSelf: "flex-start", maxWidth: "100%", lineHeight: 0 };
const PICTURE: CSSProperties = { maxWidth: "100%", maxHeight: "60vh", borderRadius: 8 };
const DOT: CSSProperties = {
	position: "absolute",
	width: 18,
	height: 18,
	margin: "-9px 0 0 -9px",
	borderRadius: "50%",
	border: "3px solid var(--sd-accent)",
	boxShadow: "0 0 0 1px rgb(0 0 0 / 40%)",
	pointerEvents: "none",
};

export function ComputerScreen({ held, workspace }: ThingViewProps<typeof ComputerKind, typeof COMPUTER_READ>) {
	const { paused, shot, activity, place, setup, host, remote, system, called } = held.data;
	const elsewhere = host !== "";
	const { control, edit } = held.can;
	useOwnFonts();
	// In Pi itself every chat has it, and its live sessions have no place of their own yet.
	const at = useWorkspace(workspace, INFO);
	const shared = at.kind === "ready" && at.held.data.info.kind === Pi.name;
	// Stop has its own action: nothing else under way ever holds it back.
	const stopping = useAction(held);
	const editing = useAction(held);
	const { t } = useMessages(messages);
	const setUp = async () => {
		if (edit === undefined) return;
		const result = await editing.run((ctx) => edit.setUpSpace({}, ctx));
		if (result?.kind === "done") navigate(`/at/w/${result.value}`);
	};
	return (
		<div className={frost.frost} style={PAGE} data-skydeck>
			<Stack gap="medium">
				<div style={ROW}>
					{control !== undefined && (
						<Button
							data-skydeck-stop
							hierarchy={paused ? "primary" : "secondary"}
							pending={stopping.pending}
							onClick={() => stopping.run((ctx) => control.setPaused({ paused: !paused }, ctx))}
						>
							{t(paused ? "resume" : "stop")}
						</Button>
					)}
					{(paused || (elsewhere ? remote === "ready" : isReady(setup))) && (
						<Text>{t(paused ? "stopped" : "running")}</Text>
					)}
				</div>
				<ErrorLine text={stopping.error} />
				{elsewhere ? (
					<RemoteNeeds fix={edit?.fixRemote} host={host} state={remote} system={system} />
				) : (
					<Checklist
						setup={setup}
						pending={editing.pending}
						install={edit && (() => void editing.run((ctx) => edit.installDriver({}, ctx)))}
						allow={edit && ((which) => void editing.run((ctx) => edit.allowDriver({ which }, ctx)))}
					/>
				)}
				{shot === null ? (
					<Text>{t("nothingYet")}</Text>
				) : (
					<Stack gap="xSmall">
						<Text>{shot.title === "" ? shot.app : `${shot.app} · ${shot.title}`}</Text>
						<div style={FRAME}>
							<img
								alt={t("screenshot", shot.app)}
								src={`data:image/jpeg;base64,${shot.image}`}
								style={PICTURE}
							/>
							{shot.mark !== null && (
								<span style={{ ...DOT, left: `${shot.mark.x * 100}%`, top: `${shot.mark.y * 100}%` }} />
							)}
						</div>
					</Stack>
				)}
				<ErrorLine text={editing.error} />
				<Text>{`${t("uses")} ${called}`}</Text>
				<div style={ROW}>
					<Button
						data-skydeck-view-settings
						hierarchy="secondary"
						onClick={() =>
							openModalRoute(MeModalRoute, [...meRoute.format({ kind: "section", name: "skydeck" })])
						}
					>
						{t("settingsOpen")}
					</Button>
				</div>
				{!elsewhere && isReady(setup) && (
					<details data-skydeck-more>
						<summary>{t("advanced")}</summary>
						<Stack gap="medium">
							{place === "space" && !shared ? (
								<Text>{t("spaceHere")}</Text>
							) : (
								edit !== undefined && (
									<Stack gap="xSmall">
										<strong>{t("space")}</strong>
										<Text>{t(place === "space" ? "spaceOfferShared" : "spaceOffer")}</Text>
										<div style={ROW}>
											<Button
												data-skydeck-space
												hierarchy="secondary"
												pending={editing.pending}
												onClick={setUp}
											>
												{t("spaceSetUp")}
											</Button>
										</div>
									</Stack>
								)
							)}
							<ComputerSettings held={held} workspace={workspace} />
						</Stack>
					</details>
				)}
				{activity.length > 0 && (
					<Stack gap="xSmall">
						<strong>{t("activity")}</strong>
						{activity.map((entry) => (
							<Text key={entry.id}>
								{`${entry.ok ? "✓" : "✕"} ${new Date(entry.at).toLocaleTimeString()}  ${entry.text}`}
							</Text>
						))}
					</Stack>
				)}
			</Stack>
		</div>
	);
}

/** What a person sets of a computer: on its own page, and in their settings (`settings.tsx`). */
export function ComputerSettings({
	held,
	workspace,
}: {
	readonly held: Held<typeof ComputerKind.contract, typeof SETTINGS_READ>;
	readonly workspace: ThingViewProps<typeof ComputerKind>["workspace"];
}) {
	const { voice, voiceNote, place, preferences, steer, model, host } = held.data;
	const elsewhere = host !== "";
	const { edit } = held.can;
	const models = useSessionModels(workspace, place === "space" ? "new" : "own");
	const editing = useAction(held);
	const { t } = useMessages(messages);
	return (
		<Stack gap="medium">
			{!elsewhere && (
				<Stack gap="xSmall">
					<strong>{t("voice")}</strong>
					<Text>
						{voice ? (voiceNote === "starting" ? t("voiceStarting") : voiceNote || t("voiceOn")) : t("voiceOff")}
					</Text>
					{edit !== undefined && (
						<div style={ROW}>
							<Button
								data-skydeck-voice={voice ? "on" : "off"}
								hierarchy="secondary"
								pending={editing.pending}
								onClick={() => editing.run((ctx) => edit.setVoice({ voice: !voice }, ctx))}
							>
								{t(voice ? "voiceTurnOff" : "voiceTurnOn")}
							</Button>
						</div>
					)}
				</Stack>
			)}
			<ErrorLine text={editing.error} />
			<Preferences edit={edit} elsewhere={elsewhere} preferences={preferences} />
			{!elsewhere && (
				<details data-skydeck-advanced>
					<summary>{t("advanced")}</summary>
					<Stack gap="medium">
						<Stack gap="xSmall">
							<strong>{t("model")}</strong>
							<Text>{t(model === null ? "modelAuto" : "modelOwn")}</Text>
							<div data-skydeck-model style={ROW}>
								<ModelMenu
									onChange={edit && ((next) => void editing.run((ctx) => edit.setModel({ model: next }, ctx)))}
									rows={models.kind === "ready" ? models.rows : undefined}
									value={model}
								/>
							</div>
							<ErrorLine
								text={
									models.kind === "failed"
										? models.error
										: models.kind === "unavailable"
											? models.why
											: undefined
								}
							/>
						</Stack>
						<Stack gap="xSmall">
							<strong>{t("steer")}</strong>
							<Text>{t(steer ? "steerOn" : "steerOff")}</Text>
							{edit !== undefined && (
								<div style={ROW}>
									<Button
										data-skydeck-steer={steer ? "on" : "off"}
										hierarchy="secondary"
										pending={editing.pending}
										onClick={() => editing.run((ctx) => edit.setSteer({ steer: !steer }, ctx))}
										title={PERSONS_OWN}
									>
										{t(steer ? "steerTurnOff" : "steerTurnOn")}
									</Button>
								</div>
							)}
						</Stack>
					</Stack>
				</details>
			)}
		</Stack>
	);
}

export const isReady = ({ driver, accessibility, screen }: SetupState) => driver === "ready" && accessibility && screen;

/** What this Mac still needs, one thing at a time; nothing once it has it all. */
export function Checklist({
	setup,
	pending,
	install,
	allow,
}: {
	readonly setup: SetupState;
	readonly pending: boolean;
	readonly install: (() => void) | undefined;
	readonly allow: ((which: Switch) => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const { driver, accessibility, screen } = setup;
	if (driver === "unknown" || isReady(setup)) return null;
	if (driver === "unsupported") return <Text>{t("setupUnsupported")}</Text>;
	const has = driver === "ready";
	const steps = [
		{ id: "driver", done: has, open: !has, title: t("setupDriver"), note: t("setupDriverNote"), act: install },
		{
			id: "accessibility",
			done: accessibility,
			open: has && !accessibility,
			title: t("setupAccessibility"),
			note: t("setupAccessibilityNote"),
			act: allow && (() => allow("accessibility")),
		},
		{
			id: "screen",
			done: screen,
			open: has && accessibility && !screen,
			title: t("setupScreen"),
			note: t("setupScreenNote"),
			act: allow && (() => allow("screen")),
		},
	];
	return (
		<div data-skydeck-setup>
			<Stack gap="small">
				<strong>{t("setupTitle")}</strong>
				<Text>{t("setupWhy")}</Text>
				{steps.map(({ id, done, open, title, note, act }, index) => (
					<Stack gap="xSmall" key={id}>
						<Text>{`${done ? "✓" : `${index + 1}.`} ${title}`}</Text>
						{open && <Text>{note}</Text>}
						{open && act !== undefined && (
							<div style={ROW}>
								<Button
									data-skydeck-setup-step={id}
									hierarchy="primary"
									pending={pending || driver === "installing"}
									onClick={act}
								>
									{t(
										id !== "driver"
											? "setupOpen"
											: driver === "installing"
												? "setupInstalling"
												: "setupInstall",
									)}
								</Button>
							</div>
						)}
					</Stack>
				))}
			</Stack>
		</div>
	);
}

/** What a person said to the Mac, in the transcript. */
export function SpokenBody({
	entry,
}: {
	readonly entry: { readonly data: { readonly text: string; readonly typed?: boolean } };
}) {
	const { t } = useMessages(messages);
	const { text, typed } = entry.data;
	return <p title={t(typed ? "typed" : "spoken")}>{typed ? text : `🎙 ${text}`}</p>;
}
