// What Skydeck draws over the screen: the Deck, a strip hanging from the menu bar (what it hears, does or asks), an
// outline round the window it uses, and rings round what it clicks or points at. Only the Deck takes clicks, and the
// keyboard only while a person types in it. A yes needs a click from a real mouse or trackpad: one made by a program,
// an agent's too, is no person's.
import AppKit
import SwiftUI

enum Mood: String { case listening, thinking, acting, waiting, done, stopped, problem }

/// A question an agent waits on: `whole` is false when it is too long to show here, and then only Pi can answer it.
struct Ask: Equatable {
	let id: String
	let title: String
	let detail: String
	let yes: String
	let whole: Bool
}

/// What the Deck shows: two lines at most, and what can be pressed.
struct Card: Equatable {
	var mood: Mood
	/// The quieter line above.
	var top = ""
	var main = ""
	/// The quieter line below, instead of the one above.
	var below = ""
	var canStop = false
	var ask: Ask?
	var typing = false
	/// Only the ring: live, with nothing going on.
	var small = false
}

final class DeckModel: ObservableObject {
	@Published var level: Float = 0
	@Published var draft = ""
	var stop: () -> Void = {}
	var type: () -> Void = {}
	var send: () -> Void = {}
	var close: () -> Void = {}
	var answer: (Bool) -> Void = { _ in }
	var see: () -> Void = {}
	var hover: (Bool) -> Void = { _ in }
	var drag: (Bool) -> Void = { _ in }
}

/// The one mark: its line swells with the voice, runs round while working, has a dot for a question, a tick when done.
struct RingMark: View {
	let mood: Mood
	@ObservedObject var model: DeckModel
	@Environment(\.accessibilityReduceMotion) private var still
	@State private var turning = false
	@Environment(\.colorScheme) private var scheme

	private var works: Bool { mood == .thinking || mood == .acting }
	private var frost: Frost { Frost.of(scheme) }
	private var color: Color {
		switch mood {
		case .problem: return Color(frost.error)
		case .stopped: return Color(frost.dim)
		default: return Color(frost.accent)
		}
	}

	var body: some View {
		ZStack {
			Circle().stroke(Color(frost.edge), lineWidth: 2.5)
			if works {
				Circle().trim(from: 0, to: 0.3)
					.stroke(color, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
					.rotationEffect(.degrees(turning ? 360 : 0))
					.animation(still ? nil : .linear(duration: 0.7).repeatForever(autoreverses: false), value: turning)
					.onAppear { turning = true }
					.onDisappear { turning = false }
			} else {
				Circle()
					.stroke(color, lineWidth: 2.5 + (mood == .listening && !still ? CGFloat(model.level) * 5 : 0))
					.animation(.easeOut(duration: 0.08), value: model.level)
			}
			if mood == .waiting { Circle().fill(color).frame(width: 7, height: 7) }
			if mood == .done {
				Path { path in
					path.move(to: CGPoint(x: 5.5, y: 9.6))
					path.addLine(to: CGPoint(x: 8.2, y: 12.2))
					path.addLine(to: CGPoint(x: 12.8, y: 6.4))
				}
				.stroke(Color(frost.fg), style: StrokeStyle(lineWidth: 2.2, lineCap: .round, lineJoin: .round))
			}
		}
		.frame(width: 18, height: 18)
		.accessibilityHidden(true)
	}
}

/// The corner of a main button: a fine grid of dots, fading in from the left.
private struct Dots: View {
	var body: some View {
		Canvas { context, size in
			for x in stride(from: size.width - 2, to: 0, by: -4) {
				for y in stride(from: 2, to: size.height, by: 4) {
					context.fill(Path(ellipseIn: CGRect(x: x - 1.1, y: y - 1.1, width: 2.2, height: 2.2)), with: .foreground)
				}
			}
		}
		.frame(width: 16)
		.mask(LinearGradient(colors: [.clear, .black], startPoint: .init(x: 0.1, y: 0.3), endPoint: .init(x: 1, y: 0.7)))
		.opacity(0.32)
		.padding(2)
		.allowsHitTesting(false)
	}
}

private struct DeckButton: ButtonStyle {
	var strong = false
	@Environment(\.colorScheme) private var scheme

