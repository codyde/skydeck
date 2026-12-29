// A live session in transcripts: its summary as a card in the main chat, opening the conversation it was had in, and the
// line that conversation begins with.
import { Stack } from "@earendil-works/elanor-react";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { navigate, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useOpenConversation } from "@earendil-works/pi-roam/v1/web/transcript";
import type { CSSProperties } from "react";
import frost from "./frost.module.css";
import { Button } from "./frost-button.tsx";
import { messages } from "./messages.ts";

const CARD: CSSProperties = {
	border: "1px solid var(--sd-line)",
	borderRadius: 11,
	background: "var(--sd-face)",
	padding: "12px 16px",
};
const LIST: CSSProperties = { margin: 0, paddingLeft: 18, display: "grid", gap: 4 };
const HEAD: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 };

type Summary = {
	readonly summary: string;
	readonly conversation: string;
	readonly minutes: number;
	readonly directions: number;
	readonly session?: string;
};

export function LiveSummaryCard({ entry }: { readonly entry: { readonly data: Summary } }) {
	const { t } = useMessages(messages);
	const { summary, conversation, minutes, directions, session } = entry.data;
	const open = useOpenConversation();
	const lines = summary
		.split("\n")
		.map((line) => line.replace(/^\s*[-*•]\s+/, "").trim())
		.filter((line) => line !== "");
	return (
		<div className={frost.frost} data-skydeck-live-summary style={CARD}>
			<Stack gap="small">
				<div style={HEAD}>
					<strong>{t("liveTitle", minutes, directions)}</strong>
					{session !== undefined ? (
						<Button hierarchy="tertiary" onClick={() => navigate(`/at/w/${session}`)}>
							{t("liveElsewhere")}
						</Button>
					) : (
						open !== undefined && (
							<Button hierarchy="tertiary" onClick={() => open(conversation as ConversationKey)}>
								{t("liveOpen")}
							</Button>
						)
					)}
				</div>
				<ul style={LIST}>
					{lines.map((line, index) => (
						// The lines are stored and never change: their place is their name.
						// biome-ignore lint/suspicious/noArrayIndexKey: see above
						<li key={index}>{bold(line)}</li>
					))}
				</ul>
			</Stack>
		</div>
	);
}

/** A line with its `**bold**` parts bold: the one mark a summary uses. */
const bold = (line: string) =>
	line.split("**").map((part, index) =>
		// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one stored line
		index % 2 === 1 ? <strong key={index}>{part}</strong> : part,
	);

export function LiveBriefingLine() {
	const { t } = useMessages(messages);
	return <p style={{ opacity: 0.7 }}>{t("liveBriefing")}</p>;
}
