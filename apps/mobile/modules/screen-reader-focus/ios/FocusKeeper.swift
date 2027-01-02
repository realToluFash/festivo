import UIKit

/// VoiceOver can drop its focus to the screen's first item when the app comes back to the front or the text size changes (sc-169092).
final class FocusKeeper {
  private static let checks: [TimeInterval] = [0.3, 0.8, 1.5]

  private weak var focused: NSObject?
  private weak var kept: NSObject?
  private var keptLabel: String?
  private var keptPlace: Int?
  private var returnChecksUntil = Date.distantPast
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
        [weak self] _ in
        guard let self else { return }
        self.returnChecksUntil = Date().addingTimeInterval(Self.checks.last ?? 0)
        self.restoreSoon()
      },
      center.addObserver(forName: UIContentSizeCategory.didChangeNotification, object: nil, queue: .main) {
        [weak self] _ in
        guard let self, UIApplication.shared.applicationState == .active else { return }
        if Date() >= self.returnChecksUntil { self.keep() }
        self.restoreSoon()
      },
    ]
  }

  func stop() {
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers = []
  }

  private func keep() {
    kept = nil
    keptLabel = nil
    keptPlace = nil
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
    if let kept, kept.accessibilityLabel == keptLabel, reachable(kept) { return kept }
    guard let keptPlace else { return nil }
    let matches = labelled(keptLabel)
    return keptPlace < matches.count ? matches[keptPlace] : nil
  }

  /// In reading order: top to bottom, then left to right.
  private func labelled(_ label: String?) -> [NSObject] {
    guard let label, !label.isEmpty else { return [] }
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
      .filter(\.isKeyWindow)
    var found: [NSObject] = []
    windows.forEach { collect(in: $0, labelled: label, into: &found) }
    let frames = found.map(\.accessibilityFrame)
    return found.indices
      .sorted { a, b in
        frames[a].minY != frames[b].minY ? frames[a].minY < frames[b].minY : frames[a].minX < frames[b].minX
      }
      .map { found[$0] }
  }

  /// A text exposes itself through `accessibilityElements` that are not views, so those are collected too.
  private func collect(in view: UIView, labelled label: String, into found: inout [NSObject]) {
    if view.isHidden || view.accessibilityElementsHidden { return }
    if view.isAccessibilityElement, view.accessibilityLabel == label { found.append(view) }
    for case let element as NSObject in view.accessibilityElements ?? []
    where !(element is UIView) && element.isAccessibilityElement && element.accessibilityLabel == label {
      found.append(element)
    }
    for child in view.subviews {
      collect(in: child, labelled: label, into: &found)
    }
  }

  /// On screen, and not hidden from VoiceOver by anything above it.
  private func reachable(_ element: NSObject) -> Bool {
    var view = element as? UIView
    if view == nil, let container = (element as? UIAccessibilityElement)?.accessibilityContainer as? UIView {
      guard (container.accessibilityElements ?? []).contains(where: { ($0 as AnyObject) === element }) else {
        return false
      }
      view = container
    }
    guard view?.window != nil else { return false }
    while let current = view {
      if current.isHidden || current.accessibilityElementsHidden { return false }
      view = current.superview
    }
    return true
  }
}
