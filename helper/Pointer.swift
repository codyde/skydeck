// The agent's pointer on the screen, in place of the driver's: it glides to what is clicked and lands with the click,
// breathes while the agent thinks, and goes when the work is over. It is drawn only: the person's own pointer is theirs.
import AppKit
import QuartzCore

final class Pointer: NSObject {
	private static let side: CGFloat = 76
	private let window = overPanel(clickable: false)
	private let arrow = CAShapeLayer(), halo = CAShapeLayer()
	private var link: CADisplayLink?
	private var glide: Glide?
	private var began = CACurrentMediaTime()
	/// Its tip, in the screen's own points (up is more).
	private var tip: CGPoint?
	private var hiding: DispatchWorkItem?
	/// Whether the window it works in can be seen: macOS may still be on its way to another desktop.
	private var covered = false
	private var shown = false
	/// Whether it is to be seen: the person's own gives way to it.
	var onShown: (Bool) -> Void = { _ in }

	override init() {
		super.init()
		let side = Pointer.side
		window.setContentSize(NSSize(width: side, height: side))
		let view = NSView(frame: NSRect(x: 0, y: 0, width: side, height: side))
		view.wantsLayer = true
		window.contentView = view
		let middle = CGPoint(x: side / 2, y: side / 2)
		halo.path = CGPath(ellipseIn: CGRect(x: -15, y: -15, width: 30, height: 30), transform: nil)
		halo.position = middle
		halo.opacity = 0
		let path = CGMutablePath()
		path.addLines(between: [(0, 0), (0, -18), (4.9, -13.6), (7.9, -20.5), (11.1, -19.1), (8.1, -12.4), (14.7, -12.4)].map { CGPoint(x: $0.0, y: $0.1) })
		path.closeSubpath()
		arrow.path = path
		arrow.position = middle
		arrow.lineWidth = 1.5
		arrow.lineJoin = .round
		arrow.shadowOpacity = 0.35
		arrow.shadowRadius = 2
		arrow.shadowOffset = CGSize(width: 0, height: -1)
		view.layer?.addSublayer(halo)
		view.layer?.addSublayer(arrow)
		window.alphaValue = 0
	}

	/// Sets out for `to`, there in `seconds`, and goes on from where it is if it is still on its way.
	func go(to: CGPoint, next: CGPoint?, seconds: Double) {
		hiding?.cancel()
		breathe(false)
		let now = CACurrentMediaTime()
		let fresh = tip == nil || !shown
		// Coming anew it is there from a little way off, not from wherever it was last.
		let from = fresh ? CGPoint(x: to.x + 70, y: to.y - 54) : glide?.at(now - began) ?? tip!
		let going = fresh ? .zero : glide?.going(now - began) ?? .zero
		began = now
		let still = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
		glide = Glide(from: still ? to : from, going: still ? .zero : going, to: to, next: still ? nil : next, seconds: seconds)
		colors()
		place(still ? to : from)
		shown = true
		fade()
		run()
	}

	/// Breathes where it rests while the agent thinks.
	func breathe(_ on: Bool) {
		halo.removeAnimation(forKey: "breath")
		guard on, shown, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion else { return }
		let fade = CABasicAnimation(keyPath: "opacity"), grow = CABasicAnimation(keyPath: "transform.scale")
		(fade.fromValue, fade.toValue) = (0.08, 0.32)
		(grow.fromValue, grow.toValue) = (0.7, 1.15)
		let both = CAAnimationGroup()
		both.animations = [fade, grow]
		both.duration = 0.85
		both.autoreverses = true
		both.repeatCount = .infinity
		both.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
		halo.add(both, forKey: "breath")
	}

	func hide(after seconds: Double = 0) {
		hiding?.cancel()
		let work = DispatchWorkItem { [weak self] in
			guard let self else { return }
			self.shown = false
			self.breathe(false)
			self.link?.invalidate()
			self.link = nil
			self.glide = nil
			self.fade()
		}
		hiding = work
		DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: work)
	}

	/// The window worked in isn't to be seen now, or is again.
	func cover(_ covered: Bool) {
		guard covered != self.covered else { return }
		self.covered = covered
		fade()
	}

	private func fade() {
		let to: CGFloat = shown && !covered ? 1 : 0
		if to > 0 { window.orderFrontRegardless() }
		onShown(to > 0)
		NSAnimationContext.runAnimationGroup { context in
			context.duration = to > 0 ? 0.12 : 0.22
			window.animator().alphaValue = to
		} completionHandler: { [weak self] in
			guard let self, self.window.alphaValue == 0, !(self.shown && !self.covered) else { return }
			self.window.orderOut(nil)
		}
	}

	private func colors() {
		CATransaction.begin()
		CATransaction.setDisableActions(true)
		arrow.fillColor = Frost.now.accent.cgColor
		arrow.strokeColor = Frost.now.onAccent.cgColor
		halo.fillColor = Frost.now.accent.cgColor
		arrow.contentsScale = NSScreen.main?.backingScaleFactor ?? 2
		halo.contentsScale = arrow.contentsScale
		CATransaction.commit()
	}

	private func run() {
		guard link == nil else { return }
		let made = window.contentView!.displayLink(target: self, selector: #selector(tick))
		made.add(to: .main, forMode: .common)
		link = made
	}

	@objc private func tick() {
		guard let glide else { return }
		let time = CACurrentMediaTime() - began
		place(glide.at(time))
		guard time >= glide.seconds else { return }
		// It rests on its target even where it was to go on: the next one leaves with the speed it came with, if it comes
		// at once, and else from rest.
		if time > glide.seconds + 0.12 {
			self.glide = nil
			link?.invalidate()
			link = nil
		}
	}

	private func place(_ point: CGPoint) {
		tip = point
		window.setFrameOrigin(NSPoint(x: point.x - Pointer.side / 2, y: point.y - Pointer.side / 2))
	}

	/// It clicks where it is.
	func press() {
		guard shown else { return }
		let ring = CAShapeLayer()
		ring.path = CGPath(ellipseIn: CGRect(x: -7, y: -7, width: 14, height: 14), transform: nil)
		ring.position = halo.position
		ring.fillColor = nil
		ring.strokeColor = Frost.now.accent.cgColor
		ring.lineWidth = 2
		ring.opacity = 0
		window.contentView?.layer?.insertSublayer(ring, below: arrow)
		let grow = CABasicAnimation(keyPath: "transform.scale"), fade = CABasicAnimation(keyPath: "opacity")
		(grow.fromValue, grow.toValue) = (0.6, 2.4)
		(fade.fromValue, fade.toValue) = (0.9, 0)
		let both = CAAnimationGroup()
		both.animations = [grow, fade]
		both.duration = 0.32
		both.timingFunction = CAMediaTimingFunction(name: .easeOut)
		CATransaction.begin()
		CATransaction.setCompletionBlock { ring.removeFromSuperlayer() }
		ring.add(both, forKey: "ripple")
		CATransaction.commit()
	}
}
