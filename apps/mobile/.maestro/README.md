# Maestro flows

Simulator and emulator tests for QA, driven by [Maestro](https://maestro.dev). One flow
per outcome, named for the story it belongs to.

These are for a QA pass, not for CI: they need a booted simulator and a running bundler,
and they are slow. The checks that belong in CI are pure functions and the suites beside
them — see `.claude/skills/writing-tests`.

## Running one

```sh
just up                                   # the API, which the app talks to
npm run ios --workspace @soirely/mobile   # the bundler, in Expo Go on the simulator
just qa-mobile sign-in                    # a flow, by file name
```

Maestro must be 2.11.0 or later: 2.8.0's iOS driver never starts under Xcode 26.6 and
iOS 26.5. `node scripts/qa-env.mjs setup` stops on a missing or older one and prints the
install line; the minimum lives in `MAESTRO_MINIMUM` there.

Maestro needs a Java runtime. `java -version` failing means
`brew install --cask temurin@21` first.

## A TalkBack pass

Two adb commands defeat a TalkBack pass: `uiautomator dump` (and so `maestro hierarchy`)
turns TalkBack off or resets its focus, and `input tap` skips touch exploration, so focus
never moves. Drive and read it with the harness instead, which keeps TalkBack on:

```sh
node .qa/bin/qa-env.mjs talkback touch <x> <y>   # explore by touch: focus moves to what is there
node .qa/bin/qa-env.mjs talkback double-tap      # activate what has focus
node .qa/bin/qa-env.mjs talkback next            # swipe right; `prev` swipes left
node .qa/bin/qa-env.mjs talkback said            # what TalkBack spoke since the last command
```

`talkback touch` takes the point as the screen shows it, and turns it itself on a phone or tablet
on its side, such as Soirely_QA_Phone after `wm user-rotation lock 1` or Soirely_QA2_Tablet.

`said` reads TalkBack's speech from logcat, on a phone and on a tablet alike, in TalkBack 17's
quoted `Speaking fragment text="…",` as well as the older unquoted form. It prints nothing until TalkBack logs its speech, which it does not at its default level.
Once per emulator, with TalkBack off, set Advanced settings > Developer settings > Log output
level to VERBOSE and confirm the prompt; `checks/qa7-sc147622-talkback-log-level` does it.

Expo Go has none of the app's own native modules (`apps/mobile/modules`), so there the app cannot
tell where TalkBack's focus is and never moves it off a control that goes, such as the send
countdown's Cancel at 0. Check where focus goes on a release build
(`node .qa/bin/qa-env.mjs release`, with `--android` on the Mac).

Maestro waits for animations to settle around a tap, so a tap during a running animation (the
send countdown's ring) always lands after it ends. Bring the flow up to the tap that starts the
animation, with `waitToSettleTimeoutMs: 0` on that tap and no step after it, and tap with
`talkback` or `adb` instead; `checks/qa7-sc147622-release-countdown-up` is the example.

## A scan on the Android emulator

The emulator has no camera to hold a code up to, but its virtual scene has a poster on the
wall. Put the guest's code on it and point the camera there (`sc60684-scan-seat.yaml`, a standalone
flow run with `qa-env.mjs maestro`, runs after this):

1. In the AVD's `config.ini`, set `hw.camera.back = virtualscene` and restart the emulator.
   Set it back to `emulated` afterwards.
2. Render the guest's `guests.check_in_code` as a PNG QR (BaconQrCode in the api container
   gives an SVG; any renderer will do).
3. `adb -s <serial> emu virtualscene-image wall <absolute path>.png`. A relative path, or
   none, turns the camera black until the scanner is reopened. A blank white PNG clears it
   between scans.
4. Point the camera at the poster over gRPC (`adb emu grpc 8574`, token `grpc.token` in
   `$XDG_RUNTIME_DIR/avd/running/pid_<pid>.ini`): `setPhysicalModel` POSITION
   `-1.557 0.32 4.016` and ROTATION `0 -150 0`. The jump reads as a shake and opens Expo
   Go's menu once; close it.
5. TalkBack's read-out of the result shows as a `TYPE_ANNOUNCEMENT` in
   `adb shell uiautomator events`.

## Shared flows

The steps every QA pass repeats. Each finds its controls by `testID`, so it runs in any
language, and starts with `return-home.yaml`, which closes an open sheet and taps Home, so
it runs alone on a signed-in phone (`qa-env.mjs maestro <name>`) or as a step after any other
(`- runFlow: <name>.yaml`) without relaunching Expo Go or signing in. Each ends with one
screenshot. `shared-flows-chained-*` run them one after another, as a batch would.

| Flow                       | Leaves the app on                  | Screenshot                   |
| -------------------------- | ---------------------------------- | ---------------------------- |
| `sign-out`                 | welcome                            | `mobile-signed-out`          |
| `open-settings`            | Settings                           | `mobile-settings`            |
| `open-switcher`            | Your organisations                 | `mobile-switcher`            |
| `open-create-organisation` | the Create an organisation sheet   | `mobile-create-organisation` |
| `return-home`              | Home                               | none                         |
| `switch-organisation`      | Home, in the organisation `ORG`    | none                         |
| `time-zone-typed`          | Find your time zone, `QUERY` typed | none                         |
| `open-password-row`        | what `OPENS` names, from Security  | none                         |

`release-sign-in` is the one for a release build (`com.soirely.app`), where there is no
Expo Go and no `return-home`: it launches the app, signs in as `EMAIL` with `PASSWORD` only if
it opens signed out (on Welcome or on Sign in), and leaves the app on Home. Every `*-release-*` flow that needs a signed-in
phone starts with it. On Android it gives Enter time to reach Home before tapping Sign in, and
never hides the keyboard there: Android's Back, with the keyboard already down, leaves Sign in.

