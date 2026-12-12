# sim-keys

Two drivers that send hardware key chords (`tab`, `shift+tab`, `space`, the arrows) to a
booted iOS simulator. Pinned to **Xcode 27.2 (27B52)**. What is known (sc-144449):

- The spike saw no Full Keyboard Access focus movement from either driver on a throwaway
  simulator, Xcode 27.2, no Simulator.app (#146928).
- One Shift+Tab through the same HID route, from a sender outside this repository, moved focus
  on Soirely QA6 iPhone, from Organisation name to Sign out (sc-41330, #146881). No screenshot
  was kept.
- The two are not reconciled, so neither driver is a QA route yet.

## XCUITest driver

XCUITest passes only `TEST_RUNNER_`-prefixed variables through to the runner.

```sh
TEST_RUNNER_SIM_KEYS_SCRIPT="tab,shift+tab,space,down" \
TEST_RUNNER_SIM_KEYS_OUT="$PWD/shots" \
xcodebuild test -project tools/sim-keys/SimKeys.xcodeproj -scheme SimKeysUITests \
  -destination "id=<udid>" -only-testing:SimKeysUITests/KeyScriptTests/testPlayScript
```

## HID driver

Uses SimulatorKit's private `IndigoHIDMessageForKeyboardArbitrary` and CoreSimulator's
private `SimDeviceLegacyHIDClient`. A private framework can change in any Xcode release
without notice: rebuild and recheck it on every Xcode update.

```sh
clang -fobjc-arc -framework Foundation -o "$SQ_RUN_DIR/sim-hid-keys" tools/sim-keys/hid/sim-hid-keys.m
"$SQ_RUN_DIR/sim-hid-keys" <udid> tab shift+tab space down
```
