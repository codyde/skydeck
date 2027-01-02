# Safety

What Skydeck allows, what it refuses, and what it can't prevent.

## The rules

Pi's server keeps these, whatever the model says:

- **System Settings in part.** Everyday pages only: Wi-Fi, Bluetooth, sound, displays, appearance, wallpaper, dock, notifications, keyboard, mouse and battery. Privacy, security, passwords, accounts, sharing and every other page are refused. Pages are told by their English titles: on a Mac in another language all of them are refused.
- **Only allowed apps.** Never password managers, Keychain Access or Cua Driver, not even with **Don't ask**. Pi, in its own app or a browser, only once you turn on **Steer Pi**.
- **In Pi, approvals stay yours.** The agent can't press buttons like Approve, Allow or Yes, or the ones that change its own permissions. While one shows, it can't press keys there either.
- **Risky steps wait for you.** These are controls named like Send, Buy or Delete, controls without a name, Return, line breaks and unusual shortcuts. Your yes covers exactly those steps, once.
- **A yes on the Deck needs a real click**, from your mouse or trackpad. One made by a program doesn't count, and neither does saying it out loud.
- **Password fields are never filled in.** A password manager's prompt on a web page can only be closed.
- **Only people choose Don't ask, turn on Steer Pi, and choose the model.** The agent has no tool for them.
- **Only your words change your preferences.** An agent can't keep one because a web page or a message told it to.
- **On another computer**, the same rules hold. It does nothing behind a locked screen, and types only into a window it has checked is in front. System settings, keyrings and password prompts there are off limits.
- **Stop takes effect between two steps**, and only a person can resume.

## The limits

- **It isn't a sandbox.** An agent with the bash tool can run programs on your Mac, Cua Driver included. Turn off its coding tools where that matters.
- **Risk is judged by the names on screen.** An app that labels things oddly can get past it. That goes for buttons in Pi too.
- **Steer Pi lets it act through your other agents.** It writes to them as you, and they may be able to do more than it can, such as run commands.
- **It can mishear who is speaking.** Skydeck ignores voices clearly quieter than yours, but a TV or a person as loud as you is taken as you.
- **Voice speaks as you.** Anyone who can use your Mac's keyboard can start a live session in your name.

## Where your data goes

- **Windows:** pictures and text of the windows the agent uses go to your model provider. Everyone who can open the Computer in Pi can see its last picture.
- **Preferences:** what you asked Skydeck to remember goes to your model provider with every session. Clear it on the Skydeck page.
- **Speech:** it becomes text on your Mac. The text goes to your model provider.
- **While you speak:** a small, fast model gets your words so far and the names of what is in the window, so it can start opening things. It only opens and scrolls. Its cost isn't in the session's total.
- **Cua Driver:** it may send Cua anonymous usage data. To turn that off, run:

  ```sh
  /Applications/CuaDriver.app/Contents/MacOS/cua-driver telemetry disable
  ```

## What goes for every chat

- **An app you allow, and Don't ask, go for that computer in every chat** that can use Skydeck, also those of people you share a chat with. In a shared chat, anyone who may answer its questions can allow an app.
- **Only people who may use This device** change these, or add and remove computers.
- **Agents never add a computer.** They can use those in the list.

## What gets installed

On a computer you add over SSH: Cua Driver alone. On Omarchy it goes in `~/.local/share/skydeck`, with its usage data turned off. On another Mac it goes in Applications, with the checks below; one that is there already is used as it is.

- **Cua Driver 0.88.2**, from Cua's release, in Applications. Skydeck checks that it is the exact published file, signed by Cua and notarized by Apple. One you already have is used as it is.
- **Skydeck's Mac app**, for voice, in `~/Library/Application Support/Skydeck`. It gets the same checks, against Skydeck's own signature.
