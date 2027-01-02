// Skydeck's helper on the Mac. Tap ⌃⌥Space for a live session: the microphone stays open, each thing said is sent at a
// short pause, and it goes on until it is ended (⌃⌥Space again, Esc twice, Stop, or saying "stop listening"). Hold
// ⌃⌥Space instead to say one thing. It shows what the agent does and stops it. It decides nothing and clicks nothing:
// what was said, and Stop, go to the plugin in Pi, which knows who may ask what.
import AVFoundation
import AppKit

final class Helper: NSObject, NSApplicationDelegate, NSMenuDelegate {
	private let link: Link
	private let ears = Ears()
	private let deck = Deck()
	private let outline = Outline()
	private let hand = Hand()
	private let rings = Rings()
	private let pointer = Pointer()
	private let own = Hidden()
	private let takeover = Takeover()
	private let answers = AnswerCard()
	private let talk = TalkKey()
	private let escape = EscapeWatch()
	private var status: NSStatusItem?
	private var tuneItem: NSMenuItem?
	private var isolateItem: NSMenuItem?
	private var downAt = Date.distantPast
	private var held = false
	private var live = false
	private var pace: Timer?
	private var spokeAt = Date.distantPast
	/// The agent's last word, shown for a moment.
	private var word: (mood: Mood, text: String, until: Date)?
	/// What the agent does now, shown while nothing is being said.
	private var doing: (mood: Mood, text: String)?
	private var ready = false
	/// What the person said last, over what the agent makes of it.
	private var request = ""
	/// What was opened while they still speak.
	private var aside = ""
	/// The question an agent waits on, and since when it shows.
	private var ask: (what: Ask, since: Date)?
	private var typing = false
	/// Until when a question says that a yes is a click.
	private var nudged = Date.distantPast
	private var hovered = false
	/// They asked for Voice Isolation: macOS's panel comes with the next session.
	private var choosing = false
	/// Until when a session says how it works, before only the ring is left.
	private var hintUntil = Date.distantPast

	init(socket: String) { link = Link(path: socket) }

	func applicationDidFinishLaunching(_ note: Notification) {
		hand.watch()
		own.watch()
		own.onHand = { [weak self] in self?.takeover.saw($0) }
		takeover.toUs = { [weak self] in self?.typing == true }
		takeover.onChange = { [weak self] held in
			guard let self else { return }
			self.link.send(["type": "hand", "on": held])
			if self.doing != nil { self.draw() }
		}
		answers.onClosed = { [weak self] in self?.link.send(["type": "answer-closed"]) }
		// A question is answered with the mouse: theirs stays then.
		pointer.onShown = { [weak self] shown in if shown, self?.ask == nil { self?.own.hide() } else { self?.own.show() } }
		deck.model.stop = { [weak self] in self?.stop() }
		deck.model.type = { [weak self] in self?.type() }
		deck.model.send = { [weak self] in self?.sendTyped() }
		deck.model.close = { [weak self] in self?.closeTyping() }
		deck.model.answer = { [weak self] in self?.answer($0) }
		deck.model.see = { [weak self] in if let self, let ask = self.ask { self.link.send(["type": "see", "id": ask.what.id]) } }
		deck.model.hover = { [weak self] over in
			guard let self, self.hovered != over else { return }
			self.hovered = over
			if self.live { self.draw() }
		}
		ears.onLevel = { [weak self] in self?.deck.model.level = $0 }
		ears.onPartial = { [weak self] words in
			// What is heard while they type isn't meant for it.
			guard let self, !self.typing else { return }
			self.spokeAt = Date()
			self.draw()
			self.link.send(["type": "heard", "text": words])
		}
		talk.onDown = { [weak self] in self?.pressed() }
		talk.onUp = { [weak self] in self?.released() }
		// Once cancels one held message; in a live session apps may need Esc themselves, so only twice counts.
		escape.onOnce = { [weak self] in if let self, self.ears.listening, !self.live { self.forget() } }
		escape.onTwice = { [weak self] in
			self?.takeover.shortcut()
			self?.stop()
		}
		menu()
		outline.onSeen = { [weak self] seen in self?.pointer.cover(!seen) }
		link.onOpen = { [weak self] in self?.link.send(["type": "hello", "version": "0.32.0"]) }
		link.onClosed = { [weak self] in self?.quiet() }
		link.onGone = { NSApp.terminate(nil) }
		link.onMessage = { [weak self] in self?.told($0) }
		link.open()
		if !talk.register() { say(.problem, "Another app uses ⌃⌥Space, so Skydeck can't listen for it", for: 8) }
		Ears.allowed { [weak self] missing in
			self?.ready = missing == nil
			if missing == nil { self?.ears.ready() }
			self?.link.send(["type": "ready", "missing": missing ?? ""])
			self?.say(missing == nil ? .done : .problem, missing ?? "Tap ⌃⌥Space and start directing. Esc twice stops.", for: 6)
		}
	}

