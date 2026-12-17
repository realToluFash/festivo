#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

/// iPadOS moves Tab between focus groups by where they sit on screen. While a screen has set a
/// round here, Tab and Shift-Tab from a view in it go to the next or previous one instead (sc-164484).
@interface SoirelyKeyOrder : NSObject

@property (class, nonatomic, readonly) BOOL moving;

+ (void)setRound:(NSArray<UIView *> *)views;
+ (nullable UIView *)stepFrom:(UIView *)view back:(BOOL)back;
+ (BOOL)focus:(UIView *)view;

@end

NS_ASSUME_NONNULL_END
