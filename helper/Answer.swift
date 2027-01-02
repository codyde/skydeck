// An answer on the screen: what the agent found out, under the Deck, until the person closes it or the next one comes.
// They can move it, copy it and open its links; it never takes the keyboard from the app they are in.
import AppKit
import SwiftUI

/// A piece of an answer as it is laid out. Just what a short answer uses: no pictures, and nothing that runs.
enum Piece: Equatable {
	case text(String), heading(String), item(mark: String, text: String, depth: Int), code(String)

	static func all(in answer: String) -> [Piece] {
		var pieces: [Piece] = []
		var open: [String]?
		var lines: [String] = []
		func flush() {
			if !lines.isEmpty { pieces.append(.text(lines.joined(separator: " "))) }
			lines = []
		}
		for line in answer.replacingOccurrences(of: "\r", with: "").components(separatedBy: "\n") {
			let bare = line.trimmingCharacters(in: .whitespaces)
			if bare.hasPrefix("```") {
				if let code = open {
					pieces.append(.code(code.joined(separator: "\n")))
					open = nil
				} else {
					flush()
					open = []
				}
				continue
			}
			if open != nil {
				open?.append(line)
				continue
			}
			let depth = min(line.prefix { $0 == " " || $0 == "\t" }.reduce(0) { $0 + ($1 == "\t" ? 2 : 1) } / 2, 3)
			if bare.isEmpty {
				flush()
			} else if let found = bare.range(of: #"^#{1,6}\s+"#, options: .regularExpression) {
				flush()
				pieces.append(.heading(String(bare[found.upperBound...])))
			} else if let found = bare.range(of: #"^[-*•]\s+"#, options: .regularExpression) {
				flush()
				pieces.append(.item(mark: "•", text: String(bare[found.upperBound...]), depth: depth))
			} else if let found = bare.range(of: #"^\d{1,3}[.)]\s+"#, options: .regularExpression) {
				flush()
				let mark = bare[found].trimmingCharacters(in: .whitespaces)
				pieces.append(.item(mark: mark, text: String(bare[found.upperBound...]), depth: depth))
			} else if bare.hasPrefix("|") {
				flush()
				// A table as lines: its cells side by side, and no rule.
				if bare.contains(where: { $0.isLetter || $0.isNumber }) {
					let cells = bare.split(separator: "|").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
					pieces.append(.item(mark: "", text: cells.joined(separator: "  ·  "), depth: 0))
				}
			} else if case .item(let mark, let text, let level)? = pieces.last, lines.isEmpty, line.hasPrefix("  ") {
				pieces[pieces.count - 1] = .item(mark: mark, text: text + " " + bare, depth: level)
			} else {
				lines.append(bare)
			}
		}
		if let code = open { pieces.append(.code(code.joined(separator: "\n"))) }
		flush()
		return pieces
	}
}

struct AnswerBody: View {
	static let width: CGFloat = 480
	let pieces: [Piece]
	@Environment(\.colorScheme) private var scheme
	private var frost: Frost { Frost.of(scheme) }

	var body: some View {
		VStack(alignment: .leading, spacing: 9) {
			ForEach(Array(pieces.enumerated()), id: \.offset) { _, piece in
				switch piece {
				case .text(let words): line(words)
				case .heading(let words): line("**\(words.replacingOccurrences(of: "**", with: ""))**").padding(.top, 3)
				case .item(let mark, let words, let depth):
					HStack(alignment: .firstTextBaseline, spacing: 8) {
						if !mark.isEmpty { Text(mark).font(Face.sans(14)).foregroundStyle(Color(frost.dim)).frame(minWidth: 12, alignment: .trailing) }
						line(words)
					}
					.padding(.leading, CGFloat(depth) * 16)
				case .code(let words):
					Text(words)
						.font(Face.mono(12))
						.foregroundStyle(Color(frost.fg))
						.fixedSize(horizontal: false, vertical: true)
						.padding(10)
						.frame(maxWidth: .infinity, alignment: .leading)
						.background(Color(frost.line).opacity(0.5), in: RoundedRectangle(cornerRadius: 6))
				}
			}
		}
		.padding(.horizontal, 16)
		.padding(.top, 4)
		.padding(.bottom, 16)
		.frame(width: AnswerBody.width, alignment: .leading)
	}

	private func line(_ words: String) -> some View {
		Text(AnswerBody.styled(words, accent: frost.accent))
			.font(Face.sans(14))
			.lineSpacing(3)
			.foregroundStyle(Color(frost.fg))
			.tint(Color(frost.accent))
			.fixedSize(horizontal: false, vertical: true)
	}

