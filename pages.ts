// Which pages of System Settings an agent may use: everyday ones, where a wrong change is plain to see and put back.
// Never what gives a permission, a key or an account. A page is known by its window's title alone, and macOS gives some
// pages under Privacy the names of others; so only names no such page has are allowed, and all else is not. Pure.
export const SETTINGS = "com.apple.systempreferences";
export const isSettings = (bundle: string): boolean => bundle === SETTINGS;
/** Where one is taken whose page isn't allowed: macOS opens the app where it was left. */
export const FIRST_PAGE = "x-apple.systempreferences:com.apple.Appearance-Settings.extension";

const EVERYDAY = new Set([
	"wi-fi",
	"battery",
	"energy",
	"general",
	"about",
	"date & time",
	"language & region",
	"airdrop & handoff",
	"airdrop & continuity",
	"appearance",
	"control center",
	"menu bar",
	"desktop & dock",
	"displays",
	"night shift",
	"screen saver",
	"spotlight",
	"wallpaper",
	"notifications",
	"sound",
	"keyboard",
	"mouse",
	"trackpad",
	"printers & scanners",
]);

/** Where macOS has each page: by these it is opened, whatever the sidebar shows. */
const AT: Readonly<Record<string, string>> = {
	"wi-fi": "com.apple.wifi-settings-extension",
	wifi: "com.apple.wifi-settings-extension",
	bluetooth: "com.apple.BluetoothSettings",
	battery: "com.apple.Battery-Settings.extension*BatteryPreferences",
	appearance: "com.apple.Appearance-Settings.extension",
	"control center": "com.apple.ControlCenter-Settings.extension",
	"menu bar": "com.apple.ControlCenter-Settings.extension",
	"desktop & dock": "com.apple.Desktop-Settings.extension",
	dock: "com.apple.Desktop-Settings.extension",
	displays: "com.apple.Displays-Settings.extension",
	"screen saver": "com.apple.ScreenSaver-Settings.extension",
	spotlight: "com.apple.Spotlight-Settings.extension",
	wallpaper: "com.apple.Wallpaper-Settings.extension",
	notifications: "com.apple.Notifications-Settings.extension",
	sound: "com.apple.Sound-Settings.extension",
	keyboard: "com.apple.Keyboard-Settings.extension",
	mouse: "com.apple.Mouse-Settings.extension",
	trackpad: "com.apple.Trackpad-Settings.extension",
	"printers & scanners": "com.apple.Print-Scan-Settings.extension",
};

const plain = (name: string) =>
	name
		.toLowerCase()
		.replaceAll(/[\u2010-\u2015]/g, "-")
		.replace(/ and /, " & ")
		.trim();

/** The address of an everyday page by its name; undefined: none of them. */
export const pageAt = (name: string): string | undefined => {
	const at = AT[plain(name)];
	return at === undefined ? undefined : `x-apple.systempreferences:${at}`;
};

/** Whether a page's title alone doesn't tell, and what does comes a moment later. */
export const comesLate = (title: string): boolean => plain(title) === "bluetooth";

/** `labels`: what the page says beside its controls. */
export function everyday(title: string, labels: string): boolean {
	const name = plain(title);
	// The list of who may use Bluetooth, under Privacy, is called the same: only the devices' page lists devices.
	if (name === "bluetooth") return /\b(?:my|nearby) devices\b/i.test(labels);
	return EVERYDAY.has(name);
}

export const NOT_EVERYDAY =
	"This page of System Settings is the user's own: agents change everyday settings only (Wi-Fi, Bluetooth, sound, displays, appearance, wallpaper, dock, notifications, keyboard, mouse, battery), never privacy, security, passwords, accounts or sharing. Look at System Settings again to go on from a page that is allowed, or tell the user where to do it.";
