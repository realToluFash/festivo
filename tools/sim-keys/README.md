# sim-keys

Two drivers that send hardware key chords (`tab`, `shift+tab`, `space`, the arrows) to a
booted iOS simulator. Pinned to **Xcode 27.2 (27B52)**. On Xcode 27.2 with no Simulator.app,
neither moves Full Keyboard Access focus on a headless simulator (sc-144449, #146928), so
neither is a QA route yet.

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
