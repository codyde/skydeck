// The composer's button that starts a live session for its chat, for the person who has the voice; and what brings a
// thread up on their page when Skydeck answers in one that isn't shown.
import { IconButton } from "@earendil-works/elanor-react";
import { MonitoringIcon, navigate, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef } from "react";
import { VoicePage } from "./contract.ts";
import { messages } from "./messages.ts";

const READ = ["mine", "live", "tied", "show"] as const;
const NOWHERE = {};

export function GoLive({ where }: ComposerButtonProps) {
	const hold = useHeld(VoicePage, NOWHERE, READ);
	if (hold.kind !== "ready" || where.session === undefined) return null;
	return <GoLiveButton held={hold.held} session={where.session} />;
}

type Held = Extract<ReturnType<typeof useHeld<typeof VoicePage, typeof READ>>, { kind: "ready" }>["held"];
type Session = NonNullable<ComposerButtonProps["where"]["session"]>;

function GoLiveButton({ held, session }: { readonly held: Held; readonly session: Session }) {
	const { mine, live, tied, show } = held.data;
	const { t } = useMessages(messages);
	const action = useAction(held);
	// Only what comes while the page is open: the count it opened with was shown before.
	const seen = useRef(show.count);
	useEffect(() => {
		if (show.count === seen.current) return;
		seen.current = show.count;
		if (show.session !== "" && show.session !== session) navigate(`/at/w/${show.session}`);
	}, [show, session]);
	if (!mine) return null;
	const here = live && tied === session;
	return (
		<IconButton
			aria-label={t(here ? "liveForHere" : "goLiveHere")}
			aria-pressed={here}
			data-skydeck-go-live
			disabled={live || action.pending}
			hierarchy={here ? "primary" : "tertiary"}
			onClick={() => action.run((ctx) => held.plain.goLive({ session }, ctx))}
			title={t(here ? "liveForHere" : "goLiveHere")}
		>
			<MonitoringIcon />
		</IconButton>
	);
}