`release-sign-in-push-unset` starts with `release-sign-in`, then relaunches with notifications unset
(a plain launchApp grants every permission on Android) and waits for Home, so the bell's first opening
is the app's own. The `sc110164-release-*` flows and `release-sign-in-allow-push` start with it.

`sc110164-ios-settings-expo-go-notifications` opens iOS Settings › Apps › Expo Go › Notifications and
screenshots it, to read whether the simulator allows them. It is a step of sc-110164's iOS pass, not a check.

`release-sign-in-allow-push` starts with `release-sign-in`, opens the bell by link, taps Turn on
and then the system's Allow, and leaves the app on the bell with push allowed (sc-4333). After
signing in, it relaunches the app with notifications unset, because Maestro's launchApp grants
every permission on Android, and opens the link only once Home shows, since a link sent while
the app is still starting is lost. It needs `EMAIL`, `PASSWORD` and a fresh install where the card
was never answered: after Turn on or Not now `pushAskDue` stops offering it, so on an answered
install the wait on Turn on fails, and so does the wait on Allow when the permission was already
answered.

`switch-organisation`'s `ORG` is the organisation's id, not its name: the switcher's rows are
`switcher.<id>`.

`time-zone-typed` opens Account by link rather than through `return-home`, and stops with
`QUERY` typed, so each check that calls it makes its own pick and takes its own screenshot.

`duplicate-create-draft` starts on Duplicate {event}'s form and leaves the app on the copy's
page: it picks a start (Android's dialogs close with `OK`, iOS's sheets with Done), swipes
Create draft out from under an iPhone's tab bar, and taps it. A check that makes a copy calls
it rather than repeating the platform split.

`duplicate-open` starts on the original's page and ends on Duplicate {event}'s form. On an
iPhone, `scrollUntilVisible` can stop with Duplicar under the opaque header, where Maestro
still counts it visible and its tap lands on the header, so it nudges the row down before
tapping and scrolls to `eventDuplicate.date` (iOS has no `eventDuplicate.start`), which on a
phone sits below the fold.

A check whose taps are conditional (`runFlow` with `when`) ends on an assertion of where it
landed, so a tap that went elsewhere, or no tap at all, fails rather than passing on a screenshot.

`sign-in-screen-language` picks the one passed as `LANGUAGE`, by its chip, before
`sign-in-any-language`. `sign-in-screen-english` runs it with `LANGUAGE: English`, for a phone
a run in another language left signed out: `sign-in`'s first wait is on the English 'Email'.
`text-size-signed-out` starts with it too, so a change to the chip row lands in one flow.
It picks the language on welcome, then taps Sign in with email (sc-29076).

`welcome-signed-out` relaunches the app on welcome, signing out first whoever an earlier flow
left on Home, No organisation, Complete your profile or two-factor overdue. A flow that waits on `welcome.brand`
starts with it, since `/--/welcome` draws welcome over a session and `/--/` does not (sc-30157).

Two flows tap one control by `testID`, passed as `ID`: `scroll-tap` scrolls to it from above
or below, for a step inside another flow; `ownership-tap` takes a screenshot of what follows
and turns off the retry, for a button whose request is held.

Signing in, each on its own outcome:

| Flow                          | Needs                                                              | Leaves the app on                                        |
| ----------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------- |
| `register-check-email`        | `NAME`, `EMAIL` (a fresh address), `PASSWORD`, optional `LANGUAGE` | Check your email, after a sign-up on Register            |
| `sign-up-held-any-language`   | `LANGUAGE`, `NAME`, `EMAIL` (fresh), `PASSWORD`                    | Check your email, through `register-check-email`         |
| `sign-up-timed-out-at-launch` | `SHOT`, after a held sign-up whose hold has run out                | Create your account, relaunched, with the timed-out line |
| `register-back`               | nothing                                                            | welcome pushed, sign-in linked                           |
| `verify-email`                | the same                                                           | A few details, verified with the newest code             |
| `verify-email-refused`        | the same                                                           | Check your email, a new code counting down               |
| `sign-in-locked`              | `EMAIL`, a fresh address                                           | sign-in, past the limit                                  |
| `signed-out-elsewhere`        | a session ended from another client                                | sign-in, with "You were signed out"                      |

Every new account starts from a sign-up (sc-512), so the verify-email flows register `EMAIL`
themselves through `register-check-email`, which switches the app to English first, or to
`LANGUAGE` when one is passed. The address
must be fresh: one an account already holds is sent no code, and `verify-email` fails.
`sign-in-locked` and `signed-out-elsewhere` match English text, so the phone must be in English
first (`sign-in-screen-english`).

`verify-email` reads the code from Mailpit with `scripts/latest-code.js`, and a phone check
reads the newest SMS or WhatsApp code from Smocker with `scripts/latest-sms-code.js`.

A flow a tester writes is posted to `[ops]` on the story they were testing, and ops commits
it here.

## Checks, run as a batch

`checks/` holds checks: each opens one screen, asserts what it shows and takes its
screenshots. `qa-env.mjs batch` runs a list of them in one Maestro run on one signed-in
session (`batch/session.yaml`), reloading the bundle before each (`batch/reset.yaml`), so a
check never relaunches Expo Go and never signs in. A check that signed out leaves the next one signed back in:
reset signs `${EMAIL}` in again from Welcome or Sign in, so a check that wants a signed-out start
signs out itself rather than counting on running after one that did. `--cold` runs each alone from a relaunch.

