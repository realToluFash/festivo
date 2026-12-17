import ExpoModulesCore
import UIKit

public class KeyOrderModule: Module {
  public func definition() -> ModuleDefinition {
    Name("KeyOrder")

    AsyncFunction("setRound") { (tags: [Int]) in
      SoirelyKeyOrder.setRound(tags.map { NSNumber(value: $0) }) { [weak self] tag in
        self?.appContext?.findView(withTag: tag.intValue, ofType: UIView.self)
      }
    }.runOnQueue(.main)

    AsyncFunction("focus") { (tag: Int) -> Bool in
      guard let view = self.appContext?.findView(withTag: tag, ofType: UIView.self) else { return false }
      return SoirelyKeyOrder.focus(view)
    }.runOnQueue(.main)
  }
}
