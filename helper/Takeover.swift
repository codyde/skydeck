// Watches whether the person uses the Mac themselves (`Grip.swift`), and says so when that changes. The mouse is known by
// its events, which carry the program that made them; of the keyboard only when a key last went down is asked, never
// which: that takes no permission, and nothing typed is seen.
import AppKit

final class Takeover {
	var onChange: (Bool) -> Void = { _ in }
	/// Whether what is typed goes to Skydeck itself now.
	var toUs: () -> Bool = { false }
	/// The person's choice, in the menu.
	var on = UserDefaults.standard.object(forKey: "yields") as? Bool ?? true {
		didSet {
			UserDefaults.standard.set(on, forKey: "yields")
			look()
		}
	}
	private(set) var held = false
	private var grip = Grip()
	private var timer: Timer?
	private var lastKey = -Double.infinity
	/// Skydeck's own shortcuts are no typing.
	private var ignored = -Double.infinity
	private var now: Double { ProcessInfo.processInfo.systemUptime }

	func start() {
		guard timer == nil else { return }
		lastKey = keyAt
		let made = Timer(timeInterval: 0.08, repeats: true) { [weak self] _ in self?.look() }
		RunLoop.main.add(made, forMode: .common)
		timer = made
	}

	func stop() {
		timer?.invalidate()
		timer = nil
		grip = Grip()
		say(false)
	}

	/// A mouse event a hand made, outside Skydeck's own windows.
	func saw(_ event: NSEvent) {
		guard timer != nil else { return }
		if event.type == .mouseMoved || event.type == .leftMouseDragged {
			grip.moved(by: hypot(event.deltaX, event.deltaY), at: now)
		} else {
			grip.pressed(at: now)
		}
		look()
	}

	func shortcut() { ignored = now + 0.4 }
	func agent(types: Bool) { if types { grip.agentTypes(from: now) } else { grip.agentTyped(at: now) } }

	private var keyAt: Double { now - CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: .keyDown) }

	private func look() {
		let key = keyAt
		if key > lastKey + 0.02 {
			lastKey = key
			if key > ignored, !toUs() { grip.key(at: key) }
		}
		say(on && grip.holds(at: now))
	}

	private func say(_ held: Bool) {
		guard held != self.held else { return }
		self.held = held
		onChange(held)
	}
}