	func makeBody(configuration: Configuration) -> some View {
		let frost = Frost.of(scheme)
		let shape = RoundedRectangle(cornerRadius: 5)
		configuration.label
			.font(Face.mono(12, bold: strong))
			.tracking(-0.3)
			.lineLimit(1)
			.fixedSize()
			.padding(.leading, 10)
			.padding(.trailing, strong ? 23 : 10)
			.frame(height: 28)
			.foregroundStyle(Color(strong ? frost.onAccent : frost.fg))
			.background(Color(strong ? frost.accent : frost.face), in: shape)
			.overlay(alignment: .trailing) { if strong { Dots().foregroundStyle(Color(frost.onAccent)) } }
			.overlay { if !strong { shape.strokeBorder(Color(frost.edge)) } }
			.offset(y: configuration.isPressed ? 1 : 0)
			.contentShape(Rectangle())
	}
}

struct DeckView: View {
	static let width: CGFloat = 480
	/// Everything it says comes with the view, not observed: its size is then known at once.
	let card: Card
	@ObservedObject var model: DeckModel
	@FocusState private var writing: Bool
	@Environment(\.colorScheme) private var scheme
	private var frost: Frost { Frost.of(scheme) }

	var body: some View {
		HStack(spacing: 13) {
			RingMark(mood: card.mood, model: model)
			if !card.small {
				words.frame(maxWidth: .infinity, alignment: .leading)
				buttons
			}
		}
		.padding(.horizontal, card.small ? 11 : 16)
		.padding(.vertical, card.small ? 7 : 11)
		.frame(width: card.small ? nil : DeckView.width)
		.frame(minHeight: card.small ? nil : 58)
		.background(Color(frost.face), in: shape)
		.overlay(shape.strokeBorder(Color(frost.edge), lineWidth: 1))
		.contentShape(shape)
		.onTapGesture { if card.ask == nil, !card.typing { model.type() } }
		.gesture(DragGesture(minimumDistance: 6).onChanged { _ in model.drag(true) }.onEnded { _ in model.drag(false) })
		.onHover { model.hover($0) }
		.fixedSize()
	}

	private var shape: UnevenRoundedRectangle {
		let radius: CGFloat = 11
		return UnevenRoundedRectangle(bottomLeadingRadius: radius, bottomTrailingRadius: radius, style: .continuous)
	}

	@ViewBuilder private var words: some View {
		VStack(alignment: .leading, spacing: 2) {
			if card.typing {
				TextField("What should it do?", text: $model.draft)
					.textFieldStyle(.plain)
					.font(Face.sans(14))
					.foregroundStyle(Color(frost.fg))
					.focused($writing)
					.onSubmit { model.send() }
					.onExitCommand { model.close() }
					.onAppear { DispatchQueue.main.async { writing = true } }
				quiet("Return to send, Esc to close")
			} else if let ask = card.ask {
				quiet(ask.title)
				Text(ask.detail)
					.font(Face.sans(14))
					.foregroundStyle(Color(frost.fg))
					.lineLimit(ask.whole ? nil : 2)
					.fixedSize(horizontal: false, vertical: true)
			} else {
				if !card.top.isEmpty { quiet(card.top) }
				Text(card.mood == .listening ? newest(card.main) : card.main)
					.font(Face.sans(14))
					.foregroundStyle(Color(frost.fg))
					.lineLimit(card.mood == .listening || card.mood == .problem || card.mood == .done ? 2 : 1)
				if !card.below.isEmpty { quiet(card.below) }
			}
		}
	}

	/// What was said last, as much as two lines hold, from the start of a word.
	private func newest(_ words: String) -> String {
		guard words.count > 104 else { return words }
		let tail = words.suffix(100)
		return "…" + (tail.firstIndex(of: " ").map { String(tail[tail.index(after: $0)...]) } ?? String(tail))
	}

	private func quiet(_ text: String) -> some View {
		Text(text).font(Face.mono(11)).tracking(-0.25).foregroundStyle(Color(frost.dim)).lineLimit(1).truncationMode(.tail)
	}

