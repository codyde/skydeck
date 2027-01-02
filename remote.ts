// What a computer over SSH still needs before agents can use it, and getting it. Looked at every few seconds while
// something is missing and a page shows it; what is there it only reads. A person alone has it installed.
import type { RemoteState, RemoteSystem } from "./contract.ts";
import { FIND, OPEN } from "./mac-there.ts";
import { CUA_LINUX, DRIVER_THERE, SESSION } from "./omarchy.ts";
import { CUA } from "./setup.ts";
import { quoted, type Ran, runOn } from "./ssh.ts";

/** Another Mac: unlocked before anything, as its switches are turned on at its screen. */
const LOOK_MAC = `echo mac
${FIND}[ -n "$d" ] || { echo missing; exit 0; }
${OPEN} || { echo locked; exit 0; }
s=$("$d" permissions status --json 2>/dev/null | tr -d ' \\n')
case "$s" in *'"accessibility":true'*) ;; *) echo unreadable; exit 0 ;; esac
case "$s" in *'"screen_recording":true'*) ;; *) echo unreadable; exit 0 ;; esac
# macOS asks once more, apart from the switches, whether it may take pictures: until then there are none.
# Cua Driver keeps when that worked; one that took a picture since it started needs no such note.
case "$s" in *direct_capture_verification*) ;; *)
	case "$("$d" call health_report 2>/dev/null </dev/null)" in *direct_capture_consent_not_recorded*) echo unreadable; exit 0 ;; esac ;;
esac
echo ready
exit 0
`;
/** Says what it is, when it is a Mac, and last in one word what is missing first. */
const LOOK = `if [ "$(uname -s)" = Darwin ]; then
${LOOK_MAC}fi
[ "$(uname -s)" = Linux ] || { echo unsupported; exit 0; }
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

/** What it is; `""`: it didn't say. */
export const systemSaid = ({ code, out }: Pick<Ran, "code" | "out">): RemoteSystem =>
	code !== 0 ? "" : /^mac$/m.test(out) ? "mac" : "linux";

export type There = { readonly state: RemoteState; readonly system: RemoteSystem };
export const lookAt = async (host: string): Promise<There> => {
	const ran = await runOn(host, LOOK, 20_000);
	return { state: stateSaid(ran), system: systemSaid(ran) };
};

/** Cua Driver on another Mac: the very file this Mac gets, with the same checks of whose it is. */
const INSTALL_MAC = `set -e
t=$(mktemp -d /Applications/.skydeck-XXXXXX); trap 'rm -rf "$t"' EXIT
curl -fsSL -m 240 -o "$t/a.tgz" ${quoted(CUA.url)}
echo "${CUA.sha256}  $t/a.tgz" | shasum -a 256 -c - >/dev/null
tar -xzf "$t/a.tgz" -C "$t"
a="$t/${CUA.inside}/CuaDriver.app"
codesign --verify --strict --deep -R ${quoted(CUA.signed)} "$a"
spctl --assess --type execute "$a"
[ ! -e /Applications/CuaDriver.app ] || mv /Applications/CuaDriver.app "$t/before"
mv "$a" /Applications/CuaDriver.app
`;
/** Cua Driver's own guide asks macOS there, which lists the app; then the page with the switch still off is in front. */
const ALLOW_MAC = `${FIND}nohup "$d" permissions grant >/dev/null 2>&1 </dev/null &
sleep 1
s=$("$d" permissions status --json 2>/dev/null | tr -d ' \\n'); p=Privacy_Accessibility
case "$s" in *'"accessibility":true'*) p=Privacy_ScreenCapture ;; esac
# With both on, only macOS's own question is left: nothing goes over it.
case "$s" in *'"accessibility":true'*'"screen_recording":true'*) exit 0 ;; esac
/usr/bin/open "x-apple.systempreferences:com.apple.preference.security?$p"
`;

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

/** All that is run there, for a test to read. */
export const SCRIPTS = [LOOK, INSTALL, READABLE, INSTALL_MAC, ALLOW_MAC];

/** Does what `state` misses, when Skydeck can; throws when it didn't work. */
export async function fix(host: string, { state, system }: There): Promise<void> {
	const [install, readable] = system === "mac" ? [INSTALL_MAC, ALLOW_MAC] : [INSTALL, READABLE];
	const script = state === "missing" ? install : state === "unreadable" ? readable : undefined;
	if (script === undefined) return;
	const { code, err } = await runOn(host, script, 300_000);
	if (code !== 0) throw new Error(`it ended with ${code}: ${err.slice(-300)}`);
}
