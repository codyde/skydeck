// What Skydeck draws over the screen: the pill at the bottom (what it hears or does, and Stop) and rings around what it
// clicks or points at. Rings never take a click; the pill takes only its button's and never the keyboard focus.
import AppKit
import SwiftUI

enum Mood: String { case listening, thinking, acting, waiting, done, stopped, problem }

final class PillModel: ObservableObject {
	@Published var level: Float = 0
	/// What was opened while the person still speaks, beside their words.
	var aside = ""
	var stop: () -> Void = {}
}

struct PillView: View {
	/// What it says comes with the view, not observed: its size is then known at once, always its text's.
	let mood: Mood
	let text: String
	let canStop: Bool
	let aside: String
	@ObservedObject var model: PillModel
	@Environment(\.accessibilityReduceMotion) private var still

	private var color: Color {
		switch mood {
		case .listening: return .red
		case .thinking, .acting: return .blue
		case .waiting: return .orange
		case .done: return .green
		case .stopped, .problem: return .gray
		}
	}

	var body: some View {
		HStack(spacing: 12) {
			Circle()
				.fill(color)
				.frame(width: 12, height: 12)
				.scaleEffect(mood == .listening && !still ? 1 + CGFloat(model.level) * 0.9 : 1)
				.animation(.easeOut(duration: 0.08), value: model.level)
				.frame(width: 24, height: 24)
			Text(text)
				.font(.system(size: 14, weight: .medium))
				// One line: while listening the newest words, else the first.
				.lineLimit(1)
				.truncationMode(mood == .listening ? .head : .tail)
				.frame(maxWidth: 460, alignment: .leading)
			if mood == .listening && !aside.isEmpty {
				Text(aside)
					.font(.system(size: 12, weight: .semibold))
					.foregroundStyle(.white)
					.lineLimit(1)
					.frame(maxWidth: 220)
					.padding(.horizontal, 9)
					.padding(.vertical, 4)
					.background(.blue, in: Capsule())
			}
			if canStop {
				Button("Stop") { model.stop() }
					.buttonStyle(.borderedProminent)
					.tint(.red)
					.controlSize(.small)
					.help("Stop (Esc twice)")
			}
		}
		.padding(.horizontal, 16)
		.padding(.vertical, 11)
		.background(.regularMaterial, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
		.overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(.white.opacity(0.18)))
		.padding(14)
		.fixedSize()
	}
}

/// A panel over every app and space that never takes the focus.
private func panel(clickable: Bool) -> NSPanel {
	let made = NSPanel(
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

final class Pill {
	let model = PillModel()
	private let window = panel(clickable: true)
	private lazy var host = NSHostingView(rootView: PillView(mood: .done, text: "", canStop: false, aside: "", model: model))
	private var hiding: DispatchWorkItem?

	private var shown: (mood: Mood, text: String) = (.done, "")

	/// Shows what was just opened beside what the person says.
	func aside(_ text: String) {
		model.aside = text
		if shown.mood == .listening { show(.listening, shown.text, canStop: false, for: nil) }
	}

	func show(_ mood: Mood, _ text: String, canStop: Bool, for seconds: Double?) {
		hiding?.cancel()
		shown = (mood, text)
		let line = text.replacingOccurrences(of: "\n", with: " ")
		host.rootView = PillView(mood: mood, text: line, canStop: canStop, aside: model.aside, model: model)
		if window.contentView !== host { window.contentView = host }
		host.layoutSubtreeIfNeeded()
		let size = host.fittingSize
		let mouse = NSEvent.mouseLocation
		let screen = NSScreen.screens.first { $0.frame.contains(mouse) } ?? NSScreen.main
		guard let area = screen?.visibleFrame else { return }
		window.setFrame(
			NSRect(x: area.midX - size.width / 2, y: area.minY + 18, width: size.width, height: size.height),
			display: true)
		window.orderFrontRegardless()
		guard let seconds else { return }
		let hide = DispatchWorkItem { [weak self] in self?.hide() }
		hiding = hide
		DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: hide)
	}

	func hide() {
		hiding?.cancel()
		window.orderOut(nil)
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
		NSColor.white.withAlphaComponent(0.9).setStroke()
		path.stroke()
		path.lineWidth = 2.5
		NSColor.systemBlue.setStroke()
		path.stroke()
		guard !label.isEmpty else { return }
		let style: [NSAttributedString.Key: Any] = [
			.font: NSFont.systemFont(ofSize: 13, weight: .semibold), .foregroundColor: NSColor.white,
		]
		let text = label as NSString
		let width = min(text.size(withAttributes: style).width + 18, bounds.width - 4)
		let tag = NSRect(x: 2, y: bounds.height - 27, width: width, height: 24)
		NSColor.systemBlue.setFill()
		NSBezierPath(roundedRect: tag, xRadius: 8, yRadius: 8).fill()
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
		let window = panel(clickable: false)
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
