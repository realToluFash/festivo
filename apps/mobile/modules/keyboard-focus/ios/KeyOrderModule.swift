import ExpoModulesCore
import UIKit

public class KeyOrderModule: Module {
  public func definition() -> ModuleDefinition {
    Name("KeyOrder")

    AsyncFunction("setRound") { (tags: [Int]) in
      SoirelyKeyOrder.setRound(tags.compactMap { self.appContext?.findView(withTag: $0, ofType: UIView.self) })
    }.runOnQueue(.main)

    AsyncFunction("focus") { (tag: Int) -> Bool in
      guard let view = self.appContext?.findView(withTag: tag, ofType: UIView.self) else { return false }
      return SoirelyKeyOrder.focus(view)
    }.runOnQueue(.main)
  }
}