A check is written like a flow, and also:

- **No `launchApp` and no sign-in.** It opens its screen with `openLink`, or by taps from a
  screen it opened that way. The batch has already signed the account in.
- **Text in the batch's language, as `{{t:key}}`**: `visible: '{{t:settings.title}}'`, the key
  from `apps/mobile/src/i18n/locales/en.json`, in single quotes. The harness writes each
  language's string in. `{{t:any:key}}` matches any of the four, and `{{t:key|email}}` puts the
  account's address where the string has `{{email}}`.
  A server message has no `{{t:}}` key, and a key with a formatted placeholder such as
  `{{count, number}}` is not filled in, so match those in all four languages, values written
  in: `'(?:That code did not work|Ese código no ha funcionado|…)\.'`, from
  `services/api/translations/errors.*.json`, `messages.*.json` there or the app's locale files.
  Match the whole message, never its start and `.*`, which can also match one of the app's strings.
  `qa-env.mjs batch` refuses a check, or a subflow it calls, whose text matches one of the app's
  English strings and not that string's es, fr or pt, naming the key to use. Checks older than the
  rule are listed in `english-baseline.txt`, and a new one is never added there.
- **Subflows may sit in `checks/<story>/`, and are not localised.** Only the check itself
  has its `{{t:}}` filled in, so a subflow there matches by id, and any `{{t:}}` text goes in
  the check that calls it.
  A flow run alone with `qa-env.mjs maestro` has no batch language: every file in it, subflows
  in `checks/<story>/` included, matches `{{t:key}}` in any language and fills `|email` from
  `EMAIL=` (any address without it). So a subflow's `{{t:}}` passing alone still fails in a batch.
- **A wait or an assertion before every screenshot**, on what that screen shows (an id or
  `{{t:}}` text), never a screenshot alone: a renamed, missing or blank screen would still pass.
  The rule on conditional taps above is one case of this. `qa-env.mjs batch` refuses a check whose
  `takeScreenshot` has anything but an `extendedWaitUntil` or `assert*` before it (a
  `waitForAnimationToEnd` or another screenshot between them is skipped over);
  checks older than the rule are listed in `screenshot-baseline.txt`, and a new one is never added there.
- **`takeScreenshot: <name>`, on one line.** The harness prefixes the check and language, so
  `settings` in a Spanish batch lands in `.qa/<batch>/settings.es-settings.png`.

