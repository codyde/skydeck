// The computer kind (`skydeck.computer`): this Mac, as a session's agents may see and operate it. People choose the
// apps and what needs their yes; the agents look and act in those apps only; anyone in the session may stop it. Also the
// two requests the agents raise: use an app, and take risky steps. Data only: every facet imports it.
import {
	arr,
	bool,
	editor,
	type IdOf,
	int,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	participant,
	Server,
	SessionId,
	type Static,
	str,
	union,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { skydeckPlugin } from "./plugin.ts";

/** An app on this Mac: its bundle id (what is checked) and its name (what is shown). */
export const App = obj({ bundle: str({ max: 300 }), name: str({ max: 300 }) });
export type App = Static<typeof App>;

/** What a person is asked about: risky steps, every step, or nothing. */
export const Ask = oneOf("risky", "every", "never");
export type Ask = Static<typeof Ask>;

/** Version 1's step, as it shipped: `Step` below is the one in use. */
const StepV1 = obj({
	do: oneOf("click", "type", "key", "scroll", "menu", "drag", "set", "wait"),
	/** The [number] of an element in the look the steps come from. */
	on: opt(int({ min: 0 })),
	x: opt(num()),
	y: opt(num()),
	toX: opt(num()),
	toY: opt(num()),
	/** type: the text; set: the value. */
	text: opt(str({ max: 20_000 })),
	/** key: "return", "tab", "cmd+s". */
	key: opt(str({ max: 40 })),
	/** menu: ["File", "Export…"]. */
	path: opt(arr(str({ max: 200 }), { max: 6 })),
	direction: opt(oneOf("up", "down", "left", "right")),
	amount: opt(int({ min: 1, max: 50 })),
	button: opt(oneOf("left", "right")),
	count: opt(int({ min: 1, max: 3 })),
	/** wait: how long. */
	ms: opt(int({ min: 0, max: 5_000 })),
	/** Brings the window forward for this step: only when it had no effect in the background. */
	front: opt(bool()),
});
const StepsV1 = arr(StepV1, { min: 1, max: 12 });

/** What a look answers: the window as text and a picture; `view` names it for the steps that follow. */
export const Look = obj({ view: str(), app: str(), title: str(), text: str(), image: union([str(), nul()]) });
export type Look = Static<typeof Look>;

/** A window opened while a person still spoke: what may be opened in it next, and its text for the agent. */
export const Ahead = obj({ view: str(), app: str(), browser: bool(), title: str(), items: arr(str()), text: str() });
export type Ahead = Static<typeof Ahead>;

/** The last picture people see: `image` a JPEG in base64, `mark` where the last click went (0 to 1 of its sides). */
export const Shot = obj({
	app: str(),
	title: str(),
	image: str(),
	mark: union([obj({ x: num(), y: num() }), nul()]),
});
export type Shot = Static<typeof Shot>;

/** One line of the activity: when, what, and whether it worked. */
export const Entry = obj({ id: int(), at: num(), text: str(), ok: bool() });
export type Entry = Static<typeof Entry>;

export const ComputerView = skydeckPlugin.view("live");

const ActArgsV1 = obj({ view: str({ max: 60 }), steps: StepsV1, sensitive: opt(bool()) });

/** Version 1's methods, as they shipped. */
const METHODS_V1 = {
	setPaused: method(obj({ paused: bool() })),
	setAsk: method(obj({ ask: Ask })),
	addApp: method(obj({ app: str({ min: 1, max: 300 }) })),
	removeApp: method(obj({ bundle: str({ max: 300 }) })),
	/** The window of an allowed app, launched when it isn't running; `open` a web address to open in it. */
	look: method(obj({ app: opt(str({ max: 300 })), open: opt(str({ max: 4_000 })) }), Look),
	/** The steps as a person reads them and why they need a yes (`""`: they don't). */
	assess: method(ActArgsV1, obj({ app: str(), steps: str(), because: str(), key: str() })),
	/** Finds an installed app the agents ask for; refused for one never allowed. */
	findApp: method(obj({ app: str({ min: 1, max: 300 }) }), obj({ app: App, allowed: bool(), key: str() })),
	/** A person's yes to exactly the question `key` names, used once. Called by the gate alone (`worker.ts`). */
	approve: method(obj({ key: str({ max: 100 }) })),
	/** Allows the app a person said yes to. */
	grantApp: method(obj({ app: str({ min: 1, max: 300 }) }), App),
	act: method(ActArgsV1, obj({ report: str(), look: union([Look, nul()]) })),
};

/** Version 1, as it first ran: never edited, only evolved below. */
const ComputerKindV1 = skydeckPlugin.thing("computer", {
	version: 1,
	make: { atLeast: editor },
	state: {
		paused: bool(),
		ask: Ask,
		apps: arr(App),
		shot: union([Shot, nul()]),
		activity: arr(Entry),
	},
	methods: METHODS_V1,
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["paused", "ask", "apps", "shot", "activity"],
			atLeast: viewer,
		},
		control: {
			label: messages.message("tickControl"),
			for: "people",
			gives: ["read", "setPaused"],
			atLeast: participant,
		},
		use: {
			label: messages.message("tickUse"),
			for: "agents",
			gives: ["read", "look", "assess", "findApp", "approve", "grantApp", "act"],
			atLeast: participant,
		},
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["control", "setAsk", "addApp", "removeApp"],
			atLeast: editor,
		},
	},
});

