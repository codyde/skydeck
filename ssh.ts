// A computer reached over SSH, as the person's own `ssh` reaches it: their config, their keys, never a question asked.
// One connection is kept for a while, so a command on it takes a moment and not a sign-in.
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";

/** A host as `ssh` takes it: a name of the person's config, or `user@host`; nothing `ssh` could take for an option. */
export const isHost = (host: string): boolean => /^(?:[A-Za-z0-9_][\w.-]{0,63}@)?[A-Za-z0-9][\w.:-]{0,200}$/.test(host);

const OPTIONS = [
	"-T",
	...["BatchMode=yes", "ConnectTimeout=8", "ServerAliveInterval=10", "ServerAliveCountMax=3"].flatMap((each) => [
		"-o",
		each,
	]),
	// Short: a socket's path has a hundred characters at most.
	...["ControlMaster=auto", "ControlPath=~/.ssh/skydeck-%C", "ControlPersist=120"].flatMap((each) => ["-o", each]),
];

/** The program that reaches it: a test names its own. */
const program = () => process.env.SKYDECK_TEST_SSH ?? "ssh";

const checked = (host: string): string => {
	if (!isHost(host)) throw new Error("that is no SSH host");
	return host;
};

/** Runs `command` there, its input and output ours. */
export const startOn = (host: string, command: string): ChildProcessWithoutNullStreams =>
	spawn(program(), [...OPTIONS, "--", checked(host), command], { stdio: ["pipe", "pipe", "pipe"] });

export type Ran = { readonly code: number; readonly out: string; readonly err: string };

/** Runs a shell script there. `code` is 255 when it can't be reached, as `ssh` says it, and -1 when the time was up. */
export function runOn(host: string, script: string, most = 15_000): Promise<Ran> {
	return new Promise((resolve, reject) => {
		let child: ChildProcessWithoutNullStreams;
		try {
			child = startOn(host, "bash -s");
		} catch (error) {
			return reject(error);
		}
		let [out, err, over] = ["", "", false];
		const timer = setTimeout(() => {
			over = true;
			child.kill("SIGKILL");
			end(-1);
		}, most);
		const end = (code: number) => {
			clearTimeout(timer);
			resolve({ code, out, err });
		};
		child.stdout.on("data", (piece: Buffer) => {
			if (out.length < 8_000_000) out += piece.toString();
		});
		child.stderr.on("data", (piece: Buffer) => {
			if (err.length < 20_000) err += piece.toString();
		});
		child.on("error", () => end(255));
		child.on("close", (code) => {
			if (!over) end(code ?? 255);
		});
		child.stdin.on("error", () => undefined);
		child.stdin.end(script);
	});
}

/** `text` as one word of a shell. */
export const quoted = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;
