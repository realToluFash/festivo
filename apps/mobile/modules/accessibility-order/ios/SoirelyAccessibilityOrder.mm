#import "SoirelyAccessibilityOrder.h"

#import <react/featureflags/ReactNativeFeatureFlags.h>
#import <react/featureflags/ReactNativeFeatureFlagsOverridesOSSStable.h>

using namespace facebook::react;

namespace {

// Replaces the app's release level with Stable: moving off Stable means changing this base.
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
    auto read = ReactNativeFeatureFlags::dangerouslyForceOverride(
        std::make_unique<StableWithAccessibilityOrder>());
    if (read.has_value() && read->find("enableAccessibilityOrder") != std::string::npos) {
      NSLog(@"[AccessibilityOrder] enableAccessibilityOrder was read before it was turned on: %s",
            read->c_str());
    }
  });
}

@end