/** Version 2 added full control: any app but the never allowed ones, and no questions. Only people switch it. */
const ComputerKindV2 = ComputerKindV1.evolve((e) =>
	e
		.addState("full", bool())
		.addMethod("setFull", obj({ full: bool() }), nul())
		.changeTick("read", { gives: ["paused", "ask", "apps", "shot", "activity", "full"] })
		.changeTick("edit", { gives: ["control", "setAsk", "addApp", "removeApp", "setFull"] }),
);

/**
 * One step. What it acts on: `on`, an element's [number] in the view the steps come from; `find`, the words on it, looked
 * up when the step's turn comes (so a batch can go through windows not seen yet); or `x`, `y` in the view's picture.
 * Flat, with optional fields: every provider's models fill it reliably.
 */
export const Step = obj({
	do: oneOf("click", "type", "key", "scroll", "menu", "drag", "set", "wait", "until", "point"),
	on: opt(int({ min: 0 })),
	find: opt(str({ min: 1, max: 300 })),
	x: opt(num()),
	y: opt(num()),
	toX: opt(num()),
	toY: opt(num()),
	/** type: the text; set: the value; point: the words shown beside it. */
	text: opt(str({ max: 20_000 })),
	key: opt(str({ max: 40 })),
	path: opt(arr(str({ max: 200 }), { max: 6 })),
	direction: opt(oneOf("up", "down", "left", "right")),
	amount: opt(int({ min: 1, max: 50 })),
	button: opt(oneOf("left", "right")),
	count: opt(int({ min: 1, max: 3 })),
	/** until: waits for `find` to go instead of to come. */
	gone: opt(bool()),
	/** wait: how long; until: at most how long. */
	ms: opt(int({ min: 0, max: 60_000 })),
	front: opt(bool()),
});
export type Step = Static<typeof Step>;

export const Steps = arr(Step, { min: 1, max: 20 });

/** Steps in a view, or in an app's front window as it is when they start. */
const RunArgs = obj({
	view: opt(str({ max: 60 })),
	app: opt(str({ max: 300 })),
	steps: Steps,
	sensitive: opt(bool()),
});
export type RunArgs = Static<typeof RunArgs>;
const LookArgs = obj({ app: opt(str({ max: 300 })), open: opt(str({ max: 4_000 })) });
const Plan = obj({ app: str(), steps: str(), because: str(), key: str() });
const Ran = obj({ report: str(), look: union([Look, nul()]) });

/** The methods in use; its work on the server (`live.ts`) declares the same. */
const { setPaused, setAsk, addApp, removeApp, findApp, approve, grantApp } = METHODS_V1;
export const METHODS = {
	setPaused,
	setAsk,
	addApp,
	removeApp,
	findApp,
	approve,
	grantApp,
	setFull: method(obj({ full: bool() })),
	/** The front window of an app, whole. */
	see: method(LookArgs, Look),
	/** The steps as a person reads them and why they need a yes (`""`: they don't). */
	plan: method(RunArgs, Plan),
	/** Takes the steps; `look` is what changed since `view`, or the whole window without one. */
	run: method(RunArgs, Ran),
};

/** Version 3: batches that find their own way, looks that say only what changed, and voice. */
const ComputerKindV3 = ComputerKindV2.evolve((e) =>
	e
		.removeMethod("look")
		.removeMethod("assess")
		.removeMethod("act")
		.addMethod("see", LookArgs, Look)
		.addMethod("plan", RunArgs, Plan)
		.addMethod("run", RunArgs, Ran)
		.addState("voice", bool())
		.addState("voiceNote", str())
		.addMethod("setVoice", obj({ voice: bool() }), nul())
		.changeTick("read", {
			gives: ["paused", "ask", "apps", "shot", "activity", "full", "voice", "voiceNote"],
		})
		.changeTick("use", { gives: ["read", "see", "plan", "run", "findApp", "approve", "grantApp"] })
		.changeTick("edit", { gives: ["control", "setAsk", "addApp", "removeApp", "setFull", "setVoice"] }),
);

