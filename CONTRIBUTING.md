# Contributing

## Getting set up

```bash
npm run setup          # node deps, PHP deps, git hooks, local env
docker compose up -d   # the stack
```

`npm run setup` reports what it did and what it skipped. PHP tooling runs in Docker —
you do not need PHP installed.

Node is 22.18 or later (`.nvmrc`, so `nvm use` picks it). The agent gateway and the Expo config
are TypeScript that Node runs directly, which it does without a flag from 22.18, and CI runs
only Node 22.

## Routines

```bash
brew install just      # once
just                   # list every routine, with what it does
```

The `Justfile` at the root is the front door for anything you run more than once — the
containers, the databases, the suites, the checks.

```bash
just up                      # start the stack and wait until it answers
just prepare-database-test   # drop, recreate and migrate the test database
just test-api                # the API suite  (just test-api RequestLocale for one class)
just check                   # everything CI runs
just guard                   # architectural boundaries
just prune-build-cache       # when Docker has eaten the disk
```

Each recipe delegates to the npm script where one exists, and CI calls those same scripts.
That is why there is no third definition of any routine, and why `just check` passing means
the same thing as a green pull request. `just` itself is not installed in CI, so the npm
scripts remain the contract.

### Testing a story by hand

```bash
just qa-account              # a throwaway account, registered through the API
just qa-ios                  # the app in Expo Go on a simulator
just phone                   # the app in Expo Go on your own phone, at the latest main
just qa-mobile sign-in       # one Maestro flow from apps/mobile/.maestro
just qa-chrome               # a browser with a debugging port, on its own profile
```

`just phone` moves a detached checkout to the latest `main`, starts its stack so a phone on
the same Wi-Fi can reach it, and runs Metro there. It prints the Expo Go build for this SDK,
the `exp://` address to enter, where email and SMS codes land, and the firewall rule to open
when nothing loads. Run it from `../soirely-ops`, never a checkout with a branch in progress.

The App Store's Expo Go opens a project only when Expo Go and the CLI are signed in to the
same Expo account. Sign the CLI in once with `npx expo login` in `apps/mobile`, or put an
access token for that account in `EXPO_TOKEN` in the environment `just phone` runs in. Sign
Expo Go in from its own Profile tab. Android and the simulators need no account.

None of these run in CI, deliberately: they need a simulator, a browser and a person — or
an agent in QA mode. `.claude/skills/soirely-qa-tester` is what a pass does with them, how
the report is written, and where it is posted.

An agent in QA mode does not use them here. There are three QA testers, and
`just qa-env setup --tester N` makes a stack for tester N. Each stack is a worktree at
`../soirely-qa`, `../soirely-qa2` or `../soirely-qa3` on the pushed head of the pull request
under test, with its own containers and database, every port moved up by N×10000, and its
own simulators and Android emulators on the Mac, or emulators only on a host without Xcode.
A developer running the suite and a QA pass stopping the API to test the offline state then never meet, and nor do two testers. Run `/soirely-qa-tester`, `… qa2` or
`… qa3` from the main checkout as usual; each does its work in its own worktree, through
`node .qa/bin/qa-env.mjs`. Expo Go does not own the app's `soirely://` scheme, so on Android
a provider's redirect is handed back with `node .qa/bin/qa-env.mjs link 'soirely://oauth/…'`.
`android` removes any release build first, because while it is installed it owns that scheme.
It also switches TalkBack off, and says so: turn it on again after `android` starts for a
screen-reader pass.
During the pass, do not run `uiautomator dump` (it turns TalkBack off) or `input tap` (it skips
touch exploration): `node .qa/bin/qa-env.mjs talkback touch|double-tap|next|prev|said` drives and reads it.

`ios` and `android` start the bundler and keep it for as long as they run, so they are
started in the background and left running for the pass. An agent's background command is
stopped at its timeout, ten minutes unless it names one, and the bundler goes with it,
mid-batch: start them with the longest timeout the tool allows (7200000 ms). `ios --se`,
`batch --se` and the other simulator commands run on the tester's iPhone SE
(`Soirely QA<n> iPhone SE`) instead of the iPhone, as `--ipad` does for the iPad.
`--clear` starts Metro with an empty cache and stops Expo Go first: without it, a build started
with different `EXPO_PUBLIC_` values (`EXPO_PUBLIC_SCHEME=violet`, say) shows the last build's.

