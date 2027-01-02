// The computers, as the Skydeck page and its settings show them: how each stands, when it asks, and the one form that
// adds another. Also the composer's small menu that says, and changes, which one a chat uses.
import { Input } from "@earendil-works/elanor-react";
import { idOf } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	navigate,
	useAction,
	useHeld,
	useMessages,
	useThing,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import styles from "./computers.module.css";
import { type Ask, ComputerKind, ComputersPage, type Listed } from "./contract.ts";
import frost from "./frost.module.css";
import { Button } from "./frost-button.tsx";
import { messages } from "./messages.ts";
import { PERSONS_OWN } from "./risk.ts";

const READ = ["able", "list", "near"] as const;
const NOWHERE = {};
const ASKS: readonly Ask[] = ["risky", "every", "never"];
const OTHER = "\n";

export function useComputers() {
	const hold = useHeld(ComputersPage, NOWHERE, READ);
	return hold.kind === "ready" && hold.held.data.able ? hold.held : undefined;
}
type Page = NonNullable<ReturnType<typeof useComputers>>;

export function ComputersCard({ settings = false }: { readonly settings?: boolean }) {
	const held = useComputers();
	const { t } = useMessages(messages);
	if (held === undefined) return null;
	return (
		<section className={frost.card} data-skydeck-computers>
			<h2 className={frost.bar}>{t("computers")}</h2>
			<ul className={styles.list}>
				{held.data.list.map((each) => (
					<Computer computer={each} held={held} key={each.host} settings={settings} />
				))}
			</ul>
			<Add held={held} />
		</section>
	);
}

function Computer({
	computer,
	held,
	settings,
}: {
	readonly computer: Listed;
	readonly held: Page;
	readonly settings: boolean;
}) {
	const { host, name, ask, apps, state, system } = computer;
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [sure, setSure] = useState<"never" | "remove" | undefined>();
	const ready = state === "ready";
	const waits = state === "looking" || state === "installing";
	const note = host === "" ? t("computerHereNote") : t("remoteNote", state, system);
	const choose = (next: Ask) => {
		// Said before it is done: it goes for every chat.
		if (next === "never") return setSure("never");
		void action.run((ctx) => held.plain.setAsk({ host, ask: next }, ctx));
	};
	return (
		<li className={styles.computer} data-skydeck-computer={host}>
			<div className={styles.line}>
				<span className={`${styles.dot} ${ready ? styles.on : ""}`} />
				<span className={styles.name}>{name}</span>
				<span className={styles.state} data-skydeck-computer-state={state}>
					{ready ? t("computerReady") : host === "" ? t("computerSetUp") : t("remoteState", state, system)}
				</span>
				{ready ? (
					<Button
						data-skydeck-computer-chat
						onClick={async () => {
							const made = await action.run((ctx) => held.plain.start({ host }, ctx));
							if (made?.kind === "done") navigate(`/at/w/${made.value}`);
						}}
						pending={action.pending}
					>
						{t("computerChat")}
					</Button>
				) : (
					host !== "" &&
					!waits && (
						<Button
							data-skydeck-computer-fix
							hierarchy="primary"
							onClick={() => action.run((ctx) => held.plain.fix({ host }, ctx))}
							pending={action.pending}
						>
							{t(
								state === "missing"
									? "remoteInstall"
									: state === "unreadable"
										? system === "mac"
											? "remoteAllow"
											: "remoteRestart"
										: "remoteAgain",
							)}
						</Button>
					)
				)}
			</div>
			{!ready && note !== "" && <p className={styles.note}>{note}</p>}
			<div className={styles.line}>
				<select
					aria-label={t("computerAsk", name)}
					className={styles.menu}
					data-skydeck-computer-ask
					disabled={action.pending}
					onChange={(event) => choose(event.currentTarget.value as Ask)}
					title={PERSONS_OWN}
					value={ask}
				>
					{ASKS.map((each) => (
						<option key={each} value={each}>
							{t("asks", each)}
						</option>
					))}
				</select>
				{settings && host !== "" && sure === undefined && (
					<Button data-skydeck-computer-remove hierarchy="tertiary" onClick={() => setSure("remove")}>
						{t("remove")}
					</Button>
				)}
			</div>
			{sure !== undefined && (
				<div className={styles.sure} data-skydeck-computer-sure={sure}>
					<p>{t(sure === "never" ? "sureNever" : "sureRemove", name)}</p>
					<div className={styles.line}>
						<Button
							data-skydeck-computer-yes
							hierarchy="primary"
							onClick={async () => {
								await action.run((ctx) =>
									sure === "never"
										? held.plain.setAsk({ host, ask: "never" }, ctx)
										: held.plain.remove({ host }, ctx),
								);
								setSure(undefined);
							}}
							pending={action.pending}
							title={PERSONS_OWN}
						>
							{t(sure === "never" ? "sureNeverYes" : "remove")}
						</Button>
						<Button hierarchy="tertiary" onClick={() => setSure(undefined)}>
							{t("sureNo")}
						</Button>
					</div>
				</div>
			)}
			{settings && ask !== "never" && apps.length > 0 && (
				<ul aria-label={t("apps")} className={styles.apps}>
					{apps.map((app) => (
						<li key={app.bundle}>
							{app.name}
							<button
								aria-label={`${t("remove")} ${app.name}`}
								onClick={() => action.run((ctx) => held.plain.removeApp({ host, bundle: app.bundle }, ctx))}
								type="button"
							>
								×
							</button>
						</li>
					))}
				</ul>
			)}
			<ErrorLine text={action.error} />
		</li>
	);
}

