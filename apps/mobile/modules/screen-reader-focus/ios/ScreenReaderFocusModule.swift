import ExpoModulesCore
import UIKit

/// React Native moves VoiceOver's focus but never reads where it is.
public class ScreenReaderFocusModule: Module {
  private let keeper = FocusKeeper()

  public func definition() -> ModuleDefinition {
    Name("ScreenReaderFocus")

    OnCreate { DispatchQueue.main.async { self.keeper.start() } }
    OnDestroy { DispatchQueue.main.async { self.keeper.stop() } }

    AsyncFunction("holds") { (viewTag: Int) -> Bool in
      guard UIAccessibility.isVoiceOverRunning,
        let view = self.appContext?.findView(withTag: viewTag, ofType: UIView.self),
        let focused = UIAccessibility.focusedElement(using: .notificationVoiceOver) as? UIView
      else { return false }
      return focused.isDescendant(of: view)
    }.runOnQueue(.main)
  }
}
