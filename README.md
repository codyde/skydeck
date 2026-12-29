# Skydeck

Lets any model you use in Pi see and operate this Mac: it reads app windows, clicks and types in the apps you allow, asks before risky steps, and shows you what it sees with a Stop button.

Beta, for macOS 14 or later and Pi Roam 1.12 or later. It uses [Cua Driver](https://github.com/trycua/cua) (MIT) to read windows and send input.

**Before you install it:** it lets a model see and use the apps you allow, as you. Pictures and text of those windows go to the model provider your session uses. Leave **Full control** off unless you want it to act without asking, and read [Limits](#limits): it is no sandbox.

## Set up

1. **The plugin.** In Pi, open the Plugins page, choose **Add plugin** and enter `git:github.com/codyde/skydeck`.
2. **A Computer.** In the sidebar, the **⋯** beside **+ New**, then **New Computer**. Made there, every chat in your Pi may use it; for one chat only, use that chat's own ⋯, then **New…** and **Computer**. Under **Get this Mac ready** it installs Cua Driver and takes you to its two switches in System Settings, Accessibility and Screen Recording.
3. **Your apps.** Allow the ones it may use, or let the agent ask. Typed requests work from here.
4. **Voice**, if you want it. Press **Turn on voice** in the Computer and allow the microphone and speech recognition. The first time, it downloads Skydeck's small Mac app (signed, and notarized by Apple) to `~/Library/Application Support/Skydeck/`.
5. **Set up the Skydeck space** in the Computer, if you want each live session in a thread of its own.

### Cua Driver by hand

The button installs Cua's 0.88.0 release, the one this was built with; a Cua Driver already there is used as it is. To do it yourself, see [Cua's own instructions](https://github.com/trycua/cua), then run `~/.local/bin/cua-driver permissions grant`. Its anonymous usage data is Cua's: `/Applications/CuaDriver.app/Contents/MacOS/cua-driver telemetry disable` turns it off.

### Your own words

Names it keeps hearing wrong go in `~/Library/Application Support/Skydeck/words.json`, each with what is heard for it:

```json
{ "Lighthouse": ["light house", "lite house"] }
```

## Voice

Tap ⌃⌥Space for a live session: the microphone stays open and each thing said is taken as a direction at a short pause, until ⌃⌥Space again, Esc twice, or "stop listening" (30 minutes without a word end it too). "Stop" or "cancel that" halts the agent and goes on listening. Everything said near the Mac meanwhile is taken. A live session is a conversation of its own beside the chat (a subagent tab, archived at the end), on Claude Sonnet 5.6 low when the session has it, with the computer's tools alone and a short briefing from the chat; the chat gets one summary card when it ends. Work that isn't done in an app is passed on to the chat. Hold ⌃⌥Space instead to say one thing. Speech becomes text on the Mac (on-device recognition only); the text goes to the session as the message of the person who turned voice on. Anyone at this Mac's keyboard then speaks as them. Esc cancels while listening; Esc twice, the pill's Stop, or the menu bar stops the agent. While you speak it already opens what you name: apps at once, and things in the window in front through a small fast model (Claude Haiku 5.5, else GPT-6 Luna, when the session has it), which gets your words so far and the names of what is in the window. Ahead of the end it only opens and scrolls, never anything that may do more, full control or not. Its cost isn't in the session's total. One computer has the voice at a time: in a chat, live sessions belong to that chat; in a space (an owner's **Set up the Skydeck space** makes one, and moves the voice, the allowed apps and full control there), each gets a thread of its own, going on in the last one within ten minutes ("new live session" begins another). **Go live here** beside Send in any chat gives a live session that chat's background and sends its summary back there. "Send this to the … chat" passes words on to a chat by its name, only right after the person said so. The app the agent works in comes to the front; when it is done Pi does, with the answer, except for what was said in a live session: then the apps stay in front.

## What it adds

- **Computer** (kind `skydeck.computer`): made with **New Computer** (the sidebar's ⋯) or by an agent (`skydeck__computer__make`), by someone who may use This device. Its live view shows the last picture, Stop, the allowed apps, what needs approval and the activity.
- **Three agent tools**, given directly to the model while its session has a computer: `computer_look`, `computer_act` (up to 20 steps, answers with what changed) and `computer_ask_app`. A vision model works best; a text-only one gets the window's controls as text.

## Rules, kept on the server

- Only apps a person allowed. Never Pi, Cua Driver, System Settings, Keychain Access or password managers, nor a window titled "Pi Roam" (approvals are given there).
- Risky steps wait for a person: controls named like Send, Buy or Delete, controls without a name, Return, line breaks, unusual shortcuts. A yes covers exactly those steps, once. A person can choose every step or nothing instead.
- **Full control**, off until a person at Editor turns it on in the live view: any app but the never allowed ones, and no questions, risky steps included. Agents can't turn it on through these tools.
- Password fields are never filled, and a password manager's prompt in a web page (1Password's Unlock) is only ever put away.
- Stop takes effect between two steps; only a person resumes.

## Limits

- **It is a guard on these tools, not a sandbox.** An agent with the bash tool can run programs on this Mac itself, `cua-driver` included. Switch off its coding tools where that matters.
- Risk is judged by names in the window: an app that labels things oddly can get past it.
- Pictures and text of allowed windows go to the model provider the session uses, and everyone who may read the session can see the live view.
- Pictures are taken per look, not streamed: speed depends on the model. In a small test Claude Sonnet 5.6 on low was the fastest that got it right.

## Develop

To use a Mac helper of your own instead of the published one, run `helper/build.sh` (needs `xcode-select --install`); `SKYDECK_SIGN="<signing identity>"` keeps macOS's permissions across builds. One at least as new as the plugin wants is left alone. `helper/release.sh` makes the published one.

`npm run format`, `npm run check`, `npm test`. `desk.ts` holds the rules, `risk.ts` what needs a yes, `driver.ts` the driver.
