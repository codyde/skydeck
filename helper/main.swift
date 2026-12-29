// Skydeck's helper on the Mac. Tap ⌃⌥Space for a live session: the microphone stays open, each thing said is sent at a
// short pause, and it goes on until it is ended (⌃⌥Space again, Esc twice, Stop, or saying "stop listening"). Hold
// ⌃⌥Space instead to say one thing. It shows what the agent does and stops it. It decides nothing and clicks nothing:
// what was said, and Stop, go to the plugin in Pi, which knows who may ask what.
import AppKit

final class Helper: NSObject, NSApplicationDelegate {
	private let link: Link
	private let ears = Ears()
	private let pill = Pill()
	private let rings = Rings()
	private let talk = TalkKey()
	private let escape = EscapeWatch()
	private var status: NSStatusItem?
	private var downAt = Date.distantPast
	private var held = false
	private var live = false
	private var pace: Timer?
	private var spokeAt = Date.distantPast
	/// The agent's last word, shown for a moment.
	private var word: (text: String, until: Date)?
	/// What the agent does now, shown while nothing is being said.
	private var doing: (mood: Mood, text: String)?
	private var ready = false
	private let hint = "Live: say what to do. ⌃⌥Space ends"

	init(socket: String) { link = Link(path: socket) }

	func applicationDidFinishLaunching(_ note: Notification) {
		pill.model.stop = { [weak self] in self?.stop() }
		ears.onLevel = { [weak self] in self?.pill.model.level = $0 }
		ears.onPartial = { [weak self] words in
			guard let self else { return }
			self.spokeAt = Date()
			self.draw()
			self.link.send(["type": "heard", "text": words])
		}
		talk.onDown = { [weak self] in self?.pressed() }
		talk.onUp = { [weak self] in self?.released() }
		// Once cancels one held message; in a live session apps may need Esc themselves, so only twice counts.
		escape.onOnce = { [weak self] in if let self, self.ears.listening, !self.live { self.forget() } }
		escape.onTwice = { [weak self] in self?.stop() }
		menu()
		link.onOpen = { [weak self] in self?.link.send(["type": "hello", "version": "0.10.0"]) }
		link.onClosed = { [weak self] in self?.quiet() }
		link.onGone = { NSApp.terminate(nil) }
		link.onMessage = { [weak self] in self?.told($0) }
		link.open()
		if !talk.register() { pill.show(.problem, "Another app uses ⌃⌥Space, so Skydeck can't listen for it", canStop: false, for: 8) }
		Ears.allowed { [weak self] missing in
			self?.ready = missing == nil
			self?.link.send(["type": "ready", "missing": missing ?? ""])
			self?.pill.show(missing == nil ? .done : .problem, missing ?? "Tap ⌃⌥Space and start directing. Esc twice stops.", canStop: false, for: 6)
		}
	}

	private func menu() {
		let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
		item.button?.image = NSImage(systemSymbolName: "waveform.circle", accessibilityDescription: "Skydeck")
		let menu = NSMenu()
		menu.addItem(withTitle: "Tap ⌃⌥Space to start or end a live session", action: nil, keyEquivalent: "")
		menu.addItem(withTitle: "Hold it to say one thing", action: nil, keyEquivalent: "")
		menu.addItem(.separator())
		menu.addItem(withTitle: "Stop the agent", action: #selector(stopFromMenu), keyEquivalent: "").target = self
		menu.addItem(withTitle: "Turn voice off", action: #selector(off), keyEquivalent: "").target = self
		item.menu = menu
		status = item
	}

	@objc private func stopFromMenu() { stop() }
	@objc private func off() {
		link.send(["type": "off"])
		DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { NSApp.terminate(nil) }
	}

	// The shortcut

	private func pressed() {
		if live { return end() }
		guard !ears.listening else { return }
		guard ready else {
			return Ears.allowed { [weak self] missing in
				self?.ready = missing == nil
				self?.pill.show(missing == nil ? .done : .problem, missing ?? "Ready: tap ⌃⌥Space", canStop: false, for: 6)
			}
		}
		if let why = ears.start() { return pill.show(.problem, why, canStop: false, for: 5) }
		held = true
		downAt = Date()
		pill.model.aside = ""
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
		pill.show(.thinking, "…", canStop: false, for: nil)
		ears.stop { [weak self] words in
			guard let self else { return }
			guard !words.isEmpty else {
				self.link.send(["type": "forgot"])
				self.rest()
				return self.pill.show(.problem, "I didn't catch that. Try again", canStop: false, for: 2.5)
			}
			self.link.send(["type": "said", "text": words])
			self.doing = (.thinking, words)
			self.rest()
			self.draw()
		}
	}

	private func forget() {
		ears.cancel()
		link.send(["type": "forgot"])
		held = false
		rest()
		pill.show(.stopped, "Cancelled", canStop: false, for: 1.5)
	}

	// A live session

	private func goLive() {
		live = true
		spokeAt = Date()
		link.send(["type": "live", "on": true])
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
		if ears.quiet(for: patience(ears.heard)) {
			direct(ears.cut())
		} else if ears.heard.isEmpty, Date().timeIntervalSince(spokeAt) > 30 * 60 {
			// Forgotten, most likely: an open microphone nobody speaks to is closed.
			end()
		}
	}

	private func direct(_ words: String) {
		switch Said(words) {
		case .nothing: link.send(["type": "forgot"])
		case .end: link.send(["type": "forgot"]); return end()
		case .halt:
			link.send(["type": "halt"])
			rings.clear()
			doing = nil
		case .direction:
			link.send(["type": "said", "text": words])
			doing = (.thinking, words)
		}
		pill.model.aside = ""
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
				self.doing = (.thinking, words)
			} else {
				self.link.send(["type": "forgot"])
			}
			self.link.send(["type": "live", "on": false])
			self.rest()
			if self.doing == nil { self.pill.show(.stopped, "Live session ended", canStop: false, for: 2) } else { self.draw() }
		}
	}

