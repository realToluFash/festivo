#!/usr/bin/env bash
# A HAND RUN, not a check. sc-123666, Android only: a tap on the first suggestion as the list arrives picks nothing.
# The text and the tap go out in one adb shell, the tap a fixed 0.9 s after the last letter: it is aimed at the list's expected arrival, not tied to it.
# A green run counts only if you saw the list on screen when the tap landed.
# UNPROVEN: it has not been run red with PICKS_HELD_MS at 0, so a slow lookup (tap lands before the list) passes it too.
# Run it from the QA checkout: its two Maestro steps go through qa-env (QA_ENV overrides where it is), which rewrites appId and openLink for Android.
# Needs one emulator or device on adb and the QA stack up.
# TAP_X and TAP_Y override where the first suggestion sits (default: its centre, one row under Address).
set -euo pipefail
cd "$(dirname "$0")"
qa_env=${QA_ENV:-$(git rev-parse --show-toplevel)/.qa/bin/qa-env.mjs}

node "$qa_env" maestro --android sc123666-tap-as-arrives-android-focus

bounds=$({ adb shell uiautomator dump /sdcard/sc123666.xml >/dev/null && adb shell cat /sdcard/sc123666.xml; } 2>/dev/null | grep -o '<node[^>]*resource-id="eventForm.venue.address"[^>]*>' | grep -o 'bounds="[^"]*"' | head -1 || true)
if [ -z "$bounds" ] && [ -z "${TAP_X:-}${TAP_Y:-}" ]; then
  echo "Address bounds not found in the uiautomator dump: is New event open with Address on screen? Set TAP_X and TAP_Y to skip the dump." >&2
  exit 1
fi
read -r x1 y1 x2 y2 <<<"$(echo "$bounds" | tr -c '0-9\n' ' ')"
tap_x=${TAP_X:-$(((x1 + x2) / 2))}
tap_y=${TAP_Y:-$((y2 + (y2 - y1)))}

adb shell "input text Hoxton; sleep 0.9; input tap $tap_x $tap_y"

node "$qa_env" maestro --android sc123666-tap-as-arrives-android-read