A passkey cannot be tested on `127.0.0.1`: WebAuthn refuses an address as its relying party.
`node .qa/bin/qa-env.mjs browser-host` moves the tester's web, API, Mercure and sign-in
sandbox, as a browser reaches them, to `qa<n>.localhost`, and restarts the stack with them.
Chrome resolves every `*.localhost` to this machine and treats it as a secure context, so a
virtual authenticator registers a passkey there over http, and its cookies stay apart from a
developer's `localhost`. Open the web at the address it prints. The app, the harness and the
store stay on `127.0.0.1`, because a simulator or an emulator does not resolve the name.
`browser-host <name>` takes another name under `.localhost`, plain `localhost` included for a
separate Chrome profile; `browser-host off` puts the browser back on `127.0.0.1`. The choice
lives in the worktree's `.qa/browser-host`, so `checkout` keeps it.

To hold a loading state on screen, start `ios` or `android` with `QA_API_URL` naming a slow proxy
in front of the tester's API: `node scripts/qa-slow-proxy.mjs --target <API url> --port <n>
--delay 5000` holds each `GET /api/events/{id}/guests` for five seconds and forwards everything
else at once; `--path` takes another route as a regular expression, matched against the path alone, and
`--query` a regular expression the query string must match too (`finished=true` for Events' Past). To see a failure or a state the
stack cannot reach, `--status <code>` answers each matching request with that status instead of
forwarding it, and `--body <file>` answers it with that file as JSON (200 unless `--status` names
another): save the API's real answer, edit it, and serve the edit. Either one waits only as long
as `--delay` says. Pass `--clear` when starting `ios` or `android`, or Metro keeps the last bundle's API URL. Name the proxy as `http://127.0.0.1:<n>`: `android`
reverses that port onto the emulator as it does the stack's. A physical phone cannot reach
127.0.0.1, so for one start the proxy with `--host` set to the machine's network address and
put that address in `QA_API_URL`. Every matching GET is held, the first load
included, so let the screen settle, then pull to refresh: reopening a screen or a popover remounts it and
shows its first load, not its refresh. Keep `--delay` under the app's 20-second no-answer limit
(`NO_ANSWER_MS`, `packages/domain/src/connection.ts`), or the Offline band replaces the
loading state: 15000 leaves room for a slow tap on the iPad. Where no pull to refresh exists,
`--drop '<METHOD> <path regex>'` closes each matching request unanswered, so the screen goes
stale with its rows, and Try again then starts the held reload: `--path '^/api/notifications$'
--delay 15000 --drop '^POST /api/notifications/read-all$'` reaches the bell panel's refreshing row
through Mark all read. `--method '*' --path . --delay 2000` holds every request for two seconds, for a bullet
that delays the whole network: `adb emu network delay` misses the app, which reaches the API through adb reverse.

Expo Go fetches the bundle from Metro and draws its own splash, so a bullet about the app
offline from first launch, or its own splash screen, needs the app itself.
`node .qa/bin/qa-env.mjs release` builds a release APK of the QA worktree's commit, with the bundle and fonts inside, installs
it fresh on the tester's phone emulator (`--tablet` for the other) and opens it, so that launch
is its first. `--api30`, on `release` or `android`, takes the machine's Android 11 phone,
`Soirely_QA_Phone_API30`, for that one run instead: the launch screen's compat splash runs only
below Android 12. One per machine, so two testers do not boot it at once; `setup` makes it once
`sdkmanager "system-images;android-30;google_apis;<abi>"` has installed its image.
`--api35` likewise takes `Soirely_QA_Phone_API35`, Android 15, for a bullet that must hold below
Android 16 (sc-104924); `sdkmanager "system-images;android-35;google_apis;<abi>"` first, then `setup`. `--offline` turns airplane mode on, cuts the stack and waits until the emulator has no
network before that launch. It records the launch's first 15 seconds under `.qa/release`, since
the emulator has no window to watch the splash in. Run
`checkout main` first for main. A QA worktree made before the command existed has an old
`.qa/bin` copy, whose `android` neither removes a release build nor turns airplane mode off.
Each tester's start brings that copy to `main`'s once CI has passed `main`, and says
when it kept the old one; never copy `main`'s harness in by hand ahead of CI. It needs no Expo account: `expo prebuild` writes `apps/mobile/android`, which
is ignored, and Gradle builds it. The first build on a machine fetches the NDK and an SDK
platform and took an hour here. The APK is kept in
`.qa/release`, named by its commit, so the next install of the same commit skips the build
(`--rebuild` forces one).