/** Adds another: picked from those `ssh` knows, or typed. */
function Add({ held }: { readonly held: Page }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [open, setOpen] = useState(false);
	const { near } = held.data;
	const [picked, setPicked] = useState("");
	const [typed, setTyped] = useState("");
	const types = near.length === 0 || picked === OTHER;
	const host = (types ? typed : picked).trim();
	if (!open)
		return (
			<div className={styles.add}>
				<Button data-skydeck-add-computer hierarchy="tertiary" onClick={() => setOpen(true)}>
					{t("remoteAdd")}
				</Button>
			</div>
		);
	return (
		<form
			className={styles.add}
			data-skydeck-remote-add
			onSubmit={async (event) => {
				event.preventDefault();
				if (host === "") return;
				const done = await action.run((ctx) => held.plain.add({ host }, ctx));
				if (done?.kind !== "done") return;
				setOpen(false);
				setPicked("");
				setTyped("");
			}}
		>
			<p className={styles.note}>{t("remoteOffer")}</p>
			<div className={styles.line}>
				{near.length > 0 && (
					<select
						aria-label={t("remotePick")}
						className={styles.menu}
						data-skydeck-remote-pick
						onChange={(event) => setPicked(event.currentTarget.value)}
						value={picked}
					>
						<option value="">{t("remotePick")}</option>
						{near.map((each) => (
							<option key={each} value={each}>
								{each}
							</option>
						))}
						<option value={OTHER}>{t("remoteOther")}</option>
					</select>
				)}
				{types && (
					<Input
						aria-label={t("remoteHost")}
						autoCapitalize="off"
						autoComplete="off"
						onChange={(event) => setTyped(event.currentTarget.value)}
						placeholder={t("remoteHost")}
						spellCheck={false}
						value={typed}
					/>
				)}
				<Button disabled={host === ""} hierarchy="primary" pending={action.pending} type="submit">
					{t("remoteAdd")}
				</Button>
				<Button hierarchy="tertiary" onClick={() => setOpen(false)}>
					{t("sureNo")}
				</Button>
			</div>
			<ErrorLine text={action.error} />
		</form>
	);
}

const CHIP = ["host", "called"] as const;

/** Which computer this chat uses, below its composer: to see before one types, and to change. */
export function UsesComputer({ where }: ComposerButtonProps) {
	const { session, workspace } = where;
	return session === undefined ? null : <Uses session={session} workspace={workspace} />;
}

function Uses({
	session,
	workspace,
}: {
	readonly session: NonNullable<ComposerButtonProps["where"]["session"]>;
	readonly workspace: ComposerButtonProps["where"]["workspace"];
}) {
	const things = useThings(workspace, { kind: ComputerKind });
	const row = things.kind === "ready" ? things.rows.filter(({ hidden }) => !hidden).at(-1) : undefined;
	const hold = useThing(ComputerKind, workspace, row === undefined ? undefined : idOf(ComputerKind, row), CHIP);
	const held = useComputers();
	const action = useAction(held);
	const { t } = useMessages(messages);
	if (hold.kind !== "ready") return null;
	const { host, called } = hold.held.data;
	const list = held?.data.list ?? [];
	const here = list.some((each) => each.host === host);
	return (
		<span className={`${frost.frost} ${styles.uses}`} data-skydeck-uses={host} title={t("usesNote")}>
			{t("uses")}
			{held === undefined || (list.length < 2 && here) ? (
				<strong>{called}</strong>
			) : (
				<select
					aria-label={t("usesNote")}
					disabled={action.pending}
					onChange={(event) => {
						const next = event.currentTarget.value;
						void action.run((ctx) => held.plain.use({ session, host: next }, ctx));
					}}
					value={host}
				>
					{!here && <option value={host}>{t("usesGone", called)}</option>}
					{list.map((each) => (
						<option key={each.host} value={each.host}>
							{each.name}
						</option>
					))}
				</select>
			)}
			<ErrorLine text={action.error} />
		</span>
	);
}
