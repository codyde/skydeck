// Another Mac over SSH, as a desk drives it: the same Cua Driver, with the same words, its line and macOS's own programs
// reached by `ssh`. Cua Driver's app there holds the permissions, so a person allows it there once, as on this Mac.
// Nothing is done behind a locked screen.
import { cuaDriver, type Driver, DriverError, turns } from "./driver.ts";
import { hostName } from "./host-name.ts";
import { quoted, runOn, startOn } from "./ssh.ts";

/** Sets `d` to where Cua Driver is there; `""`: nowhere. */
export const FIND = `d=; for p in "$HOME/.local/bin/cua-driver" /Applications/CuaDriver.app/Contents/MacOS/cua-driver; do [ -x "$p" ] && { d=$p; break; }; done
`;
/** Succeeds when the person who signs in over SSH is at the desktop there, and it isn't locked. */
export const OPEN = `[ "$(stat -f %Su /dev/console)" = "$(id -un)" ] && ! ioreg -n Root -d1 | grep -q '"CGSSessionScreenIsLocked"=Yes'`;
const LOCKED = 40;
/** How long an open screen is taken to stay so: a look before each call would double its time. */
const OPEN_MS = 2_000;

export function macDriver(host: string): Driver {
	const name = hostName(host);
	let openAt = 0;
	const reached = (code: number) => {
		if (code === 255) throw new DriverError(`${name} can't be reached over SSH now.`);
		if (code === LOCKED)
			throw new DriverError(
				`${name}'s screen is locked. Only a person unlocks it: say that you are waiting for that.`,
			);
		if (code !== 0)
			throw new DriverError(code === -1 ? `${name} didn't answer in time.` : `It didn't work on ${name}.`);
	};
	return cuaDriver({
		launch: () =>
			startOn(host, `exec bash -c ${quoted(`${FIND}CUA_DRIVER_RS_TELEMETRY=0 exec "$d" mcp --legacy-mcp`)}`),
		inTurn: turns(),
		run: async (program, args, most) => {
			const { code, out } = await runOn(host, [program, ...args].map(quoted).join(" "), most);
			reached(code);
			return out;
		},
		// The display is woken too, and kept on while it is worked on: asleep, it gives no picture.
		before: async () => {
			if (Date.now() - openAt < OPEN_MS) return;
			const { code } = await runOn(
				host,
				`${OPEN} || exit ${LOCKED}\n/usr/bin/caffeinate -u -t 5 >/dev/null 2>&1 </dev/null &\n`,
			);
			reached(code);
			openAt = Date.now();
		},
		told: true,
		stopped: `The line to ${name} was cut. Look again.`,
		helped: (text) =>
			/permission/i.test(text)
				? `${text}\nA person must allow Cua Driver on ${name}, under Accessibility and Screen Recording (its page in Pi has the button).`
				: text,
	});
}
