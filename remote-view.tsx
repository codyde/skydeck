// A computer over SSH on its pages: what it still needs, one thing with the button that gets it, and the form that adds
// one.
import { Input, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, navigate, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { RemoteState, RemoteSystem } from "./contract.ts";
import { Button } from "./frost-button.tsx";
import { messages } from "./messages.ts";

type Action = ReturnType<typeof useAction>;
type Ctx = Parameters<Parameters<Action["run"]>[0]>[0];
const ROW = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" } as const;

export function RemoteNeeds({
	state,
	system,
	host,
	fix,
}: {
	readonly state: RemoteState;
	readonly system: RemoteSystem;
	readonly host: string;
	readonly fix: ((args: object, ctx: Ctx) => Promise<unknown>) | undefined;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	if (state === "ready" || state === "none") return null;
	const waits = state === "looking" || state === "installing";
	const note = t("remoteNote", state, system);
	return (
		<div data-skydeck-remote={state}>
			<Stack gap="xSmall">
				<strong>{t("remoteState", state, system)}</strong>
				<Text>{host}</Text>
				{note !== "" && <Text>{note}</Text>}
				{fix !== undefined && !waits && (
					<div style={ROW}>
						<Button
							data-skydeck-remote-fix
							hierarchy="primary"
							onClick={() => action.run((ctx) => fix({}, ctx))}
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
					</div>
				)}
				<ErrorLine text={action.error} />
			</Stack>
		</div>
	);
}

export function RemoteAdd({ add }: { readonly add: (args: { readonly host: string }, ctx: Ctx) => Promise<string> }) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [host, setHost] = useState("");
	const send = async () => {
		if (host.trim() === "") return;
		const result = await action.run((ctx) => add({ host: host.trim() }, ctx));
		if (result?.kind === "done") navigate(`/at/w/${result.value}`);
	};
	return (
		<Stack gap="xSmall">
			<strong>{t("remote")}</strong>
			<Text>{t("remoteOffer")}</Text>
			<form
				data-skydeck-remote-add
				onSubmit={(event) => {
					event.preventDefault();
					void send();
				}}
				style={ROW}
			>
				<Input
					aria-label={t("remoteHost")}
					autoCapitalize="off"
					autoComplete="off"
					onChange={(event) => setHost(event.currentTarget.value)}
					placeholder={t("remoteHost")}
					spellCheck={false}
					value={host}
				/>
				<Button pending={action.pending} type="submit">
					{t("remoteAdd")}
				</Button>
			</form>
			<ErrorLine text={action.error} />
		</Stack>
	);
}
