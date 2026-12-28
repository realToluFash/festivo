#import <Foundation/Foundation.h>
#import <dlfcn.h>
#import <objc/message.h>

typedef void *(*IndigoKeyFn)(uint32_t usage, uint32_t direction);

static NSDictionary<NSString *, NSNumber *> *Usages(void) {
  return @{@"tab": @0x2B, @"space": @0x2C, @"return": @0x28, @"escape": @0x29, @"period": @0x37,
           @"right": @0x4F, @"left": @0x50, @"down": @0x51, @"up": @0x52};
}

static NSDictionary<NSString *, NSNumber *> *Modifiers(void) {
  return @{@"shift": @0xE1, @"ctrl": @0xE0, @"alt": @0xE2, @"cmd": @0xE3};
}

// Full Keyboard Access moves focus only for keys aimed at the keyboard target (0x64), and on
// Xcode 27.2 and 27.3 they type there too (sc-164484, #183482). An earlier simulator dropped them
// there and took them only at the main display (0x32): SIM_KEYS_MAIN_DISPLAY_TARGET=1 retargets
// them to it. Offsets are IndigoHIDMessageStruct's.
static const size_t SourceOffset = 0x30, TargetOffset = 0x38;
static const uint32_t KeyboardSource = 0x2710, KeyboardTarget = 0x64, MainDisplayTarget = 0x32;

static void *KeyMessage(IndigoKeyFn indigoKey, uint32_t usage, uint32_t direction) {
  uint8_t *message = indigoKey(usage, direction);
  uint32_t source, target;
  memcpy(&source, message + SourceOffset, sizeof source);
  memcpy(&target, message + TargetOffset, sizeof target);
  if (source != KeyboardSource || target != KeyboardTarget) {
    fprintf(stderr, "IndigoHIDMessageForKeyboardArbitrary built source 0x%x target 0x%x, not 0x%x 0x%x: this Xcode changed the message, so recheck the driver\n", source, target, KeyboardSource, KeyboardTarget);
    exit(1);
  }
  const char *mainDisplay = getenv("SIM_KEYS_MAIN_DISPLAY_TARGET");
  if (mainDisplay != NULL && strcmp(mainDisplay, "1") == 0) {
    memcpy(message + TargetOffset, &MainDisplayTarget, sizeof MainDisplayTarget);
  }
  return message;
}

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    if (argc < 3) {
      fprintf(stderr, "usage: sim-hid-keys <udid> <chord>...\n");
      return 2;
    }
    NSString *developer = [NSProcessInfo.processInfo.environment objectForKey:@"DEVELOPER_DIR"] ?: @"/Applications/Xcode.app/Contents/Developer";
    if (!dlopen("/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator", RTLD_NOW)) {
      fprintf(stderr, "CoreSimulator: %s\n", dlerror());
      return 1;
    }
    NSString *kit = [developer stringByAppendingPathComponent:@"../SharedFrameworks/SimulatorKit.framework/SimulatorKit"];
    void *simKit = dlopen(kit.fileSystemRepresentation, RTLD_NOW);
    if (!simKit) {
      fprintf(stderr, "SimulatorKit: %s\n", dlerror());
      return 1;
    }
    IndigoKeyFn indigoKey = (IndigoKeyFn)dlsym(simKit, "IndigoHIDMessageForKeyboardArbitrary");
    if (!indigoKey) {
      fprintf(stderr, "IndigoHIDMessageForKeyboardArbitrary: %s\n", dlerror());
      return 1;
    }

    NSError *error = nil;
    id context = ((id (*)(id, SEL, id, NSError **))objc_msgSend)(NSClassFromString(@"SimServiceContext"), NSSelectorFromString(@"sharedServiceContextForDeveloperDir:error:"), developer, &error);
    id set = ((id (*)(id, SEL, NSError **))objc_msgSend)(context, NSSelectorFromString(@"defaultDeviceSetWithError:"), &error);
    NSString *udid = @(argv[1]);
    id device = nil;
    for (id candidate in [set valueForKey:@"devices"]) {
      if ([[[candidate valueForKey:@"UDID"] UUIDString] isEqualToString:udid]) device = candidate;
    }
    if (!device) {
      fprintf(stderr, "no simulator %s\n", argv[1]);
      return 1;
    }
    id client = ((id (*)(id, SEL, id, NSError **))objc_msgSend)([NSClassFromString(@"SimulatorKit.SimDeviceLegacyHIDClient") alloc], NSSelectorFromString(@"initWithDevice:error:"), device, &error);
    if (!client) {
      fprintf(stderr, "HID client: %s\n", error.localizedDescription.UTF8String);
      return 1;
    }
    dispatch_queue_t queue = dispatch_queue_create("sim-hid-keys", DISPATCH_QUEUE_SERIAL);
    SEL sendSel = NSSelectorFromString(@"sendWithMessage:freeWhenDone:completionQueue:completion:");
    __block BOOL sendFailed = NO;
    void (^send)(uint32_t, uint32_t) = ^(uint32_t usage, uint32_t direction) {
      dispatch_semaphore_t done = dispatch_semaphore_create(0);
      ((void (*)(id, SEL, void *, BOOL, dispatch_queue_t, void (^)(NSError *)))objc_msgSend)(client, sendSel, KeyMessage(indigoKey, usage, direction), YES, queue, ^(NSError *sendError) {
        if (sendError) {
          sendFailed = YES;
          fprintf(stderr, "send: %s\n", sendError.localizedDescription.UTF8String);
        }
        dispatch_semaphore_signal(done);
      });
      if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC)) != 0) {
        fprintf(stderr, "send timed out: usage %u direction %u; a modifier may still be held, so the simulator's keyboard state is unknown: reboot it before the next script\n", usage, direction);
        exit(1);
      }
      usleep(30000);
    };

    for (int i = 2; i < argc; i++) {
      NSArray<NSString *> *parts = [@(argv[i]).lowercaseString componentsSeparatedByString:@"+"];
      NSString *name = parts.lastObject;
      unichar letter = name.length == 1 ? [name characterAtIndex:0] : 0;
      NSNumber *key = letter >= 'a' && letter <= 'z' ? @(0x04 + letter - 'a') : Usages()[name];
      if (!key) {
        fprintf(stderr, "unknown key in %s\n", argv[i]);
        return 2;
      }
      NSMutableArray<NSNumber *> *held = [NSMutableArray array];
      for (NSString *name in [parts subarrayWithRange:NSMakeRange(0, parts.count - 1)]) {
        NSNumber *modifier = Modifiers()[name];
        if (!modifier) {
          fprintf(stderr, "unknown modifier in %s\n", argv[i]);
          return 2;
        }
        [held addObject:modifier];
      }
      for (NSNumber *m in held) send(m.unsignedIntValue, 1);
      send(key.unsignedIntValue, 1);
      send(key.unsignedIntValue, 2);
      for (NSNumber *m in held.reverseObjectEnumerator) send(m.unsignedIntValue, 2);
    }
    if (sendFailed) return 1;
  }
  return 0;
}
