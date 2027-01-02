# Developing

Skydeck is a Pi Roam plugin in TypeScript, with a small Mac app in Swift for voice.

```sh
git clone https://github.com/codyde/skydeck.git
cd skydeck
npm install
npm run check
npm test
npm run test:page
helper/test.sh
npm run check:mac
```

`npm run check:mac-there <host>` does the same on another Mac over SSH, with Calculator and TextEdit. It needs Node 26.15.1 or later. To run your copy in Pi, add its folder under **Plugins**, **Add plugin**. The tests use stand-ins and never touch your Mac's apps. `check:mac` does: it uses Calculator, a scratch file in TextEdit and the browser you have open, and times each step. Run it before a release and after a new Cua Driver.

## Where things are

| File | What it does |
| --- | --- |
| `contract.ts` | The Computer (`skydeck.computer`): its state and methods |
| `desk.ts`, `risk.ts` | The rules, and what needs a yes |
| `driver.ts`, `screen.ts` | Talking to Cua Driver, and reading what it sees |
| `worker.ts` | The agent's tools and instructions |
| `pilot.ts`, `aside.ts`, `lookout.ts` | Voice, live sessions and their threads |
| `hud.ts`, `asks.ts` | What the Deck shows, and its questions |
| `choices.ts`, `models-kept.ts` | Which models direct and look ahead, and the ones a session holds |
| `scout.ts` | What is opened while you still speak |
| `setup.ts`, `helper-app.ts`, `get-app.ts` | Getting the Mac ready, and the checked downloads |
| `loose-steps.ts` | Steps in a smaller model's words, made into Skydeck's own |
| `preferences.ts`, `preferences.tsx` | What a person asked it to remember |
| `pace.ts` | How fast a model reads, and lighter screens for a slow one |
| `mac-there.ts`, `omarchy.ts` | Another Mac and an Omarchy desktop over SSH: their drivers |
| `computers.ts` | The list of computers and what goes for each, for every chat |
| `computers-page.ts`, `computers-view.tsx` | That list for the pages, and the menu below the composer |
| `ssh.ts`, `remote.ts` | The line to a computer over SSH, and what it still needs |
| `rail.tsx` | Skydeck's group in Pi's sidebar |
| `space.ts`, `home.tsx`, `space-icon.tsx` | The Skydeck space, its page and its icon |
| `computer-view.tsx`, `live-card.tsx`, `go-live.tsx` | The rest of what people see in Pi |
| `frost.module.css`, `helper/Frost.swift` | The look, in Pi and on the Mac |
| `helper/` | The Mac app |

While its session has a Computer, a model gets `computer_look`, `computer_act` (up to 20 steps, answering with what changed) and `computer_ask_app`. Agents make a Computer with `skydeck__computer__make`.

## The Mac app

To use your own build, install Apple's command line tools (`xcode-select --install`), then run:

```sh
helper/build.sh
```

With `SKYDECK_SIGN="<signing identity>"`, macOS keeps the microphone permission from one build to the next. Skydeck leaves a build alone when it is at least as new as the one the plugin wants.

The `release` branch is what people install: the plugin without its `package.json`, made anew at each release. With one, Pi runs npm for the plugin's dependencies, there or not, and its Mac app has no npm.

`npm publish` puts a version on npm: only what `files` in `package.json` names goes in. To test exactly that, unpack `npm pack`'s file and run the tests with `SKYDECK_TEST_PACKAGE=<its package folder>`.

`helper/release.sh` builds, signs and notarizes a release, and writes its checksum to `helper-app.ts`.
