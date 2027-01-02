# Changelog

## [0.35.0]

Skydeck is simpler: **add a computer once, then ask from any chat.**

- **One list of computers**, on the Skydeck page and in its settings: how each stands, when it asks you, and **New chat** to work there. Another computer no longer gets a space of its own. Spaces made before stay as they are, and you can archive them.
- **Every chat says which computer it uses**, below where you type. Change it there. Questions, and what the agent reads, name the computer too.
- **A chat uses the computer its project works on**, when that one is in the list, and this Mac otherwise. Say "on the studio" for another.
- **What you allow goes for the computer, in every chat.** Before, each chat and space had a list of its own.
- **One choice for when it asks**, in place of Allowed apps, Ask me before and Full control: ask for new apps and risky steps, ask before every step, or don't ask.
- **Your allowed apps and preferences from your Skydeck spaces come along. Full control and Steer Pi don't:** they would now go for every chat, so Skydeck asks again until you choose that.
- Adding a computer offers those in your SSH config, and never adds one twice. Removing one takes it from every chat at once.
- Setting up shows one thing at a time and nothing else. Steer Pi and the model for voice are under **Advanced**.
- "Go live" is now **Start talking**, and "Session logs" **Sessions**.

## [0.34.0]

- **"On the studio" works in any chat.** Once you added a computer, an agent in any chat that may use this Mac can work on it by its name. It asks before each app there, as in the computer's own space. Before, a chat always worked on the Mac Pi runs on, even when it had named its Computer after the other one.
- An agent is no longer told that another Mac is a Linux desktop in the first moment, before that computer answered.

## [0.33.0]

- **Another Mac, over SSH.** Add it under **Another computer** in **Skydeck settings**, and type in Pi here what you want done there. It gets a Skydeck space of its own, with its own allowed apps, and works as on this Mac, without the Deck and voice. Cua Driver has to be allowed there once, under Accessibility and Screen Recording.
- Nothing is done behind that Mac's locked screen. Its display is woken, and kept on while the agent works.

## [0.32.0]

- **Answers on your screen.** What you ask to know comes as a card under the Deck, whole, with lists and links, where the Deck only had room for "Done". It stays until you close it, say "close the answer", or ask the next thing. Move it, copy it, or open its links.
- **The agent waits while you use the Mac.** Move the mouse, click, scroll or type, and it stops before its next step, says "You have it", and goes on a moment after you let go, from how you left things. It never types where you moved the keyboard to. Turn it off with **Pause while I use the Mac** in the menu bar. Skydeck only learns that a key went down, never which.

## [0.31.0]

- **Long live sessions stay fast.** The agent was sent every window it had seen since the session began, each with its picture: after eight minutes of work a thought took 4 seconds instead of 0.7. It now goes by the last few, and looks again when it needs more. What was said and done is all kept.
- A new direction no longer makes it drop the one before without a word: it finishes that first, or says what is left.
- "Switch my account to …" waits until you are through: it changes something, where "switch to Chrome" only shows it.
- An element the agent names by its number, without saying from which look, is the one that number meant when it was shown.
- A note laid over a window, with nothing to press in it, no longer hides the window from the agent.

## [0.30.1]

- **Apps come forward faster.** One that is in front already is left alone, and the small line a browser shows for a link under the mouse no longer makes it look as if the browser weren't there: that cost a second each time, and up to five since 0.28.3.

## [0.30.0]

- **Pi in a browser**, also another computer's, can be steered as Pi's own window once **Steer Pi** is on. The same things stay yours there: answering Pi's questions, and changing what agents may do.
- **Windows go where you say:** "this on the left half, Pi on the right" is one step each, and takes no menus. Halves, quarters, thirds, the middle or the whole screen.
- Fixed: the first part of a sentence could be handed to the agent twice.
- What began to open as you finished is waited for a moment and told to the agent, which went on from an old view before.
- While you speak, only sites Skydeck knows or you were on are opened: a misheard address waits for the agent.
- What was opened ahead by itself is no longer asked of the agent again.
- Waits for a window to settle, and for words that aren't there, end sooner.
- A model chosen for live sessions starts without extra thinking where it can: the same answers in the cases tried, and faster.

## [0.29.0]

- **It starts while you still speak, far more often.**
  - Say "open railway.com and then go to the dashboard": the first part is done while you say the second, and the rest follows. Only what opens or shows something starts early; anything that sends, makes, changes or deletes waits until you are through.
  - With Steer Pi on, it also opens things in Pi's window ahead of you, where it held back before. Never while Pi asks you something.
  - An app whose name can mean nothing else opens at once; one that may ("Lighthouse", with a Lighthouse theme in sight) waits for the next word.
  - A site you name opens in the browser you used last, also from another app.
