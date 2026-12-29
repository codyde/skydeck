// What was heard, whole. macOS's recognizer closes a segment after some seconds of silence and then reports only the
// next one, as if nothing had been said before: each closed segment is kept here.
import Foundation

struct Transcript {
	private var kept: [String] = []
	private var current = ""

	var text: String { (kept + [current]).filter { !$0.isEmpty }.joined(separator: " ") }

	/// Takes a result; `closes`: the recognizer ended the segment with it. Answers whether the words changed.
	mutating func take(_ words: String, closes: Bool) -> Bool {
		let before = text
		let words = words.trimmingCharacters(in: .whitespacesAndNewlines)
		// An end often repeats the segment just closed, or says nothing.
		if words.isEmpty || (current.isEmpty && words == kept.last) { return false }
		// A segment begun anew without the last one's end having been told.
		if startsAnew(words) { close() }
		current = words
		if closes { close() }
		return text != before
	}

	/// The recognizer ended: what is said next is a new segment.
	mutating func close() {
		if !current.isEmpty { kept.append(current) }
		current = ""
	}

	private func startsAnew(_ words: String) -> Bool {
		let old = current.split(separator: " "), new = words.split(separator: " ")
		guard old.count >= 3, new.count * 2 <= old.count, let first = new.first else { return false }
		return first.lowercased() != old[0].lowercased()
	}
}
