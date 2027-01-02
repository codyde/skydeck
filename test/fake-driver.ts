// A driver with one app, Notes, for tests: its window has a Save and a Send button, a text and a password field. Counts
// what reaches the Mac.
import type { Answer, Driver } from "../driver.ts";

const PICTURE =
	"/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQJ//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//9k=";

export type FakeDriver = Driver & {
	readonly sent: string[];
	title: string;
	tip: "none" | "hosted" | "unreadable";
	/** More buttons in the window, after its own. */
	extra: { readonly label: string; readonly help?: string; readonly role?: string; readonly parent?: number }[];
	/** The windows brought forward. */
	readonly raised: number[];
	/** The driver left elements out. */
	partial: boolean;
	/** What was opened in front, past the driver. */
	readonly opened: {
		readonly bundle: string;
		readonly url?: string;
		readonly fresh?: boolean;
		readonly window?: boolean;
	}[];
	/** Processes without a screen. */
	unseen: number[];
	/** Notes has no window, and gets one when it is opened (`opens`). */
	windowless: boolean;
	opens: boolean;
	onSend: () => void | Promise<void>;
};

export function fakeDriver(): FakeDriver {
	let snapshots = 0;
	const answer = (structured: Record<string, unknown>, image?: string): Answer => ({ structured, text: "ok", image });
	const fake: FakeDriver = {
		sent: [],
		opened: [],
		unseen: [],
		windowless: false,
		opens: true,
		raised: [],
		title: "My note",
		tip: "none",
		extra: [],
		partial: false,
		onSend: () => undefined,
		close: () => undefined,
		open: async (bundle, how) => {
			fake.opened.push({ bundle, ...how });
			// Another process of it: one with a screen.
			if (how?.fresh === true) fake.unseen = [];
			if (how?.fresh === true || how?.window === true || fake.opens) fake.windowless = false;
		},
		running: async (bundle) => {
			const pid = {
				"com.apple.Notes": 7,
				"com.1password.1password": 8,
				"com.apple.mail": 9,
				"com.earendil.pi-roam": 10,
				"com.google.Chrome": 11,
			}[bundle];
			return pid === undefined ? [] : [{ pid, seen: !fake.unseen.includes(pid) }];
		},
		front: async () => "com.apple.Notes",
		call: async (tool, args) => {
			if (tool === "list_apps") {
				return answer({
					apps: [
						{ bundle_id: "com.apple.Notes", name: "Notes", pid: 7, running: true },
						{ bundle_id: "com.1password.1password", name: "1Password", pid: 8, running: true },
						{ bundle_id: "com.apple.mail", name: "Mail", pid: 9, running: true },
						{ bundle_id: "com.earendil.pi-roam", name: "Pi Roam", pid: 10, running: true },
						{ bundle_id: "com.google.Chrome", name: "Google Chrome", pid: 11, running: true },
					],
				});
			}
			if (tool === "list_windows") {
				if (fake.windowless) return answer({ windows: [] });
				const note = { window_id: 70, layer: 0, is_on_screen: true, title: fake.title, z_index: 1 };
				const tip = { window_id: 71, layer: 0, is_on_screen: true, title: "", z_index: 2 };
				return answer({ windows: fake.tip === "none" ? [note] : [note, tip] });
			}
			if (tool === "get_window_state" && (args as { window_id?: number }).window_id === 71) {
				return answer(fake.tip === "hosted" ? { ax_host_window_id: 70 } : {}, PICTURE);
			}
			if (tool === "get_window_state") {
				snapshots += 1;
				const id = `s0000000${snapshots}`;
				const row = (index: number, role: string, label: string, subrole = "") => ({
					element_index: index,
					element_token: `${id}:${index}`,
					role,
					subrole,
					label,
					screenshot_frame: { x: index * 100, y: 0, w: 90, h: 20 },
					frame: { x: index * 100, y: 0, w: 90, h: 20 },
				});
				return answer(
					{
						snapshot_id: id,
						window_title: fake.title,
						truncated: fake.partial,
						screenshot_width: 1000,
						screenshot_height: 500,
						elements: [
							row(1, "AXButton", "Save"),
							row(2, "AXButton", "Send"),
							{ ...row(3, "AXTextArea", ""), description: "Body" },
							row(4, "AXTextField", "Password", "AXSecureTextField"),
							...fake.extra.map(({ label, help, role, parent }, index) => ({
								...row(index + 5, role ?? "AXButton", label),
								help,
								...(parent === undefined ? {} : { parent_index: parent }),
							})),
						],
						tree_markdown: "- [1] AXButton (Save) [actions=[press]]",
					},
					PICTURE,
				);
			}
			if (tool === "bring_to_front") {
				fake.raised.push((args as { window_id: number }).window_id);
				return answer({});
			}
			fake.sent.push(`${tool} ${JSON.stringify(args)}`);
			await fake.onSend();
			return answer({ effect: "unverifiable" });
		},
	};
	return fake;
}
