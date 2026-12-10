#import <UIKit/UIKit.h>

#import <React/RCTViewComponentView.h>

#if !TARGET_OS_TV

// React Native makes a button or link focusable but reports its focus only on tvOS. A focus
// with no heading is the system's pick as a screen appears, not a key moving it (sc-41330).
@implementation RCTViewComponentView (KeyboardFocus)

- (void)didUpdateFocusInContext:(UIFocusUpdateContext *)context
       withAnimationCoordinator:(UIFocusAnimationCoordinator *)coordinator
{
  [super didUpdateFocusInContext:context withAnimationCoordinator:coordinator];
  if (self.class != RCTViewComponentView.class || !_eventEmitter ||
      context.focusHeading == UIFocusHeadingNone ||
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
