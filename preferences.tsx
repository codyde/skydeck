// What Skydeck remembers of how a person likes things: each with when it was said, to add to, take away or clear.
import { Input } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { Preference } from "./contract.ts";
import frost from "./frost.module.css";
import { Button } from "./frost-button.tsx";
import { messages } from "./messages.ts";
import styles from "./preferences.module.css";

type Action = ReturnType<typeof useAction>;
type Run = Parameters<Action["run"]>[0];
type Ctx = Parameters<Run>[0];
/** What a person who may change them can do. */
export type PreferenceEdit = {
	addPreference(args: { readonly text: string }, ctx: Ctx): Promise<unknown>;
	dropPreferences(args: { readonly ids: string[] }, ctx: Ctx): Promise<unknown>;
};

export function Preferences({
	preferences,
	edit,
	elsewhere = false,
}: {
	/** Another computer than this Mac: nothing is said to it. */
	readonly elsewhere?: boolean;
	readonly preferences: readonly Preference[];
	readonly edit: PreferenceEdit | undefined;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [text, setText] = useState("");
	const [sure, setSure] = useState(false);
	const add = async () => {
		if (edit === undefined || text.trim() === "") return;
		const result = await action.run((ctx) => edit.addPreference({ text }, ctx));
		if (result?.kind === "done") setText("");
	};
	const clear = async () => {
		if (edit === undefined) return;
		// Those on the page as they said yes: one added meanwhile stays.
		await action.run((ctx) => edit.dropPreferences({ ids: preferences.map(({ id }) => id) }, ctx));
		setSure(false);
	};
	return (
		<section className={frost.card} data-skydeck-preferences>
			<h2 className={frost.bar}>
				{t("preferences")}
				{edit !== undefined && preferences.length > 0 && !sure && (
					<button className={styles.clear} data-skydeck-clear onClick={() => setSure(true)} type="button">
						{t("preferencesClear")}
					</button>
				)}
			</h2>
			{sure && preferences.length > 0 && (
				<div className={styles.sure} role="alert">
					<span>{t("preferencesSure", preferences.length)}</span>
					<Button hierarchy="tertiary" onClick={() => setSure(false)}>
						{t("preferencesKeep")}
					</Button>
					<Button data-skydeck-clear-sure hierarchy="primary" onClick={clear} pending={action.pending}>
						{t("preferencesClear")}
					</Button>
				</div>
			)}
			{preferences.length === 0 ? (
				<p className={styles.none}>{t(elsewhere ? "remotePreferencesNone" : "preferencesNone")}</p>
			) : (
				<ul className={styles.list}>
					{preferences.map(({ id, text: words, at, how }) => (
						<li className={styles.row} data-skydeck-preference key={id}>
							<span className={styles.text}>{words}</span>
							<span className={styles.when}>
								{t(how === "said" ? "preferencesSaid" : "preferencesWritten", dateOf(at))}
							</span>
							{edit !== undefined && (
								<Button
									aria-label={`${t("remove")}: ${words}`}
									hierarchy="tertiary"
									onClick={() => action.run((ctx) => edit.dropPreferences({ ids: [id] }, ctx))}
								>
									{t("remove")}
								</Button>
							)}
						</li>
					))}
				</ul>
			)}
			{edit !== undefined && (
				<form
					className={styles.add}
					onSubmit={(event) => {
						event.preventDefault();
						void add();
					}}
				>
					<Input
						aria-label={t("preferencesAdd")}
						maxLength={300}
						onChange={(event) => setText(event.currentTarget.value)}
						placeholder={t("preferencesAdd")}
						value={text}
					/>
					<Button pending={action.pending} type="submit">
						{t("add2")}
					</Button>
				</form>
			)}
			<ErrorLine text={action.error} />
		</section>
	);
}

const dateOf = (at: number) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
