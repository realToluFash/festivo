import UIKit

/// VoiceOver can drop its focus to the screen's first item when the app comes back to the front or the text size changes (sc-169092).
final class FocusKeeper {
  private static let checks: [TimeInterval] = [0.3, 0.8, 1.5]

  private weak var focused: NSObject?
  private weak var kept: NSObject?
  private var keptLabel: String?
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

  /// The kept item, or the one React Native mounted in its place with the same label.
  private func onScreen() -> NSObject? {
    guard let kept else { return labelled(keptLabel) }
    guard let view = kept as? UIView else { return kept }
    return view.window != nil ? view : labelled(keptLabel)
  }

  private func labelled(_ label: String?) -> NSObject? {
    guard let label, !label.isEmpty else { return nil }
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
      .filter(\.isKeyWindow)
    for window in windows {
      if let found = firstElement(in: window, labelled: label) { return found }
    }
    return nil
  }

  private func firstElement(in view: UIView, labelled label: String) -> UIView? {
    if view.isAccessibilityElement, view.accessibilityLabel == label { return view }
    for child in view.subviews where !child.isHidden {
      if let found = firstElement(in: child, labelled: label) { return found }
    }
    return nil
  }
}
