# Skydeck

Let an agent in Pi see and use the apps on your Mac. Type what you want, or say it out loud, with any model you use in Pi.

Skydeck is in beta.

## Get started

You need a Mac with macOS 14 or later, Pi Roam 1.12 or later, and a model connected in Pi. One that can see pictures works best.

### 1. Install the plugin

1. In Pi, click the gear at the bottom of the sidebar, then **Plugins**.
2. Click **Add plugin** and enter:

   ```text
   git:github.com/codyde/skydeck@release
   ```

3. Click **Look up**, then **Install**.

That works in the Pi Roam Mac app as it is. If macOS offers to install its command line developer tools, accept, then try again: Pi downloads the plugin with git.

It is on npm too, as `npm:@codyde/pi-roam-skydeck`, for a Pi that runs on a Node with npm. The Mac app has none.

### 2. Get your Mac ready

1. Point at **+ New** at the top of the sidebar, click the **⋯** on its right, and choose **New Skydeck**. It opens on its own page.
2. Follow **Get this Mac ready**. It installs Cua Driver, the app that does the seeing and clicking, and opens the two settings to turn on for it: Accessibility and Screen Recording. Each step ticks itself off.

![New Skydeck in the sidebar's menu, and the Get this Mac ready list](docs/images/new-skydeck.png)

### 3. Try it

On the Skydeck page, click **Type instead** and ask for something small:

> Open Calculator and work out 18% of 64.

The agent asks before it uses an app for the first time. Say yes, and watch it work.

### 4. Talk to it (optional)

1. On the Skydeck page, click **Turn on voice**. Allow the microphone and speech recognition when macOS asks.
2. Tap **⌃⌥Space** (Control, Option and Space), say what you want, and keep going. Tap it again when you're done.

## Everyday use

| To | Do this |
| --- | --- |
| Start or end a live session | Tap ⌃⌥Space |
| Say just one thing | Hold ⌃⌥Space while you talk |
| Type instead of talking | Click the Deck, or choose **Type instead…** from Skydeck's menu bar icon |
| Answer a question | Click **Allow** or **Don't** on the Deck |
| Stop everything | Press Esc twice, or click **Stop** |
| Talk about the chat you have open | Click **Go live here** beside Send |
| Tell it how you like things | Say "remember that…", or write it under **Preferences** on the Skydeck page |
| Use it from any chat | Ask, and say where: "on the studio, …" |
| See or change which computer a chat uses | **Using**, below where you type |
| Work on another Mac, or an Omarchy desktop, over SSH | **Add a computer** on the Skydeck page |
| Let it use Pi's own window | **Steer Pi**, under **Advanced** in **Skydeck settings** |
| Choose the model it uses live | **Model for voice**, under **Advanced** in **Skydeck settings** |
| Choose when it asks you | The menu beside each computer on the Skydeck page |

The Deck is the dark strip that hangs from the menu bar while Skydeck listens or works. Open **Skydeck settings** with the gear beside Skydeck in the sidebar, or from ⌘K. There is more in the [guide](docs/guide.md): live sessions, a Computer for one chat only, and words it keeps hearing wrong.

## Before you rely on it

- **What it sees leaves your Mac.** Pictures and text of the windows it uses go to the model provider you use in Pi.
- **It asks before risky steps**, such as sending, buying and deleting. **Don't ask** turns that off for a computer, for every app and in every chat. Leave it until you trust it.
- **Some apps are always off limits:** password managers, Keychain Access, and the privacy, security and account pages of System Settings. Pi itself is too, unless you turn on **Steer Pi**.
- **It isn't a sandbox.** An agent that can run commands on your Mac can get around these limits. See [safety](docs/safety.md).

## Help

- [Something isn't working](docs/troubleshooting.md)
- [Update or remove Skydeck](docs/guide.md#update-or-remove)
- [Work on Skydeck itself](docs/developing.md)
- [What changed](CHANGELOG.md)

Skydeck is MIT licensed. It uses [Cua Driver](https://github.com/trycua/cua), also MIT licensed.
