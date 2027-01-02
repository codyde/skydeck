// When the person has the Mac: a hand that moves the mouse with intent, clicks, scrolls or types. The agent waits
// meanwhile, and goes on a moment after. Pure: told what happened when, it says whose turn it is.
import Foundation

struct Grip {
	/// A nudge of the table is no hand: this far within `moving` seconds is.
	static let far = 45.0, moving = 0.4
	private var until = -Double.infinity
	private var way: [(at: Double, by: Double)] = []
	/// When the agent typed: macOS counts its keys as a keyboard's.
	private var typing: (from: Double, to: Double)?

	mutating func moved(by distance: Double, at now: Double) {
		way.append((now, distance))
		way.removeAll { now - $0.at > Grip.moving }
		if way.reduce(0, { $0 + $1.by }) >= Grip.far { hold(now + 0.8) }
	}

	mutating func pressed(at now: Double) { hold(now + 1.5) }

	/// A key went down at `now`: the person's, unless the agent was at it.
	mutating func key(at now: Double) {
		if let typing, now >= typing.from - 0.05, now <= typing.to + 0.25 { return }
		hold(now + 2)
	}

	mutating func agentTypes(from now: Double) { typing = (now, .infinity) }
	mutating func agentTyped(at now: Double) { if let typing { self.typing = (typing.from, now) } }

	func holds(at now: Double) -> Bool { now < until }
	private mutating func hold(_ to: Double) { until = max(until, to) }
}