- **System Settings, for everyday things:** Wi-Fi, Bluetooth, sound, displays, appearance, wallpaper, dock, notifications, keyboard, mouse and battery. Privacy, security, passwords, accounts, sharing and every other page stay off limits, and it never turns a page you have open. English only for now.
- The agent can open an address and act on it in one go.

## [0.28.4]

- The changelog is whole again: 0.28.3 went out with an empty one.

## [0.28.3]

- **Works with a window in full screen.** With a browser's bookmarks bar showing, macOS covers the window with an empty strip that was taken for the window itself: nothing could be read, nor full screen left. Should a cover of another kind lie in front, the window under it is read.
- It goes back to a window in full screen from another desktop, which it couldn't reach before.
- The agent is also told which apps are open but covered or on another desktop. Windows you had in sight before keep their names there; of others it gets the app alone.
- **“Still thinking… 312 s” counts from what you just said**, not from the last thing that happened before it.

## [0.28.2]

- **The agent knows the other windows you see**, and where they stand: "on the simulator to the right" and "outside of Pi" now mean something to it. Before, it was told of the front window alone, and searched that. Of apps you didn't allow it learns only that they are there.
- When you say something again or say where it is, it leaves the place it was in.
- Its guidelines now begin with what it is for: running your whole Mac, with no app as its home, Pi included.

## [0.28.1]

- The agent no longer brings up an app because its name is part of something else you said, like "the Lighthouse theme plug-in". It looks in the window you have in front first.
- "Pi Roam" is understood where speech recognition writes "pie room" or, with Pi in front, "my room".
- With Steer Pi on, the agent knows where Pi's plug-ins are turned on and off.

## [0.28.0]

- **A model that refuses says so at once.** When your account is out of credit, signed out or too busy, the Deck tells you which one and what to do. Before, a live session waited 15 seconds and then looked as if it hung. Nothing you say goes to another model instead, and once you choose another, the same live session goes on.
- **Saying an app's name no longer opens it by itself.** "Check my Lighthouse boxes" or "what runs on Lighthouse" opens nothing; "open Lighthouse" and "in Lighthouse, find …" still do, while you speak.

## [0.27.0]

- **Skydeck's settings are where you look for them:** the gear beside Skydeck in the sidebar, ⌘K, your own settings under "Your preferences", Pi's Settings, and the Skydeck page. All open the same place, over the page you are on.
- A click on Skydeck in the sidebar opens its page; the arrow beside it folds its sessions.
- ⌘K also has **Go live with Skydeck**.
- **Shorter waits.** A wait ends once the window has answered and settled; the time the agent asks for is only the most it takes.

## [0.26.0]

- Your own pointer is hidden while the agent's is at work. It is back as soon as you move the mouse, when Skydeck asks you something, and when the work is over.
- Only Skydeck's pointer shows: the driver's own, in another color, could come back after a quiet while.

## [0.25.0]

- The agent has a pointer of its own on the Mac. It glides in one motion, bends toward the next button while the app still answers the last click, and clicks as it lands. Longer ways take a little longer. With Reduce motion on, it doesn't glide.
- While the agent thinks, its pointer breathes where it is.
- **Fixed: clicks on the wrong button.** When something in a window came or went in the middle of several steps, everything after it got a new number, and Skydeck went on with the old ones: it could click the neighbor of what was meant, and say it was done.

## [0.24.0]

- **No more long waits for something that isn't coming.** Waiting for words on a screen ends once the window has stood still for 6 seconds, where it went on for 20.
- **What you say cuts a wait short**, so the agent hears it at once.
- The first step after you speak no longer waits for macOS to bring the app forward: about a second a request.
- Typing in apps that only take it in front, like the Simulator, keeps the app there instead of going back and forth each time.
- A sentence that is clearly over is taken sooner.

## [0.23.0]

- **Default model** is the first entry of the model list, with the model it stands for now.
- Fewer and shorter pauses: a short wait ends once the window has settled, a control that isn't there is given up on sooner, and a step an app only takes in front is taken there at once.
- When the agent stops without a word, as when a small model writes a step nobody understands, it is told to go on. The Deck says **Still thinking…** when nothing new comes for a while.

## [0.22.3]

- Turning on voice in a chat no longer moves it out of your Skydeck space, and its live sessions out of the list, without a word.

## [0.22.2]

- **Windows in full screen or side by side are read again.** macOS can lay an empty strip over their top, which was taken for the window.
- A drag or a click at a point works after other steps in the same go.
- The log says when a window can't be read, and why.

## [0.22.1]

