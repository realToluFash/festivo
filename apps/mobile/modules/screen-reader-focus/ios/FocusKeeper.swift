import UIKit

/// VoiceOver can drop its focus to the screen's first item when the app comes back to the front or the text size changes (sc-169092).
final class FocusKeeper {
  private static let checks: [TimeInterval] = [0.3, 0.8, 1.5]

  private weak var focused: NSObject?
  private weak var kept: NSObject?
  private var keptLabel: String?
  private var keptPlace: Int?
  private var observers: [NSObjectProtocol] = []

  func start() {
    let center = NotificationCenter.default
    observers = [
      center.addObserver(forName: UIAccessibility.elementFocusedNotification, object: nil, queue: .main) {
        [weak self] note in
        self?.focused = note.userInfo?[UIAccessibility.focusedElementUserInfoKey] as? NSObject
      },
      center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) {
        [weak self] _ in self?.keep()
      },
      center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) {
        [weak self] _ in self?.restoreSoon()
      },
      center.addObserver(forName: UIContentSizeCategory.didChangeNotification, object: nil, queue: .main) {
        [weak self] _ in
        guard let self, UIApplication.shared.applicationState == .active else { return }
        self.keep()
        self.restoreSoon()
      },
    ]
  }

  func stop() {
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers = []
  }

  private func keep() {
    guard UIAccessibility.isVoiceOverRunning else { return }
    kept = focused ?? UIAccessibility.focusedElement(using: .notificationVoiceOver) as? NSObject
    keptLabel = kept?.accessibilityLabel
    keptPlace = labelled(keptLabel).firstIndex { $0 === kept }
  }

  private func restoreSoon() {
    for delay in Self.checks {
      DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.restore() }
    }
  }

  private func restore() {
    guard UIAccessibility.isVoiceOverRunning,
      UIApplication.shared.applicationState == .active,
      let target = onScreen()
    else { return }

    let now = UIAccessibility.focusedElement(using: .notificationVoiceOver) as? NSObject
    if let now, now === target { return }
    if let now = now as? UIView, let target = target as? UIView, now.isDescendant(of: target) { return }

    UIAccessibility.post(notification: .layoutChanged, argument: target)
  }

  /// The kept item, or the one React Native mounted in its place: the same label, in the same place among the items that share it.
  private func onScreen() -> NSObject? {
    if let view = kept as? UIView, view.window != nil { return view }
    if let kept, !(kept is UIView) { return kept }
    guard let keptPlace else { return nil }
    let matches = labelled(keptLabel)
    return keptPlace < matches.count ? matches[keptPlace] : nil
  }

  /// In reading order: top to bottom, then leading to trailing.
  private func labelled(_ label: String?) -> [UIView] {
    guard let label, !label.isEmpty else { return [] }
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
      .filter(\.isKeyWindow)
    var found: [UIView] = []
    windows.forEach { collect(in: $0, labelled: label, into: &found) }
    let frames = found.map { $0.convert($0.bounds, to: nil) }
    return found.indices
      .sorted { a, b in
        frames[a].minY != frames[b].minY ? frames[a].minY < frames[b].minY : frames[a].minX < frames[b].minX
      }
      .map { found[$0] }
  }

  private func collect(in view: UIView, labelled label: String, into found: inout [UIView]) {
    if view.isAccessibilityElement, view.accessibilityLabel == label { found.append(view) }
    for child in view.subviews where !child.isHidden {
      collect(in: child, labelled: label, into: &found)
    }
  }
}
