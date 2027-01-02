// The plugin's texts people read: the computer's title, ticks and view, and the two questions its agents may ask.

import type { Ask, RemoteState, RemoteSystem } from "./contract.ts";
import { skydeckPlugin } from "./plugin.ts";

const LIST = new Intl.ListFormat("en", { type: "conjunction" });

export const messages = skydeckPlugin.messages({
	en: {
		kindTitle: "Computer",
		view: "Live view",
		tickRead: "Watch",
		tickControl: "Stop and resume",
		tickUse: "See and operate the allowed apps",
		tickEdit: "Choose apps and approvals",
		needsDevice: "Only people who may use This device can do this: it goes for the whole Pi.",
		stop: "Stop",
		resume: "Resume",
		running: "Ready",
		stopped: "Stopped. The agent can't see or do anything here until you resume.",
		home: "Skydeck",
		// {keys}: the shortcut, drawn as keys.
		homeReady: "Tap {keys} and say what you want done.",
		homeReadyNote: "Keep talking as it works, and tap again to finish. Hold the keys to say just one thing.",
		railLogs: "Sessions",
		railGoLiveNote: "Talk, and Skydeck does it",
		railLiveNote: "Live now. Tap ⌃⌥Space to end",
		railGoLive: "Start talking",
		homeGoLive: "Start talking",
		homeType: "Type instead",
		homeLive: "Listening. Say what's next.",
		homeLiveNote: "Tap ⌃⌥Space to finish, or press Esc twice to stop everything.",
		homeQuiet: "Voice is off.",
		homeQuietNote: "Turn it on to direct your Mac out loud from any app.",
		homeStopped: "Stopped.",
		homeStoppedNote: "The agent can't see or do anything on this Mac until you resume.",
		homeNoComputer: "This space has no Computer yet. Add one from its ⋯ menu in the sidebar.",
		homeFirst: "Nothing here yet",
		homeFirstNote: "Each voice session shows up here with what got done.",
		homeMore: "Show more",
		homeThis: "This session",
		homeUnnamed: "Unnamed session",
		homeLast: "Last seen",
		homeSessions: "Sessions",
		homeLiveState: "Live",
		homeFull: "Full control is on: any app, without asking.",
		homeApps: (names: readonly string[]) =>
			names.length === 0
				? "No apps allowed yet. It asks before it first uses one."
				: `May use ${names.length <= 3 ? LIST.format(names) : `${LIST.format([...names.slice(0, 3), `${names.length - 3} more`])}`}.`,
		homeSettings: "Settings",
		settingsTitle: "Skydeck",
		settingsOpen: "Skydeck settings",
		settingsTerms: "Computer settings",
		settingsNone: "To talk to Skydeck, first choose New Skydeck from the ⋯ beside + New in the sidebar.",
		commandGoLive: "Start talking to Skydeck",
		railFold: "Show sessions",
		railUnfold: "Hide sessions",
		today: "Today",
		yesterday: "Yesterday",
		earlier: "Earlier",
		preferences: "Preferences",
		preferencesNone:
			"Say “remember that I use Apple Mail for email”, or write one here. Skydeck goes by these every time, and keeps nothing you didn't ask it to.",
		preferencesAdd: "How do you like things done?",
		preferencesSaid: (date: string) => `Said ${date}`,
		preferencesWritten: (date: string) => `Written ${date}`,
		preferencesClear: "Clear all",
		preferencesSure: (count: number) =>
			count === 1 ? "Clear this one?" : `Clear all ${count}? They can't be brought back.`,
		preferencesKeep: "Keep them",
		preferencesSecret: "That looks like a password or a number to keep private: every session would read it.",
		preferencesFull: "There are 50 already. Remove one first.",
		add2: "Add",
		setupTitle: "Get this Mac ready",
		setupWhy: "Agents see and use apps through Cua Driver, a free app by Cua. This list ticks itself off.",
		setupDriver: "Install Cua Driver",
		setupDriverNote:
			"About 60 MB, from Cua's own release into your Applications folder. It may send Cua anonymous usage data; Skydeck's safety page says how to turn that off.",
		setupInstall: "Install",
		setupInstalling: "Installing…",
		setupAccessibility: "Allow it to click and type",
		setupAccessibilityNote: "In System Settings, turn on Cua Driver under Accessibility.",
		setupScreen: "Allow it to see windows",
		setupScreenNote:
			"In System Settings, turn on Cua Driver under Screen Recording (Screen & System Audio Recording). If macOS asks to quit and reopen it, do.",
		setupOpen: "Open settings",
		setupUnsupported: "Pi runs on a computer that isn't a Mac: Skydeck only works on macOS.",
		setupFailed:
			"Cua Driver couldn't be installed. Check the connection, and that you may add apps to the Applications folder, or install it yourself: see Skydeck's troubleshooting page.",
		nothingYet: "Nothing seen yet. Ask the agent to do something in an app.",
		screenshot: (app: string) => `What the agent last saw in ${app}`,
		apps: "Allowed apps",
		noApps: "None yet. The agent asks you before it first uses an app.",
		addApp: "App name",
		add: "Allow",
		remove: "Remove",
		approvals: "Ask me before",
		risky: "Risky steps",
		every: "Every step",
		never: "Nothing",
		neverNote: "The agent sends, buys and deletes without asking in the allowed apps.",
		activity: "Activity",
		full: "Full control",
		fullOff:
			"Let the agent use any app without asking, and send, buy or delete when the task calls for it. Password managers and the security pages of System Settings stay off limits, and so does Pi unless you turn on Steer Pi.",
		fullOn:
			"On. The agent uses any app without asking you. What it sees goes to your model provider. Stop still works at any time.",
		computers: "Computers",
		computerReady: "Ready",
		computerSetUp: "Needs setting up",
		computerHereNote: "Two switches to turn on: they are at the top of the Skydeck page.",
		computerChat: "New chat",
		computerAsk: (name: string) => `When Skydeck asks you on ${name}`,
		asks: (ask: Ask) =>
			({
				risky: "Ask for new apps and risky steps",
				every: "Ask before every step",
				never: "Don't ask",
			})[ask],
		sureNever: (name: string) =>
			`Every chat that can use Skydeck may then use any app on ${name}, and send, buy or delete there, without asking you. Password managers and the security pages of System Settings stay off limits.`,
		sureNeverYes: "Don't ask",
		sureNo: "Cancel",
		sureRemove: (name: string) =>
			`No chat can use ${name} after this. Nothing on it changes, and you can add it again.`,
		uses: "Using",
		usesNote: "The computer whose apps this chat uses",
		usesGone: (name: string) => `${name} (removed)`,
		advanced: "Advanced",
		homeTry: "Try it: open a chat and ask “Open Calculator and work out 18% of 64”.",
		remoteOffer: "Another Mac, or an Omarchy (Hyprland) desktop, that this Mac reaches over SSH without a password.",
		remoteHost: "user@host",
		remotePick: "Choose a computer",
		remoteOther: "Another one…",
		remoteAdd: "Add a computer",
		remoteNoHost: "That isn't an SSH host. Write it as user@host, or a name from your SSH config.",
		remoteFailed: "That didn't work on the other computer. Check that it is online, then try again.",
		remoteNoVoice: "Voice works for this Mac only. Type what you want done instead.",
		remoteSay: (name: string) => `Type what you want done on ${name}.`,
		remoteSayNote: "The agent works on its screen; you see its last window here.",
		remoteFirstNote: "Each request you type shows up here as a chat.",
		remotePreferencesNone: "Write how you like things done on this computer. Skydeck goes by it every time.",
		remoteAsks: "It asks before it first uses an app, and before risky steps.",
		remoteStopAsking: "Stop asking on this computer",
		remoteType: "Type a request",
		remoteFull: "Full control is on: any app there, without asking.",
		remoteState: (state: RemoteState, system: RemoteSystem) =>
			({
				none: "",
				looking: "Connecting…",
				unreachable: "Can't connect over SSH",
				unsupported: "Not a Mac or an Omarchy desktop",
				notools: "Two small tools are missing",
				missing: "Cua Driver is missing",
				installing: "Setting it up…",
				unreadable: system === "mac" ? "Allow Cua Driver there" : "Apps there can't be read",
				locked: "Its screen is locked",
				ready: "",
			})[state],
		remoteNote: (state: RemoteState, system: RemoteSystem) =>
			({
				none: "",
				looking: "",
				unreachable:
					"Skydeck connects as your own ssh does, and can't answer questions. Check that `ssh` to it works in a terminal without a password.",
				unsupported: "It needs a signed-in Hyprland desktop. Sign in on its screen, then look again.",
				notools: "Skydeck types with them. On that computer, run: sudo pacman -S wtype wl-clipboard",
				missing:
					system === "mac"
						? "The free app that reads and clicks. It goes in the Applications folder there; nothing else is changed."
						: "The free app that reads and clicks. It goes in your home folder there; nothing else is changed.",
				installing: "This takes a minute the first time.",
				unreadable:
					system === "mac"
						? "On that Mac's screen, turn on Cua Driver under Accessibility and under Screen Recording. The button opens the page there. Then macOS asks once whether it may record the screen: click Allow."
						: "Its accessibility service doesn't answer. Restart it from here; apps open there now may need to be opened again.",
				locked:
					system === "mac"
						? "Skydeck never works behind a locked screen, or unlocks one. Sign in there, or with Screen Sharing."
						: "Skydeck never works behind a locked screen, or unlocks one. Unlock it there.",
				ready: "",
			})[state],
		remoteInstall: "Install",
		remoteRestart: "Restart the service",
		remoteAllow: "Open settings there",
		remoteAgain: "Look again",
		steer: "Steer Pi",
		steerOff:
			"Let the agent use Pi's own window: open chats, change pages, and write to your other agents in your name. Approving requests and changing its own permissions stay yours.",
		steerOn:
			"On. The agent can use Pi's window and write in your chats as you. It can't approve requests or change these settings.",
		steerTurnOn: "Turn on steering Pi",
		steerTurnOff: "Turn off steering Pi",
		model: "Model for voice",
		modelAuto: "The default is the fastest model Skydeck was tested with that you have connected.",
		modelOwn:
			"Live sessions use this model from the next one on. Pick one that can see pictures. A small, fast model still looks ahead while you speak.",
		modelDefault: (name: string) => (name === "" ? "Default model" : `Default model (${name})`),
		modelGone: (id: string) => `${id} (not available)`,
		modelThinking: "Thinking",
		modelLevel: (level: string) => `Thinking: ${level}`,
		space: "Its own space",
		spaceOffer:
			"Give live sessions a place of their own: a Skydeck space at the top of your Pi, where each one gets a thread named after what you did. This moves the voice there.",
		spaceOfferShared:
			"Give live sessions a place of their own: a Skydeck space, with a page that shows what each one got done. This moves the voice there.",
		spaceSetUp: "Set up the Skydeck space",
		spaceHere:
			"Each live session gets a thread in this space. Within ten minutes of the last one it goes on in the same thread; say “new live session” to start another.",
		goLiveHere: "Go live here: direct the agent out loud, with this chat as background and its summary back here",
		liveForHere: "Live for this chat. Tap ⌃⌥Space to end",
		liveElsewhere: "Open thread",
		voice: "Voice",
		voiceOff:
			"Tap ⌃⌥Space anywhere on this Mac and direct the agent out loud until you tap it again. Speech becomes text on the Mac; everything said while it is live goes to a conversation of its own, with a summary at the end.",
		voiceOn:
			"On. Tap ⌃⌥Space to start a live session: keep talking, each direction is taken as you pause. Tap again to end it, or press Esc twice to stop everything. Hold ⌃⌥Space instead to say one thing.",
		voiceStarting: "Starting on your Mac…",
		voiceTurnOn: "Turn on voice",
		voiceTurnOff: "Turn off voice",
		noHelper:
			"Skydeck's Mac helper couldn't be downloaded. Check the connection and try again, or build it yourself: see Skydeck's troubleshooting page.",
		voiceInSpace:
			"Voice is on in your Skydeck space, where each live session gets its thread. To talk about this chat, use the Go live button beside Send. To move voice here, turn it off in the space first.",
		voiceNeedsSession: "Voice needs a computer inside a session: there is nobody to talk to here.",
		spoken: "Said on the Mac",
		typed: "Typed on the Mac",
		liveTitle: (minutes: number, directions: number) =>
			`Live session · ${minutes} min · ${directions} ${directions === 1 ? "direction" : "directions"}`,
		liveOpen: "Open conversation",
		liveBriefing: "A live session began here. Its summary goes to the main chat when it ends.",
		turnOn: "Turn on full control",
		turnOff: "Turn off full control",
		askApp: "Let Skydeck use an app",
		askSteps: "Approve steps",
	},
});