On the Mac, `release` does the same for the tester's iPhone simulator (`--ipad` for the iPad,
`--se` for the iPhone SE, `--android` for the emulator instead): `expo prebuild --platform ios`, `pod install` and an
`xcodebuild` Release build for the simulator, with no signing, no Expo account and no EAS, kept as
`.qa/release/soirely-<commit>.app`. It needs Xcode and CocoaPods. A simulator shares the Mac's
network, so `--offline` stops the services the app reaches (`api`, `mercure`, `storage`, `oidc`)
before that launch rather than cutting the network. `--link <url>` makes that first launch the
link (`simctl openurl`) instead of the app's icon, for a link that opens the app just after
install; it is iOS only. `ios` and `release` set the simulator they boot to the default text size. The next `ios` removes the build and starts
them again.

The stack sends its pushes to Smocker's Expo stand-in, so nothing reaches a device. `node .qa/bin/qa-env.mjs push`
takes the product's newest push from Smocker and hands it to the release build on the iPhone simulator
(`--ipad`, `--se`) through `simctl push`, as the APNs payload Expo would send: the title, the body, the
thread and interruption level, and the data the app opens on tap. `push --list` numbers the pushes
newest first, and `push 3` sends the third. It needs `release` first, signed in, with notifications
turned on from the bell's card (Allow on the OS alert), and shows only what was sent since Smocker
last started.

There are several developers. Developer 1 works in this checkout on the development ports.
`just dev-env setup --developer N` (2 to 5) makes developer N's: a worktree at
`../soirely-devN` with its own containers and database, on ports of its own (`STACKS` in
`scripts/dev-env.mjs`). Start `/soirely-developer devN` from that worktree. Every `just` recipe and `npm run` check works there as it does here,
because its `.env` names its own compose project. A developer claims a story by adding its
label, `dev1` to `devN`, so the others leave it alone; `.claude/skills/soirely-developer`
has the details. Developer 5 runs on the Mac, takes only `needs xcode` stories, and is at +5300.

Every other role that raises pull requests has a stack of its own the same way:
`just dev-env setup --role <role>` makes `../soirely-<role>` for `lead`, `ops` or `l10n`, the
one linguist for all four locales. Only five whole tens of thousands fit under port 65536, so
these take the half steps: `l10n` +15000, `lead` +45000, `ops` +50000 (`STACKS` in
`scripts/dev-env.mjs`). No two development ports are 5000 apart, so no stack
can land on another's.

These role stacks and the agent QA stacks share one Postgres server and the sign-in sandbox
on each machine, the compose project `soirely-shared` (sc-158892). Each stack has a database
and a role of its own there, which no other stack's credentials can open or drop. Developer
stacks sign in at port 8189 as the sandbox's one user, QA stacks at 8190 as a user they type.
The first stack started brings the shared services up, from `origin/main`'s
`infra/shared/compose.yaml`, copied to `.git/soirely-shared` with each stack's overlay; `just up`,
`just psql` and the QA harness do this for you. This checkout's stack and the lan QA stack keep
their own. A stack's earlier `postgres-data` volume is read into its new database once and left
in place.

### Hardware keys

`node .qa/bin/qa-env.mjs press [--se | --ipad] <chord>...` sends hardware key chords (`tab`, `shift+tab`,
`space`, `return`, `escape`, `up`, `down`, `left`, `right`, with `shift+`, `ctrl+`, `alt+`, `cmd+`) to the
tester's booted iPhone simulator, one at a time, and takes a screenshot at the start and after each, kept
under `.qa/keys/<time>/` as `00-start.png`, `01-shift-tab.png` and so on. (`keys off|on` is a
different command: the on-screen keyboard.) It builds `tools/sim-keys/hid/sim-hid-keys.m`, which needs
Xcode on a Mac and a commit that has `tools/sim-keys`. Turn Full Keyboard Access on first with
`xcodebuild test -project tools/sim-keys/SimKeys.xcodeproj -scheme SimKeysUITests -destination id=<udid>
-only-testing:SimKeysUITests/KeyScriptTests/testEnableFullKeyboardAccess`. Read the result from the
pictures: a chord that exits 0 can still leave focus where it was. `press` exits 3 when a chord's picture is identical to the one before, which means "no visible change", not proof either way. The comparison covers the whole screen, status-bar clock and a focused field's blinking caret included, so with a field focused a silent chord can still exit 0: exit 0 proves nothing there. Judge from the pictures.