	/// Stops everything: the agent, and the live session.
	private func stop() {
		if ears.listening, !live { return forget() }
		let wasLive = live
		live = false
		pace?.invalidate()
		ears.cancel()
		status?.button?.image = NSImage(systemSymbolName: "waveform.circle", accessibilityDescription: "Skydeck")
		link.send(["type": "stop"])
		link.send(["type": "live", "on": false])
		rings.clear()
		doing = nil
		rest()
		pill.show(.stopped, wasLive ? "Stopped. Live session ended" : "Stopped", canStop: false, for: 2.5)
	}

	// The pill

	/// What the person says now, else what the agent does, else that it listens.
	private func draw() {
		if ears.listening, !ears.heard.isEmpty { return pill.show(.listening, ears.heard, canStop: live, for: nil) }
		if let doing { return pill.show(doing.mood, doing.text, canStop: true, for: nil) }
		if let word, word.until > Date() { return pill.show(.done, word.text, canStop: live, for: nil) }
		if ears.listening { return pill.show(.listening, live ? hint : "Listening…", canStop: live, for: nil) }
		pill.hide()
	}

	private func rest() { escape.armed = doing != nil || ears.listening }

	private func quiet() {
		live = false
		pace?.invalidate()
		ears.cancel()
		held = false
		doing = nil
		rest()
		rings.clear()
		pill.hide()
	}

	private func told(_ message: [String: Any]) {
		switch message["type"] as? String {
		case "status":
			let mood = Mood(rawValue: message["mood"] as? String ?? "") ?? .acting
			let text = message["text"] as? String ?? ""
			let works = mood == .thinking || mood == .acting || mood == .waiting
			doing = works ? (mood, text) : nil
			rest()
			if works { word = nil }
			if mood == .done, ears.listening {
				let seconds = message["for"] as? Double ?? 5
				word = (text, Date().addingTimeInterval(seconds))
				DispatchQueue.main.asyncAfter(deadline: .now() + seconds + 0.05) { [weak self] in
					if let self, self.ears.listening { self.draw() }
				}
			}
			if works || ears.listening { draw() } else { pill.show(mood, text, canStop: false, for: message["for"] as? Double) }
		case "ring":
			guard let x = message["x"] as? Double, let y = message["y"] as? Double else { return }
			rings.show(
				x: x, y: y, w: message["w"] as? Double ?? 0, h: message["h"] as? Double ?? 0,
				label: message["label"] as? String ?? "", for: message["for"] as? Double ?? 0.6)
		case "go-live":
			guard !live else { return }
			if ears.listening { return }
			if let why = ears.start() { return pill.show(.problem, why, canStop: false, for: 5) }
			link.send(["type": "listening"])
			goLive()
		case "words": ears.expect(Array((message["words"] as? [String] ?? []).prefix(100)))
		case "aside": pill.aside(message["text"] as? String ?? "")
		case "idle":
			// The agent is done with what it was told.
			doing = nil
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
	// One word alone is seldom all of it; a long sentence often has a tail.
	if all.count == 1 { return 1.9 }
	return all.count >= 12 ? 1.6 : 1.1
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