const SendTo = obj({ chat: str({ min: 1, max: 200 }), text: str({ min: 1, max: 8_000 }) });

/** What this Mac has of what agents need: Cua Driver, and its two switches in System Settings. */
export const SetupState = obj({
	driver: oneOf("unknown", "unsupported", "missing", "installing", "ready"),
	accessibility: bool(),
	screen: bool(),
});
export type SetupState = Static<typeof SetupState>;
/** A switch of Cua Driver's in System Settings. */
export const Switch = oneOf("accessibility", "screen");
export type Switch = Static<typeof Switch>;

/** Version 4: Skydeck's own space (`place` says whether a computer is in a chat or a space), and words sent to a chat. */
const ComputerKindV4 = ComputerKindV3.evolve((e) =>
	e
		.addState("place", oneOf("chat", "space"))
		.addMethod("setUpSpace", obj({}), WorkspaceId)
		.addMethod("sendTo", SendTo, obj({ chat: str() }))
		.changeTick("read", {
			gives: ["paused", "ask", "apps", "shot", "activity", "full", "voice", "voiceNote", "place"],
		})
		.changeTick("use", { gives: ["read", "see", "plan", "run", "findApp", "approve", "grantApp", "sendTo"] })
		.changeTick("edit", {
			gives: ["control", "setAsk", "addApp", "removeApp", "setFull", "setVoice", "setUpSpace"],
		}),
);

/** What came of a live session, as the space's page lists it: its thread, and its recap's first line. */
export const Recap = obj({ session: str(), line: str({ max: 200 }), at: num() });
export type Recap = Static<typeof Recap>;

/** Version 5: what this Mac still needs, and getting it. */
const ComputerKindV5 = ComputerKindV4.evolve((e) =>
	e
		.addState("setup", SetupState)
		.addMethod("installDriver", obj({}), nul())
		.addMethod("allowDriver", obj({ which: Switch }), nul())
		.changeTick("read", {
			gives: ["paused", "ask", "apps", "shot", "activity", "full", "voice", "voiceNote", "place", "setup"],
		})
		.changeTick("edit", {
			gives: [
				"control",
				"setAsk",
				"addApp",
				"removeApp",
				"setFull",
				"setVoice",
				"setUpSpace",
				"installDriver",
				"allowDriver",
			],
		}),
);

/** Version 6: what came of the live sessions, for the space's page. */
const ComputerKindV6 = ComputerKindV5.evolve((e) =>
	e.addState("recaps", arr(Recap)).changeTick("read", {
		gives: ["paused", "ask", "apps", "shot", "activity", "full", "voice", "voiceNote", "place", "setup", "recaps"],
	}),
);

/** How the person likes something, in their words: when, and whether they said it or wrote it on the page. */
export const Preference = obj({ id: str(), text: str({ max: 300 }), at: num(), how: oneOf("said", "written") });
export type Preference = Static<typeof Preference>;
const Remember = obj({ add: opt(str({ min: 1, max: 300 })), remove: opt(arr(int({ min: 1 }), { max: 50 })) });

/** Version 7: what the person told it to remember. Theirs to add to and clear; agents only at their word. */
const ComputerKindV7 = ComputerKindV6.evolve((e) =>
	e
		.addState("preferences", arr(Preference))
		.addMethod("remember", Remember, obj({ count: int() }))
		.addMethod("addPreference", obj({ text: str({ min: 1, max: 300 }) }), nul())
		.addMethod("dropPreferences", obj({ ids: arr(str(), { max: 200 }) }), nul())
		.changeTick("read", {
			gives: [
				"paused",
				"ask",
				"apps",
				"shot",
				"activity",
				"full",
				"voice",
				"voiceNote",
				"place",
				"setup",
				"recaps",
				"preferences",
			],
		})
		.changeTick("use", {
			gives: ["read", "see", "plan", "run", "findApp", "approve", "grantApp", "sendTo", "remember"],
		})
		.changeTick("edit", {
			gives: [
				"control",
				"setAsk",
				"addApp",
				"removeApp",
				"setFull",
				"setVoice",
				"setUpSpace",
				"installDriver",
				"allowDriver",
				"addPreference",
				"dropPreferences",
			],
		}),
);