Keys go to the keyboard target (0x64), the one Full Keyboard Access follows (sc-164484). Keys that never land at all: run `SIM_KEYS_MAIN_DISPLAY_TARGET=1 node .qa/bin/qa-env.mjs press …`, which aims them at the main display (0x32), where they type but never move Full Keyboard Access focus. Only `1` turns it on. The first key after a `cmd+` chord sent in its own `press` can drop (#183482): read its picture before going on.

Harness notes (sc-144449): a release build; Simulator.app need not be open; the first chord after
a boot lands only once iOS has attached the hardware keyboard, so `press` looks again 3 s later
before calling it unchanged, yet the first picture after a boot can still predate its key (attaching the
hardware keyboard hides the on-screen keyboard and nothing else moves), so run `press` once as a throwaway
first; a focused text field takes `tab` and `shift+tab` as text and the arrows
as caret moves, so to move Full Keyboard Access focus start with no field focused.
On the iPad, `hideKeyboard` presses Return, so a flow that dismisses the keyboard there also submits. Tap the keyboard's dismiss key instead. Sign-up and
reset have limits that a retest runs into, and a fresh account per run is what hits them: about six sign-ups an hour on one
stack ("Too many sign-ups from this network") and about three resets per address. Reuse one signed-in account across the run.
The driver uses private Apple frameworks: rebuild and recheck it on every Xcode update.

## The shape of the work

**An epic is a scope of work, not a stack.** "Auth" is one epic covering the Symfony
endpoints, the mobile screens and the web pages together. See
[docs/architecture/scopes.md](docs/architecture/scopes.md) for how the system is divided
and why.

**A story is a pull request.** If it cannot land as one reviewable PR, it is two stories.

`main` is always deployable and is never committed to directly.

## Branches

Shortcut generates the branch name, and using it is what makes a story move itself
through the workflow when the PR opens:

```
<username>/sc-<id>/<slug>
```

## Commits

One commit, one **outcome** — a thing that is now true for a user or the system. Not a
file, not a layer, not a step in your own process. A commit that adds a Doctrine field,
the endpoint that writes it and the screen that sets it is one commit; none of the three
stands up alone.

The subject line is checked by a hook:

```
type(scope): outcome in the imperative, lowercase, no full stop
```

Types: `feat`, `fix`, `chore`, `refactor`, `test`, `docs`, `perf`, `build`, `ci`,
`revert`. The scope is a surface — `api`, `mobile`, `web`, `infra` — and is omitted on a
commit that genuinely spans several, which is the signal that it does.

Name the outcome, not the mechanism:

```
feat(api): refuse a route with no access policy      ✓
feat(api): add AccessPolicyAttribute                 ✗
```

The body explains **why** — the diff already says what. What was wrong, what this does
about it, and anything a reviewer would otherwise have to ask.

Stage explicitly by path. Never `git add -A` or `git add .`.

## Pull requests

Opened as **drafts**. The template's five headings all stay; a section that does not
apply gets `None.` rather than being deleted — an explicit "None" says you considered it.

Every PR is expected to carry tests.

### Merged as a merge commit, never squashed

The repository allows **merge commits only** — squash and rebase are both turned off.

The commits in a pull request are the unit of review, and squashing discarded them at the
moment they became useful. A reviewer reading `main` after a squash gets one commit with
one message for work that was deliberately split into several outcomes, and `git bisect`
can only ever land on a whole pull request.

What follows from that, and it is not optional:

- **Every commit must pass its own tests**, not just the tip. A bisect will check out the
  third of five commits, and a commit that fails for unrelated reasons makes the whole
  history unusable for finding anything. `making-commits` step 3 covers how to verify it.
- **A commit carries the tests for its own outcome.** No final "add tests" commit — that
  leaves every commit before it unverified.
- **Order by dependency.** A commit must make sense given only the commits before it.
- The merge commit itself takes the pull request's title and an empty body, so
  `git log --first-parent` reads as one line per outcome landed, and the full log still has
  every commit underneath it.

Rebase is off as well as squash: it replays the commits with new SHAs and loses which pull
request they arrived in.

## Hooks

The pre-commit hook formats and lints **staged files only**, so it stays fast. If it
fails on something your change did not introduce, check the same file on `main` first,
then use `--no-verify` and say so in the PR.
