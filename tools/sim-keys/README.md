# sim-keys

A driver that sends hardware key chords (`tab`, `shift+tab`, `space`, the arrows) to a
booted iOS simulator, and a UI test that turns Full Keyboard Access on.
Pinned to **Xcode 27.2 (27B52)**. What is known (sc-144449):

- The spike saw no Full Keyboard Access focus movement from the key sender on a throwaway
  simulator, Xcode 27.2, no Simulator.app (#146928).
- One Shift+Tab through the same HID route, from a sender outside this repository, moved focus
  on Soirely QA6 iPhone, from Organisation name to Sign out (sc-41330, #146881).
- This branch's `sim-hid-keys` at c89d877 did the same on Soirely QA6 iPhone (iOS 27.2, release
  build, Simulator.app not open, Full Keyboard Access on through `testEnableFullKeyboardAccess`):
  `shift+tab` exited 0 and the focus ring moved from Organisation name to Sign out (#157514). The
  spike's simulator had nothing focused, which is the likely difference.
- A following `tab` exited 0 and the caret left Organisation name, but where focus went is not
  readable from the picture.
- qa6's seven-key run at 7ff4553 (#158679): `tab` moved focus; `shift+tab`, `space` and the four
  arrows exited 0 and moved nothing, in four runs, from one process or several. After the first
  chord following a boot, the HID route goes silent. **Not fixed**: a fresh seven-key run on a
  Mac is still owed. `qa-env press` now exits 3 when a picture is byte-identical to the one
  before; it still cannot tell whether a chord landed when the screen was meant not to change.

Use `qa-env press` (CONTRIBUTING.md, "Hardware keys") rather than calling the driver by hand.

## HID driver

Uses SimulatorKit's private `IndigoHIDMessageForKeyboardArbitrary` and CoreSimulator's
private `SimDeviceLegacyHIDClient`. A private framework can change in any Xcode release
without notice: rebuild and recheck it on every Xcode update.

```sh
clang -fobjc-arc -framework Foundation -o "$SQ_RUN_DIR/sim-hid-keys" tools/sim-keys/hid/sim-hid-keys.m
"$SQ_RUN_DIR/sim-hid-keys" <udid> tab shift+tab space down
```
