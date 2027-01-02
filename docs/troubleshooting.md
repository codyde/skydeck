# Troubleshooting

## I can't find New Skydeck

It is in the **⋯** menu beside **+ New**, not under **+ New** itself. If it isn't there, reload Pi. Then check that Skydeck is listed and on under **Plugins**, and that it is version 0.13.0 or later.

## Get this Mac ready

**Cua Driver doesn't install.** Check your connection, and that your account may add apps to the Applications folder. You can also install it yourself with [Cua's instructions](https://github.com/trycua/cua). Skydeck uses the one it finds.

**A setting is on, but its step doesn't tick off.** Give it a few seconds. If macOS asks to quit and reopen Cua Driver, accept. If it still doesn't, turn Cua Driver off and on again in that setting.

**Cua Driver isn't in the settings list.** Click **Open settings** again under **Get this Mac ready**. That makes Cua Driver ask macOS, which adds it to the list.

## The agent doesn't use my apps

- Check that the Computer doesn't say **Stopped**. If it does, click **Resume**.
- Check that the app is under **Allowed apps**, or tell the agent to ask for it.
- Password managers, Keychain Access and Pi can't be allowed, nor the privacy, security and account pages of System Settings.
- If it often clicks the wrong thing, try a model that can see pictures.
- If a model on your own computer is slow to begin each request, see whether its server keeps earlier prompts in memory (a "prompt cache" or "prefix cache"), and let it keep more of them. An agent sends many short requests, and with few kept it reads its instructions anew each time.

**It says an app has no window, or didn't do something.** The Deck says what was missed. For more, read the end of `~/Library/Application Support/Skydeck/events.log`: it has each step's kind, time and error, never what was on screen.

**A chat says it can't use apps.** Only chats inside the Skydeck space can, unless you gave that chat its own Computer. See [which chats can use your Mac](guide.md#which-chats-can-use-your-mac).

## Voice

**Turn on voice fails.** It downloads a small Mac app the first time, so check your connection. You can also [build it yourself](developing.md#the-mac-app).

**“… is out of credit” or “… needs you to sign in again”.** The account behind your chosen model refused the request. Pick another model in **Skydeck settings**, or add credit or sign in where you have that account, and go on talking.

**⌃⌥Space does nothing.** Check that voice is on in **Skydeck settings**, and that no other app uses the same shortcut. Voice works on the Mac that Pi runs on, not on one you open Pi from.

**It doesn't hear me.** In System Settings, under Privacy & Security, allow Skydeck for Microphone and for Speech Recognition. Check that the right microphone is chosen under Sound.

**A click on Allow does nothing.** Clicks made by other programs, such as remote control or screen sharing, don't count. Answer in Pi instead.

**It ignores me in a live session.** It may think you are a background voice. Hold ⌃⌥Space and say a sentence to tune it, or untick **Keep background voices out** in Skydeck's menu bar icon.

**It keeps getting a name wrong.** Add it to [your own words](guide.md#words-it-hears-wrong).

## Report a problem

[Open an issue](https://github.com/codyde/skydeck/issues) with your macOS version, whether your Mac has Apple silicon or Intel, and a screenshot of the Computer. Check the screenshot first: it shows the last window the agent saw.

For voice problems, add the end of `~/Library/Application Support/Skydeck/events.log`. It says what happened and when, not what you said.