/** Version 8: whether agents may operate Pi's own window, and the model live sessions are had with. A person's to set. */
const ComputerKindV8 = ComputerKindV7.evolve((e) =>
	e
		.addState("steer", bool())
		.addState("model", union([ModelChoice, nul()]))
		.addMethod("setSteer", obj({ steer: bool() }), nul())
		.addMethod("setModel", obj({ model: union([ModelChoice, nul()]) }), nul())
		.changeTick("read", {
			gives: [
				"paused",
				"ask",
				"apps",
				"shot",
				"activity",
				"full",
				"voice",
				"voiceNote",
				"place",
				"setup",
				"recaps",
				"preferences",
				"steer",
				"model",
			],
		})
		.changeTick("edit", {
			gives: [
				"control",
				"setAsk",
				"addApp",
				"removeApp",
				"setFull",
				"setVoice",
				"setUpSpace",
				"installDriver",
				"allowDriver",
				"addPreference",
				"dropPreferences",
				"setSteer",
				"setModel",
			],
		}),
);

/** How a computer over SSH stands; `"none"`: it is this Mac. */
export const RemoteState = oneOf(
	"none",
	"looking",
	"unreachable",
	"unsupported",
	"notools",
	"missing",
	"installing",
	"unreadable",
	"locked",
	"ready",
);
export type RemoteState = Static<typeof RemoteState>;

/** Version 9: a computer over SSH. `host` is where it is (`""`: this Mac), for as long as it lives. */
const ComputerKindV9 = ComputerKindV8.evolve((e) =>
	e
		.addState("host", str())
		.addState("remote", RemoteState)
		.addMethod("addRemote", obj({ host: str({ min: 1, max: 300 }) }), WorkspaceId)
		.addMethod("fixRemote", obj({}), nul())
		.changeTick("read", {
			gives: [
				"paused",
				"ask",
				"apps",
				"shot",
				"activity",
				"full",
				"voice",
				"voiceNote",
				"place",
				"setup",
				"recaps",
				"preferences",
				"steer",
				"model",
				"host",
				"remote",
			],
		})
		.changeTick("edit", {
			gives: [
				"control",
				"setAsk",
				"addApp",
				"removeApp",
				"setFull",
				"setVoice",
				"setUpSpace",
				"installDriver",
				"allowDriver",
				"addPreference",
				"dropPreferences",
				"setSteer",
				"setModel",
				"addRemote",
				"fixRemote",
			],
		}),
);

/** What a computer over SSH is; `""`: this Mac, or it hasn't said yet. */
export const RemoteSystem = oneOf("", "linux", "mac");
export type RemoteSystem = Static<typeof RemoteSystem>;

/** Version 10: that computer may be another Mac. */
const ComputerKindV10 = ComputerKindV9.evolve((e) =>
	e.addState("system", RemoteSystem).changeTick("read", {
		gives: [
			"paused",
			"ask",
			"apps",
			"shot",
			"activity",
			"full",
			"voice",
			"voiceNote",
			"place",
			"setup",
			"recaps",
			"preferences",
			"steer",
			"model",
			"host",
			"remote",
			"system",
		],
	}),
);

/**
 * Version 11: one is made for another computer at once: `on`, the name or host of one a person added (left out:
 * this Mac).
 */
const ComputerKindV11 = ComputerKindV10.evolve((e) => e, { input: obj({ on: opt(str({ min: 1, max: 300 })) }) });

/**
 * Version 12: what goes for a computer goes in every chat (@computers.ts@), and it says what it is called. One is made
 * for the computer named, or where the chat's own files and commands are (@machine@), or for this Mac.
 */
const ComputerKindV12 = ComputerKindV11.evolve(
	(e) =>
		e.addState("called", str()).changeTick("read", {
			gives: [
				"paused",
				"ask",
				"apps",
				"shot",
				"activity",
				"full",
				"voice",
				"voiceNote",
				"place",
				"setup",
				"recaps",
				"preferences",
				"steer",
				"model",
				"host",
				"remote",
				"system",
				"called",
			],
		}),
	{
		input: obj({
			on: opt(str({ min: 1, max: 300 })),
			machine: opt(str({ max: 200 })),
			label: opt(str({ max: 200 })),
		}),
	},
);

/** Which computer an agent wants: as the make input has it. */
const Wanted = {
	on: opt(str({ min: 1, max: 300 })),
	machine: opt(str({ max: 200 })),
	label: opt(str({ max: 200 })),
};
/** Version 13: a chat's own one is moved to another computer, so a chat has one. `moved` false: this one stays where it is. */
export const ComputerKind = ComputerKindV12.evolve((e) =>
	e.addMethod("moveTo", obj(Wanted), obj({ moved: bool() })).changeTick("use", {
		gives: ["read", "see", "plan", "run", "findApp", "approve", "grantApp", "sendTo", "remember", "moveTo"],
	}),
);

