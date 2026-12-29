// A computer's live view: Stop always at the top, what the agent last saw with a dot where it last clicked, the allowed
// apps, what needs a yes, and what it did.
import { Button, Input, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, navigate, type ThingViewProps, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type CSSProperties, useState } from "react";
import type { Ask, ComputerKind } from "./contract.ts";
import { messages } from "./messages.ts";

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
] as const;

const ASKS: readonly Ask[] = ["risky", "every", "never"];

const PAGE: CSSProperties = { height: "100%", overflow: "auto", padding: 16, boxSizing: "border-box" };
const ROW: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" };
const FRAME: CSSProperties = { position: "relative", alignSelf: "flex-start", maxWidth: "100%", lineHeight: 0 };
const PICTURE: CSSProperties = { maxWidth: "100%", maxHeight: "60vh", borderRadius: 8 };
const DOT: CSSProperties = {
	position: "absolute",
	width: 18,
	height: 18,
	margin: "-9px 0 0 -9px",
	borderRadius: "50%",
	border: "2px solid white",
	background: "rgb(230 60 40 / 70%)",
	boxShadow: "0 0 0 1px rgb(0 0 0 / 40%)",
	pointerEvents: "none",
};

export function ComputerScreen({ held }: ThingViewProps<typeof ComputerKind, typeof COMPUTER_READ>) {
	const { paused, ask, apps, shot, activity, full, voice, voiceNote, place } = held.data;
	const { control, edit } = held.can;
	// Stop has its own action: nothing else under way ever holds it back.
	const stopping = useAction(held);
	const editing = useAction(held);
	const { t } = useMessages(messages);
	const [name, setName] = useState("");
	const add = async () => {
		if (edit === undefined || name.trim() === "") return;
		const result = await editing.run((ctx) => edit.addApp({ app: name.trim() }, ctx));
		if (result?.kind === "done") setName("");
	};
	const setUp = async () => {
		if (edit === undefined) return;
		const result = await editing.run((ctx) => edit.setUpSpace({}, ctx));
		if (result?.kind === "done") navigate(`/at/w/${result.value}`);
	};
	return (
		<div style={PAGE} data-skydeck>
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
					<Text>{t(paused ? "stopped" : "running")}</Text>
				</div>
				<ErrorLine text={stopping.error} />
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
				{place === "space" ? (
					<Text>{t("spaceHere")}</Text>
				) : (
					edit !== undefined && (
						<Stack gap="xSmall">
							<strong>{t("space")}</strong>
							<Text>{t("spaceOffer")}</Text>
							<div style={ROW}>
								<Button data-skydeck-space hierarchy="secondary" pending={editing.pending} onClick={setUp}>
									{t("spaceSetUp")}
								</Button>
							</div>
						</Stack>
					)
				)}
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
				<Stack gap="xSmall">
					<strong>{t("full")}</strong>
					<Text>{t(full ? "fullOn" : "fullOff")}</Text>
					{edit !== undefined && (
						<div style={ROW}>
							<Button
								data-skydeck-full={full ? "on" : "off"}
								hierarchy="secondary"
								pending={editing.pending}
								onClick={() => editing.run((ctx) => edit.setFull({ full: !full }, ctx))}
							>
								{t(full ? "turnOff" : "turnOn")}
							</Button>
						</div>
					)}
				</Stack>
				{!full && (
					<>
						<Stack gap="xSmall">
							<strong>{t("apps")}</strong>
							{apps.length === 0 && <Text>{t("noApps")}</Text>}
							{apps.map((app) => (
								<div key={app.bundle} style={ROW}>
									<Text>{app.name}</Text>
									{edit !== undefined && (
										<Button
											aria-label={`${t("remove")} ${app.name}`}
											hierarchy="tertiary"
											onClick={() => editing.run((ctx) => edit.removeApp({ bundle: app.bundle }, ctx))}
										>
											{t("remove")}
										</Button>
									)}
								</div>
							))}
							{edit !== undefined && (
								<form
									style={ROW}
									onSubmit={(event) => {
										event.preventDefault();
										void add();
									}}
								>
									<Input
										aria-label={t("addApp")}
										placeholder={t("addApp")}
										value={name}
										onChange={(event) => setName(event.currentTarget.value)}
									/>
									<Button hierarchy="secondary" pending={editing.pending} type="submit">
										{t("add")}
									</Button>
								</form>
							)}
						</Stack>
						<Stack gap="xSmall">
							<strong>{t("approvals")}</strong>
							<div style={ROW}>
								{ASKS.map((each) => (
									<Button
										aria-pressed={ask === each}
										data-skydeck-ask={each}
										disabled={edit === undefined}
										hierarchy={ask === each ? "primary" : "tertiary"}
										key={each}
										onClick={() => edit && editing.run((ctx) => edit.setAsk({ ask: each }, ctx))}
									>
										{t(each)}
									</Button>
								))}
							</div>
							{ask === "never" && <Text>{t("neverNote")}</Text>}
						</Stack>
					</>
				)}
				<ErrorLine text={editing.error} />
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

/** What a person said to the Mac, in the transcript. */
export function SpokenBody({ entry }: { readonly entry: { readonly data: { readonly text: string } } }) {
	const { t } = useMessages(messages);
	return <p title={t("spoken")}>{`🎙 ${entry.data.text}`}</p>;
}
