#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// sc-105887: React Native's `experimental_accessibilityOrder` is read on iOS only while the
/// native flag `enableAccessibilityOrder` is on, and the Stable release level leaves it off.
@interface SoirelyAccessibilityOrder : NSObject

/// Puts the Stable flags back with `enableAccessibilityOrder` on. Call it after the React Native
/// factory is made (which sets the flags) and before React Native starts.
+ (void)enable;

@end

NS_ASSUME_NONNULL_END
