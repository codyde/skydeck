// The plugin's texts people read: the computer's title, ticks and view, and the two questions its agents may ask.

import { skydeckPlugin } from "./plugin.ts";

export const messages = skydeckPlugin.messages({
	en: {
		kindTitle: "Computer",
		view: "Live view",
		tickRead: "Watch",
		tickControl: "Stop and resume",
		tickUse: "See and operate the allowed apps",
		tickEdit: "Choose apps and approvals",
		needsDevice: "Only people who may use This device can add a computer: it operates this Mac.",
		stop: "Stop",
		resume: "Resume",
		running: "Ready",
		stopped: "Stopped. The agent can't see or do anything here until you resume.",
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
			"Let the agent use any app without asking, and send, buy or delete when the task calls for it. Password managers, System Settings and Pi stay off limits.",
		fullOn:
			"On. The agent uses any app without asking you. What it sees goes to your model provider. Stop still works at any time.",
		space: "Its own space",
		spaceOffer:
			"Give live sessions a place of their own: a Skydeck space at the top of your Pi, where each one gets a thread named after what you did. This moves the voice, the allowed apps and full control there. In this chat the agent goes back to asking.",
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
		voiceNeedsSession: "Voice needs a computer inside a session: there is nobody to talk to here.",
		spoken: "Said on the Mac",
		liveTitle: (minutes: number, directions: number) =>
			`Live session · ${minutes} min · ${directions} ${directions === 1 ? "direction" : "directions"}`,
		liveOpen: "Open conversation",
		liveBriefing: "A live session began here. Its summary goes to the main chat when it ends.",
		turnOn: "Turn on full control",
		turnOff: "Turn off full control",
		askApp: "Let the agent use an app",
		askSteps: "Approve steps on this Mac",
	},
});