Every outside state a check needs (the API, the hub, the heartbeat, another member's action) is set
through `batch/helper.js` and named in the check's header. A check whose state has no harness path
waits for that path rather than landing: stopping the API alone, or a proxy answer no one backs
with real server state, makes a check that cannot pass in a batch.

A check that needs one request held, not the whole API, runs with `QA_API_URL` pointed at
`node scripts/qa-slow-proxy.mjs --target <api url> --path <regex> [--method POST] [--delay ms]`,
which holds requests of that method (GET unless told) whose path matches, and names the command in its header.
With `--status <code>` or `--body <file>` it answers those requests itself, a failure or an
edited copy of the API's answer, instead of forwarding them.
A check that changes the answer part way through sets it on the running proxy with
`GET ${QA_API_URL}/__qa/mode/<off|status:<code>|delay:<ms>|answer:<ms>|reset>` (`sc87600/mode.js` does), and
puts it back with `off` in its `onFlowComplete`; the mode lives in the proxy's memory. `answer:<ms>` forwards the request at once and holds only
the response, for a request the API must receive before the screen moves on (a Cancel sent while a
send is counting down).
A check that switches the whole API between pass, delay, drop and an error status runs
against the stack's own proxy: `qa-env.mjs proxy start` (port 13491 up by the stack's offset; `stop`, `status`),
then `qa-env serve` again, which points the app at the proxy while it runs, and the flow calls `${PROXY_URL}/__qa/mode/<off|delay:<ms>|drop|status:<code>>`
(`sc134695-*.yaml` do).
A check that needs each of several requests answered its own way queues them with
`GET ${QA_API_URL}/__qa/holds/<spec,…>`, one spec per matching request in turn: `<ms>` forwards it at once
and holds the response, `pre<ms>` holds it before forwarding, `held` forwards it and holds the
response until `GET ${QA_API_URL}/__qa/release`, `status:<code>` answers it with that status itself,
`drop` never forwards or answers it;
once the queue is used up the proxy holds as before, and `/__qa/holds/` empties it (the
`onFlowComplete` of `checks/qa1-sc182335-*.yaml` does). `GET ${QA_API_URL}/__qa/sleep/<ms>` answers
after that long without asking the API, for a check to wait while a request is held.
`GET ${QA_API_URL}/__qa/held` answers `{"held": <answers held until release>, "queued": <specs left>}`, for a check
to assert the request it meant to hold was held (`checks/qa1-sc191004-held.yaml` does).
`GET ${QA_API_URL}/__qa/reads/<status:<code>|drop|off>` fails the GETs matching `--reads <regex>`
(the event's messages and conversations by default) only while a request the queue held or
dropped is still open, and forwards them otherwise, for a reread that cannot reach Soirely. `GET ${QA_API_URL}/__qa/reset` puts the mode, the queue and the reads
back and releases what is held, and is what a check calls at its start and in its `onFlowComplete`
(`checks/qa1-sc185392-*.yaml` do).

A check whose screen needs data a fresh stack does not seed (no trays on the Service floor) runs with
`QA_API_URL` pointed at
`node scripts/qa-fixture-proxy.mjs --target <api url> --fixture <file.json> --endpoint "GET <path-regex>" [--endpoint …] [--active <name>]`,
which answers the matched requests from the fixture file (`{"<name>": {"status", "body", "delay", "drop"}}`)
and forwards the rest untouched. A check moves the screen through states on the running proxy with
`GET ${QA_API_URL}/__ctl?fixture=<name>` (or `POST /__ctl` with `{"fixture": …, "status": …, "body": …,
"delay": ms, "drop": true}`), `?reset` returns to the first fixture, and a bare `GET /__ctl` reports the
state. It reaches any fixture's answer, a status 100–599, a body, a delay in ms, or a dropped connection;
an unknown fixture or a malformed answer is refused with a 400 and a message, and the state stays. Like the
slow proxy it keeps its state in memory, so the check resets it in its `onFlowComplete`.

A count of first taps while the guest list is held runs `qa1-sc200735-count` with `QA_API_URL` pointed at
`node scripts/qa-guest-list-proxy.mjs <api url> <port> <log file>`. The flow sets each launch's delay and
answer (the real list or a 500) at `/ctl`, and the proxy logs when each list was asked for and answered,
beside the flow's `TRIAL` and `TOTAL` lines.

#### Messages with an unusable event time zone (sc-186366)

On your QA stack, seed the sent item at `2026-11-05T23:50:00Z` and its first guest open at
`2026-11-06T00:05:00Z`. Keep the event's stored zone valid. Save the successful signed-in
`GET /api/events/$EVENT_ID` JSON response from that stack to a local scratch file.
Set `EVENT_RESPONSE` to that file, `ZONE_FIXTURES` to a scratch output path, and `QA_API` to the
stack's API URL. Set `QA_API_URL` to `http://127.0.0.1:<free port>`.

```sh
jq -e '
  select(.event.id == $id) |
  {
    invalid: {body: (. | .event.timeZone = "Invalid/Zone")},
    "null": {body: (. | .event.timeZone = null)},
    omitted: {body: (. | del(.event.timeZone))}
  }
' --arg id "$EVENT_ID" "$EVENT_RESPONSE" > "$ZONE_FIXTURES"
node scripts/qa-fixture-proxy.mjs --target "$QA_API" --fixture "$ZONE_FIXTURES" \
  --endpoint "GET ^/api/events/$EVENT_ID$" --active invalid --port "${QA_API_URL##*:}"
```

Leave the proxy running. Start the app with the QA harness using the same `QA_API_URL`
environment variable for `android --clear` (or `ios --clear`) and any `maestro` run.
With the device in Asia/Tokyo, open the event's Messages. Check for 23:50 under the 5 November
divider and 00:05 for the same guest in both the conversation and **Who it reached**.
Switch with `curl --fail --silent --output /dev/null "$QA_API_URL/__ctl?fixture=null"`
and then `fixture=omitted`. Cold-start Expo Go before reading each variant so Messages
fetches the new event response. Stop the fixture proxy and restart Metro with `QA_API_URL`
unset after the pass.

A check that needs the API held asks the harness through `batch/helper.js` with
`ASK: /api?to=paused`, `/api?to=stopped` or `/api?to=up`. It answers once the QA stack's `api`
service is there, and `up` once it is healthy again. Hold it after the screen before has
loaded: Events keeps its rows, so a row tapped with the API paused holds only Event View's
reads. Every check starts with the API up, whatever the one before it left, and every check that holds
it also brings it back in its header, so a wait that times out leaves the rest of the batch a live
API and reports its own step:

```yaml
appId: host.exp.Exponent
onFlowComplete:
  - runScript:
      file: ../batch/helper.js
      env:
        ASK: /api?to=up
---
```

A check that needs Soirely to answer with a failure asks `ASK: /db?to=down`, which stops the QA
stack's `postgres`; `ASK: /db?to=up`, or any `/api?to=up`, starts it again, so the same
`onFlowComplete` covers it. Starting it again also restarts the services labelled
`soirely.after-migrations` and waits until they are healthy.

`up` answers once `/api/health` does, from paused as from stopped. `paused` to `stopped` kills
the paused container: `docker stop` would thaw it to deliver SIGTERM, and the API answers the
held request while it drains. `stopped` to `paused` passes through
up, and Soirely answers anything asked in those seconds, so on Android the harness takes the
API's `adb reverse` away for that move and puts it back once the API is held: the app is refused
throughout, with no network change announced. `qa-env.mjs ios`, `android` and `release` unpause
a paused API before starting the stack, so a batch killed mid-hold does not block the next run,
and wait out the unhealthy status a long pause leaves before `up --wait`, which would give up on
it. The `sc17675-*` checks and the `sc59333-*-tablet` ones turn the device with `${ORIENT}`:
pass `ORIENT=PORTRAIT` (`LANDSCAPE_LEFT` on a landscape-natural tablet), or Maestro reports the
unset value as a driver crash. `sc126365-automatic-receipts-tablet` turns the other way: it is
landscape only, so pass `ORIENT=LANDSCAPE_LEFT` (`PORTRAIT` on a landscape-natural tablet, see below),
and so is `sc19104-ios-pad-sections`.
The `sc6476-*` checks also turn the tablet through the harness with `${ROT}`: the path `/portrait`
or `/landscape`, never the bare word (the harness answers 404 and `helper.js` throws "the harness
refused"), and the same way round as `ORIENT`.
A picture at a held moment, which `takeScreenshot` would take only once the screen settles, is
`ASK: /shot?name=<name>`: the harness screenshots the device at once and saves it with the
batch's screenshots under the same check-and-language prefix, so `held-1` in an English batch
lands in `.qa/<batch>/<check>.en-held-1.png`. sc27096-ipad-side-refreshing is the example.
On Xcode 27 Expo Go's launch brings an iPhone's on-screen keys back after `qa-env keys off`, so a
check that types with the keys away asks `ASK: /keys?to=off` once the app is open, right before it
types (`to=on` brings them back). A check that asks `to=off` asks `to=on` in its
`onFlowComplete`, so the checks after it keep the keys. For a focused field that must stay
keyboard-free while typing, pass the URL-encoded text as well, for example
`ASK: /keys?to=off&text=Gates%20open%20at%20five.` (sc-167478). This sends the text as hardware
keystrokes after iOS has had time to attach the keyboard. It accepts 1–32 ASCII letters, spaces
and periods on an English hardware layout. Keep the flow's separate Android `inputText` step.
On Android `/keys` answers `keys: null` and changes nothing. On iOS the harness logs when it
answered the switch and how long it took.
`ASK: /totp?secret=<key>` answers the six-digit code for a setup key the screen shows (a check that
turns two-factor on copies the key from `security.setup.key`). That check turns it off again in its
`onFlowComplete` with `ASK: /two-factor-off`: the harness signs in with the key `/totp` last
answered for and disables, which waits up to a minute for the key's next steps: the first ask starts the disable and
answers `wait`, and `batch/helper.js` asks again until it settles. It answers `off` at once when no
key was asked or the sign-in gives no challenge, so a check that failed early reports its own step. sc111447-setup-success is the example.
The harness is reached only through `batch/helper.js`, never a literal port.

A check that changes the account's membership from outside the phone asks
`ASK: /membership?change=join&org=<name>` first. The harness makes an organisation of that name
for the batch, with the account an administrator in it, and answers its id (`switcher.<id>`).
Then `change=pause` (through the domain, written in the database), `suspend`, `remove` or `delete`
with the same `org`. Before each check `batch/reset.yaml` deletes what the last one joined, so
Access paused never outlives its check. sc-28178's checks are the example.

A check that needs a colleague with the seating plan open asks
`ASK: /colleague?event=<id>&to=here` once the plan is on screen. The harness makes a second account
(kept in `.qa/qa-colleague.json`) an administrator in the event's organisation, opens its hub line on
the plan and says it is here every five seconds, so the plan shows its chip, and answers its id
(`output.helper.userId`, the chip's `seating.person.<id>`). `to=gone` closes the line
and takes the membership away; the check asks it in its `onFlowComplete`, and the batch asks it again
when it ends. sc133063-tablet-on-plan is the example.

sc-95859's day sheet checks need an account no fresh `qa-account.mjs` gives: a QA Organisation
with 12 or more events on 25 Nov (the long day) and one on 27 Nov, made through
`POST /api/orgs/{org}/events`. On a fresh account the long day's sheet has one row and never
scrolls, so `sc95859-day-foot` and `sc95859-day-scroll` fail without saying why.

sc-111057's reader checks (`sc111057-*`, except the `demo-` ones) need `${ENDED}`, `${FUTURE}` and `${PAUSED}` (the ids of a
passed Draft, a future Draft and a Paused event) and the account signed in as a **Can view** Member of an
organisation holding "Ended Draft", "Paused Gala" and a guest "Funke Bello". Without them each times out
waiting on its screen and says nothing more.

A check that must prove what reached the server, not what the screen draws, asks
`ASK: /schedule?event=<id>&place=<place>&done=<n>`. The harness reads the event's schedule as the
batch's account, waiting while fewer than `n` items of that place are done, and answers
`output.helper.started` and `output.helper.done`. sc59333-night-run is the example: held presses
replayed after the API comes back.

Two-factor sign-in is `sign-in-two-factor.yaml`. It asks the harness for each code
(`batch/helper.js`), so it runs inside a batch, which holds the account's `TOTP_SECRET`.

To test the code step itself, outside a batch, three flows stop on it and send a code you pass
(sc-22740). Each opening flow starts with `sign-in-screen-language`. The sign-in step has no
send button for an authenticator code, whose sixth digit sends it (sc-29072); a recovery code and
the reset link's step still send with the button:

| Flow                     | Needs                                     | Leaves the app on                       |
| ------------------------ | ----------------------------------------- | --------------------------------------- |
| `sign-in-code-step-open` | `LANGUAGE`, `EMAIL`, `PASSWORD`           | the sign-in code step                   |
| `reset-code-step-open`   | `LANGUAGE`, `TOKEN` (a reset link's)      | the reset link's code step              |
| `two-factor-code-send`   | `CODE`, `SHOT`; `RECOVERY=true` if needed | the step's answer, screenshot as `SHOT` |

`sc29076-back` checks every way back from email sign-in lands on welcome with the language chosen
there held: Back pushed over welcome, Android's back gesture or iOS's edge swipe, and Back on a
cold `/sign-in` link (sc-29076).

The back controls getting back in (sc-23279): `sc23279-lost-back-code` and
`sc23279-lost-back-recovery` start on the code step and check **‹ Enter your code** and
**‹ Enter a recovery code** on lost two-factor return to the step as it was left, through
`sc23279-lost-back` (`RECOVERY`, `BACK`, `SHOT`). `sc23279-dead-link-no-back` checks Reset your
password shows no back control after a dead link's **Send a new link**.

Since `qa-env maestro` relaunches the app, qa's `sc23279-lost-back-from-sign-in` signs in to the
code step before each of the two (`EMAIL`, `PASSWORD` of a two-factor account), and
`sc23279-landscape` runs it and the dead link with the tablet in landscape.
`sc23279-lost-cold-no-back` cold-opens `/lost-two-factor` and checks it has no back control, and
`sc23279-lost-landscape-content` checks the lost two-factor outcome shows inside the card in
landscape (`EMAIL`, `PASSWORD`).

Three check the Loading… state (testID `pending`) while a screen waits on the API, and each needs
a step done by hand: during its 20-second hold, run `docker compose pause api`, and keep it paused
until the flow has ended, then run `docker compose unpause api`. The flow taps on and waits for
`pending` after the hold, so unpausing when the hold ends lets the request through; without the
pause, or with it lifted too soon, they fail on `pending`, which is not a regression. `sc23279-lost-loading` opens lost two-factor from the code step and
`sc23279-lost-loading-landscape` runs it with the tablet in landscape (`EMAIL`, `PASSWORD` of a
two-factor account); `sc23279-reset-loading` opens a reset link and needs nothing.

Signing in and signing up (sc-23277), as qa posted them. None starts from a cold `/sign-in`
link, which in Expo Go lands on Home (sc-22740): each starts from Home or from a held screen.

| Flow                        | Checks                                                                                                    | Needs                               | Starts from                                           |
| --------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------- |
| `sc23277-verify-phone-rest` | the code step after Your mobile number: WhatsApp, the resend counting down, a wrong code, Text me instead | nothing                             | the phone code step, held there                       |
| `sc23277-locked-from-held`  | Register again, then ‹ Sign in, reaches sign-in-locked after six wrong passwords                          | `EMAIL`, the held sign-up's account | Check your email, as `register-check-email` leaves it |
| `sc23277-pending-resume`    | a sign-up held on Check your email resumes there after the app is quit and reopened (sc-927)              | `NAME`, `EMAIL` (fresh), `PASSWORD` | the signed-out app, through `register-check-email`    |
| `sc23277-register-turn`     | Create your account keeps what was typed when the iPad turns, both ways (sc-565); run with `--ipad`       | `NAME`, `EMAIL`                     | Home, relaunched                                      |

## Writing one

- **Before adding a `qaN-` check, look for one that already shoots that screen** and run it
  with its variables. `checks/qa2-sc197123-roster` with `N=<state>` shoots any seeded event's
  phone roster; a second near-copy with other variables and other scrolling only leaves the
  next tester two flows to choose between.
- **Target `testID`, never prose.** A flow that taps `"Sign in"` taps whichever "Sign in"
  it finds first and breaks in Spanish. Add a `testID` to the control instead and tap that.
- **Take a screenshot at every state worth reporting**, named and nothing else:
  `takeScreenshot: mobile-signed-in`. Maestro refuses a path that leaves its own run
  folder, so `just qa-mobile` points that folder at `.qa/<flow>/` and the file lands in
  `.qa/<flow>/mobile-signed-in.png`, which is where a QA report collects its evidence.
- **A check of a kept value asserts the value is absent before it is picked**, with an
  `assertNotVisible` on the field beside `takeScreenshot: before` (`'.*\d.*'` for a time,
  `'.*\b${DAY}\b.*'` for a date). Otherwise a default filled in later lets the check pass
  with the pick thrown away. A check that asserts after the pick that a value has gone
  asserts first that it was there, with an `assertVisible` beside the same screenshot, or
  a fixture with another value lets it pass. An `assertNotVisible` after the pick sits
  behind an `assertVisible` on the same field, or it passes on a field that has left the
  screen.
- **One flow, one outcome.** A flow that signs in and then changes a password reports one
  failure for two features.
- **Reach the bundler through `${METRO_URL}`**, never a literal port: the QA stack's
  bundler is on 18081, and both `just qa-mobile` and `qa-env.mjs maestro` pass it in.
  Mailpit, the same, through `${MAILPIT_URL}`, and Smocker through `${SMOCKER_URL}`.
- **Pass data in**, with `-e`: an account comes from `node scripts/qa-account.mjs`, so no
  flow holds credentials. A new check's first line names each `${…}` it needs; older ones
  may not, so `grep -o '\${[A-Z_]*}'` the file before passing `-e`. The names differ
  between checks: some take an event as `${EVENT}`, others as `${EVENT_ID}`.
- **On iOS, Return gets past a text field, never `hideKeyboard`**, which stops a flow on
  an iPhone with "Couldn't hide the keyboard". Press `pressKey: Enter`: Return moves to the
  next field, sends the form where the field's Return sends it, and puts the keyboard away
  where it sends nothing. On Android, Enter can type into the field instead (sc-18648), so
  a flow uses `hideKeyboard` and then the tap. Split the two by platform, as
  `batch/sign-in-form.yaml` does. A check whose outcome is what Return does with the keys
  still up taps the keyboard's own `Done` key on Android instead, since Enter there is a
  hardware key-up that puts the keys away (sc-30411): `checks/sc13408-change-done-key-up.yaml`
  is the Android copy of `checks/sc13408-change-return-up.yaml`. The one exception is a check whose outcome is the
  keyboard put away by hand: `checks/sc13408-change-dismiss.yaml`,
  `checks/sc13408-choose-dismiss.yaml`, `checks/sc22103-edit-keeps-event-nav.yaml` and
  `checks/sc36766-what-title.yaml`,
  whose outcome is what shows once the keys are down, and the `sc9674-*` checks, whose outcome is what the
  keys do after a refused send: on an iPhone they put the keys away with a tap on blank page,
  `tapOn: point: '2%,45%'`, since `hideKeyboard` hangs there. That point is for a phone only: on a
  tablet it lands in the settings split list and opens another section. Their Android copies,
  `sc9674-a-*`, press `pressKey: back` instead.
- **On an iPad, the keys go down by their hide key, never `hideKeyboard`**, which stops the
  flow there too with "Couldn't hide the keyboard". Tap the key at `point: '97%,97%'`, as
  `keys-down-ipad.yaml` and `keys-down-ipad-sheet.yaml` do, and only while a field has focus:
  with the keys already down that point lands outside a sheet and closes it (sc-67886).
- **Maestro counts a control drawn over as visible**, so `scrollUntilVisible` can stop with it
  half under a docked foot. To tap such a control at its foot, swipe the scroll to its end first,
  as `scroll-to-end-ipad-sheet.yaml` does for Sign in's sheet (sc-67886).
- **On Android, `hideKeyboard` presses Back.** With the keys already down it leaves the screen,
  and on a form with unsaved changes that opens Discard your changes?. Put the keys away on a
  form only while they are up, through `keys-away.yaml`, and never as a precaution before a tap.
- **After a cold start the first tap on a Security row can be lost.** Tap it in a `repeat`
  `while: notVisible:` on what it opens, as `open-password-row.yaml` does for the Password row
  (`OPENS` is the testID the row opens); a check that opens that row calls it, bar `checks/sc28122-pw-*.yaml`,
  which tap it inside their own repeat (sc-74820).
- **Expo Go is the app**, so `appId` is `host.exp.Exponent` and the flow opens the project
  with `openLink`. A standalone build would use `com.soirely.app` and `launchApp`. On Android
  the package is `host.exp.exponent`, in lower case. Write iOS's: `qa-env.mjs maestro --android`
  runs from a copy of this whole directory with Android's, so a `runFlow` or `runScript` path
  still resolves. In that copy each `openLink: ${METRO_URL}…` asks the harness to open the link
  in Expo Go by its package, since Maestro's names none and can land on Expo Go's own home.
- **Scroll to what can sit below the fold.** Maestro on Android sees only what is on
  screen, so an `extendedWaitUntil` or `assertVisible` on a line under a phone's fold passes
  on the iPhone and times out there. Use `scrollUntilVisible`, which does not scroll when the
  line is already in view.
- **A phone's form has no Cancel of its own.** Its header's back, `frame.back`, is Cancel; a
  tablet shows `eventForm.cancel` instead. A flow that leaves a form taps whichever is visible,
  each in a `runFlow` `when: visible:`, as `checks/sc3595-edit.yaml` does.
- **On Android, the event's name row sits below the fold of an event's page**: scroll to
  `events.details.name` before tapping it, and wait on `events.page`, not on the row. Keep
  that scroll in a `runFlow` `when: platform: Android`: on an iPhone the row is already in
  view, and `centerElement` pushes it under the page's opaque header. The name row opens Edit
  details at the name; the page's other rows are `events.details.<part>`.
- **On Android, New event's dates and times are the system's dialogs**, closed with `OK`, not
  the sheet's `events.pick.done`. `checks/sc20824-create-android.yaml` is the Android copy of
  `checks/sc20824-create.yaml`.
- **A `runScript` reaches the stack through `${API_URL}` and `${WEB_URL}`**, which the harness
  passes to every flow and batch, as it does `${METRO_URL}`.
- **On a tablet, a section's title is also a row in the split list** beside every settings
  page, so a wait that ends on `{{t:settings.organisation}}` ends on the list, not the page.
  Wait on a line only the page has, such as its intro or a field's `testID`.
- **On a tablet, swipe the detail pane to scroll a settings page.** A page-wide
  `scrollUntilVisible` does not move it, and can pass with the line never on screen. Swipe
  at 85% across in a `repeat` until it shows, then `assertVisible` it, as
  `checks/sc18978-ownership-transfer-note-provider-tablet.yaml` does.
- **An Android tablet whose natural orientation is landscape swaps `setOrientation`.**
  Soirely_QA2_Tablet's and Soirely_QA5_Tablet's rotation 0 is 2560x1600, so `PORTRAIT` gives
  landscape and `LANDSCAPE_LEFT` portrait. `batch/reset.yaml` asks the harness for `/portrait`, which reads
  `wm size` and turns such a display to real portrait, so every check there starts in
  portrait. A check's own `setOrientation` is still swapped: pass `ORIENT=LANDSCAPE_LEFT` for
  portrait (`checks/sc3785-guest-back-landscape.yaml` takes `SIDE=PORTRAIT` there,
  `checks/sc19104-ios-pad-sections.yaml` `ORIENT=PORTRAIT`), and a
  hard-coded `setOrientation: PORTRAIT` (`checks/sc19212-regression-upright.yaml`,
  `checks/sc16389-upright.yaml`, the turn back at the end of the landscape checks) leaves the
  tablet in landscape until the next check's reset. A `--cold` run skips the reset, so its
  checks start at whatever rotation the tablet was left in: rotation 0, landscape, on a fresh
  emulator, and after a warm batch whatever its last check turned it to. Before a `--cold`
  run, or a single check with no `setOrientation`, set the one you want:
  `adb shell wm user-rotation lock 1` for portrait, `lock 0` for landscape. In a warm batch,
  do not lock the rotation: the reset and any `setOrientation` write the same setting.
- **On iOS, `ios-bold-text-switch` flips the real Bold Text switch** (Settings >
  Accessibility > Display & Text Size), which `simctl` cannot reach, then returns to
  `com.soirely.app` and takes `${OUT}-switch` and `${OUT}`. It toggles, so run it once per flip.
  The switch has no id, so it is tapped by point (`84%,18%`, iOS 26.5 on an iPhone); a new iOS
  that moves the row moves that point.
- **The `_sc79989-*` flows are steps of sc-79989's release-build pass** (`com.soirely.app`,
  no Expo Go): each fills, reveals, sends or screenshots one thing, and the pass chains them,
  passing `ID`, `NEXT`, `OUT`, `EMAIL`, `PASSWORD`, `SUBMIT`, `ANSWER`, `PWD_ID` and `EMAIL_ID`
  as each needs. None is a check on its own.
- **The `_sc123666-*` flows are sc-123666's QA.** `checks/_sc123666-create.yaml` is a batch check:
  it fills New event, picks `Hoxton Square` from the suggestions and reads the created line.
  `sc123666-slow-swipe.yaml` is a hand run, not a check: it needs a lookup that answers about 2 s
  late, which no `batch/helper.js` path sets, and it only screenshots for a person to read.
  `sc123666-tap-as-arrives-android.sh` is an Android-only hand run, not a check (decided with qa, 6 Dec): the text and the
  tap leave one `adb shell`, the tap 0.9 s after the last letter, aimed at the list's expected arrival and not tied to it (Maestro cannot tap that soon after its own `inputText`; iOS has no way to). It has not been shown to go red with `PICKS_HELD_MS` at 0, so a slow lookup passes it too; it is
  not in `checks/`, so no batch runs it. A green run counts only if a person saw the list on screen when the tap landed (watch the emulator, or the screenshot the read step takes). Its two Maestro steps are `sc123666-tap-as-arrives-android-{focus,read}.yaml`, run through `qa-env.mjs maestro --android` from the QA checkout. The tap point is read before the form scrolls the arriving list into view, so where it lands against the list shows only on screen.
  The tap point is read from Address's bounds and is unverified on a device: set `TAP_X` and `TAP_Y` if it misses.
- **The `_sc4235q1-*` flows are sc-4235's qa1 app checks**, run in this order on qa1's stack.
  `_sc4235q1-again` (`CODE`, `CAP`, `CAP2`, `TITLE`) then `_sc4235q1-holder` (`CODE`, `CAP`,
  `TITLE`) and `_sc4235q1-pw-code` (`CODE`, `EMAIL` of the password account) are checks.
  `sc4235/_q1-out` is the Sign out they share.
- **The `qa1-sc196770-*` flows are sc-196770's qa1 Change guest checks**, a hand run on the
  Android release build (`com.soirely.app`), one at a time with
  `node scripts/qa-env.mjs maestro <name> --android`, not a batch: `open` and `reader` launch
  the app and sign in themselves. Run `open` (`EMAIL`, `PASSWORD`, `CHANGE`, the account
  language's Change guest) first; it leaves Who is this? open on Alba's conversation. Then
  `pick` (`QUERY`), or `close` (none), or `drag` and `flick` (`CHANGE`, `QUERY`), each from the
  state `open` leaves, so run `open` again before the next. `reader` (`EMAIL`, `PASSWORD` of a
  reader account) stands alone.
- **The `qa3-sc3894-*` flows are sc-3894's qa3 Move checks**, run one at a time on iPhone and
  iPad with `ORIENT` and a screenshot prefix `P`. `move` (`EV`, `ITEM`, `PLACE`, `LIST`, and the
  optional `DO`/`TARGET`, `OFF`, `LIVE`, `CONFIRM`/`AFTER`, `UNDO`/`UDO`/`UTARGET`/`UOFF`/`UAFTER`
  its header lists) needs `EMAIL`, `PASSWORD` and `API_URL` for the colleague in
  `qa3-sc3894/elsewhere.js`, and puts the API back up when it ends. `readonly` (`EV`, `ITEM`)
  runs signed in as a can_view member. `demo` and `demo-undo` shoot the `move_` states of
  `/demo/night` and need no account.
- **`checks/qa3-sc196444-near-end-held` is sc-196444's qa3 near-end check** (`EV`, `METRO_URL`,
  Expo Go): it scrolls Messages to its end, drags back a short way, and shoots `near-end-early`
  and, once the event header has settled, `near-end-settled`, for a person to compare.
- **The `qa2-sc197123-*` flows are sc-197123's qa2 phone Staff roster checks**, run one at a time.
  `roster` (`EVENT`, a seeded event, and a screenshot prefix `N`) shoots four screens of its
  roster from the Roster heading down. `pair` (`ROUTE`, an event's or the demo's path after
  `/--/`, `END`, the text of the row to end on, and `P` and `K` for the shots' names) shoots the
  heading and that row.
- **The `qa4-sc198028-*` flows are sc-198028's qa4 phone Staff checks** (`METRO_URL`, Expo Go),
  run one at a time. `controls` (`EVENT`) opens Assistant, the bell and Back from Staff.
  `retry` (`EVENT`, `QA_API_URL` pointing at `scripts/qa-slow-proxy.mjs` with
  `--path '^/api/events/[^/]+/staff$' --delay 0`) fails the roster, then Try again recovers it.
  `scroll` (`ROUTE`, `END`, `P`, `K`) scrolls to the row `END` and back with the controls held.
  `state` (`ROUTE`, `WAIT` as `staff.empty` or `staff.failed`, `P`, `K`) shoots one roster state.
- **`checks/sc4029-how-service-went` opens How service went from Overview's row.** `EVENT` is an
  event whose service has ended: End service on it, or its close has passed while service was on.
- **On iOS, set a large text size only after the batch has signed in.** With
  `xcrun simctl ui <device> content_size` at `accessibility-extra-extra-large` or larger
  before the batch, its sign-in types the password into the email field (`--cold`) or misses
  `events.page` (warm). Sign in at the default size, then change it live, as for
  `checks/sc23361-iphone-back-width.yaml`.