- Going to a page is no question any more: Return after an address typed in a browser's own address bar goes through. In a page's field it still asks.
- On another computer: an app that is slow to start is opened once, not twice, and no longer in full screen when the screensaver was on.
- **Stop asking on this computer**, on its Skydeck page, turns on full control there.

## [0.22.0]

- **Another computer**: add an Omarchy desktop you reach over SSH, in **Computer settings**, and work on it by typing in Pi on your Mac. It gets a Skydeck space of its own, with its own allowed apps. Nothing but Cua Driver is installed there, in your home folder.
- The same rules hold there, and two more: nothing is done behind a locked screen, and nothing is typed into a window that isn't in front.
- `npm run check:omarchy user@host` tries it on a computer of yours.

## [0.21.1]

- On npm too, as `@codyde/pi-roam-skydeck`.

## [0.21.0]

- **Faster with models on your own computer.** Skydeck measures how fast the model you chose reads. A slow reader gets its instructions as you go live, and screens without the picture unless it asks for one. Any other model gets everything, as before.
- Every model gets less to read per screen: no empty layout rows, shorter tab names.
- **One loud sentence no longer makes your usual voice too quiet to hear.** Your level is now the middle of the last few things you said.
- It hears "merged", "repository", "commit" and "branch" better.
- **Steer Pi works in Pi's own window**: it was still refused there.
- The log says why a step was refused.

## [0.20.0]

- **Skydeck has its own group in the sidebar**: **Go live**, and under its fold **Session logs** with the newest sessions. It takes the place of the Skydeck folder's usual row; rename the folder and the new name shows there.
- It does the work itself: asked for a repo's merged pull requests, it opens GitHub. Before, it could hand the request to another AI app that happened to be open.
- A model you chose is woken up as you go live, so the first direction doesn't wait for it to load.
- The log names the model of each live session.

## [0.19.0]

- **Steer Pi**: a switch in **Computer settings** that lets the agent use Pi's own window: open chats, change pages and write to other agents. Off until you turn it on. Approving requests and changing Skydeck's permissions stay yours.
- **Model for live sessions**: choose any model you have connected, or leave it on automatic. If your choice isn't available, Skydeck says so instead of using another one.
- Smaller models work better: a step written as "double_click" or "press" is understood, where some model services ended the whole run over it.

## [0.18.2]

- Several preferences in one session: the second and third were refused because the check held your earlier sentences against them. It now looks only for the words a rule comes from.
- The check no longer trips over shorter wording or a misheard name or web address.

## [0.18.1]

- Preferences take any way of saying it: "when I ask for my email, open Chrome and go to Gmail" was refused for lacking a word like "remember". A small model now judges your words, and refuses a rule that says more than you did.
- Forgetting one needs you to name what it is about, or to say all of them.

## [0.18.0]

- **Preferences**: say "remember that I use Apple Mail for email" over your apps, or write one on the Skydeck page. Every session goes by them. Each shows when it was added, with **Remove**, and **Clear all** clears them; "forget that" works too.
- Only your own words add or remove one: an agent can't keep something because a window says so. What looks like a password isn't kept.
- The Skydeck page shows the latest eight sessions first.

## [0.17.1]

- Installs Cua Driver 0.88.2. One already there is used as it is.
- Just after it starts, that version refuses calls while it checks its permissions: asked again, not given up on.
- `npm run check:mac` tries what Skydeck asks of a real Mac, and times it.

## [0.17.0]

- Finds the app you use when a program runs more copies of it: a browser run by automated tests hid the real one, which then "had no window".
- An app with no window open is opened in front, as a click in the Dock does, and an address where the driver can't do it behind other apps.
- **What wasn't done says so on the Deck**, for longer, and never as "Done".
- `events.log` names the kind of each step, how long it took, how long the agent thought, and how a step failed. Still no names, words or addresses.

## [0.16.1]

- Apps open while you speak again: Cua Driver refuses a call while another is under way, and one refused as you began cost the whole sentence. Calls wait their turn now.
- It learns how loud you are as you talk: nothing to tune first.
- A live session is ready as it starts, not seconds after your first word.
- Apple's voice processing is off unless you choose Voice Isolation.
- `events.log` says how loud you are taken to be and how much of the sound counted.

## [0.16.0]

- **Keeps background voices out** of live sessions: a television or someone across the room is mostly quieter than you, and what is clearly quieter no longer counts. Hold ⌃⌥Space and say a sentence once, so it knows how loud you are.
- Apple's voice processing quiets the room, and **Voice Isolation…** in Skydeck's menu does more.
- The Deck's ring moves only for the voice that counts.

## [0.15.3]

