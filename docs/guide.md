# Guide

How to use Skydeck once it is set up. To set it up, see [Get started](../README.md#get-started).

## Live sessions

Tap ⌃⌥Space and the microphone stays open. Each thing you say is taken when you pause, so keep directing as you go.

- **To end it**, tap ⌃⌥Space again, or say "stop listening". It also ends after 30 minutes without a word.
- **To halt the agent and keep talking**, say "stop" or "cancel that".
- **To stop everything**, press Esc twice.

Apps stay in front while you are live. When you end the session, you get a short recap in Pi.

Everything said near your Mac during a live session is taken as a direction. Speech becomes text on your Mac; the text goes to your model.

### Where they are kept

Each live session gets its own thread, named after what you did. Start another within ten minutes and it continues in the same thread. Say "new live session" to begin a new one.

The Skydeck space opens on its own page: how to start talking, what each session got done, and the last window the agent saw. To type instead, click **Type instead**.

If your Computer belongs to one chat, live sessions stay with that chat. **Set up the Skydeck space** in the Computer gives them threads of their own, and moves the voice, the allowed apps and full control there.

### With a chat

- **Go live here**, beside Send, starts a live session that knows what the chat is about. The recap comes back to that chat.
- Say "send this to the … chat" during a live session to pass something to another chat by its name.

## Which chats can use your Mac

A Computer made with **New Computer** in the sidebar is shared: every chat in your Pi can use it, with the same allowed apps.

To give one chat a Computer of its own, open the chat, click the **+** beside its **Chat** tab, then **New…** and **Computer**. You can also ask the chat's agent to make one.

## What it may do

These are in the Computer:

- **Allowed apps**: the apps it may see and use. The agent can ask you to add one.
- **Ask me before**: risky steps (the default), every step, or nothing.
- **Full control**: any app except the ones always off limits, without asking.

## Words it hears wrong

Put names it keeps getting wrong in `~/Library/Application Support/Skydeck/words.json`, each with what it hears instead:

```json
{ "Lighthouse": ["light house", "lite house"] }
```

## Update or remove

**Update:** open **Plugins** and use **Check now** under Plugin updates. The Mac app for voice updates itself.

**Remove:**

1. Turn off voice in the Computer.
2. Open **Plugins**, open Skydeck, and choose **Remove**.
3. Delete `~/Library/Application Support/Skydeck`.
4. If nothing else uses Cua Driver, remove it with [Cua's instructions](https://github.com/trycua/cua).
