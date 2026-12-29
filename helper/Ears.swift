// Speech to text on this Mac: the microphone is open only between `start` and `stop`, and nothing said leaves the Mac as
// sound (on-device recognition is required, never optional).
import AVFoundation
import Speech

final class Ears {
	private let engine = AVAudioEngine()
	private let recognizer = SFSpeechRecognizer(locale: Locale.current) ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
	/// The request sound goes to now, read on the audio thread.
	private let line = NSLock()
	private var request: SFSpeechAudioBufferRecognitionRequest?
	private var task: SFSpeechRecognitionTask?
	private var transcript = Transcript()
	private var finished: ((String) -> Void)?
	/// Each recognition's own number: what an older one still reports is ignored.
	private var turn = 0
	private var begunAt = Date.distantPast
	/// Phrases it may hear (names, terms), at most 100.
	private var words: [String] = []
	private var startedAt = Date.distantPast
	private var changedAt = Date.distantPast
	private var loudAt = Date.distantPast
	private(set) var listening = false
	var heard: String { transcript.text }
	/// Words so far, and how loud it is now (0 to 1).
	var onPartial: ((String) -> Void)?
	var onLevel: ((Float) -> Void)?

	/// Asks for the two permissions once; answers what is missing, nil when nothing is.
	static func allowed(_ done: @escaping (String?) -> Void) {
		AVCaptureDevice.requestAccess(for: .audio) { microphone in
			SFSpeechRecognizer.requestAuthorization { speech in
				DispatchQueue.main.async {
					if !microphone { done("Allow Skydeck under Privacy & Security › Microphone") }
					else if speech != .authorized { done("Allow Skydeck under Privacy & Security › Speech Recognition") }
					else { done(nil) }
				}
			}
		}
	}

	/// Opens the microphone; answers why it couldn't, nil when it did.
	func start() -> String? {
		guard !listening else { return nil }
		if let why = begin() { return why }
		let input = engine.inputNode
		let format = input.outputFormat(forBus: 0)
		guard format.sampleRate > 0, format.channelCount > 0 else {
			cancel()
			return "No microphone found"
		}
		input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in self?.hear(buffer) }
		do {
			engine.prepare()
			try engine.start()
		} catch {
			input.removeTap(onBus: 0)
			cancel()
			return "The microphone didn't start: \(error.localizedDescription)"
		}
		return nil
	}

	/// Readies the recognizer, without the microphone: what `start` and a test with recorded sound share.
	func begin() -> String? {
		guard let recognizer, recognizer.isAvailable else { return "Speech recognition isn't available now" }
		guard recognizer.supportsOnDeviceRecognition else { return "This Mac can't recognize your language on its own" }
		transcript = Transcript()
		startedAt = Date()
		changedAt = startedAt
		loudAt = startedAt
		listening = true
		recognize()
		return nil
	}

	/// A piece of sound, on any thread.
	func hear(_ buffer: AVAudioPCMBuffer) {
		line.lock()
		let request = self.request
		line.unlock()
		request?.append(buffer)
		let level = Ears.level(of: buffer)
		DispatchQueue.main.async { [weak self] in
			guard let self else { return }
			if level > 0.35 { self.loudAt = Date() }
			self.onLevel?(level)
		}
	}

	/// Whether they spoke and have been quiet since for `seconds`.
	func quiet(for seconds: Double) -> Bool {
		guard !heard.isEmpty else { return false }
		let now = Date()
		// Words come a moment after their sound: both have to stand still. Noise alone holds it up only so long.
		let words = now.timeIntervalSince(changedAt), sound = now.timeIntervalSince(loudAt)
		return words >= seconds && (sound >= seconds * 0.6 || words >= seconds * 2.5)
	}

	/// Whether nothing at all was understood for `seconds` since they began.
	func silent(for seconds: Double) -> Bool { heard.isEmpty && Date().timeIntervalSince(startedAt) >= seconds }

	/// Sets what it may hear. A recognition under way is begun anew with it, unless they are speaking: never mid-word.
	func expect(_ phrases: [String]) {
		guard phrases != words else { return }
		words = phrases
		if listening, finished == nil, heard.isEmpty, Date().timeIntervalSince(loudAt) > 0.7 {
			task?.cancel()
			recognize()
		}
	}

	/// Takes what was said so far and goes on listening: what comes next is new.
	func cut() -> String {
		let words = heard
		transcript = Transcript()
		startedAt = Date()
		changedAt = startedAt
		task?.cancel()
		recognize()
		return words
	}

	/// Closes the microphone and answers what was said: once the words stand still, after 1.2 s at most.
	func stop(_ done: @escaping (String) -> Void) {
		guard listening else { return done("") }
		finished = done
		silence()
		let mine = turn
		// Waiting for the recognizer's own end can take a second more.
		let stopped = Date()
		changedAt = max(changedAt, stopped)
		func check() {
			guard turn == mine, finished != nil else { return }
			if Date().timeIntervalSince(changedAt) > 0.45 || Date().timeIntervalSince(stopped) > 1.2 { return finish() }
			DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { check() }
		}
		check()
	}

	/// Closes the microphone and forgets what was said.
	func cancel() {
		finished = nil
		if listening { silence() }
		reset()
	}

	private func recognize() {
		turn += 1
		begunAt = Date()
		let mine = turn
		let next = SFSpeechAudioBufferRecognitionRequest()
		next.shouldReportPartialResults = true
		next.requiresOnDeviceRecognition = true
		next.addsPunctuation = true
		next.taskHint = .dictation
		next.contextualStrings = words
		line.lock()
		request = next
		line.unlock()
		task = recognizer?.recognitionTask(with: next) { [weak self] result, error in
			DispatchQueue.main.async {
				guard let self, self.turn == mine else { return }
				if let result {
					let closes = result.speechRecognitionMetadata != nil || result.isFinal
					if self.transcript.take(result.bestTranscription.formattedString, closes: closes) {
						self.changedAt = Date()
						if self.listening { self.onPartial?(self.heard) }
					}
				}
				guard result?.isFinal == true || error != nil else { return }
				if !self.listening { return self.finish() }
				// It ended by itself while they may still speak: another one goes on, what was heard is kept.
				self.transcript.close()
				// One that ends at once (nothing to hear for long) is begun again a little later, not in a spin.
				let wait = Date().timeIntervalSince(self.begunAt) < 1 ? 1.0 : 0
				DispatchQueue.main.asyncAfter(deadline: .now() + wait) {
					if self.listening, self.turn == mine { self.recognize() }
				}
			}
		}
	}

	private func silence() {
		if engine.isRunning {
			engine.stop()
			engine.inputNode.removeTap(onBus: 0)
		}
		listening = false
		line.lock()
		request?.endAudio()
		request = nil
		line.unlock()
	}

	private func finish() {
		guard let finished else { return }
		self.finished = nil
		let words = heard
		reset()
		finished(words)
	}

	private func reset() {
		turn += 1
		task?.cancel()
		task = nil
		transcript = Transcript()
	}

	private static func level(of buffer: AVAudioPCMBuffer) -> Float {
		guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return 0 }
		var sum: Float = 0
		for index in 0..<Int(buffer.frameLength) { sum += samples[index] * samples[index] }
		let decibels = 20 * log10(max(sqrt(sum / Float(buffer.frameLength)), 0.000_01))
		return min(max((decibels + 50) / 40, 0), 1)
	}
}
