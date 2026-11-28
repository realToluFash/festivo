import ExpoModulesCore

/// Expo calls this from the AppDelegate's `super.application(_:didFinishLaunchingWithOptions:)`.
/// That is after the React Native factory has set the feature flags and, under the scene life
/// cycle, before SceneDelegate starts React Native: the one window where the flags can change.
public class AccessibilityOrderAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    SoirelyAccessibilityOrder.enable()
    return true
  }
}
