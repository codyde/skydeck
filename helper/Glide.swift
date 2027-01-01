// How the agent's pointer moves: a curve that leaves the way it was going, goes through its target exactly, and when
// another follows is already bending toward that one. Without a next it comes to rest. Pure.
import Foundation

struct Glide {
	let from: CGPoint, to: CGPoint
	/// Points a second at either end.
	let leaving: CGVector, arriving: CGVector
	let seconds: Double

	/// How much of its speed it keeps as it goes through a target: less than all, so it is seen to touch it.
	static let kept = 0.55

	init(from: CGPoint, going: CGVector = .zero, to: CGPoint, next: CGPoint?, seconds: Double) {
		self.from = from
		self.to = to
		self.seconds = max(seconds, 0.05)
		leaving = going
		let into = CGVector(dx: to.x - from.x, dy: to.y - from.y)
		guard let next else {
			arriving = .zero
			return
		}
		let on = CGVector(dx: next.x - to.x, dy: next.y - to.y)
		let (a, b) = (hypot(into.dx, into.dy), hypot(on.dx, on.dy))
		guard a > 1, b > 1 else {
			arriving = .zero
			return
		}
		let way = CGVector(dx: into.dx / a + on.dx / b, dy: into.dy / a + on.dy / b)
		let length = hypot(way.dx, way.dy)
		// Straight back where it came from: it has to stop.
		guard length > 0.05 else {
			arriving = .zero
			return
		}
		let speed = min(a, b) / self.seconds * Glide.kept * min(1, length)
		arriving = CGVector(dx: way.dx / length * speed, dy: way.dy / length * speed)
	}

	/// Where it is `time` seconds after it set out.
	func at(_ time: Double) -> CGPoint {
		let u = min(max(time / seconds, 0), 1), u2 = u * u, u3 = u2 * u
		let (h0, h1, h2, h3) = (2 * u3 - 3 * u2 + 1, (u3 - 2 * u2 + u) * seconds, 3 * u2 - 2 * u3, (u3 - u2) * seconds)
		return CGPoint(
			x: h0 * from.x + h1 * leaving.dx + h2 * to.x + h3 * arriving.dx,
			y: h0 * from.y + h1 * leaving.dy + h2 * to.y + h3 * arriving.dy)
	}

	/// How fast and where to it goes then: what the next one leaves with.
	func going(_ time: Double) -> CGVector {
		if time >= seconds { return arriving }
		let u = min(max(time / seconds, 0), 1), u2 = u * u
		let (g0, g1, g2, g3) = ((6 * u2 - 6 * u) / seconds, 3 * u2 - 4 * u + 1, (6 * u - 6 * u2) / seconds, 3 * u2 - 2 * u)
		return CGVector(
			dx: g0 * from.x + g1 * leaving.dx + g2 * to.x + g3 * arriving.dx,
			dy: g0 * from.y + g1 * leaving.dy + g2 * to.y + g3 * arriving.dy)
	}
}