/** A computer as the pages show it. */
export const Listed = obj({
	host: str(),
	name: str(),
	ask: Ask,
	apps: arr(App),
	steer: bool(),
	state: RemoteState,
	system: RemoteSystem,
});
export type Listed = Static<typeof Listed>;
const AtHost = obj({ host: str({ max: 300 }) });

/** The computers Skydeck may use, for the pages of a person who may use This device. */
export const ComputersPage = skydeckPlugin.remote("computers", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { able: bool(), list: arr(Listed), near: arr(str()) },
	methods: {
		add: method(AtHost, str()),
		remove: method(AtHost),
		setAsk: method(obj({ host: str({ max: 300 }), ask: Ask })),
		setSteer: method(obj({ host: str({ max: 300 }), steer: bool() })),
		removeApp: method(obj({ host: str({ max: 300 }), bundle: str({ max: 300 }) })),
		/** Gets what is missing there, or looks again. */
		fix: method(AtHost),
		/** A new chat that works there. */
		start: method(AtHost, WorkspaceId),
		/** Has a chat work there from now on. */
		use: method(obj({ session: SessionId, host: str({ max: 300 }) })),
	},
});

/**
 * A Skydeck space: a Computer, and a thread for each live session had with it. Ones from before 0.13 are projects that
 * open with `HomeView`, and go on as they are.
 */
export const Space = skydeckPlugin.workspace("space", {
	leaf: false,
	make: { atLeast: editor, for: "people" },
	input: obj({}),
	showsThings: true,
});

/** The Skydeck space's own page. */
export const HomeView = skydeckPlugin.view("home");

/** The sessions right in a space, the newest first. */
export const SpaceSessions = skydeckPlugin.selection("space-sessions", {
	kinds: [SessionWorkspace],
	depth: "here",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/**
 * Voice as the pages of the person who has it see it: whether they may go live from a chat, the chat the live session
 * is for (`""`: none), the space its sessions go to (`""`: none of its own), and a session to bring up (`count` rises with each).
 */
export const VoicePage = skydeckPlugin.remote("voice-page", {
	version: 3,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { mine: bool(), live: bool(), tied: str(), space: str(), show: obj({ session: str(), count: int() }) },
	methods: {
		/** Without a session: where the voice's live sessions go by themselves. */
		goLive: method(obj({ session: opt(SessionId) })),
	},
});

/** A typeface of the person's own: one weight of Skydeck's text or its labels, as base64. */
export const OwnFont = obj({ family: oneOf("Skydeck Sans", "Skydeck Mono"), weight: int(), data: str() });
export type OwnFont = Static<typeof OwnFont>;
export const OwnFonts = skydeckPlugin.remote("fonts", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: { all: method(undefined, arr(OwnFont)) },
});

/** What a live session's conversation begins with: how to go about it, and what the main chat was about (`about`). */
export const LiveBriefing = skydeckPlugin.entry<{ about: string }>("live-briefing");

/** What came of a live session, in the main chat: `conversation` holds it whole. */
export const LiveSummary = skydeckPlugin.entry<{
	summary: string;
	conversation: string;
	name: string;
	minutes: number;
	directions: number;
	/** Where `conversation` is, when not in the session the card is in. */
	session?: string;
}>("live-summary");

/** What a person said (or `typed`) to the Mac, in a transcript: drawn as their message. */
export const Spoken = skydeckPlugin.entry<{ text: string; typed?: boolean }>("spoken");

/** A computer's id. */
export type ComputerId = IdOf<typeof ComputerKind>;
export const ComputerId = str<ComputerId>();

/** May the agents see and operate `name` on this Mac? */
export const AllowApp = skydeckPlugin.request("app", {
	version: 1,
	input: obj({ name: str({ max: 300 }), bundle: str({ max: 300 }) }),
	answer: obj({ allow: bool() }),
	answeredBy: { atLeast: editor },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("askApp"),
	describe: ({ name, bundle }) => `See and operate ${name} (${bundle})`,
	waiting: "Waiting for a person to allow the app",
});

/** May the agents take these steps in `app`? */
export const AllowSteps = skydeckPlugin.request("steps", {
	version: 1,
	input: obj({ app: str({ max: 300 }), steps: str({ max: 8_000 }), because: str({ max: 600 }) }),
	answer: obj({ allow: bool() }),
	answeredBy: { atLeast: editor },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	title: messages.message("askSteps"),
	describe: ({ app, steps, because }) => `In ${app}: ${steps}. Asked because: ${because}`,
	waiting: "Waiting for a person to approve the steps",
});