	private func menu() {
		let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
		item.button?.image = NSImage(systemSymbolName: "waveform.circle", accessibilityDescription: "Skydeck")
		let menu = NSMenu()
		menu.addItem(withTitle: "Tap ⌃⌥Space to start or end a live session", action: nil, keyEquivalent: "")
		menu.addItem(withTitle: "Hold it to say one thing", action: nil, keyEquivalent: "")
		menu.addItem(withTitle: "Type instead…", action: #selector(typeFromMenu), keyEquivalent: "").target = self
		menu.addItem(.separator())
		let filter = menu.addItem(withTitle: "Keep background voices out", action: #selector(toggleFilter), keyEquivalent: "")
		filter.target = self
		filter.state = ears.filters ? .on : .off
		tuneItem = menu.addItem(withTitle: "", action: nil, keyEquivalent: "")
		isolateItem = menu.addItem(withTitle: "Voice Isolation…", action: #selector(isolate), keyEquivalent: "")
		isolateItem?.target = self
		menu.addItem(.separator())
		let yields = menu.addItem(withTitle: "Pause while I use the Mac", action: #selector(toggleYield), keyEquivalent: "")
		yields.target = self
		yields.state = takeover.on ? .on : .off
		menu.delegate = self
		menu.addItem(withTitle: "Stop the agent", action: #selector(stopFromMenu), keyEquivalent: "").target = self
		menu.addItem(withTitle: "Turn voice off", action: #selector(off), keyEquivalent: "").target = self
		item.menu = menu
		status = item
	}

	@objc private func stopFromMenu() { stop() }
	@objc private func typeFromMenu() { type() }
	@objc private func toggleYield(_ item: NSMenuItem) {
		takeover.on.toggle()
		item.state = takeover.on ? .on : .off
	}
	@objc private func toggleFilter(_ item: NSMenuItem) {
		ears.filters.toggle()
		item.state = ears.filters ? .on : .off
	}
	/// macOS does it, and only the person may choose it: in macOS's own panel, while the microphone is open that way.
	@objc private func isolate() {
		if ears.isolates {
			ears.isolates = false
			return say(.stopped, "Voice Isolation is off from the next session", for: 4)
		}
		ears.isolates = true
		guard !live else { return say(.stopped, "End this session and start another, then choose it", for: 6) }
		choosing = true
		say(.stopped, "Start a live session, then pick Voice Isolation in the panel", for: 6)
	}
	func menuWillOpen(_ menu: NSMenu) {
		tuneItem?.title = ears.tuned ? "Hold ⌃⌥Space and talk to tune it to you again" : "It learns how loud you are as you talk"
		tuneItem?.isHidden = !ears.filters
		isolateItem?.isHidden = !ears.filters
		isolateItem?.state = ears.isolates ? .on : .off
	}
	@objc private func off() {
		link.send(["type": "off"])
		DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { NSApp.terminate(nil) }
	}

	// The shortcut

	private func pressed() {
		takeover.shortcut()
		if live { return end() }
		guard !ears.listening else { return }
		guard ready else {
			return Ears.allowed { [weak self] missing in
				self?.ready = missing == nil
				self?.say(missing == nil ? .done : .problem, missing ?? "Ready: tap ⌃⌥Space", for: 6)
			}
		}
		if let why = ears.start() { return say(.problem, why, for: 5) }
		held = true
		downAt = Date()
		aside = ""
		link.send(["type": "listening"])
		rest()
		draw()
	}

	private func released() {
		guard held else { return }
		held = false
		guard ears.listening else { return }
		if Date().timeIntervalSince(downAt) < 0.35 { goLive() } else { sendOne() }
	}

	// One message, while the shortcut is held

	private func sendOne() {
		say(.thinking, "…", for: nil)
		ears.stop { [weak self] words in
			guard let self else { return }
			guard !words.isEmpty else {
				self.link.send(["type": "forgot"])
				self.rest()
				return self.say(.problem, "I didn't catch that. Try again", for: 2.5)
			}
			self.ears.learnLevel()
			self.link.send(["type": "said", "text": words])
			self.request = words
				self.doing = (.thinking, "Thinking…")
			self.rest()
			self.draw()
		}
	}

	private func forget() {
		ears.cancel()
		link.send(["type": "forgot"])
		held = false
		rest()
		say(.stopped, "Cancelled", for: 1.5)
	}

	// A live session

	private func goLive() {
		live = true
		ears.expectOthers(true)
		spokeAt = Date()
		request = ""
		hintUntil = Date().addingTimeInterval(5)
		DispatchQueue.main.asyncAfter(deadline: .now() + 5.05) { [weak self] in if let self, self.live { self.draw() } }
		link.send(["type": "live", "on": true])
		if choosing {
			choosing = false
			AVCaptureDevice.showSystemUserInterface(.microphoneModes)
		}
		status?.button?.image = NSImage(systemSymbolName: "waveform.circle.fill", accessibilityDescription: "Skydeck, live")
		rest()
		draw()
		let timer = Timer(timeInterval: 0.1, repeats: true) { [weak self] _ in self?.listenOn() }
		RunLoop.main.add(timer, forMode: .common)
		pace = timer
	}

	/// Each short pause ends a direction: it is sent, and the microphone stays open for the next.
	private func listenOn() {
		guard live, ears.listening else { return }
		if typing {
			if ears.quiet(for: 1) { _ = ears.cut() }
			return
		}
		if ears.quiet(for: patience(ears.heard)) {
			direct(ears.cut())
		} else if ears.heard.isEmpty, Date().timeIntervalSince(spokeAt) > 30 * 60 {
			// Forgotten, most likely: an open microphone nobody speaks to is closed.
			end()
		}
	}

	private func direct(_ words: String) {
		if ask != nil, let said = Reply(words) {
			// A no is taken from anywhere; a yes is a click, since the microphone hears more than the person.
			link.send(["type": "forgot"])
			aside = ""
			if said == .no { return answer(false) }
			link.send(["type": "listening"])
			nudged = Date().addingTimeInterval(4)
			return draw()
		}
		switch Said(words) {
		case .nothing: link.send(["type": "forgot"])
		case .end: link.send(["type": "forgot"]); return end()
		case .halt:
			link.send(["type": "halt"])
			rings.clear()
			pointer.hide()
			outline.clear()
			doing = nil
			ask = nil
		case .direction:
			ears.learnLevel()
			link.send(["type": "said", "text": words])
			request = words
			doing = (.thinking, "Thinking…")
		}
		aside = ""
		link.send(["type": "listening"])
		draw()
	}

	/// Ends the live session: what was just said still counts, and what the agent does goes on to its end.
	private func end() {
		guard live else { return }
		live = false
		pace?.invalidate()
		status?.button?.image = NSImage(systemSymbolName: "waveform.circle", accessibilityDescription: "Skydeck")
		ears.stop { [weak self] words in
			guard let self else { return }
			if case .direction = Said(words) {
				self.link.send(["type": "said", "text": words])
				self.request = words
				self.doing = (.thinking, "Thinking…")
			} else {
				self.link.send(["type": "forgot"])
			}
			self.tellMic()
			self.link.send(["type": "live", "on": false])
			self.rest()
			if self.doing == nil { self.say(.stopped, "Live session ended", for: 2) } else { self.draw() }
		}
	}

	/// Two numbers for the log, so a session that heard too much or too little can be told from it.
	private func tellMic() {
		let (near, kept) = ears.measured
		var message: [String: Any] = ["type": "mic", "kept": kept]
		if let near { message["near"] = Double(near) }
		link.send(message)
	}

	/// Stops everything: the agent, and the live session.
	private func stop() {
		if ears.listening, !live { return forget() }
		let wasLive = live
		live = false
		pace?.invalidate()
		ears.cancel()
		status?.button?.image = NSImage(systemSymbolName: "waveform.circle", accessibilityDescription: "Skydeck")
		if wasLive { tellMic() }
		link.send(["type": "stop"])
		link.send(["type": "live", "on": false])
		rings.clear()
		pointer.hide()
		outline.clear()
		doing = nil
		ask = nil
		typing = false
		rest()
		say(.stopped, wasLive ? "Stopped. Live session ended" : "Stopped", for: 2.5)
	}

	// Typing, and answering

	private func type() {
		guard !typing, ask == nil else { return }
		if ears.listening, !live { return }
		typing = true
		rest()
		draw()
	}

	private func closeTyping() {
		typing = false
		rest()
		draw()
	}

	private func sendTyped() {
		let words = deck.model.draft.trimmingCharacters(in: .whitespacesAndNewlines)
		guard !words.isEmpty else { return closeTyping() }
		deck.model.draft = ""
		typing = false
		if live { spokeAt = Date() }
		link.send(["type": "typed", "text": words])
		request = words
		doing = (.thinking, "Thinking…")
		rest()
		draw()
	}

	private func answer(_ yes: Bool) {
		guard let asked = ask else { return }
		if yes {
			// Not a click meant for what was there a moment ago, and only a hand's.
			guard Date().timeIntervalSince(asked.since) > 0.5 else { return }
			guard hand.clicked else {
				nudged = Date().addingTimeInterval(4)
				return draw()
			}
		}
		link.send(["type": "answer", "id": asked.what.id, "yes": yes])
		ask = nil
		doing = (.thinking, yes ? "Going on" : "Leaving it")
		rest()
		draw()
	}

	// The Deck

	/// One line for a moment: how something ended, or what is wrong.
	private func say(_ mood: Mood, _ text: String, for seconds: Double?) {
		deck.show(Card(mood: mood, main: text.replacingOccurrences(of: "\n", with: " ")), for: seconds)
	}

	/// What they type, else a question, else what they say now, else what the agent does, else that it listens.
	private func draw() {
		if typing { return deck.show(Card(mood: .stopped, typing: true)) }
		if let ask {
			let what = ask.what
			let title = nudged > Date() ? "Click \(what.yes) to go ahead" : what.title
			let shown = Ask(id: what.id, title: title, detail: what.detail, yes: what.yes, whole: what.whole)
			return deck.show(Card(mood: .waiting, ask: shown))
		}
		if ears.listening, !ears.heard.isEmpty {
			return deck.show(Card(mood: .listening, main: ears.heard, below: aside))
		}
		if doing != nil, takeover.held {
			return deck.show(Card(mood: .waiting, top: request, main: "You have it. I go on when you stop", canStop: true))
		}
		if let doing { return deck.show(Card(mood: doing.mood, top: request, main: doing.text, canStop: true)) }
		if let word, word.until > Date() { return deck.show(Card(mood: word.mood, top: request, main: word.text)) }
		if live {
			if hovered || hintUntil > Date() {
				return deck.show(Card(mood: .listening, main: "Say what to do", below: "Click to type. ⌃⌥Space ends"))
			}
			return deck.show(Card(mood: .listening, small: true))
		}
		if ears.listening { return deck.show(Card(mood: .listening, main: "Listening…")) }
		deck.hide()
	}

	private func rest() {
		escape.armed = doing != nil || ask != nil || ears.listening
		if doing != nil || live { takeover.start() } else { takeover.stop() }
	}

	private func quiet() {
		live = false
		pace?.invalidate()
		ears.cancel()
		held = false
		doing = nil
		ask = nil
		typing = false
		rest()
		rings.clear()
		pointer.hide()
		outline.clear()
		deck.hide()
	}

	private func told(_ message: [String: Any]) {
		switch message["type"] as? String {
		case "status":
			let mood = Mood(rawValue: message["mood"] as? String ?? "") ?? .acting
			let text = message["text"] as? String ?? ""
			let works = mood == .thinking || mood == .acting || mood == .waiting
			// It goes on: whatever was asked is answered.
			if mood != .waiting { ask = nil }
			doing = works ? (mood, text) : nil
			rest()
			if works { word = nil }
			pointer.breathe(mood == .thinking || mood == .waiting)
			if mood == .waiting { own.show() }
			if !works { pointer.hide(after: 1.5) }
			if mood == .done || mood == .problem, ears.listening {
				let seconds = message["for"] as? Double ?? 5
				word = (mood, text, Date().addingTimeInterval(seconds))
				DispatchQueue.main.asyncAfter(deadline: .now() + seconds + 0.05) { [weak self] in
					if let self, self.ears.listening { self.draw() }
				}
			}
			if !works, !live { outline.clear() }
			if works || ears.listening { draw() } else { say(mood, text, for: message["for"] as? Double) }
		case "ring":
			guard let x = message["x"] as? Double, let y = message["y"] as? Double else { return }
			rings.show(
				x: x, y: y, w: message["w"] as? Double ?? 0, h: message["h"] as? Double ?? 0,
				label: message["label"] as? String ?? "", for: message["for"] as? Double ?? 0.6)
		case "glide":
			guard let x = message["x"] as? Double, let y = message["y"] as? Double else { return }
			let top = NSScreen.screens.first?.frame.height ?? 0
			let next = message["next"] as? [String: Any]
			let on = (next?["x"] as? Double).flatMap { x in (next?["y"] as? Double).map { CGPoint(x: x, y: top - $0) } }
			let seconds = message["for"] as? Double ?? 0.3
			pointer.go(to: CGPoint(x: x, y: top - y), next: on, seconds: seconds)
		case "press": pointer.press()
		case "keys": takeover.agent(types: message["on"] as? Bool ?? false)
		case "answer":
			answers.show(String((message["text"] as? String ?? "").prefix(8_000)), question: message["top"] as? String ?? "")
		case "answer-gone": answers.hide()
		case "window":
			if let id = message["id"] as? Int { outline.follow(id) }
		case "ask":
			guard let id = message["id"] as? String, ask?.what.id != id else { return }
			let what = Ask(
				id: id, title: message["title"] as? String ?? "", detail: message["detail"] as? String ?? "",
				yes: message["yes"] as? String ?? "Allow", whole: message["whole"] as? Bool ?? false)
			ask = (what, Date())
			own.show()
			nudged = .distantPast
			if typing { closeTyping() }
			rest()
			draw()
		case "asked":
			// Answered elsewhere, or no longer waited for.
			guard ask?.what.id == message["id"] as? String else { return }
			ask = nil
			rest()
			draw()
		case "go-live":
			guard !live else { return }
			if ears.listening { return }
			if let why = ears.start() { return say(.problem, why, for: 5) }
			link.send(["type": "listening"])
			goLive()
		case "words": ears.expect(Array((message["words"] as? [String] ?? []).prefix(100)))
		case "aside":
			aside = message["text"] as? String ?? ""
			if ears.listening, !ears.heard.isEmpty { draw() }
		case "idle":
			// The agent is done with what it was told.
			doing = nil
			ask = nil
			outline.clear()
			pointer.hide(after: 1.5)
			rest()
			draw()
		case "quit": NSApp.terminate(nil)
		default: break
		}
	}
}

/// How long a silence ends what was said: a sentence that isn't finished gets longer.
func patience(_ words: String) -> Double {
	let all = words.lowercased().split { !$0.isLetter && !$0.isNumber && $0 != "'" }.map(String.init)
	guard let last = all.last else { return 1.1 }
	if case .direction = Said(words) {} else { return 0.9 }
	let open: Set<String> = [
		"and", "or", "but", "so", "then", "to", "the", "a", "an", "of", "with", "for", "in", "on", "at", "from", "into", "by", "about",
		"that", "which", "where", "like", "as", "if", "my", "your", "its", "our", "their", "is", "are", "was", "it's", "let's", "i", "we",
		"can", "could", "would", "should", "please", "want", "need", "include", "includes", "including", "called", "named", "says", "um", "uh",
	]
	let verbs: Set<String> = [
		"click", "open", "change", "switch", "set", "type", "say", "ask", "tell", "add", "select", "press", "make", "create", "show", "look",
		"check", "find", "search", "write", "send", "pick", "choose", "move", "drag", "put", "go",
	]
	if open.contains(last) || verbs.contains(last) { return 2.8 }
	// The recognizer ended the sentence itself.
	if all.count > 2, let end = words.trimmingCharacters(in: .whitespaces).last, ".?!".contains(end) { return 1.0 }
	// One word alone is seldom all of it; a long sentence often has a tail.
	if all.count == 1 { return 1.9 }
	return all.count >= 12 ? 1.4 : 1.1
}

/// What a phrase in a live session is: a direction, or one of the few the session itself understands.
enum Said {
	case nothing, direction, halt, end

	init(_ words: String) {
		let plain = words.lowercased().filter { $0.isLetter || $0 == " " || $0 == "'" }.split(separator: " ").joined(separator: " ")
			.replacingOccurrences(of: "\u{2019}", with: "'")
		let filler: Set<String> = ["", "um", "uh", "hmm", "mm", "okay", "ok", "yeah", "yep", "so", "and", "alright", "right", "cool", "nice", "great", "thanks", "thank you", "perfect"]
		let halts: Set<String> = ["stop", "wait", "cancel", "stop that", "cancel that", "wait stop", "no stop", "stop stop", "hold on", "never mind", "nevermind"]
		let ends: Set<String> = ["stop listening", "end session", "end the session", "end live session", "that's all", "that's it", "i'm done", "we're done", "go to sleep"]
		if filler.contains(plain) { self = .nothing } else if halts.contains(plain) { self = .halt } else if ends.contains(plain) { self = .end } else { self = .direction }
	}
}

/// A plain answer to a question on the Deck, and nothing else said with it.
enum Reply {
	case yes, no

	init?(_ words: String) {
		let plain = words.lowercased().replacingOccurrences(of: "\u{2019}", with: "'")
			.filter { $0.isLetter || $0 == " " || $0 == "'" }.split(separator: " ").joined(separator: " ")
		let yes: Set<String> = ["yes", "yeah", "yep", "ok", "okay", "sure", "allow", "allow it", "do it", "go ahead", "yes do it", "yes go ahead", "send it", "yes send it", "approve", "yes please"]
		let no: Set<String> = ["no", "nope", "don't", "do not", "no don't", "don't do that", "don't send it", "no thanks", "not now", "cancel", "cancel that", "deny"]
		if yes.contains(plain) { self = .yes } else if no.contains(plain) { self = .no } else { return nil }
	}
}

let arguments = CommandLine.arguments
guard let at = arguments.firstIndex(of: "--socket"), arguments.count > at + 1 else {
	print("Skydeck's helper is started by Skydeck in Pi.")
	exit(1)
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let helper = Helper(socket: arguments[at + 1])
app.delegate = helper
app.run()
