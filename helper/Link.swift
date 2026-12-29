// The helper's line to the plugin: JSON messages, one a line, over a Unix socket only this user can open. The plugin
// starts the helper and listens; when the line ends for good (Pi quit), the helper quits too.
import Foundation

final class Link {
	private let path: String
	private var handle: FileHandle?
	private var buffer = Data()
	private var misses = 0
	var onMessage: (([String: Any]) -> Void)?
	var onOpen: (() -> Void)?
	var onClosed: (() -> Void)?
	var onGone: (() -> Void)?

	init(path: String) { self.path = path }

	/// Connects, and again each second after a loss; gives up after 30 misses.
	func open() {
		let fd = socket(AF_UNIX, SOCK_STREAM, 0)
		var address = sockaddr_un()
		address.sun_family = sa_family_t(AF_UNIX)
		let bytes = Array(path.utf8)
		guard fd >= 0, bytes.count < MemoryLayout.size(ofValue: address.sun_path) else { return again() }
		withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: bytes) }
		var on: Int32 = 1
		setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
		let size = socklen_t(MemoryLayout<sockaddr_un>.size)
		let ok = withUnsafePointer(to: &address) {
			$0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(fd, $0, size) }
		}
		guard ok == 0 else { close(fd); return again() }
		misses = 0
		buffer.removeAll()
		let opened = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
		handle = opened
		opened.readabilityHandler = { [weak self] source in
			let data = source.availableData
			DispatchQueue.main.async { self?.took(data, from: source) }
		}
		onOpen?()
	}

	func send(_ message: [String: Any]) {
		guard let handle, var data = try? JSONSerialization.data(withJSONObject: message) else { return }
		data.append(10)
		try? handle.write(contentsOf: data)
	}

	private func took(_ data: Data, from source: FileHandle) {
		guard source === handle else { return }
		if data.isEmpty {
			source.readabilityHandler = nil
			handle = nil
			onClosed?()
			return again()
		}
		buffer.append(data)
		while let end = buffer.firstIndex(of: 10) {
			let line = buffer.subdata(in: buffer.startIndex..<end)
			buffer.removeSubrange(buffer.startIndex...end)
			if let message = try? JSONSerialization.jsonObject(with: line) as? [String: Any] { onMessage?(message) }
		}
	}

	private func again() {
		misses += 1
		if misses > 30 { onGone?(); return }
		DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in self?.open() }
	}
}
