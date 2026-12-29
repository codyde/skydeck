// The keys: the shortcut to talk (⌃⌥Space, held or tapped) and Esc twice to stop. Neither reads what is typed: the
// shortcut is registered with macOS, and only whether Esc is down is asked, and only while there is something to stop.
import AppKit
import Carbon.HIToolbox

final class TalkKey {
	private var key: EventHotKeyRef?
	private var handler: EventHandlerRef?
	var onDown: (() -> Void)?
	var onUp: (() -> Void)?

	/// False when another app has the shortcut.
	func register() -> Bool {
		var kinds = [
			EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed)),
			EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyReleased)),
		]
		let me = Unmanaged.passUnretained(self).toOpaque()
		InstallEventHandler(
			GetApplicationEventTarget(),
			{ _, event, context in
				let key = Unmanaged<TalkKey>.fromOpaque(context!).takeUnretainedValue()
				if GetEventKind(event) == UInt32(kEventHotKeyPressed) { key.onDown?() } else { key.onUp?() }
				return noErr
			}, 2, &kinds, me, &handler)
		let id = EventHotKeyID(signature: OSType(0x534B_5944), id: 1)
		return RegisterEventHotKey(
			UInt32(kVK_Space), UInt32(controlKey | optionKey), id, GetApplicationEventTarget(), 0, &key) == noErr
	}
}

final class EscapeWatch {
	private var timer: Timer?
	private var wasDown = false
	private var last = Date.distantPast
	var onOnce: (() -> Void)?
	var onTwice: (() -> Void)?

	var armed: Bool {
		get { timer != nil }
		set {
			if newValue == (timer != nil) { return }
			timer?.invalidate()
			timer = nil
			wasDown = false
			last = .distantPast
			guard newValue else { return }
			let made = Timer(timeInterval: 1.0 / 60, repeats: true) { [weak self] _ in self?.check() }
			RunLoop.main.add(made, forMode: .common)
			timer = made
		}
	}

	private func check() {
		// The keyboard's own state: an Escape the agent sends to an app doesn't count.
		let down = CGEventSource.keyState(.hidSystemState, key: CGKeyCode(kVK_Escape))
		defer { wasDown = down }
		guard down, !wasDown else { return }
		let now = Date()
		if now.timeIntervalSince(last) < 0.5 {
			last = .distantPast
			onTwice?()
		} else {
			last = now
			onOnce?()
		}
	}
}
