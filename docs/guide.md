# Guide

How to use Skydeck once it is set up. To set it up, see [Get started](../README.md#get-started).

## Live sessions

Tap ⌃⌥Space and the microphone stays open. Each thing you say is taken when you pause, so keep directing as you go.

- **To end it**, tap ⌃⌥Space again, or say "stop listening". It also ends after 30 minutes without a word.
- **To halt the agent and keep talking**, say "stop" or "cancel that".
- **To stop everything**, press Esc twice.

Apps stay in front while you are live. When you end the session, you get a short recap in Pi.

Everything said near your Mac during a live session is taken as a direction. Speech becomes text on your Mac; the text goes to your model.

### The Deck

The dark strip under the menu bar shows what Skydeck hears and does. When nothing is going on, only its ring is left. A blue line goes round the window the agent is using.

- **Type instead of talking:** click it, write, and press Return. When you aren't live, choose **Type instead…** from Skydeck's menu bar icon.
- **Answer a question:** it shows what the agent wants to do. Click **Allow** or **Don't**. You can say "no" out loud, but a yes is always a click. A question too long to show whole opens in Pi.
- **Move it:** drag it left or right.

### When a TV is on

In a live session, Skydeck ignores voices that are clearly quieter than yours. It learns how loud you are as you talk and remembers it, so there is nothing to set up. The very first sentence may still come with some TV in it.

- **To tune it at once,** hold ⌃⌥Space, say a sentence the way you normally do, and let go. Do that too if you move to another room or microphone.
- **To check it,** go live without speaking. The Deck's ring should stay still while the TV talks, and move when you do.
- **If the TV still gets in,** hold ⌃⌥Space while you talk instead of tapping it. Then it listens only while the keys are down.
- **Or try Apple's Voice Isolation:** choose **Voice Isolation…** from Skydeck's menu bar icon, start a live session, and pick it in the panel. It doesn't work well on every Mac. Choose it again to turn it off.

It can't tell voices apart, only how loud they are: a TV about as loud as you gets through. To turn this off, untick **Keep background voices out** in the same menu.

### Where they are kept

Each live session gets its own thread, named after what you did. Start another within ten minutes and it continues in the same thread. Say "new live session" to begin a new one.

The Skydeck space opens on its own page: how to start talking, what each session got done, and the last window the agent saw. To type instead, click **Type instead**.

A Computer that belongs to one chat keeps its live sessions in that chat. **Set up the Skydeck space** in the Computer gives them threads of their own, and moves the voice, the allowed apps and full control there.

### With a chat

- **Go live here**, beside Send, starts a live session that knows what the chat is about. The recap comes back to that chat.
- Say "send this to the … chat" during a live session to pass something to another chat by its name.

## Which chats can use your Mac

Chats inside your **Skydeck** space can. They share its allowed apps. Other chats can't, unless you give them a Computer of their own.

- **For one chat:** open it, click the **+** beside its **Chat** tab, then **New…** and **Computer**. You can also ask the chat's agent to make one.
- **For every chat:** click the **⋯** beside **+ New**, then **New thing…** and **Computer**.

## What it may do

These are in **Computer settings**, at the bottom of the Skydeck page:

- **Allowed apps**: the apps it may see and use. The agent can ask you to add one.
- **Ask me before**: risky steps (the default), every step, or nothing.
- **Full control**: any app except the ones always off limits, without asking.

## Preferences

Tell Skydeck how you like things, and every session goes by it.

- **Out loud:** "Remember that I use Apple Mail for email", or "from now on, keep my messages short".
- **On the page:** write one under **Preferences** on the Skydeck page.

Nothing is kept unless you ask. To see what is, look under **Preferences**: each one shows when you added it.

- **To remove one,** click **Remove**, or say "forget that I use Apple Mail".
- **To remove everything,** click **Clear all** and confirm. They can't be brought back.

What you say in the moment always comes first. A preference never makes a risky step skip your yes. Don't put passwords here: the text goes to your model with every session.

## Words it hears wrong

Put names it keeps getting wrong in `~/Library/Application Support/Skydeck/words.json`, each with what it hears instead:

```json
{ "Lighthouse": ["light house", "lite house"] }
```

## Your own typefaces

Skydeck follows your Mac's light or dark setting. To use typefaces of your own, put them in `~/Library/Application Support/Skydeck/fonts`, then restart Pi:

- `Sans-Regular`, `Sans-Medium`, `Sans-SemiBold` and `Sans-Bold` for text
- `Mono-Regular` and `Mono-Bold` for buttons and small labels

They can be `.woff2`, `.ttf` or `.otf` files of up to 400 KB each. Leave out any you don't have.

## Update or remove

**Update:** open **Plugins** and use **Check now** under Plugin updates. The Mac app for voice updates itself.

**Remove:**

1. Turn off voice in **Computer settings**.
2. Open **Plugins**, open Skydeck, and choose **Remove**.
3. Delete `~/Library/Application Support/Skydeck`.
4. If nothing else uses Cua Driver, remove it with [Cua's instructions](https://github.com/trycua/cua).
