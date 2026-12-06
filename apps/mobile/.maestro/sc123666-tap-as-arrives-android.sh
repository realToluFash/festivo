#!/usr/bin/env bash
# sc-123666, Android only: a tap on the first suggestion within ~100 ms of the list arriving picks nothing.
# Maestro cannot tap that fast after its own inputText, so the text and the tap go out in one adb shell.
# Needs one emulator or device on adb, METRO_URL and the stack as for any Maestro flow here.
# TAP_X and TAP_Y override where the first suggestion sits (default: its centre, one row under Address).
set -euo pipefail
cd "$(dirname "$0")"

maestro test sc123666-tap-as-arrives-android-focus.yaml

bounds=$(adb shell uiautomator dump /dev/tty 2>/dev/null | grep -o '<node[^>]*resource-id="eventForm.venue.address"[^>]*>' | grep -o 'bounds="[^"]*"' | head -1)
read -r x1 y1 x2 y2 <<<"$(echo "$bounds" | tr -c '0-9\n' ' ')"
tap_x=${TAP_X:-$(((x1 + x2) / 2))}
tap_y=${TAP_Y:-$((y2 + (y2 - y1)))}

adb shell "input text Hoxton; sleep 0.9; input tap $tap_x $tap_y"

maestro test sc123666-tap-as-arrives-android-read.yaml
