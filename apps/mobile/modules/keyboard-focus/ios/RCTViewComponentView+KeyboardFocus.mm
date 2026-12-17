#import <UIKit/UIKit.h>

#import <React/RCTViewComponentView.h>

#import "SoirelyKeyOrder.h"

#if !TARGET_OS_TV

// React Native makes a button or link focusable but reports its focus only on tvOS. A focus
// with no heading is the system's pick as a screen appears, not a key moving it, unless the
// key round moved it there (sc-41330, sc-164484).
@implementation RCTViewComponentView (KeyboardFocus)

- (NSArray<id<UIFocusEnvironment>> *)preferredFocusEnvironments
{
  UIView *target = SoirelyKeyOrder.target;
  if (target != nil && target != self && [target isDescendantOfView:self]) {
    return @[ target ];
  }
  return [super preferredFocusEnvironments];
}

- (BOOL)shouldUpdateFocusInContext:(UIFocusUpdateContext *)context
{
  UIFocusHeading heading = context.focusHeading;
  if (context.previouslyFocusedView == self) {
    os_log_debug(SoirelyKeyOrder.log, "asked %{public}@ heading %lu to %{public}@ moving %d",
                 [SoirelyKeyOrder nameOf:self], (unsigned long)heading,
                 [SoirelyKeyOrder nameOf:context.nextFocusedView], SoirelyKeyOrder.moving);
  }
  if (!SoirelyKeyOrder.moving && context.previouslyFocusedView == self &&
      (heading & (UIFocusHeadingNext | UIFocusHeadingPrevious)) != 0) {
    UIView *to = [SoirelyKeyOrder stepFrom:self back:(heading & UIFocusHeadingPrevious) != 0];
    if (to != nil) {
      dispatch_async(dispatch_get_main_queue(), ^{
        [SoirelyKeyOrder focus:to];
      });
      return NO;
    }
  }
  return [super shouldUpdateFocusInContext:context];
}

- (void)didUpdateFocusInContext:(UIFocusUpdateContext *)context
       withAnimationCoordinator:(UIFocusAnimationCoordinator *)coordinator
{
  [super didUpdateFocusInContext:context withAnimationCoordinator:coordinator];
  if (self.class != RCTViewComponentView.class || !_eventEmitter ||
      (context.focusHeading == UIFocusHeadingNone && !SoirelyKeyOrder.moving) ||
      context.previouslyFocusedView == context.nextFocusedView) {
    return;
  }
  if (context.nextFocusedView == self) {
    _eventEmitter->onFocus();
  } else if (context.previouslyFocusedView == self) {
    _eventEmitter->onBlur();
  }
}

@end

#endif
