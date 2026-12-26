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
  private var laidOutAt: TimeInterval = 0
  private var displayLink: CADisplayLink?

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      displayLink?.invalidate()
      displayLink = nil
    }
    setNeedsLayout()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard window != nil && deadline == nil && !bounds.isEmpty else { return }

    laidOutAt = CACurrentMediaTime()
    deadline = laidOutAt + duration + (countTaps ? 0 : 0.100)
    guard !countTaps else { return }

    let link = CADisplayLink(target: self, selector: #selector(observeDisplayRefresh(_:)))
    displayLink = link
    link.add(to: .main, forMode: .common)
  }

  @objc private func observeDisplayRefresh(_ link: CADisplayLink) {
    guard let deadline, let nextDeadline = guardDeadlineAfterRefresh(
      current: deadline,
      laidOutAt: laidOutAt,
      refreshTimestamp: link.timestamp,
      now: CACurrentMediaTime(),
      duration: duration
    ) else { return }

    self.deadline = nextDeadline
    link.invalidate()
    displayLink = nil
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
