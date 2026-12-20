import ExpoModulesCore
import QuartzCore
import UIKit

public class OfflineBandGuardModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OfflineBandGuard")
    View(OfflineBandGuardView.self) {
      Events("onTouchHeld")
      Prop("durationMillis") { (view, durationMillis: Double) in
        view.duration = durationMillis / 1000
      }
      Prop("countTaps") { (view, countTaps: Bool) in
        view.countTaps = countTaps
      }
    }
  }
}

class OfflineBandGuardView: ExpoView {
  var duration: TimeInterval = 0
  var countTaps = false
  let onTouchHeld = EventDispatcher()
  private var deadline: TimeInterval?

  override func didMoveToWindow() {
    super.didMoveToWindow()
    setNeedsLayout()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    if window != nil && deadline == nil && !bounds.isEmpty {
      deadline = CACurrentMediaTime() + duration
    }
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard (event?.timestamp ?? CACurrentMediaTime()) < (deadline ?? .infinity) else { return nil }
    return super.hitTest(point, with: event)
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    if countTaps {
      for _ in touches { onTouchHeld() }
    }
  }
}
