// The person's own pointer, out of the way while the agent's is at work: two on one screen are one too many. It is back
// as soon as they move it, when something is asked of them, and when the work is over. Should Skydeck end, macOS shows
// it again by itself.
import AppKit

// No public call hides the pointer for a program that isn't in front. Found at run time: without them it just stays.
private typealias Connection = @convention(c) () -> Int32
private typealias SetProperty = @convention(c) (Int32, Int32, CFString, CFTypeRef) -> Int32

final class Hidden {
	private var hidden = false
	/// When the person last used the mouse: it isn't taken from a hand that is on it.
	private var movedAt = Date.distantPast
	private var monitors: [Any] = []
	/// A hand's event outside Skydeck's own windows.
	var onHand: (NSEvent) -> Void = { _ in }
	private let can: Bool = {
		let all = UnsafeMutableRawPointer(bitPattern: -2)
		guard let connection = dlsym(all, "CGSMainConnectionID"), let set = dlsym(all, "CGSSetConnectionProperty") else { return false }
		let mine = unsafeBitCast(connection, to: Connection.self)()
		return unsafeBitCast(set, to: SetProperty.self)(mine, mine, "SetsCursorInBackground" as CFString, kCFBooleanTrue) == 0
	}()

	func watch() {
		let all: NSEvent.EventTypeMask = [.mouseMoved, .leftMouseDown, .rightMouseDown, .leftMouseDragged, .scrollWheel]
		if let made = NSEvent.addGlobalMonitorForEvents(matching: all, handler: { [weak self] in self?.saw($0, ours: false) }) { monitors.append(made) }
		if let made = NSEvent.addLocalMonitorForEvents(matching: all, handler: { [weak self] in self?.saw($0, ours: true); return $0 }) { monitors.append(made) }
	}

	private func saw(_ event: NSEvent, ours: Bool) {
		// What a program does with the mouse, the agent's driver too, is no hand on it.
		guard event.cgEvent?.getIntegerValueField(.eventSourceUnixProcessID) ?? 0 == 0 else { return }
		movedAt = Date()
		show()
		if !ours { onHand(event) }
	}

	func hide() {
		guard can, !hidden, Date().timeIntervalSince(movedAt) > 1.5 else { return }
		hidden = CGDisplayHideCursor(CGMainDisplayID()) == .success
	}

	func show() {
		guard hidden else { return }
		hidden = false
		CGDisplayShowCursor(CGMainDisplayID())
	}
}
