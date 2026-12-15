import Foundation
import Network

/// Asks the printer itself, over IPP, whether it is up and taking jobs.
///
/// `UIPrinter.contactPrinter` answers from a cache and says yes to a printer that has gone,
/// and `print(to:)` reports a job completed after the system's "no longer available" alert is
/// cancelled, so neither can tell a tray that printed from one that did not (sc-4018).
enum PrinterProbe {
  enum Answer {
    case accepting
    case refusing
    case silent
  }

  enum Access {
    case allowed
    case refused
    case unknown
  }

  private static let stopped: UInt32 = 5
  private static let timeout: TimeInterval = 5
  private static let promptTimeout: TimeInterval = 60
  private static let downGrace: TimeInterval = 3

  /// Opens a connection to the printer so iOS asks for local network access now, and reports its answer.
  /// A printer that cannot be reached tells nothing either way, so that reads `.unknown` rather than refused,
  /// after a short grace rather than the minute left for a prompt nobody has answered yet.
  static func access(_ url: URL, _ done: @escaping (Access) -> Void) {
    guard let target = Target(url) else {
      done(.unknown)
      return
    }
    let connection = NWConnection(to: target.endpoint, using: target.parameters)
    let queue = DispatchQueue(label: "TicketPrint.PrinterProbe.access")
    var answered = false
    let finish: (Access) -> Void = { access in
      guard !answered else { return }
      answered = true
      connection.cancel()
      done(access)
    }
    connection.stateUpdateHandler = { state in
      switch state {
      case .ready:
        finish(.allowed)
      case let .waiting(error), let .failed(error):
        if denied(error) || connection.currentPath?.unsatisfiedReason == .localNetworkDenied {
          finish(.refused)
        } else if case .failed = state {
          finish(.unknown)
        } else {
          queue.asyncAfter(deadline: .now() + downGrace) {
            if case .waiting = connection.state { finish(.unknown) }
          }
        }
      default:
        break
      }
    }
    connection.start(queue: queue)
    queue.asyncAfter(deadline: .now() + promptTimeout) { finish(.unknown) }
  }

  private static func denied(_ error: NWError) -> Bool {
    if case let .dns(code) = error { return code == DNSServiceErrorType(kDNSServiceErr_PolicyDenied) }
    return false
  }

  static func ask(_ url: URL, _ done: @escaping (Answer) -> Void) {
    guard let target = Target(url) else {
      done(.silent)
      return
    }
    let connection = NWConnection(to: target.endpoint, using: target.parameters)
    let queue = DispatchQueue(label: "TicketPrint.PrinterProbe")
    var answered = false
    var received = Data()
    let finish: (Answer) -> Void = { answer in
      guard !answered else { return }
      answered = true
      connection.cancel()
      done(answer)
    }
    func read() {
      connection.receive(minimumIncompleteLength: 1, maximumLength: 65_536) { data, _, complete, error in
        if let data { received.append(data) }
        if let whole = response(received) {
          finish(accepting(whole) ? .accepting : .refusing)
        } else if complete || error != nil {
          finish(received.isEmpty ? .silent : .accepting)
        } else {
          read()
        }
      }
    }
    connection.stateUpdateHandler = { state in
      switch state {
      case .ready:
        let host = connection.currentPath?.remoteEndpoint.map(hostHeader) ?? "localhost"
        connection.send(content: request(target, host: host), completion: .contentProcessed { error in
          if error != nil { finish(.silent) } else { read() }
        })
      case .failed:
        finish(.silent)
      default:
        break
      }
    }
    connection.start(queue: queue)
    queue.asyncAfter(deadline: .now() + timeout) { finish(.silent) }
  }

  private struct Target {
    let endpoint: NWEndpoint
    let parameters: NWParameters
    let path: String
    let uri: String

    init?(_ url: URL) {
      guard let scheme = url.scheme?.lowercased(), let host = url.host, !host.isEmpty else { return nil }
      let secure = scheme == "ipps" || scheme == "https"
      path = url.path.isEmpty ? "/ipp/print" : url.path
      uri = url.absoluteString
      if let service = Target.service(host) {
        endpoint = .service(name: service.name, type: service.type, domain: service.domain, interface: nil)
      } else {
        let port = NWEndpoint.Port(rawValue: UInt16(url.port ?? 631)) ?? 631
        endpoint = .hostPort(host: NWEndpoint.Host(host), port: port)
      }
      if secure {
        let tls = NWProtocolTLS.Options()
        sec_protocol_options_set_verify_block(tls.securityProtocolOptions, { _, _, complete in complete(true) }, .global())
        parameters = NWParameters(tls: tls)
      } else {
        parameters = .tcp
      }
    }

