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

	// Whose sound it is

	/// On the audio thread, under `line`.
	private var near = Near(level: UserDefaults.standard.object(forKey: "near-level") as? Float)
	private var doorway = Doorway()
	/// While they hold the shortcut it is them: nothing is held back, and their level is learnt.
	private var certain = true
	private var filtering = true
	/// How much of the sound of this opening counted.
	private var pieces = 0
	private var counted = 0
	/// Seconds of sound heard: the time the levels are measured by.
	private var clock: TimeInterval = 0

	/// Whether what is clearly quieter than the person is kept out.
	var filters: Bool {
		get { UserDefaults.standard.object(forKey: "filter-voices") as? Bool ?? true }
		set {
			UserDefaults.standard.set(newValue, forKey: "filter-voices")
			ready()
		}
	}
	/// Whether macOS's own voice processing is on too: Voice Isolation needs it. Only when they ask for it, as not every
	/// Mac runs it cleanly.
	var isolates: Bool {
		get { UserDefaults.standard.bool(forKey: "isolate-voice") }
		set {
			UserDefaults.standard.set(newValue, forKey: "isolate-voice")
			ready()
		}
	}
	/// Whether it knows how loud they are.
	var tuned: Bool {
		line.lock()
		defer { line.unlock() }
		return near.level != nil
	}

	/// Sets the microphone's processing up while it is closed: that takes half a second, too long once they speak.
	func ready() {
		guard !engine.isRunning, engine.inputNode.isVoiceProcessingEnabled != isolates else { return }
		let input = engine.inputNode
		do {
			try input.setVoiceProcessingEnabled(isolates)
			guard isolates else { return }
			// It would make every voice as loud as the next.
			input.isVoiceProcessingAGCEnabled = false
			// What they play goes on as loud as it is.
			input.voiceProcessingOtherAudioDuckingConfiguration = .init(enableAdvancedDucking: false, duckingLevel: .min)
		} catch {
			// This microphone can't: plain, then.
			try? input.setVoiceProcessingEnabled(false)
		}
	}

	/// From now on others may speak too (a live session), or it is them for certain again.
	func expectOthers(_ others: Bool) {
		line.lock()
		certain = !others
		near.forgetHeard()
		line.unlock()
	}

	/// What they just said was understood: how loud it was says how loud they are.
	func learnLevel() {
		line.lock()
		let level = near.learnt(certain: certain)
		line.unlock()
		if let level { UserDefaults.standard.set(level, forKey: "near-level") }
	}

	/// How loud they are taken to be, and the share of the sound that counted since the microphone opened.
	var measured: (near: Float?, kept: Double) {
		line.lock()
		defer { line.unlock() }
		return (near.level, pieces == 0 ? 1 : Double(counted) / Double(pieces))
	}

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
		var format = input.outputFormat(forBus: 0)
		if format.sampleRate == 0 || format.channelCount == 0, input.isVoiceProcessingEnabled {
			// Another microphone since, that can't be processed.
			try? input.setVoiceProcessingEnabled(false)
			format = input.outputFormat(forBus: 0)
		}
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
		line.lock()
		filtering = filters
		doorway = Doorway()
		certain = true
		near.forgetHeard()
		pieces = 0
		counted = 0
		line.unlock()
		listening = true
		recognize()
		return nil
	}

	/// A piece of sound, on any thread.
	func hear(_ heard: AVAudioPCMBuffer) {
		// Processed sound comes in many channels, all the same: the recognizer takes one.
		guard let buffer = Ears.single(heard) else { return }
		let decibels = Ears.decibels(of: buffer)
		line.lock()
		clock += Double(buffer.frameLength) / buffer.format.sampleRate
		let counts = certain || !filtering || near.counts(decibels, at: clock)
		if counts { near.learn(decibels) }
		pieces += 1
		if counts { counted += 1 }
		for piece in certain || !filtering ? [buffer] : doorway.pass(buffer, counts: counts) { request?.append(piece) }
		line.unlock()
		// The ring moves for them alone, so they see who is heard.
		let level = counts ? min(max((decibels + 50) / 40, 0), 1) : 0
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
		// What was chosen meanwhile, for the next time.
		DispatchQueue.main.async { [weak self] in self?.ready() }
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

	private static func single(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
		if buffer.format.channelCount == 1 { return buffer }
		guard let from = buffer.floatChannelData?[0],
			let format = AVAudioFormat(standardFormatWithSampleRate: buffer.format.sampleRate, channels: 1),
			let one = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: buffer.frameLength), let to = one.floatChannelData?[0]
		else { return nil }
		one.frameLength = buffer.frameLength
		to.update(from: from, count: Int(buffer.frameLength))
		return one
	}

	private static func decibels(of buffer: AVAudioPCMBuffer) -> Float {
		guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return -100 }
		var sum: Float = 0
		for index in 0..<Int(buffer.frameLength) { sum += samples[index] * samples[index] }
		return 20 * log10(max(sqrt(sum / Float(buffer.frameLength)), 0.000_01))
	}
}