	@ViewBuilder private var buttons: some View {
		if let ask = card.ask {
			HStack(spacing: 8) {
				Button("Don't") { model.answer(false) }.buttonStyle(DeckButton())
				if ask.whole {
					Button(ask.yes) { model.answer(true) }.buttonStyle(DeckButton(strong: true))
				} else {
					Button("See all in Pi") { model.see() }.buttonStyle(DeckButton(strong: true))
				}
			}
		} else if card.canStop {
			Button("Stop") { model.stop() }.buttonStyle(DeckButton()).help("Stop (Esc twice)")
		}
	}
}

/// A panel over every app and space. It never makes Skydeck the active app; `writes`: it may have the keyboard.
final class OverPanel: NSPanel {
	var writes = false
	override var canBecomeKey: Bool { writes }
}

func overPanel(clickable: Bool) -> OverPanel {
	let made = OverPanel(
		contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
	made.isOpaque = false
	made.backgroundColor = .clear
	made.hasShadow = false
	made.level = .statusBar
	made.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
	made.ignoresMouseEvents = !clickable
	made.hidesOnDeactivate = false
	made.isReleasedWhenClosed = false
	return made
}

final class Deck {
	let model = DeckModel()
	private let window = overPanel(clickable: true)
	private lazy var host = NSHostingView(rootView: DeckView(card: Card(mood: .done), model: model))
	private var hiding: DispatchWorkItem?
	private var screen: NSScreen?
	/// Its middle, from the screen's left edge (0) to its right (1): where the person dragged it.
	private var place = UserDefaults.standard.object(forKey: "deck-place") as? Double ?? 0.5
	private var grabbed: (mouse: CGFloat, place: Double)?
	private(set) var card = Card(mood: .done)

	init() {
		// White on white needs its edge.
		window.hasShadow = true
		model.drag = { [weak self] in self?.dragged($0) }
	}

	func show(_ next: Card, for seconds: Double? = nil) {
		hiding?.cancel()
		let first = !window.isVisible
		// Where the person is when it comes; it stays there until it goes.
		if first || screen == nil || !NSScreen.screens.contains(screen!) {
			let mouse = NSEvent.mouseLocation
			screen = NSScreen.screens.first { $0.frame.contains(mouse) } ?? NSScreen.main
		}
		card = next
		host.rootView = DeckView(card: next, model: model)
		if window.contentView !== host { window.contentView = host }
		host.layoutSubtreeIfNeeded()
		settle(animated: !first)
		window.orderFrontRegardless()
		window.invalidateShadow()
		if next.typing != window.writes {
			window.writes = next.typing
			if next.typing {
				window.makeKey()
			} else {
				// Out and in again: the keyboard goes back to the app it was taken from.
				window.orderOut(nil)
				window.orderFrontRegardless()
			}
		}
		guard let seconds else { return }
		let hide = DispatchWorkItem { [weak self] in self?.hide() }
		hiding = hide
		DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: hide)
	}

	func hide() {
		hiding?.cancel()
		window.writes = false
		window.orderOut(nil)
	}

	private func settle(animated: Bool) {
		guard let screen else { return }
		let size = host.fittingSize
		// Under the menu bar, and under a notch where the bar is hidden.
		let top = min(screen.visibleFrame.maxY, screen.frame.maxY - screen.safeAreaInsets.top)
		let area = screen.frame
		let middle = area.minX + area.width * place
		let x = min(max(middle - size.width / 2, area.minX + 8), area.maxX - size.width - 8)
		let frame = NSRect(x: x.rounded(), y: top - size.height, width: size.width, height: size.height)
		guard frame != window.frame else { return }
		if animated, grabbed == nil, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
			NSAnimationContext.runAnimationGroup {
				$0.duration = 0.14
				window.animator().setFrame(frame, display: true)
			}
		} else {
			window.setFrame(frame, display: true)
		}
	}

	private func dragged(_ on: Bool) {
		guard let screen else { return }
		let mouse = NSEvent.mouseLocation.x
		guard on else {
			grabbed = nil
			// Near the middle is the middle.
			if abs(place - 0.5) < 0.04 { place = 0.5 }
			UserDefaults.standard.set(place, forKey: "deck-place")
			return settle(animated: true)
		}
		let from = grabbed ?? (mouse, place)
		grabbed = from
		place = min(max(from.place + Double((mouse - from.mouse) / screen.frame.width), 0), 1)
		settle(animated: false)
	}
}

/// The last click on Skydeck's own windows, when a person's hand made it: one a program posts carries that program's id,
/// and one pressed through accessibility is no click at all.
final class Hand {
	private var at = Date.distantPast
	private var monitor: Any?

	func watch() {
		monitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .leftMouseUp]) { [weak self] event in
			self?.saw(event)
			return event
		}
	}

	func saw(_ event: NSEvent) {
		let program = event.cgEvent?.getIntegerValueField(.eventSourceUnixProcessID) ?? -1
		at = program == 0 ? Date() : .distantPast
	}

	var clicked: Bool { Date().timeIntervalSince(at) < 0.6 }
}

private final class OutlineView: NSView {
	var radius: CGFloat = 12
	override func draw(_ dirty: NSRect) {
		// Over any window, light or dark: the accent, on a line it stands out from.
		let path = NSBezierPath(roundedRect: bounds.insetBy(dx: 2, dy: 2), xRadius: radius, yRadius: radius)
		path.lineWidth = 4
		Frost.now.onAccent.withAlphaComponent(0.55).setStroke()
		path.stroke()
		path.lineWidth = 2.5
		Frost.now.accent.setStroke()
		path.stroke()
	}
}

/// The line round the window an agent uses: it goes where the window goes, and only shows while it is in front.
final class Outline {
	private let window = overPanel(clickable: false)
	private let view = OutlineView()
	private var target: Int?
	private var timer: Timer?
	/// Whether the window followed is on a desktop that shows, in front or not.
	var onSeen: (Bool) -> Void = { _ in }

