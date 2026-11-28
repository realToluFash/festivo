#import "SoirelyAccessibilityOrder.h"

#import <react/featureflags/ReactNativeFeatureFlags.h>
#import <react/featureflags/ReactNativeFeatureFlagsOverridesOSSStable.h>

using namespace facebook::react;

namespace {

// The flags the app already runs on (Stable: app.config.ts sets no ReactNativeReleaseLevel),
// with only the accessibility order turned on. A release level other than Stable would be
// replaced by Stable here, so moving off Stable means changing this base too.
class StableWithAccessibilityOrder : public ReactNativeFeatureFlagsOverridesOSSStable {
 public:
  bool enableAccessibilityOrder() override
  {
    return true;
  }
};

} // namespace

@implementation SoirelyAccessibilityOrder

+ (void)enable
{
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    // The factory has already chosen the Stable flags, and RN allows one `override`, so this
    // replaces them. It runs on the main thread before any React Native host starts, so no
    // other thread holds the flags it replaces.
    auto read = ReactNativeFeatureFlags::dangerouslyForceOverride(
        std::make_unique<StableWithAccessibilityOrder>());
    if (read.has_value() && read->find("enableAccessibilityOrder") != std::string::npos) {
      NSLog(@"[AccessibilityOrder] enableAccessibilityOrder was read before it was turned on: %s",
            read->c_str());
    }
  });
}

@end