- A live session in a thread just made waits for its settings, and opens.

## [0.15.2]

- Acting ahead while you speak works again in new threads, and live sessions there run on the fast model again. A session holds only the models its conversations were set to, so a live session now brings both.

## [0.15.1]

- A first try at acting ahead in new threads, which 0.15.2 puts right.
- `events.log` says how long the first step and each direction took, and why the small model couldn't be asked.

## [0.15.0]

- One look everywhere, **Frost**, in light and dark as the Mac and Pi are set: the Deck, the line and rings on the screen, the Skydeck page, the Computer and the recap card.
- Your own typefaces, from `~/Library/Application Support/Skydeck/fonts`.

## [0.14.0]

- **The Deck** replaces the pill: a strip hanging from the menu bar, one width, your words over the step it is on, and only a ring when nothing is going on. Drag it left or right.
- **Answer there:** what an agent wants to do shows on the Deck, with what it typed before a “Send”. A yes needs a real click; one made by a program doesn't count.
- **Type there** instead of talking.
- A blue line round the window the agent uses.

## [0.13.0]

- **New Skydeck** in the sidebar's ⋯ makes the whole space in one click: its page, its Computer and its threads. It replaces **New Computer** there; a Computer for one chat is made in that chat, as before.
- A shared Computer offers **Set up the Skydeck space** too.
- Setting up the space before voice was ever on no longer leaves it at "Starting on your Mac…".

## [0.12.0]

- The Skydeck space has a page of its own: how to start talking, what each session got done, and the last window seen, with the blue ring from the Mac. A space made before gets it too, once; **Opens with** in its Settings changes it.
- The space has its own icon in the sidebar, a window with the ring, blue while a live session runs.

## [0.11.1]

- **New Computer** in the sidebar's ⋯, beside **+ New**: one click makes it and opens it. The README said the wrong place.
- New docs: a short Get started, and a guide, troubleshooting, safety and developing pages.

## [0.11.0]

- **Get this Mac ready**, in the Computer: installs Cua Driver (the release Skydeck was built with, checked against its checksum, Cua's signature and Apple's notarization), opens the right page of System Settings for each switch, and ticks itself off.

## [0.10.0]

- **Turn on voice** downloads the Mac helper: signed, notarized by Apple, and only ever the file published for this version. Nothing to build.

## [0.9.0]

- Named `skydeck` (was under a personal name). Pi takes it as a new plugin: make its Computer, allowed apps and voice again.
- Your own words for the recognizer, in `~/Library/Application Support/Skydeck/words.json`.
- The Mac helper is built for Apple silicon and Intel.

## [0.8.1]

- Threads get a short name from what was asked and done, by a small cheap model (Claude Haiku 5.5 when there): at the first words, and again at the end. Older ones are named too.
- Threads left empty by a tap are really removed.
- "New live session" right after going live begins another thread, not the last one again.

## [0.8.0]

- Skydeck's own space: each live session gets a thread there, named after what was done; one within ten minutes goes on in it.
- "Go live here" beside Send in any chat: its background goes in, its summary comes back.
- "Send this to the … chat" out loud.
- A stop right after the end no longer costs the summary.

## [0.7.0]

- Password managers' prompts in web pages are off limits, as their apps are; signing in goes on when told to.
- Hears names: apps, models, terms and what is on the screen.
- Waits longer when a sentence isn't finished, and ends each direction with a word on the pill.
- Acting ahead never holds up a direction, and never goes back.
- A click that worked is no longer made a second time.

## [0.6.0]

- A live session is a conversation of its own: the chat gets one summary when it ends.

## [0.5.0]

- Live sessions: tap ⌃⌥Space and keep directing; the microphone stays open and the apps stay in front until you end it.

## [0.4.1]

- Hands-free sends by itself when you stop speaking, and a pause no longer loses what was said before it.
- Opens a website you name in the browser in front, while you speak.

## [0.4.0]

- Acts while you speak: opens the app and the item you name before the sentence ends, and hands the agent the window as it is.
- Answers stay in Pi, which comes back when the agent is done; the app it works in comes forward.

## [0.3.0]

- Voice: hold ⌃⌥Space and speak, with a Mac helper that shows what the agent does and stops it (Esc twice).
- Highlights: the agent can point at things on the screen.
- Fewer, larger turns: up to 20 steps that find what they name, wait for it, and answer with what changed.
- Reads busy windows whole (1,500 elements, was 250), so approvals and password fields hold there too.

## [0.2.0]

- Full control: a person lets the agent use any app without questions.

## [0.1.0]

- The Computer: look, act and ask for an app, with approvals, Stop and a live view.
