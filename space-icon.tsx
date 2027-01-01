// The Skydeck space's icon in Pi's sidebar: a window with the ring Skydeck draws on the Mac, blue while a live session
// runs. A space from
// before 0.13 is a project, and Pi asks for one icon for all projects: every other one gets its folder here, as Pi
// draws it.
import { FolderIcon, FolderOpenIcon, useHeld, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { type ComponentProps, createContext, useContext } from "react";
import { HomeView, VoicePage } from "./contract.ts";
import styles from "./space-icon.module.css";

type Row = ComponentProps<NonNullable<CodingRailRow["icon"]>>["row"];

const INFO = ["info"] as const;
const LIVE = ["live"] as const;
const NOWHERE = {};

/** Whether this is the folder within Skydeck's own group (`rail.tsx`), which has the icon already. */
export const InGroup = createContext(false);

export function ProjectIcon({ row }: { readonly row: Row }) {
	const hold = useWorkspace(row.workspace, INFO);
	const opens = hold.kind === "ready" ? hold.held.data.info.opensWith : null;
	if (opens?.kind === "view" && opens.view === HomeView) return <SpaceIcon />;
	return <PlainFolder />;
}

function PlainFolder() {
	return (
		<>
			<span className={styles.folded} data-skydeck-folder="folded">
				<FolderIcon />
			</span>
			<span className={styles.open} data-skydeck-folder="open">
				<FolderOpenIcon />
			</span>
		</>
	);
}

export function SpaceIcon() {
	return useContext(InGroup) ? <PlainFolder /> : <Glyph />;
}

/** The same mark anywhere else. */
export const SkydeckIcon = () => <Glyph />;

function Glyph() {
	const voice = useHeld(VoicePage, NOWHERE, LIVE);
	const live = voice.kind === "ready" && voice.held.data.live;
	return (
		<svg aria-hidden="true" className={styles.glyph} data-skydeck-icon={live ? "live" : ""} viewBox="0 0 24 24">
			<path d="M10.4 18H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3.4" />
			<circle className={live ? styles.live : undefined} cx="16.6" cy="15.4" r="4.3" />
		</svg>
	);
}
