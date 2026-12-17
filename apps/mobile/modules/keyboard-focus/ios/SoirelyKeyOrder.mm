#import "SoirelyKeyOrder.h"

#import <GameController/GameController.h>

static NSPointerArray *keyRound;
static BOOL keyMoving = NO;

static BOOL Reachable(UIView *view)
{
  if (view.window == nil || !view.canBecomeFocused) {
    return NO;
  }
  for (UIView *at = view; at != nil; at = at.superview) {
    if (at.hidden || at.alpha <= 0) {
      return NO;
    }
  }
  return YES;
}

static void Reveal(UIView *view)
{
  for (UIView *at = view.superview; at != nil; at = at.superview) {
    if ([at isKindOfClass:UIScrollView.class]) {
      [(UIScrollView *)at scrollRectToVisible:[view convertRect:view.bounds toView:at] animated:YES];
    }
  }
}

@implementation SoirelyKeyOrder

+ (BOOL)moving
{
  return keyMoving;
}

+ (void)setRound:(NSArray<UIView *> *)views
{
  NSPointerArray *round = [NSPointerArray weakObjectsPointerArray];
  for (UIView *view in views) {
    [round addPointer:(__bridge void *)view];
  }
  keyRound = round;
}

+ (nullable UIView *)stepFrom:(UIView *)view back:(BOOL)back
{
  NSArray<UIView *> *round = keyRound.allObjects;
  NSUInteger at = [round indexOfObjectIdenticalTo:view];
  if (at == NSNotFound) {
    return nil;
  }
  NSUInteger count = round.count;
  for (NSUInteger step = 1; step < count; step++) {
    UIView *to = round[(at + (back ? count - step : step)) % count];
    if (Reachable(to)) {
      return to;
    }
  }
  return nil;
}

// Only while a keyboard is in use, so a phone with none is never given a focus ring.
+ (BOOL)focus:(UIView *)view
{
  UIFocusSystem *system = [UIFocusSystem focusSystemForEnvironment:view];
  if (system == nil || !Reachable(view) ||
      (system.focusedItem == nil && GCKeyboard.coalescedKeyboard == nil)) {
    return NO;
  }
  keyMoving = YES;
  [system requestFocusUpdateToEnvironment:view];
  [system updateFocusIfNeeded];
  keyMoving = NO;
  BOOL focused = system.focusedItem == view;
  if (focused) {
    Reveal(view);
  }
  return focused;
}

@end