	init() {
		// Under the Deck and the rings.
		window.level = .floating
		window.contentView = view
	}

	func follow(_ id: Int) {
		target = id
		guard timer == nil else { return look() }
		let made = Timer(timeInterval: 0.1, repeats: true) { [weak self] _ in self?.look() }
		RunLoop.main.add(made, forMode: .common)
		timer = made
		look()
	}

	func clear() {
		target = nil
		timer?.invalidate()
		timer = nil
		window.orderOut(nil)
	}

	private func look() {
		// Places and owners only: this needs no permission, and reads no window.
		let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
		let plain = list.filter { ($0[kCGWindowLayer as String] as? Int) == 0 && ($0[kCGWindowAlpha as String] as? Double ?? 1) > 0 }
		func box(_ info: [String: Any]) -> CGRect? {
			guard let bounds = info[kCGWindowBounds as String] as? NSDictionary else { return nil }
			return CGRect(dictionaryRepresentation: bounds)
		}
		onSeen(plain.contains { ($0[kCGWindowNumber as String] as? Int) == target })
		let front = plain.first { (box($0)?.width ?? 0) > 80 && (box($0)?.height ?? 0) > 80 }
		guard
			let mine = plain.first(where: { ($0[kCGWindowNumber as String] as? Int) == target }), let at = box(mine),
			let owner = mine[kCGWindowOwnerPID as String] as? Int, owner == front?[kCGWindowOwnerPID as String] as? Int,
			let main = NSScreen.screens.first
		else {
			return window.orderOut(nil)
		}
		let frame = NSRect(x: at.minX, y: main.frame.height - at.maxY, width: at.width, height: at.height)
		// A window that fills its screen has no outside: the line goes just inside it.
		let full = NSScreen.screens.contains { $0.frame.width <= frame.width + 4 && $0.frame.intersects(frame) }
		view.radius = full ? 8 : 15
		window.setFrame(full ? frame : frame.insetBy(dx: -4, dy: -4), display: true)
		view.needsDisplay = true
		if !window.isVisible { window.orderFrontRegardless() }
	}
}

private final class RingView: NSView {
	let label: String
	init(label: String) { self.label = label; super.init(frame: .zero) }
	required init?(coder: NSCoder) { nil }

	override func draw(_ dirty: NSRect) {
		let labelHeight: CGFloat = label.isEmpty ? 0 : 30
		let box = NSRect(x: 5, y: 5, width: bounds.width - 10, height: bounds.height - 10 - labelHeight)
		let path = NSBezierPath(roundedRect: box, xRadius: 9, yRadius: 9)
		path.lineWidth = 4
		Frost.now.onAccent.withAlphaComponent(0.8).setStroke()
		path.stroke()
		path.lineWidth = 2.5
		Frost.now.accent.setStroke()
		path.stroke()
		guard !label.isEmpty else { return }
		let style: [NSAttributedString.Key: Any] = [
			.font: Face.label(12), .foregroundColor: Frost.now.onAccent,
		]
		let text = label as NSString
		let width = min(text.size(withAttributes: style).width + 18, bounds.width - 4)
		let tag = NSRect(x: 2, y: bounds.height - 27, width: width, height: 24)
		Frost.now.accent.setFill()
		NSBezierPath(roundedRect: tag, xRadius: 5, yRadius: 5).fill()
		text.draw(in: tag.insetBy(dx: 9, dy: 4), withAttributes: style)
	}
}

/// Rings, in the screen points of the driver: the origin at the main screen's top left, y down.
final class Rings {
	private var shown: [NSPanel] = []

	func show(x: Double, y: Double, w: Double, h: Double, label: String, for seconds: Double) {
		let top = NSScreen.screens.first?.frame.height ?? 0
		let room: Double = label.isEmpty ? 0 : 30
		let width = max(w + 18, label.isEmpty ? 34 : 34 + Double(label.count) * 8.5)
		let height = max(h + 18, 34) + room
		let window = overPanel(clickable: false)
		let left = label.isEmpty ? x + w / 2 - width / 2 : x - 9
		window.setFrame(NSRect(x: left, y: Double(top) - (y + h / 2 + (height - room) / 2) , width: width, height: height), display: false)
		let view = RingView(label: label)
		window.contentView = view
		window.alphaValue = 0
		window.orderFrontRegardless()
		NSAnimationContext.runAnimationGroup { $0.duration = 0.1; window.animator().alphaValue = 1 }
		shown.append(window)
		DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in
			NSAnimationContext.runAnimationGroup({ $0.duration = 0.2; window.animator().alphaValue = 0 }) {
				window.orderOut(nil)
				self?.shown.removeAll { $0 === window }
			}
		}
	}

	func clear() {
		for window in shown { window.orderOut(nil) }
		shown.removeAll()
	}
}
