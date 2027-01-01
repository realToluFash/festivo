import ExpoModulesCore
import UIKit
import UIKit.UIGestureRecognizerSubclass

public class DayChoiceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("DayChoice")

    View(DayChoiceView.self) {
      Events("onChooseDay")
    }
  }
}

/// UIDatePicker sends no change for a tap on the day it already highlights, and sends one for a turn of its month and year wheels (sc-221458).
class DayChoiceView: ExpoView {
  let onChooseDay = EventDispatcher()

  private weak var picker: UIDatePicker?
  private let touch = PassiveTap(target: nil, action: nil)

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    touch.cancelsTouchesInView = false
    touch.delaysTouchesEnded = false
    touch.startsOn = { [weak self] point in self?.highlightsDay(at: point) ?? false }
    touch.onTap = { [weak self] in self?.onChooseDay() }
    addGestureRecognizer(touch)
  }

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    guard let found = Self.first(UIDatePicker.self, in: subview, where: { _ in true }) else { return }
    picker = found
    found.addTarget(self, action: #selector(changed), for: .valueChanged)
  }

  @objc private func changed() {
    if !showsWheels { onChooseDay() }
  }

  private var showsWheels: Bool {
    guard let picker else { return false }
    return Self.first(UIPickerView.self, in: picker, where: Self.isShown) != nil
  }

  private func highlightsDay(at point: CGPoint) -> Bool {
    guard let picker, !showsWheels else { return false }
    var at = hitTest(point, with: nil)
    while let view = at, view !== picker, view !== self {
      if Self.isHighlighted(view) { return true }
      if let days = view as? UICollectionView,
        let index = days.indexPathForItem(at: convert(point, to: days)),
        let day = days.cellForItem(at: index)
      {
        return Self.first(UIView.self, in: day, where: Self.isHighlighted) != nil
      }
      at = view.superview
    }
    return false
  }

  private static func isHighlighted(_ view: UIView) -> Bool {
    (view as? UICollectionViewCell)?.isSelected == true || view.accessibilityTraits.contains(.selected)
  }

  private static func isShown(_ view: UIView) -> Bool {
    guard view.window != nil else { return false }
    var at: UIView? = view
    while let one = at {
      if one.isHidden || one.alpha < 0.01 { return false }
      at = one.superview
    }
    return true
  }

  private static func first<Kind: UIView>(
    _ kind: Kind.Type, in view: UIView, where fits: (Kind) -> Bool
  ) -> Kind? {
    if let found = view as? Kind, fits(found) { return found }
    for child in view.subviews {
      if let found = first(kind, in: child, where: fits) { return found }
    }
    return nil
  }
}

/// Reads a tap and never recognises it, so the calendar's own touches are left as they are.
private final class PassiveTap: UIGestureRecognizer {
  var startsOn: ((CGPoint) -> Bool)?
  var onTap: (() -> Void)?

  private var start: CGPoint?

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    guard start == nil, touches.count == 1, let point = touches.first?.location(in: view),
      startsOn?(point) == true
    else {
      state = .failed
      return
    }
    start = point
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
    guard let start, let point = touches.first?.location(in: view) else { return }
    if hypot(point.x - start.x, point.y - start.y) > 10 { state = .failed }
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
    if start != nil { onTap?() }
    state = .failed
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
    state = .failed
  }

  override func reset() {
    start = nil
  }

  override func canPrevent(_ preventedGestureRecognizer: UIGestureRecognizer) -> Bool { false }

  override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool { false }
}
