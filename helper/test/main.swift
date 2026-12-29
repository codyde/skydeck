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

if failed > 0 { exit(1) }
print("the helper's checks pass")
