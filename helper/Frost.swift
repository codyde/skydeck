// How Skydeck looks on the Mac: one palette, Frost, in light and dark as the Mac is set, and its typefaces. Those of the
// person's own, `Sans-*` and `Mono-*` in Skydeck's `fonts` folder, are used when there; else the Mac's.
import AppKit
import CoreText
import SwiftUI

private func rgb(_ hex: UInt32) -> NSColor {
	NSColor(
		srgbRed: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
}

struct Frost {
	let face, fg, dim, line, edge, accent, onAccent, error: NSColor

	static let light = Frost(
		face: rgb(0xFFFFFF), fg: rgb(0x191A1D), dim: rgb(0x575961), line: rgb(0xE0E0DF), edge: rgb(0xC3C5C9),
		accent: rgb(0x366484), onAccent: rgb(0xFFFFFF), error: rgb(0xAC1638))
	static let dark = Frost(
		face: rgb(0x141518), fg: rgb(0xF8F7F5), dim: rgb(0xACAFB8), line: rgb(0x303136), edge: rgb(0x42444B),
		accent: rgb(0x9BCCE4), onAccent: rgb(0x0B0C0E), error: rgb(0xFF8395))

	static func of(_ scheme: ColorScheme) -> Frost { scheme == .dark ? dark : light }
	/// As the Mac is set now, for what isn't drawn with SwiftUI.
	static var now: Frost {
		NSApp.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light
	}
}

enum Face {
	private static let found: [String: CTFontDescriptor] = {
		let folder = FileManager.default.homeDirectoryForCurrentUser
			.appendingPathComponent("Library/Application Support/Skydeck/fonts")
		var made: [String: CTFontDescriptor] = [:]
		for file in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] {
			let name = file.deletingPathExtension().lastPathComponent.lowercased()
			let one = (CTFontManagerCreateFontDescriptorsFromURL(file as CFURL) as? [CTFontDescriptor])?.first
			if let one { made[name] = one }
		}
		return made
	}()

	private static func own(_ name: String, _ size: CGFloat) -> CTFont? {
		found[name].map { CTFontCreateWithFontDescriptor($0, size, nil) }
	}

	static func sans(_ size: CGFloat) -> Font { own("sans-medium", size).map { Font($0) } ?? .system(size: size, weight: .medium) }
	/// Heavier than the rest of a line: its own weight where the person's typeface has one.
	static func strong(_ size: CGFloat) -> Font {
		(own("sans-bold", size) ?? own("sans-semibold", size)).map { Font($0) } ?? .system(size: size, weight: .bold)
	}
	static func mono(_ size: CGFloat, bold: Bool = false) -> Font {
		own(bold ? "mono-bold" : "mono-regular", size).map { Font($0) }
			?? .system(size: size, weight: bold ? .bold : .regular, design: .monospaced)
	}
	static func label(_ size: CGFloat) -> NSFont {
		own("mono-bold", size).map { $0 as NSFont } ?? .monospacedSystemFont(ofSize: size, weight: .bold)
	}
}
