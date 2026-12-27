import ExpoModulesCore

// Must run after the factory sets the flags and before SceneDelegate starts React Native.
public class AccessibilityOrderAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    SoirelyAccessibilityOrder.enable()
    return true
  }
}