	/// Bold, code and links; only a web link stays one.
	static func styled(_ words: String, accent: NSColor) -> AttributedString {
		let how = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
		var made = (try? AttributedString(markdown: words, options: how)) ?? AttributedString(words)
		for run in made.runs {
			if run.inlinePresentationIntent?.contains(.code) == true {
				made[run.range].font = Face.mono(13)
			} else if run.inlinePresentationIntent?.contains(.stronglyEmphasized) == true {
				made[run.range].font = Face.strong(14)
			}
			guard let link = run.link else { continue }
			if ["https", "http"].contains(link.scheme?.lowercased() ?? "") { made[run.range].underlineStyle = .single } else { made[run.range].link = nil }
		}
		return made
	}
}

struct AnswerView: View {
	let question: String
	let pieces: [Piece]
	/// How tall the words may be before they scroll.
	let height: CGFloat
	let scrolls: Bool
	var copy: () -> Void = {}
	var close: () -> Void = {}
	@State private var copied = false
	@Environment(\.colorScheme) private var scheme
	private var frost: Frost { Frost.of(scheme) }

	var body: some View {
		VStack(alignment: .leading, spacing: 0) {
			HStack(spacing: 4) {
				Text(question).font(Face.mono(11)).tracking(-0.25).foregroundStyle(Color(frost.dim)).lineLimit(1).truncationMode(.tail)
				Spacer(minLength: 8)
				tool(copied ? "checkmark" : "doc.on.doc", "Copy") {
					copy()
					copied = true
					DispatchQueue.main.asyncAfter(deadline: .now() + 1.4) { copied = false }
				}
				tool("xmark", "Close", close)
			}
			.padding(.leading, 16)
			.padding(.trailing, 8)
			.frame(height: 36)
			if scrolls {
				ScrollView { AnswerBody(pieces: pieces) }.scrollIndicators(.never).frame(height: height)
			} else {
				AnswerBody(pieces: pieces)
			}
		}
		.frame(width: AnswerBody.width)
		.background(Color(frost.face), in: shape)
		.overlay(shape.strokeBorder(Color(frost.edge), lineWidth: 1))
		.fixedSize()
	}

	private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: 11, style: .continuous) }

	private func tool(_ symbol: String, _ name: String, _ act: @escaping () -> Void) -> some View {
		Button(action: act) {
			Image(systemName: symbol).font(.system(size: 11, weight: .semibold)).foregroundStyle(Color(frost.dim)).frame(width: 26, height: 26).contentShape(Rectangle())
		}
		.buttonStyle(.plain)
		.help(name)
		.accessibilityLabel(name)
	}
}

final class AnswerCard: NSObject, NSWindowDelegate {
	private static let most: CGFloat = 380
	private let window = overPanel(clickable: true)
	var onClosed: () -> Void = {}
	/// Where the person put it, from the middle of the screen's top; nil: under the Deck.
	private var moved: CGPoint?
	private var placing = false

	override init() {
		super.init()
		window.hasShadow = true
		window.isMovableByWindowBackground = true
		window.delegate = self
	}

	var shows: Bool { window.isVisible }

	static func view(_ answer: String, question: String, copy: @escaping () -> Void = {}, close: @escaping () -> Void = {}) -> AnswerView {
		let pieces = Piece.all(in: answer)
		let whole = NSHostingView(rootView: AnswerBody(pieces: pieces)).fittingSize.height
		return AnswerView(question: question, pieces: pieces, height: min(whole, most), scrolls: whole > most, copy: copy, close: close)
	}

	func show(_ answer: String, question: String) {
		let view = AnswerCard.view(
			answer, question: question,
			copy: {
				NSPasteboard.general.clearContents()
				NSPasteboard.general.setString(answer, forType: .string)
			},
			close: { [weak self] in
				self?.hide()
				self?.onClosed()
			})
		let host = NSHostingView(rootView: view)
		window.contentView = host
		let size = host.fittingSize
		let mouse = NSEvent.mouseLocation
		guard let screen = (window.isVisible ? window.screen : nil) ?? NSScreen.screens.first(where: { $0.frame.contains(mouse) }) ?? NSScreen.main else { return }
		let area = screen.visibleFrame
		let offset = moved ?? CGPoint(x: 0, y: 68)
		let x = min(max(area.midX + offset.x - size.width / 2, area.minX + 8), area.maxX - size.width - 8)
		let top = min(max(area.maxY - offset.y, area.minY + size.height + 8), area.maxY)
		placing = true
		window.setFrame(NSRect(x: x.rounded(), y: (top - size.height).rounded(), width: size.width, height: size.height), display: true)
		placing = false
		window.orderFrontRegardless()
		window.invalidateShadow()
	}

	func hide() { window.orderOut(nil) }

	func windowDidMove(_ notification: Notification) {
		guard !placing, let area = window.screen?.visibleFrame else { return }
		moved = CGPoint(x: window.frame.midX - area.midX, y: area.maxY - window.frame.maxY)
	}
}
