#import "SoirelyKeyOrder.h"

#import <GameController/GameController.h>
#import <os/log.h>

static NSArray<NSNumber *> *keyRound;
static UIView *_Nullable (^keyResolve)(NSNumber *);
static BOOL keyMoving = NO;
static __weak UIView *keyTarget;

static os_log_t KeyLog(void)
{
  static os_log_t log;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    log = os_log_create("com.soirely.keyorder", "focus");
  });
  return log;
}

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

+ (nullable UIView *)target
{
  return keyTarget;
}

+ (os_log_t)log
{
  return KeyLog();
}

+ (NSString *)nameOf:(nullable id)item
{
  if (item == nil) {
    return @"nil";
  }
  NSString *testID = [item isKindOfClass:UIView.class] ? ((UIView *)item).accessibilityIdentifier : nil;
  return [NSString stringWithFormat:@"%@ %p %@", NSStringFromClass([item class]), item, testID ?: @"-"];
}

+ (void)setRound:(NSArray<NSNumber *> *)tags resolve:(UIView *_Nullable (^)(NSNumber *tag))resolve
{
  keyRound = [tags copy];
  keyResolve = [resolve copy];
}

+ (nullable UIView *)stepFrom:(UIView *)view back:(BOOL)back
{
  NSMutableArray<UIView *> *round = [NSMutableArray arrayWithCapacity:keyRound.count];
  for (NSNumber *tag in keyRound) {
    UIView *found = keyResolve == nil ? nil : keyResolve(tag);
    if (found != nil) {
      [round addObject:found];
    }
  }
  NSUInteger at = [round indexOfObjectIdenticalTo:view];
  if (at == NSNotFound) {
    os_log_debug(KeyLog(), "step from %{public}@: not among %lu of %lu stops", [self nameOf:view],
                 (unsigned long)round.count, (unsigned long)keyRound.count);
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

// On the iPad a request straight to the next view left focus where it was (sc-164484, QA #187600),
// so the request comes from the nearest view holding both, which then prefers the target.
static UIView *Holder(id<UIFocusItem> focused, UIView *view)
{
  if (![(id)focused isKindOfClass:UIView.class]) {
    return view;
  }
  for (UIView *at = ((UIView *)focused).superview; at != nil; at = at.superview) {
    if ([view isDescendantOfView:at]) {
      return at;
    }
  }
  return view;
}

// Only while a keyboard is in use, so a phone with none is never given a focus ring.
+ (BOOL)focus:(UIView *)view
{
  UIFocusSystem *system = [UIFocusSystem focusSystemForEnvironment:view];
  if (system == nil || !Reachable(view) ||
      (system.focusedItem == nil && GCKeyboard.coalescedKeyboard == nil)) {
    os_log_debug(KeyLog(), "focus %{public}@ refused before asking", [self nameOf:view]);
    return NO;
  }
  UIView *holder = Holder(system.focusedItem, view);
  keyMoving = YES;
  keyTarget = view;
  [system requestFocusUpdateToEnvironment:holder];
  [system updateFocusIfNeeded];
  keyTarget = nil;
  keyMoving = NO;
  BOOL focused = system.focusedItem == view;
  os_log_debug(KeyLog(), "focus %{public}@ via %{public}@: %{public}s, now %{public}@", [self nameOf:view],
               [self nameOf:holder], focused ? "landed" : "turned down", [self nameOf:system.focusedItem]);
  if (focused) {
    Reveal(view);
  }
  return focused;
}

@end
