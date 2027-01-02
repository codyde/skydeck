// Whose sound counts (`Near.swift`), without a microphone: `helper/test.sh`.
import AVFoundation

var failed = 0
func check(_ ok: Bool, _ what: String) { if !ok { failed += 1; print("✖ \(what)") } }

var fresh = Near(level: nil)
check(fresh.counts(-70, at: 0), "everything counts until their level is learnt")
for _ in 0..<4 { fresh.learn(-20) }
check(fresh.learnt(certain: false) == nil, "a moment's sound teaches nothing")
for level in [-90, -80, -30, -24, -22, -20, -20, -19] as [Float] { fresh.learn(level) }
let learnt = fresh.learnt(certain: true)
check(learnt != nil && learnt! > -23 && learnt! < -18, "the loud part of speech is their level, not its gaps")

var near = Near(level: -20)
check(!near.counts(-36, at: 0), "a television across the room doesn't count")
check(near.counts(-28, at: 1), "they do, a little quieter too")
check(near.counts(-50, at: 1.4), "and the quiet end of their word")
check(!near.counts(-36, at: 1.6), "but not what goes on after it")
for _ in 0..<10 { near.learn(-30) }
check(near.learnt(certain: true) == -27, "further away now, and held: most of the way there at once")
for _ in 0..<10 { near.learn(-34) }
check(near.learnt(certain: false)! > -29, "someone a little quieter hardly moves it")

// One thing said loudly, then their usual voice again: it still counts, its quiet words too.
var loudly = Near(level: -30)
for _ in 0..<20 { loudly.learn(-20) }
_ = loudly.learnt(certain: false)
check(loudly.level == -30 && loudly.counts(-40, at: 0), "one loud sentence shuts nothing of theirs out")
for _ in 0..<5 {
	for _ in 0..<20 { loudly.learn(-22) }
	_ = loudly.learnt(certain: false)
}
check(loudly.level == -22, "nearer from now on: learnt after a few")
for _ in 0..<4 {
	for _ in 0..<20 { loudly.learn(-31) }
	_ = loudly.learnt(certain: false)
}
check(loudly.level == -31, "and back as soon")

// Never told: a television talks first, then they do.
var untold = Near(level: nil)
for _ in 0..<20 { untold.learn(-36) }
_ = untold.learnt(certain: false)
check(untold.counts(-36, at: 10), "the television is all it knows")
for _ in 0..<20 { untold.learn(-36) }
for _ in 0..<20 { untold.learn(-20) }
_ = untold.learnt(certain: false)
check(untold.counts(-21, at: 20) && !untold.counts(-36, at: 21), "one sentence of theirs, and it is out")

let format = AVAudioFormat(standardFormatWithSampleRate: 48_000, channels: 1)!
func piece(_ value: Float) -> AVAudioPCMBuffer {
	let made = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 10)!
	made.frameLength = 10
	made.floatChannelData![0].update(repeating: value, count: 10)
	return made
}
func values(_ pieces: [AVAudioPCMBuffer]) -> [Float] { pieces.map { $0.floatChannelData![0][0] } }
var door = Doorway()
check(values(door.pass(piece(1), counts: false)).isEmpty && values(door.pass(piece(2), counts: false)).isEmpty, "held back for a moment")
check(values(door.pass(piece(3), counts: false)) == [0], "then passed on as silence, as long as it was")
check(values(door.pass(piece(4), counts: true)) == [2, 3, 4], "the start of a word comes with it")
check(values(door.pass(piece(5), counts: true)) == [5], "and nothing twice")

// The pointer's way: through each target exactly, bending on, and never with a jump.
func near(_ a: CGPoint, _ b: CGPoint, _ most: Double = 0.01) -> Bool { hypot(a.x - b.x, a.y - b.y) < most }
let (here, one, two) = (CGPoint(x: 0, y: 0), CGPoint(x: 400, y: 0), CGPoint(x: 400, y: 300))
let bend = Glide(from: here, to: one, next: two, seconds: 0.3)
check(near(bend.at(0), here) && near(bend.at(0.3), one) && near(bend.at(9), one), "it starts where it is and goes through the target")
check(bend.arriving.dx > 50 && bend.arriving.dy > 50, "already bending toward the next")
let on = Glide(from: one, going: bend.going(0.3), to: two, next: nil, seconds: 0.3)
check(on.leaving == bend.arriving && on.arriving == .zero, "the next leaves as this one came, and the last comes to rest")
check((0...60).allSatisfy { near(bend.at(Double($0) / 200), bend.at(Double($0 + 1) / 200), 14) }, "without a jump")
check(Glide(from: here, to: one, next: here, seconds: 0.3).arriving == .zero, "straight back: it stops first")
let half = bend.going(0.15), step = bend.at(0.151)
check(abs((step.x - bend.at(0.149).x) / 0.002 - half.dx) < 20, "its speed is what it says")
let turned = Glide(from: bend.at(0.15), going: half, to: two, next: nil, seconds: 0.3)
check(near(turned.at(0.001), CGPoint(x: bend.at(0.15).x + half.dx * 0.001, y: bend.at(0.15).y + half.dy * 0.001), 0.2), "sent elsewhere on the way, it turns without a jerk")

// Whose turn it is: the person's while they are at it and a moment after, never for a nudge or the agent's own keys.
var grip = Grip()
for step in 0..<4 { grip.moved(by: 6, at: Double(step) * 0.05) }
check(!grip.holds(at: 0.2), "a nudge is no hand")
for step in 0..<6 { grip.moved(by: 14, at: 1 + Double(step) * 0.05) }
check(grip.holds(at: 1.3) && grip.holds(at: 1.9) && !grip.holds(at: 2.2), "a hand on the mouse, until a moment after")
for step in 0..<20 { grip.moved(by: 5, at: 5 + Double(step)) }
check(!grip.holds(at: 24.1), "slowly over a long time is none")
grip.pressed(at: 30)
check(grip.holds(at: 31.4) && !grip.holds(at: 31.6), "a click")
grip.agentTypes(from: 40)
grip.key(at: 40.5)
check(!grip.holds(at: 40.6), "the agent's own keys")
grip.agentTyped(at: 41)
grip.key(at: 41.1)
check(!grip.holds(at: 41.2), "and their last one")
grip.key(at: 42)
check(grip.holds(at: 43.9) && !grip.holds(at: 44.1), "then the person's again")

if failed > 0 { exit(1) }
print("the helper's checks pass")
