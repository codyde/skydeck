// The model live sessions are had with, as a menu: Skydeck's own choice first, called by what it is now, then every
// model the person has connected. Pi's picker has no place for a first entry of one's own.
import type { ModelChoice, ThinkingLevel } from "@earendil-works/pi-roam/v1/harness";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { DIRECTED, pick } from "./choices.ts";
import { messages } from "./messages.ts";
import styles from "./model-menu.module.css";

const DEFAULT = "";
/** A provider's id has no line break. */
const keyOf = ({ provider, model }: { readonly provider: string; readonly model: string }) => `${provider}\n${model}`;

export function ModelMenu({
	rows,
	value,
	onChange,
}: {
	/** Undefined while they load. */
	readonly rows: readonly ProviderRows[] | undefined;
	readonly value: ModelChoice | null;
	/** Undefined: shown, not to be changed. */
	readonly onChange: ((next: ModelChoice | null) => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const all = (rows ?? []).flatMap(({ provider, models }) => models.map((info) => ({ provider, info })));
	const find = (choice: ModelChoice | null | undefined) =>
		choice === null || choice === undefined
			? undefined
			: all.find(({ provider, info }) => provider === choice.provider && info.model === choice.model)?.info;
	const now = find(value);
	const auto = find(pick(rows ?? [], DIRECTED, undefined));
	const levels = now?.thinkingLevels ?? [];
	const choose = (key: string) => {
		if (key === DEFAULT) return onChange?.(null);
		const next = all.find(({ provider, info }) => keyOf({ provider, model: info.model }) === key);
		if (next === undefined) return;
		// Live work wants the quickest answer there is.
		const thinking =
			(["low", "off", "minimal", "medium"] as const).find((each) => next.info.thinkingLevels.includes(each)) ??
			next.info.thinkingLevels[0] ??
			"off";
		onChange?.({ provider: next.provider, model: next.info.model, thinking });
	};
	return (
		<>
			<select
				aria-label={t("model")}
				className={styles.menu}
				data-skydeck-model-menu
				disabled={onChange === undefined || rows === undefined}
				onChange={(event) => choose(event.currentTarget.value)}
				value={value === null ? DEFAULT : keyOf(value)}
			>
				<option value={DEFAULT}>{t("modelDefault", auto?.name ?? "")}</option>
				{value !== null && now === undefined && (
					<option value={keyOf(value)}>{rows === undefined ? value.model : t("modelGone", value.model)}</option>
				)}
				{(rows ?? []).toReversed().map(({ provider, name, models }) => (
					<optgroup key={provider} label={name}>
						{models
							.toSorted((a, b) => a.name.localeCompare(b.name))
							.map(({ model, name: called }) => (
								<option key={model} value={keyOf({ provider, model })}>
									{called}
								</option>
							))}
					</optgroup>
				))}
			</select>
			{value !== null && levels.length > 1 && (
				<select
					aria-label={t("modelThinking")}
					className={styles.menu}
					data-skydeck-model-thinking
					disabled={onChange === undefined}
					onChange={(event) => onChange?.({ ...value, thinking: event.currentTarget.value as ThinkingLevel })}
					value={levels.includes(value.thinking) ? value.thinking : levels[0]}
				>
					{levels.map((each) => (
						<option key={each} value={each}>
							{t("modelLevel", each)}
						</option>
					))}
				</select>
			)}
		</>
	);
}