    /// An AirPrint printer's url often names its Bonjour service, "Name._ipps._tcp.local.", not a host.
    private static func service(_ host: String) -> (name: String, type: String, domain: String)? {
      for type in ["_ipps._tcp", "_ipp._tcp"] {
        guard let range = host.range(of: "." + type + ".") else { continue }
        let name = String(host[..<range.lowerBound])
        let domain = String(host[range.upperBound...])
        return (name, type, domain.isEmpty ? "local." : domain)
      }
      return nil
    }
  }

  private static func hostHeader(_ endpoint: NWEndpoint) -> String {
    guard case let .hostPort(host, port) = endpoint else { return "localhost" }
    switch host {
    case let .ipv6(address): return "[\(address)]:\(port)"
    default: return "\(host):\(port)"
    }
  }

  private static func request(_ target: Target, host: String) -> Data {
    var ipp = Data([0x02, 0x00, 0x00, 0x0B, 0x00, 0x00, 0x00, 0x01, 0x01])
    func attribute(_ tag: UInt8, _ name: String, _ value: String) {
      ipp.append(tag)
      ipp.append(length(name.utf8.count))
      ipp.append(contentsOf: Array(name.utf8))
      ipp.append(length(value.utf8.count))
      ipp.append(contentsOf: Array(value.utf8))
    }
    attribute(0x47, "attributes-charset", "utf-8")
    attribute(0x48, "attributes-natural-language", "en")
    attribute(0x45, "printer-uri", target.uri)
    attribute(0x44, "requested-attributes", "printer-state")
    attribute(0x44, "", "printer-is-accepting-jobs")
    ipp.append(0x03)
    let head = [
      "POST \(target.path) HTTP/1.1",
      "Host: \(host)",
      "Content-Type: application/ipp",
      "Content-Length: \(ipp.count)",
      "Connection: close",
      "", "",
    ].joined(separator: "\r\n")
    return Data(head.utf8) + ipp
  }

  private static func length(_ count: Int) -> Data {
    Data([UInt8((count >> 8) & 0xFF), UInt8(count & 0xFF)])
  }

  /// The IPP body once the final HTTP response has fully arrived, nil while it is still coming.
  /// A printer may keep the connection open and send "100 Continue" first.
  private static func response(_ received: Data) -> Data? {
    let separator = Data("\r\n\r\n".utf8)
    var rest = received[...]
    while let split = rest.range(of: separator) {
      let headers = String(decoding: rest[..<split.lowerBound], as: UTF8.self).lowercased()
      let body = rest[split.upperBound...]
      if headers.hasPrefix("http/1.1 1") || headers.hasPrefix("http/1.0 1") {
        rest = body
        continue
      }
      if headers.contains("transfer-encoding: chunked") {
        return body.range(of: Data("0\r\n\r\n".utf8)) == nil ? nil : unchunked(Data(body))
      }
      let length = headers.split(separator: "\r\n")
        .first { $0.hasPrefix("content-length:") }
        .flatMap { Int($0.dropFirst("content-length:".count).trimmingCharacters(in: .whitespaces)) }
      guard let length else { return nil }
      return body.count >= length ? Data(body.prefix(length)) : nil
    }
    return nil
  }

  /// A printer that answers is up unless its answer says it is stopped or refusing jobs.
  private static func accepting(_ body: Data) -> Bool {
    let bytes = [UInt8](body)
    guard bytes.count >= 9 else { return true }
    var at = 8
    var name = ""
    while at < bytes.count {
      let tag = bytes[at]
      at += 1
      if tag == 0x03 { break }
      if tag < 0x10 { continue }
      guard at + 2 <= bytes.count else { break }
      let nameLength = Int(bytes[at]) << 8 | Int(bytes[at + 1])
      at += 2
      guard at + nameLength + 2 <= bytes.count else { break }
      if nameLength > 0 { name = String(decoding: bytes[at ..< at + nameLength], as: UTF8.self) }
      at += nameLength
      let valueLength = Int(bytes[at]) << 8 | Int(bytes[at + 1])
      at += 2
      guard at + valueLength <= bytes.count else { break }
      let value = Array(bytes[at ..< at + valueLength])
      at += valueLength
      if name == "printer-state", tag == 0x23, value.count == 4 {
        let state = value.reduce(UInt32(0)) { $0 << 8 | UInt32($1) }
        if state == stopped { return false }
      }
      if name == "printer-is-accepting-jobs", tag == 0x22, value.first == 0 { return false }
    }
    return true
  }

  private static func unchunked(_ body: Data) -> Data {
    var out = Data()
    var rest = body[...]
    let crlf = Data("\r\n".utf8)
    while let line = rest.range(of: crlf) {
      let size = String(decoding: rest[..<line.lowerBound], as: UTF8.self)
        .split(separator: ";").first.flatMap { Int($0.trimmingCharacters(in: .whitespaces), radix: 16) } ?? 0
      let start = line.upperBound
      guard size > 0, rest.distance(from: start, to: rest.endIndex) >= size else { break }
      let end = rest.index(start, offsetBy: size)
      out.append(rest[start ..< end])
      rest = rest[end...].dropFirst(2)
    }
    return out
  }
}
