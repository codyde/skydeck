# Guide

How to use Skydeck once it is set up. To set it up, see [Get started](../README.md#get-started).

## Live sessions

Tap ⌃⌥Space and the microphone stays open. Each thing you say is taken when you pause, so keep directing as you go.

- **To end it**, tap ⌃⌥Space again, or say "stop listening". It also ends after 30 minutes without a word.
- **To halt the agent and keep talking**, say "stop" or "cancel that".
- **To stop everything**, press Esc twice.

Apps stay in front while you are live. When you end the session, you get a short recap in Pi.

**To step in**, just use your Mac. The agent waits while you move the mouse, click, scroll or type, and goes on a moment after you stop. To turn that off, click Skydeck in the menu bar and choose **Pause while I use the Mac**.

**When you ask a question**, the answer stands on a card under the Deck until you close it or say "close the answer".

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

A Computer that belongs to one chat keeps its live sessions in that chat. **Set up the Skydeck space** in the Computer gives them threads of their own, and moves the voice there.

### In the sidebar

**Skydeck** has its own group in Pi's sidebar. **Start talking** starts a live session. Open the group for **Sessions**: the newest sessions, and the Skydeck page when you click its name. The **⋯** beside it renames the folder; the new name shows here.

### With a chat

- **Go live here**, beside Send, starts a live session that knows what the chat is about. The recap comes back to that chat.
- Say "send this to the … chat" during a live session to pass something to another chat by its name.

## Computers

The Skydeck page lists the computers it may use. This Mac is the first. Each says how it stands, and has:

- **When it asks you.** What you choose goes for that computer in every chat:
  - **Ask for new apps and risky steps**: the way it starts. An app you allow stays allowed there, for every chat.
  - **Ask before every step.**
  - **Don't ask**: any app except the ones always off limits, and it may send, buy or delete without asking. Any chat that can use Skydeck may then do so.
- **New chat**: a chat that works there.

Skydeck settings also shows the apps you allowed, and **Remove** for another computer. Open them with the gear beside **Skydeck** in the sidebar, from ⌘K, or under **Your preferences** in your own settings.

### Use one from any chat

Ask in any chat: "on the studio, open Calculator". The agent takes the computer you name. Name none, and it takes the one the chat's project works on, when that is in the list, and this Mac otherwise.

Below where you type, **Using** says which computer the chat uses. Choose another there at any time.

A chat gets its computer when its agent first needs one. Chats in your Skydeck space have this Mac from the start.

### Steer Pi

Under **Advanced** in Skydeck settings, for this Mac: Pi's own window too, so you can say "open the release notes chat and ask it to add the fix". What it writes there goes out in your name. It still can't approve requests or change these settings.

## Choose the model

**Model for voice**, under **Advanced** in **Skydeck settings**, sets the model that does the work. **Default model**, first in the list, is the fastest one it was tested with that you have connected.

- Pick one that can see pictures. One that can't works from the names of the controls alone, and misses more.
- **A model on your own computer** works too. Skydeck times how fast it reads, once, and keeps screens light for a slow one: it sees the picture only when it asks. The first words of a live session may wait a few seconds while it gets ready.
- A change counts from the next live session.
- If the model isn't available, the Deck says so and nothing is sent to another one.
- A small, fast model still looks ahead while you speak, when you have one connected that Skydeck knows. See [where your data goes](safety.md#where-your-data-goes).
- Chats, and holding the keys to say one thing, use the chat's own model.

## Another computer

Skydeck can work on another computer you reach over SSH, while you type in Pi on your Mac: another Mac, or a Linux desktop with Hyprland, such as Omarchy.

1. On the Skydeck page, click **Add a computer**. Choose one from your SSH config, or type what you type after `ssh`, such as `me@my-box`.
2. Do what its row asks for:
   - **Another Mac:** unlock its screen, there or with Screen Sharing. **Install** puts Cua Driver in its Applications folder. Then turn on Cua Driver under Accessibility and Screen Recording on that Mac: **Open settings there** brings up the page on its screen. Click it once more when both are on, and click **Allow** when macOS asks whether Cua Driver may record the screen.
   - **Omarchy:** **Install** puts Cua Driver in your home folder there. The box also needs `wtype` and `wl-clipboard`, which Omarchy has.
3. Click **New chat** on its row, or say where in any chat: "on my-box, open the browser".

Good to know:

- **It connects as your own `ssh` does**, and can't answer questions. `ssh` to it has to work in a terminal without a password.
- **You have to be signed in there, and the screen unlocked.** Skydeck wakes the display and keeps it on while it works, but never unlocks it. A computer that locks when idle needs unlocking before the next request.
- **On another Mac** you sign in over SSH as the person at its desktop. It works as on this Mac, without the Deck.
- **On Omarchy it uses the real mouse and keyboard focus.** Someone sitting at it will notice. Long text goes in as a paste, and your clipboard there is put back.
- Voice, the Deck and early starts are for your Mac only.
- To stop using it, click **Remove** in Skydeck settings: no chat can use it from then on. To remove Cua Driver there, delete `~/.local/share/skydeck`, or `/Applications/CuaDriver.app` on a Mac.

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

1. Turn off voice in **Skydeck settings**.
2. Open **Plugins**, open Skydeck, and choose **Remove**.
3. Delete `~/Library/Application Support/Skydeck`.
4. If nothing else uses Cua Driver, remove it with [Cua's instructions](https://github.com/trycua/cua).
