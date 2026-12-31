// What a computer over SSH still needs before agents can use it, and getting it. Looked at every few seconds while
// something is missing and a page shows it; what is there it only reads. A person alone has it installed.
import type { RemoteState } from "./contract.ts";
import { CUA_LINUX, DRIVER_THERE, SESSION } from "./omarchy.ts";
import { type Ran, runOn } from "./ssh.ts";

/** Says one word: what is missing first. */
const LOOK = `[ "$(uname -s)" = Linux ] || { echo unsupported; exit 0; }
${SESSION}command -v hyprctl >/dev/null && [ -n "$HYPRLAND_INSTANCE_SIGNATURE" ] || { echo unsupported; exit 0; }
command -v wtype >/dev/null && command -v wl-copy >/dev/null || { echo notools; exit 0; }
[ -x "${DRIVER_THERE}" ] || { echo missing; exit 0; }
a=$(busctl --user call org.a11y.Bus /org/a11y/bus org.a11y.Bus GetAddress 2>/dev/null | sed -n 's/^s "\\(.*\\)"$/\\1/p')
[ -n "$a" ] && busctl --address="$a" call org.freedesktop.DBus /org/freedesktop/DBus org.freedesktop.DBus GetId >/dev/null 2>&1 || { echo unreadable; exit 0; }
[ "$(hyprctl locked 2>/dev/null | head -1)" = false ] || { echo locked; exit 0; }
echo ready
`;
const STATES: readonly RemoteState[] = ["unsupported", "notools", "missing", "unreadable", "locked", "ready"];

/** What was said there, as a state. */
export function stateSaid({ code, out }: Pick<Ran, "code" | "out">): RemoteState {
	if (code !== 0) return "unreachable";
	return STATES.find((each) => each === out.trim().split("\n").at(-1)) ?? "unreachable";
}

export const lookAt = async (host: string): Promise<RemoteState> => stateSaid(await runOn(host, LOOK, 12_000));

/** Cua Driver, as published and checked by its sum, in a folder of Skydeck's in the person's home. */
const INSTALL = `set -e
case "$(uname -m)" in
	x86_64) a=x86_64; s=${CUA_LINUX.sha256.x86_64} ;;
	aarch64|arm64) a=arm64; s=${CUA_LINUX.sha256.arm64} ;;
	*) exit 3 ;;
esac
n=cua-driver-rs-${CUA_LINUX.version}-linux-$a
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
curl -fsSL -m 240 -o "$t/a.tgz" "https://github.com/trycua/cua/releases/download/cua-driver-rs-v${CUA_LINUX.version}/$n.tar.gz"
echo "$s  $t/a.tgz" | sha256sum -c - >/dev/null
tar xzf "$t/a.tgz" -C "$t"
f=$(dirname "${DRIVER_THERE}"); mkdir -p "$(dirname "$f")"; rm -rf "$f"; mv "$t/$n" "$f"
`;
/** The service apps tell their controls to: one that stopped answering starts anew. */
const READABLE = `${SESSION}systemctl --user restart at-spi-dbus-bus.service
gsettings set org.gnome.desktop.interface toolkit-accessibility true 2>/dev/null || true
sleep 1
`;

/** Does what `state` misses, when Skydeck can; throws when it didn't work. */
export async function fix(host: string, state: RemoteState): Promise<void> {
	const script = state === "missing" ? INSTALL : state === "unreadable" ? READABLE : undefined;
	if (script === undefined) return;
	const { code, err } = await runOn(host, script, 300_000);
	if (code !== 0) throw new Error(`it ended with ${code}: ${err.slice(-300)}`);
}
