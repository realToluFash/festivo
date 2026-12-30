# sim-keys

A driver that sends hardware key chords (`tab`, `shift+tab`, `space`, the arrows) to a
booted iOS simulator, and a UI test that turns Full Keyboard Access on.
Pinned to **Xcode 27.2 (27B52)**. What is known (sc-144449):

- Every key lands. At fafa34f (2026-12-13), on a freshly booted iPhone 17 simulator (iOS 27.2,
  Simulator.app not open, Full Keyboard Access on through `testEnableFullKeyboardAccess`, a text
  field focused), `tab shift+tab space up down left right` landed in turn, from one `qa-env press`
  and from seven, a picture after each.
- Before that fix no key landed, not even the first (#158679). The simulator then dropped a key
  event aimed at the keyboard target (0x64) without an error; it landed when aimed at the main
  display (0x32). What looked like a first key landing was iOS attaching the hardware keyboard,
  which hides the on-screen keyboard and lets Full Keyboard Access draw its ring.
- Yet Full Keyboard Access moves focus only for keys at 0x64 (sc-164484, qa3's run in #180896).
  At main 116c39c (2026-12-16) qa3 found 0x64 both moves focus and types on Xcode 27.2 (#183482),
  as ops did on 27.3, so the driver keeps 0x64 by default. When no key lands at all, set
  `SIM_KEYS_MAIN_DISPLAY_TARGET=1` before `qa-env press`; only the value `1` counts.
- The one key qa3 lost at 0x64 was the first key after a `cmd+` chord sent in its own process.
- Once the Full Keyboard Access ring fades, about a second after the last key, the next key only
  redraws it on the same element and moves nothing (qa3 on Xcode 27.3, iOS 26.5, #185540). Send
  keys within a second of each other, or count one wake-up key after a pause.
- The first key after a boot lands only once iOS has attached the hardware keyboard, a few
  seconds later, so `press` looks again before it calls a key unchanged.
- A focused text field takes `tab` and `shift+tab` as text (a tab character each) and the arrows
  as caret moves. With no field focused, in Contacts, `down` moved Full Keyboard Access focus from
  row to row and `shift+tab` moved it off the list, while `tab` showed no change. Whether `tab`
  moves focus depends on the app, so read each picture.

Use `qa-env press` (CONTRIBUTING.md, "Hardware keys") rather than calling the driver by hand.

## HID driver

Uses SimulatorKit's private `IndigoHIDMessageForKeyboardArbitrary` and CoreSimulator's
private `SimDeviceLegacyHIDClient`. A private framework can change in any Xcode release
without notice: rebuild and recheck it on every Xcode update.

```sh
clang -fobjc-arc -framework Foundation -o "$SQ_RUN_DIR/sim-hid-keys" tools/sim-keys/hid/sim-hid-keys.m
"$SQ_RUN_DIR/sim-hid-keys" <udid> tab shift+tab space down
```
