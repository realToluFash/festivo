#import <UIKit/UIKit.h>
#import <os/log.h>

NS_ASSUME_NONNULL_BEGIN

/// iPadOS moves Tab between focus groups by where they sit on screen. While a screen has set a
/// round here, Tab and Shift-Tab from a view in it go to the next or previous one instead (sc-164484).
@interface SoirelyKeyOrder : NSObject

@property (class, nonatomic, readonly) BOOL moving;
/// The view a key move is under way to, which every view holding it prefers until it lands.
@property (class, nonatomic, readonly, nullable) UIView *target;
@property (class, nonatomic, readonly) os_log_t log;

/// Tags rather than views: a round set before its views are mounted would otherwise lose them for good.
+ (void)setRound:(NSArray<NSNumber *> *)tags resolve:(UIView *_Nullable (^)(NSNumber *tag))resolve;
+ (nullable UIView *)stepFrom:(UIView *)view back:(BOOL)back;
+ (BOOL)focus:(UIView *)view;
/// A view's class, address and test id, never its content, so a log line is safe to keep public.
+ (NSString *)nameOf:(nullable id)item;

@end

NS_ASSUME_NONNULL_END
