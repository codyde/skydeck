// Which sound is the person's: in a live session the microphone also hears a television or someone else, mostly quieter
// than the one who sits at the Mac. What is clearly quieter than they are is silence to the recognizer, so it is no
// direction, and a pause of theirs is a pause again. How loud they are is learnt from what they say: the middle of the
// last few things said, so one said loudly doesn't make their usual voice too quiet to count. No recording is kept: one
// number is.
import AVFoundation

struct Near {
	/// How far below their own level a sound may be and still count, in decibels.
	static let margin: Float = 12
	/// How long a word's quiet end or a breath still belongs to it.
	static let tail: TimeInterval = 0.5
	/// What counts as speech at all while learning.
	private static let floor: Float = -52

	/// Their level when they speak; nil until learnt: then everything counts.
	private(set) var level: Float?
	private var openUntil: TimeInterval = -1
	private var heard: [Float] = []
	/// How loud the last things said were, the oldest first.
	private var lately: [Float]
	private static let remembered = 7

	init(level: Float?) {
		self.level = level
		// What was learnt before weighs as much as a few things said.
		lately = level.map { [$0, $0, $0] } ?? []
	}

	/// Whether a piece of sound this loud, at `time` in seconds, counts.
	mutating func counts(_ decibels: Float, at time: TimeInterval) -> Bool {
		guard let level else { return true }
		if decibels >= level - Near.margin { openUntil = time + Near.tail }
		return time <= openUntil
	}

	/// A piece of what is being said.
	mutating func learn(_ decibels: Float) { if decibels > Near.floor { heard.append(decibels) } }

	/// What was said is over. `certain`: it was them, as they held the shortcut. Answers their level now.
	mutating func learnt(certain: Bool) -> Float? {
		defer { heard = [] }
		// Half a second at least: a door or a cough is no voice.
		guard heard.count >= 5 else { return level }
		// The loudest of it, when others are heard with them.
		let loud = heard.sorted()[Int(Float(heard.count - 1) * (certain ? 0.75 : 0.9))]
		if certain, let was = level {
			// Them, and how they speak now: most of the way there at once.
			let now = was + (loud - was) * 0.7
			lately = [now, now, now]
		} else {
			lately = (lately + [loud]).suffix(Near.remembered)
		}
		// Of two in the middle the louder: a television heard first is out at their first words.
		level = lately.sorted()[lately.count / 2]
		return level
	}

	mutating func forgetHeard() { heard = [] }
}

/// Holds back the last moment of what doesn't count, so the start of a word isn't lost when it does.
struct Doorway {
	private var waiting: [AVAudioPCMBuffer] = []
	private static let kept = 2

	/// What the recognizer is to hear now, for the next piece of sound.
	mutating func pass(_ piece: AVAudioPCMBuffer, counts: Bool) -> [AVAudioPCMBuffer] {
		if counts {
			defer { waiting = [] }
			return waiting + [piece]
		}
		waiting.append(piece)
		guard waiting.count > Doorway.kept else { return [] }
		return [silent(waiting.removeFirst())]
	}

	/// As long, and without a sound: the recognizer has to notice the pause.
	private func silent(_ piece: AVAudioPCMBuffer) -> AVAudioPCMBuffer {
		guard let quiet = AVAudioPCMBuffer(pcmFormat: piece.format, frameCapacity: piece.frameLength) else { return piece }
		quiet.frameLength = piece.frameLength
		if let samples = quiet.floatChannelData { samples[0].update(repeating: 0, count: Int(piece.frameLength)) }
		return quiet
	}
}
