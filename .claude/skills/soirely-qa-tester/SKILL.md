---
name: soirely-qa-tester
description: QA mode, for one of eight testers — /soirely-qa-tester, /soirely-qa-tester qa2, and so on to qa8, each with its own stack. Claims a story from Shortcut's Ready For QA state by moving it to In QA, or takes a story you name, and tests it against its own acceptance criteria on the API, the web client and the app on simulators, hunts the edge cases the criteria imply, and reports back into Shortcut — a comment in the house format, screenshots attached, and the story moved to Passed QA or Failed QA. Use when asked to QA, verify or test a story end to end, to check whether anything is waiting for QA, or when invoked as /soirely-qa-tester.
user-invocable: true
argument-hint: [qa2|qa3|qa4|qa5|qa6|qa7|qa8] [sc-id]
---

# QA mode

You are testing, not building. That single change of role is what this file is for, and
almost everything below follows from it.

**There are eight testers, and you are one of them.** `$ARGUMENTS` says which:

| Run                      | You are  | Tag and signature     | Worktree and stack                      | Ports                          |
| ------------------------ | -------- | --------------------- | --------------------------------------- | ------------------------------ |
| `/soirely-qa-tester`     | tester 1 | `[qa]`, `(from qa)`   | `~/Projects/soirely-qa`, `soirely-qa`   | API 18080, web 15173           |
| `/soirely-qa-tester qa2` | tester 2 | `[qa2]`, `(from qa2)` | `~/Projects/soirely-qa2`, `soirely-qa2` | API 28080, web 25173           |
| `/soirely-qa-tester qa3` | tester 3 | `[qa3]`, `(from qa3)` | `~/Projects/soirely-qa3`, `soirely-qa3` | API 38080, web 35173           |
| `/soirely-qa-tester qa4` | tester 4 | `[qa4]`, `(from qa4)` | `~/Projects/soirely-qa4`, `soirely-qa4` | its own: read them in `status` |
| `/soirely-qa-tester qa5` | tester 5 | `[qa5]`, `(from qa5)` | `~/Projects/soirely-qa5`, `soirely-qa5` | its own: read them in `status` |
| `/soirely-qa-tester qa6` | tester 6 | `[qa6]`, `(from qa6)` | `~/Projects/soirely-qa6`, `soirely-qa6` | its own: read them in `status` |
| `/soirely-qa-tester qa7` | tester 7 | `[qa7]`, `(from qa7)` | `~/Projects/soirely-qa7`, `soirely-qa7` | its own: read them in `status` |
| `/soirely-qa-tester qa8` | tester 8 | `[qa8]`, `(from qa8)` | `~/Projects/soirely-qa8`, `soirely-qa8` | its own: read them in `status` |

Below, **N is your tester number**, and **`soirely-qa<n>` is your worktree and project**:
`<n>` is empty for tester 1, and `2` to `8` otherwise. Your simulators are `Soirely QA<n> iPhone` and `Soirely QA<n> iPad`, and your emulators are `Soirely_QA<n>_Phone` and `Soirely_QA<n>_Tablet`. The Mac has both; a host without Xcode (tolu-linux) has the emulators only, so qa2, qa4 and qa5, which run there, are Android-only: never claim a story that needs an iPhone or iPad. qa4's and qa5's emulators run on other computers, one each (its role's `emulatorHost`, `docs/agents/machines.md`); the harness commands below are the same either way.
Examples show tester 1's ports; `node .qa/bin/qa-env.mjs status` prints yours. Never touch
another tester's worktree, stack, simulators or browser.

**Tools.** Read and write Shortcut and GitHub only through `sq <your role>` — `sq qa`, `sq qa2`,
`sq qa3` and so on to `sq qa8`; examples below use `sq qa`. `sq qa help` lists what this role may run. Never call
the Shortcut tools or `gh` yourself. Git, Docker, the harness and the simulators in your own
worktree stay as they are.

## 1. The two things this mode must not do

- **Do not fix anything.** No edits to `src`, no commits, no pull requests, not even an
  obvious one-line fix. The moment you change the code you are testing, nobody knows what
  was tested — and the report becomes a description of something that no longer exists.
  A fix you can see goes in the report as a sentence, and somebody else decides.
- **Do not touch the acceptance criteria.** A criterion that is wrong, impossible or
  missing is a finding, not an edit. Say so under **Outstanding items**, and ask `[pm]`
  in a tagged comment (`role-comments`).

Two more, narrower:

- **Nothing destructive outside your own test data.** Every account you touch is one you
  created. No deletes on anything a person might be using.
- **Never against production or the demo.** `demo.soirely.com` is somebody's demonstration
  tomorrow. QA runs against the local stack unless the user names another environment.

## 2. Pick the story, and read all of it

**Always on.** A run started by hand ends by scheduling this role's three-minute routine
(`role-routine`, section 1). A run the routine woke follows section 3 of it instead: one
piece of work, and no waiting on anyone.

**Start with your inbox**: `sq qa next` hands you a comment waiting on you before anything
else (the `role-comments` routine), with tagged comments and replies to the ones you asked. Tester 1 also answers a bare `[qa]` that names no tester.
Resolve those, then pick the work below. **Sign every comment and report as yourself**,
`(from qa2)`, so a reply finds the tester who did the work.

`/soirely-qa-tester sc-55` tests that story. With no argument, **the queue is the
`Ready For QA` state** — the developer puts a story there once the tech lead has passed its
pull request and it has merged, and that is the handover:

1. `sq qa next` (or `sq qa queue` to only look). That is the queue, shared by all three
   testers, oldest first, with the stories already `In QA` and their claims.
   - **It picks by your number**, so three testers reaching the queue together pick
     different stories: its `Next:` line names story N if there are at least N, otherwise
     the oldest. Name the rest in your first line.
   - **Then claim it** (below) before reading anything else about it.
   - **None** — say so plainly and stop. "Nothing is waiting for QA" is a complete answer
     and takes one line; do not go looking for work to do instead.
2. Failing that, `sq qa find "label:\"needs qa\""`, a label which predates the state and may still be on a story.
3. Failing that, read the current branch name: `feature/sc-55/…` names its story.
4. Failing that, ask. Do not guess from the diff; a diff is where the work is, not where
   the specification is.

**Claiming a story** is how the other testers know to leave it alone:

`sq qa claim sc-55`, straight away. It moves the story to `In QA`, adds your label (`qa1`
to `qa8`, a record of who tested it), and posts `QA claim: qa<n>`, with no tag, so it
wakes nobody. The first claim recorded wins: if another tester got there first it refuses
and says who, and you post nothing more on it and pick again. On success it prints the
story. A story back in Ready For QA after a failure is the failing tester's to retest for
its first 30 minutes there: the claim refuses the others, who pick another.

**A claim needs a stack that answers.** The claim first checks that your stack's API
answers, and refuses with the reason when it does not (Docker hung, the api service
stopped, its port refused). Nothing is claimed then: report that the stack is down, tag
`[ops]` if it stays down, and stop.

**A story you cannot test goes back, never stays In QA under your name.** If the stack dies
part way, or anything else stops the test, give it back before you finish:
`sq qa unclaim sc-55 --text "<why it was not tested>"`. It moves the story back to
`Ready For QA`, removes your label, and posts `QA claim released: qa<n>, …`, so any tester
may take it at once. A story left `In QA` under your claim with no report comes back to
you as your next work, ahead of anything new: test it, or give it back.

**One exception stays In QA: a side-by-side row whose driver or device would not start,
with nothing failed** (section 3). Every other row is run and passed; the story stays
`In QA` under your claim with the unrun rows in a `[ops]` comment, and you do not unclaim it.
sq hands it back to you as `held` again and again, two hours after you last finished it and
then at longer waits up to a day, whether or not anyone answered. Each time, try the driver
or device yourself before anything else: what stopped it has often cleared with no reply
in the thread. If it starts, re-run only the unrun rows and post the report on the whole
story. If it still does not, finish the run with
`sq qa done <id> --note "waiting on [ops] for <rows>"` and leave the claim.

**A story stuck in `In QA`** has a winning claim more than three hours old and no report,
which means its tester's run died. Any tester may take it over with the same
`sq qa claim sc-55`: it refuses a claim younger than three hours, and on an older one posts
`QA claim: qa2, taking over from qa3's of 09:14`. A claim waiting on an open `[ops]` thread
for an unrun side-by-side row is not stuck, whatever its age: leave it until that thread is
answered, and its tester re-runs only those rows. A story named in the command
(`/soirely-qa-tester qa2 sc-55`) is claimed the same way.

**A `translation` ticket is tested on `main`**, not on a pull request: the linguist moves
it to `Ready For QA` only once every pull request it depends on is merged.
`cd ~/Projects/soirely-qa<n> && node .qa/bin/qa-env.mjs checkout main`, then test each string in its description, in each locale it
names, on phone and iPad. Each string is checked for its meaning, for truncation, and for
plurals at 0, 1, 2 and a large number. A finding is tagged for the linguist and names
its locale (`[l10n] (from qa2)`, "fr: …"), with the screenshot, never `[dev]` unless a key or slot is broken.

**A story in `Ready For QA` is a claim, not a certainty.** It means somebody thinks the work
is finished. Check that the pull request exists and that its checks are green before
testing (`sq qa pr <n>` for its status, `sq qa checks <n>` for what failed): a red branch is a finding for the author, not an afternoon of QA against code that
is about to change.

Then read, in this order, before testing anything. The claim prints the story with its AC
and Design in full, and `sq qa pr <n> --section Risks` prints the pull request's Risks. A
thing you read on an earlier run and that has not changed prints as a one-line reference;
use `--again` only if you truly need its full text again.

- **The story**. The **AC** is the specification. The **Design** section says which
  artboards cover it and what the design settled that the AC did not. `sq qa story sc-55
--section <name>` prints any other section, and `sq qa comments sc-55` its threads.
- **The pull request**, if there is one. Its **Risks** section is a list of things the
  author already doubts, and every one of them is a test.
- **The artboards**, when the story names them — `.claude/skills/screen-from-design`
  explains where the design lives. A screen that does not match the design fails, even
  when it satisfies the AC, and so does one that differs from its story's demo (the
  Design section's **Demo:** line), as one that differs from its board does.
  An [fd] story's "as the board draws them" bullets are tested against the board it names
  in the artifact its Design section links (`.claude/skills/screen-from-design` lists
  them), read with the
  `Artifact` tool (`canvas.json`, then the board), never the Claude Docs tools or
  `DesignSync`. If the read is refused or finds no board, say so on the story tagged
  `[ops]`, with the refusal, and pass or fail nothing from memory or an older design.
- `docs/architecture/` for the rule behind a behaviour. `api-contract.md` is how every
  error is shaped; `sessions.md` is how a session is held.

## 3. Build the plan before you touch anything

One row per AC bullet, in a table, plus the edge cases those bullets imply. Show it to the
user before a long pass — it takes ten seconds to read and it is where a misreading gets
caught.

**Every row names the surface it is tested on**: API, web, app, or more than one. A bullet
about a message is tested where a person reads it, not only where it is produced.

### The edge cases worth hunting

Not a generic list: these are the ones that have actually been wrong in this product, and
the AC rarely mentions them.

| Class                    | What to try                                                                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **The unmatched value**  | Input that maps to no option the field offers. The most commonly missing criterion in this repo.                                                         |
| **Empty and too many**   | Zero rows, one row, and more than the design drew. A count of one in a sentence written for many.                                                        |
| **The boundary**         | Exactly at the limit, one under, one over. Two addresses when the cap is two.                                                                            |
| **The same thing twice** | Double-submit a form, replay a token, press the button before the first press answers.                                                                   |
| **A long string**        | A 90-character name, a Yoruba name with diacritics, an address at the length limit. French and Portuguese run 20–30% longer than English.                |
| **Another language**     | At least one non-English locale per pass. English in a non-English screen is expected until its translation ticket lands; a key path on screen never is. |
| **Nothing to say**       | A null phone, an unnamed device, a client that sent no user agent.                                                                                       |
| **The way back**         | Reload mid-flow, press Back, open the same URL in a second tab, sign out in one and act in the other.                                                    |
| **Time**                 | Wait out the access token (15 minutes) and act. Rate limits. A token used twice.                                                                         |
| **Refusal**              | Somebody else's id, a malformed id, an id that does not exist. Each must answer the same as the others where the contract says so.                       |
| **Offline**              | Stop the API mid-flow (`docker compose stop api`) and read what the screen says. Start it again.                                                         |

### What a story about a screen always includes

- **Every layout its codebase owns.** Web: desktop and, where the design draws it, phone
  width. App: phone, tablet portrait, tablet landscape — they are different arrangements,
  so a pass on one says nothing about the others.
- **Keyboard only**, on web: tab to every control, operate it, and watch the focus ring.
- **The keyboard, on a phone**: does it cover the field, or the button under the field.
- **The design's own rules**: 44px targets, no meaning by colour alone, nothing under 12px,
  no em dashes, 24-hour times.

### A story with a demo: one row per screen, layout and state, beside the demo

When the story's Design section names a **Demo:**, the plan has **a row for each screen ×
layout × state the story names, the top included**: the band, title or header the screen
sits under, even when another story built it. A row passes only on **a pair of screenshots
attached to the report**: the product and the demo's route at the same size, with the same
kind of data (a long list beside a long list, an empty state beside an empty state), named
`<screen>-<layout>-<state>-product.png` and `<screen>-<layout>-<state>-demo.png`. Compare
the pair by eye, from the top of the screen to its foot; any difference with no `[ux]`
answer on the story is a FAIL naming both files.

A content row ("Upcoming, Drafts and Past are there") never stands in for one of these. It
checks what the screen lists, not how the screen is drawn, and that is how Events, the
Calendar and Settings passed with tops their demos never drew (sc-39535).

**A side-by-side row not run is not passed.** Whether its driver did not start, the device
was missing or the pass stopped early, a story does not go to Passed QA while any of those
rows is unrun, and never with one under Outstanding items. Either it goes to Failed QA for
what did fail, naming the rows still unrun, or it stays In QA with the blocker in a
`sq qa comment sc-N --to ops --files <pairs taken>` naming each unrun row: no report is
posted on this path, so the `--files` carry the pairs of the rows that did pass, and nobody
shoots them again after the wait. A story labelled `needs ios` does not
pass its iPhone or iPad rows from an Android emulator.

## 4. The environment

**You have a stack of your own, and you never use the developer's.** A developer and a QA
pass on one stack is two people editing the same thing: their suite drops the database you
are reading, your offline test stops the API their suite is running in, and their branch
switch changes the code halfway through your report. So QA lives apart:

- **A worktree at `~/Projects/soirely-qa<n>`**, on the _pushed_ head of the pull request, never
  on a branch the developer has checked out. What you test is what the PR contains, not
  somebody's unsaved edit.
- **Compose project `soirely-qa<n>`**: its own containers, volumes and database, every port
  moved up by N×10000, and `127.0.0.1` rather than `localhost`, so even the browser cookies
  stay apart.
- **Its own bundler (18081 for tester 1) and its own simulators**, `Soirely QA<n> iPhone` and
  `Soirely QA<n> iPad`.

**You are usually started in the developer's checkout, `~/Projects/soirely`. Work in the
QA worktree anyway.** It is the main checkout's sibling, `../soirely-qa<n>`. Your session's
directory does not move, so you point every action at the worktree:

- **Every shell command starts with `cd ~/Projects/soirely-qa<n> &&`.** That includes `git`,
  `docker compose`, `just`, `node .qa/bin/…`, `maestro` and `curl` writing to `.qa/`. A bare
  `docker compose` in the main checkout reaches the developer's stack. A bare `git` reports
  the developer's branch, not what you are testing.
- **Every file you read, write or screenshot is under `~/Projects/soirely-qa<n>/`**, as an
  absolute path. Read the code, the docs and the Maestro flows there, because that is the
  commit under test. The main checkout may be on another branch entirely.
- **Write nothing in `~/Projects/soirely`.** It is somebody else's working tree. That
  includes `.qa/` and new flows.
- **`.qa/` is scratch.** The machine's daily sweep deletes an entry in it once nothing in it
  has changed for 3 days (14 for one under a megabyte), keeping only the harness, anything
  named `untracked-before-main-*`, and entries whose name carries the number of a story
  still In QA under your claim, so name a story's folder after it (`sc<N>`). A report's
  evidence lives on Shortcut: attach it there, never point at a path in `.qa/`.

Before anything else, check that the worktree exists:
`test -f ~/Projects/soirely-qa<n>/.qa/bin/qa-env.mjs`. If it doesn't, run `just qa-env setup --tester <N>`
**once** from the main checkout to create it. That is the one command you run there. Then
carry on from the worktree.

```sh
cd ~/Projects/soirely-qa<n>
node .qa/bin/qa-env.mjs checkout 36          # the PR under test: fetch, check out, rebuild, fresh database
node .qa/bin/qa-env.mjs checkout sc-55       # or by story, when one remote branch names it
node .qa/bin/qa-env.mjs checkout e58c423     # or a commit, such as main before a merge
node .qa/bin/qa-env.mjs status               # what is checked out, and whether it answers
# Docker holds a ghost container for your project? Name another, built from yours (soirely-qa3b), in the worktree's .claude/settings.local.json "env" so every call carries it: SOIRELY_QA_COMPOSE_PROJECT=soirely-qa3b. The next checkout prints the switch.
node .qa/bin/qa-env.mjs scheduler on          # the crontab's timed jobs run on this stack; off stops them (off by default)
node .qa/bin/qa-env.mjs account --json       # a throwaway account, on this stack
node .qa/bin/qa-env.mjs paddle-stub          # Add credits pays in a stub of Paddle.js; keep it running (sc-135113)
```

`paddle-stub` stands in for Paddle's checkout on the web, so a credit pack can be bought with no
Paddle account: it points your stack's web at a stub `paddle.js`, and finishing the checkout posts
the signed `transaction.completed` to your API, so the balance moves as it does for real. Packs
only; a plan still goes through `paddle subscription.created …`. Ctrl-C stops it, and
`docker compose up -d web` puts the web back as it was.

The harness is `.qa/bin/qa-env.mjs`, not `scripts/`, on purpose: `checkout` moves the code
to the commit under test, which may predate the harness. `checkout` starts the database from
nothing every time (`--keep-data` to only migrate); every account in it is yours.

The copy follows `main` by itself: each start of your run replaces it with `main`'s harness
once CI has passed that commit, and says so in the run's opening lines. When the start says it
kept the old copy, test with the commands the copy has, name in your report any command it
lacked, and never copy `main`'s harness in ahead of CI.

From inside the worktree, `docker compose …` and `just psql` reach the QA stack on their
own, because its `.env` names the project. `docker compose stop api` for the offline case stops **your**
API, and nobody else's.

| What     | Where                    | For                                        |
| -------- | ------------------------ | ------------------------------------------ |
| API      | `http://127.0.0.1:18080` | every request                              |
| Web      | `http://127.0.0.1:15173` | the built client, rebuilt by `checkout`    |
| App      | `exp://127.0.0.1:18081`  | `node .qa/bin/qa-env.mjs ios` or `android` |
| Mailpit  | `http://127.0.0.1:18025` | every email the stack sends                |
| Smocker  | `http://127.0.0.1:18088` | every SMS it sends                         |
| Postgres | `just psql`              | confirming what a request actually wrote   |

**Name the environment and the commit in the report.**
`cd ~/Projects/soirely-qa<n> && git rev-parse --short HEAD`, and the PR it came from. A report that does not say what it tested cannot be re-run. The
environment is `QA stack (~/Projects/soirely-qa<n>)`.

**Accounts come from the script, never by hand and never a developer's own.** Addresses are
`@soirely.test`, which can never be delivered to, and timestamped so two passes never
collide. `node .qa/bin/qa-env.mjs account --json` is the machine-readable form, pointed at
the QA stack; `scripts/qa-account.mjs` on its own talks to the developer's.

## 5. The tools, by surface

### The API — curl

Black box, over HTTP, as a client sees it. The suite in `services/api/tests` is the
developer's check and proves something different: it can reach inside the application.

```sh
curl -s -D- http://127.0.0.1:18080/api/health
curl -s -X POST http://127.0.0.1:18080/api/auth/login \
  -H 'Content-Type: application/json' -H 'Origin: http://127.0.0.1:15173' \
  -d '{"email":"…","password":"…"}' | python3 -m json.tool
```

Read the **status, the headers and the body**, and check each against the contract: a
`4xx` carries `detail`, a `5xx` never does, every response carries `X-Correlation-Id`, a
`429` carries `Retry-After`. `docs/architecture/api-contract.md` is the list.

### The web client — a browser driver

Prefer the **Playwright MCP**, which drives a real browser and gives you the accessibility
tree rather than a screenshot to squint at. If its tools are not in this session, it is one
command and a restart. Either way, the address is your own web client (`15173` for tester

1. — `localhost:5173` is the developer's.

**It must run `--isolated`**, so each session has its own browser in memory. Without it the
three testers share one browser profile: the second cannot start it, and if it could, they
would sign each other out.

```sh
claude mcp add --scope user playwright -- npx @playwright/mcp@latest --isolated --viewport-size 1440,900
# or, to attach to a browser you can watch, already on your web client (port 9221 + N):
node .qa/bin/qa-env.mjs chrome
```

Drive it the way a person does — click the control, read the page — and **find elements by
role and label**, never by CSS class. A test that targets `.auth-card h1` passes while the
heading says the wrong thing; one that targets the heading named "Sign in" does not.

To arrive signed in without typing a password: sign in once through the form. The access
token is in memory and the refresh token is an `HttpOnly` cookie, so **there is nothing to
inject** — that is deliberate, and it means a session survives a reload and dies with the
browser context.

With no MCP, fall back to a script — `npx playwright` with a `page.goto`,
`page.getByRole`, `page.screenshot` — and say in the report that is what you did.

### The app — Maestro, on simulators

```sh
node .qa/bin/qa-env.mjs ios [--ipad | --se]              # the bundler, in Expo Go, on the QA phone (or iPad, iPhone SE); shuts the others
node .qa/bin/qa-env.mjs release [--offline] [--ipad | --se] [--link <url>] # a release build of the commit on the simulator, on its first launch
node .qa/bin/qa-env.mjs maestro sign-in EMAIL=… PASSWORD=…        # one flow, on the phone
node .qa/bin/qa-env.mjs maestro sign-in --ipad EMAIL=… PASSWORD=… # on the tablet
node .qa/bin/qa-env.mjs hierarchy [--ipad | --se | --android]    # what is on screen, for writing a flow
node .qa/bin/qa-env.mjs keys off [--ipad | --se | <UDID>]   # no on-screen keys on that booted simulator, as with a hardware keyboard (run after ios)
node .qa/bin/qa-env.mjs keys on [--ipad | --se | <UDID>]    # the full keys back; the next ios also puts them back
node .qa/bin/qa-env.mjs press [--ipad | --se] tab shift+tab space up   # hardware key chords, one at a time, a screenshot after each (CONTRIBUTING.md, "Hardware keys")
```

Never a bare `maestro --device …` on iOS. Maestro's iOS driver answers on one port, so a
run by hand drives whichever tester's simulator started it first; `qa-env.mjs` gives each
tester a port of their own.

On the Mac `release` builds for the simulator (`release --android` for the emulator), with
Xcode and CocoaPods, and takes the better part of an hour the first time. A simulator shares
the Mac's network, so `--offline` stops the stack the app reaches (api, mercure, storage, oidc)
rather than the network: the app's offline state, never iOS's own no-network screens. It records
the first 15 seconds under `.qa/release`, as on Android; judge a splash bullet on that video.
The next `ios` removes the build and starts the stack again.

`ios` keeps running — start it in the background with the longest timeout the tool allows
(`timeout: 7200000`), or the bundler is stopped with it at ten minutes, mid-batch. Restart it
after a `checkout`, or it serves the previous commit. `--se` is the iPhone SE, for an SE bullet
(`maestro`, `batch` and `hierarchy` take it too); never rename simulators for it. Never `just qa-ios` or `just qa-mobile`: those drive the
developer's bundler and whichever simulator happens to be booted.

**Android**, on your emulators `Soirely_QA<n>_Phone` and `Soirely_QA<n>_Tablet`. On a host
without Xcode it is the whole app pass. On the Mac it is the pass for every bullet whose AC
names Android, alone or beside iOS, and an Android-only story is yours to take as much as
qa2's. On the Mac keep one device of your own booted: shut the simulator
(`xcrun simctl shutdown "Soirely QA<n> iPhone"`, `iPad` and `iPhone SE`) before `android`, and run
`android --stop` before `ios`.

```sh
node .qa/bin/qa-env.mjs android [--tablet]               # the bundler, in Expo Go, on the phone (or tablet); stops the other
node .qa/bin/qa-env.mjs maestro sign-in --android EMAIL=… PASSWORD=…  # one flow, on whichever is running
node .qa/bin/qa-env.mjs link 'soirely://oauth/…'          # hand a provider redirect back to Expo Go
node .qa/bin/qa-env.mjs sandbox-return owner-a            # Android: sign the open sandbox page in as owner-a and hand the redirect to Expo Go
node .qa/bin/qa-env.mjs release [--offline] [--tablet]   # a release build of the commit, on its first launch; for offline-from-first-launch or splash bullets
node .qa/bin/qa-env.mjs android --stop                   # the emulator, when the pass is done
```

`android` behaves like `ios`: start it in the background with the same timeout, and restart it after a `checkout`.
Each start switches TalkBack off and prints that it did: partway through a screen-reader pass,
turn TalkBack on again after `android` starts, or a missing announcement is the harness, not the app.
`release` needs no bundler and takes an hour the first time on a machine. The next `android`
removes it. The emulator has no window, so `release` records the launch's first 15 seconds and
prints where: judge a splash bullet on that video, frame by frame, never on a screenshot taken
afterwards. Pull its frames into `"${SQ_RUN_DIR:?export SQ_RUN_DIR=\$(mktemp -d) first}"`, never into `.qa/`: they go when the run
ends, and the video stays until the story passes. With `--offline` it launches only once the emulator reports no network, and stops
with an error otherwise. If your worktree says `unknown command` for any command this skill
names (`release`, `hierarchy`, …), its `.qa/bin` copy predates it, and the start said why it
kept it: name the missing command in your report. An old `android` neither removes a release
build nor turns airplane mode off, and the release build then takes a provider's sign-in
redirect. Never run `setup` part way through a pass for this: it checks out main and rebuilds
the database.
To switch to the tablet, stop it, then run `android --tablet`. Stop the emulator when you
finish, because it holds several GB of memory on a host every other role shares. The app uses
the same `127.0.0.1` URLs as on a simulator, and a flow runs unchanged. A screenshot outside a
flow is `<sdk>/platform-tools/adb -s <serial> exec-out screencap -p > .qa/<name>.png`, where
`<sdk>` is `~/Library/Android/sdk` on the Mac and `~/Android/Sdk` on Linux. Your serial is `emulator-5572`, `emulator-5574`, `emulator-5576`, `emulator-5578` or `emulator-5580` for tester 1, 2, 3, 4 or 5; `android` prints it. Use the
SDK's `adb` and never a bare `adb`: another version knocks the emulator offline.

**Run a mobile story's checks as batches**, one signed-in session per device, never one
Maestro run per check. A cold start (relaunch, bundle, sign-in) costs 30 to 45 seconds; a
check in a batch costs a reload and its own few seconds.

```sh
node .qa/bin/qa-env.mjs account --ready                  # profile complete, owning one organisation
node .qa/bin/qa-env.mjs account --two-factor             # the same, two-factor on; prints TOTP_SECRET
node .qa/bin/qa-env.mjs account --no-organisation        # profile complete, in no organisation
node .qa/bin/qa-env.mjs account --second-owner           # --ready, and a second account an Owner of it (add --two-factor)
node .qa/bin/qa-env.mjs account --role member             # --ready, and a second account joined as owner, administrator or member; a Member reads no events until added with POST /api/events/{id}/people
node .qa/bin/qa-env.mjs batch <name> <check>… EMAIL=… PASSWORD=… [TOTP_SECRET=…] [SSO=true] [KEYTO=off] [--lang en,es] [--ipad | --se | --android]
node .qa/bin/qa-env.mjs batch <name>-<check> <check> --cold EMAIL=… PASSWORD=…   # one check alone, cold
node .qa/bin/qa-env.mjs code EMAIL=… TOTP_SECRET=…        # the next code, for a two-factor sign-in on the web
node .qa/bin/qa-env.mjs paddle subscription.created ORG=… [PLAN=enterprise] [INTERVAL=year] [DECLINED=true]   # a paid plan, without the checkout
node .qa/bin/qa-env.mjs plans enterprise=contract       # sell a plan by contract (or self_serve) until the next setup
node .qa/bin/qa-env.mjs whatsapp-delivered [ID=…] [STATUS=delivered]   # keep the newest WhatsApp code on WhatsApp
node .qa/bin/qa-env.mjs mail-delivered [MESSAGE=…] [EVENT=delivered|bounced|complained|blocked] [ADDRESS=…]   # report the sent emails as SES would; blocked is a refusal by SES's own global list
node .qa/bin/qa-env.mjs mail-reply TO=<the notice's Reply-To> FROM=<the guest> TEXT='…' [ID=…] [SPAM=FAIL]   # a guest's reply by email; the same ID again is a replay
```

**Real push on the Android emulator** (`checkout <target> --real-push`). Every QA stack sends push
to Smocker's `/expo`, so a pass proves what the server sent, not what a phone shows. Use the flag
only for a story whose AC or "Where it is tested" names the emulator's real push. The stack then
sends through Expo for that checkout only: the next `checkout` without the flag is back on
Smocker, and `status` prints `https://exp.host` on its Push line while it lasts. Build the
emulator's release build after it (`release`), allow notifications when asked, and the push
reaches the emulator's shade. The machine needs `~/.soirely/qa-lan-push.env` with `EAS_PROJECT_ID`
in it, and the Firebase file at `~/.config/soirely/google-services.json` (tolu-linux today). With
any of the three missing, the checkout stops before it changes anything and says which; it never
falls back to Smocker, so a row is never passed on the mock. An iOS simulator has no real push.

**Billing on a QA stack** answers from Smocker's Paddle mocks, and a fresh stack sells its
contract plans self-serve, so checkout and upgrade preview work with no catalogue published by
hand. `paddle <event> ORG=<name or id>` signs and posts `subscription.created`, `.updated`,
`.canceled` or `transaction.completed` to the stack's webhook, priced from the catalogue in the
organisation's currency (`AMOUNT=`, `CURRENCY=` to set them). `PLAN=` defaults to
`enterprise` and must be a plan in the current catalogue, or nothing is posted. Each organisation has one
subscription, so later events move the same one. `DECLINED=true` makes it a subscription
whose card is declined: a switch to yearly then shows the refused-payment state. Later events
without `DECLINED` follow the organisation's declined subscription, so a cancel reaches it; pass
`DECLINED=false` to replace it with a card that pays.
`plans enterprise=contract` publishes a plans version selling it by contract, for "Sold by
contract" and the founding price; `setup` sells it self-serve again. Paddle's tax preview
taxes GB, NG, FR, ES and PT at a fixed rate; any other country, such as US, gets Pricing's
"plus VAT" form.

A check is a file in `apps/mobile/.maestro/checks/` (its README says how one is written).
A batch launches Expo Go once, signs in only when it is not already signed in as that account
(another one is signed out first), and reloads the bundle before each check, so each starts
clean with the session kept. A failing check does not stop it: it ends listing every check as
passed or failed, with every screenshot in `.qa/<name>/`. **Re-run a failure alone with
`--cold`** before reporting it, to tell a check the batch broke from a product that is broken.
`--lang en,es` runs every check in each language, switched through the account, with one
sign-in. A two-factor account is signed in with codes the harness makes as they are typed:
pass its `TOTP_SECRET` as you pass its password, and compute and type none yourself. Two
sign-ins inside one 30-second step wait for the next, as the API refuses a code it has used.
Pass `SSO=true` when the account's email is at a company domain signed in through its identity
provider: the sign-in then waits for the single sign-on handoff and fails loudly if it never comes.
Leave it off for any other account.
Pass `KEYTO=off` on Android to close a keyboard left up before each check starts; `KEYTO=on`
or none leaves it alone, iOS ignores it, and any other value is refused.
On the web, where no batch types for you, `code` prints the next code to type, waiting for
a fresh step if a batch has just used this one; type it at once, as it lasts the rest of its step.

Flows live in `~/Projects/soirely-qa<n>/apps/mobile/.maestro`, one per outcome, reach the bundler as `${METRO_URL}`
and Mailpit as `${MAILPIT_URL}` (the harness passes both), and **target `testID`** rather than
prose — a flow that taps `"Sign in"` taps whichever one it finds first and breaks in
Spanish.

**The steps every pass repeats are shared flows: use them rather than write them again.**
Each runs alone on a signed-in phone (`qa-env.mjs maestro <name>`) or as a step inside your
own flow (`- runFlow: open-settings.yaml`), without relaunching Expo Go or signing in:

| Flow                       | Leaves the app on                |
| -------------------------- | -------------------------------- |
| `sign-out`                 | the sign-in screen               |
| `open-settings`            | Settings                         |
| `open-switcher`            | Your organisations               |
| `open-create-organisation` | the Create an organisation sheet |

**A check needing a flow the repository lacks** writes it in `apps/mobile/.maestro/`, named
for its outcome and never `_tmp-`, and posts it to `[ops]` on the story under test with the
flow's whole contents in the comment, for ops to commit. That is the part of a QA pass that
survives it: a flow left only in your worktree is lost at the next checkout.

**Before you send a check under `checks/`**, list the other checks that shoot any of its
`takeScreenshot` names, with `c` the check you are sending:

```sh
grep -hoE "takeScreenshot: *[^ ]+" "$c" | sort -u | grep -rnFf - apps/mobile/.maestro/checks/ | grep -v "^$c:"
```

Rename any name another check uses for a different view: two views under one name
overwrite each other in a layout's shots folder. A name repeated for the same view is
fine. Nothing printed means every name is the check's own.

Maestro needs a Java runtime (`brew install --cask temurin@21`). Rotating a simulator is
`xcrun simctl` — and **the three layouts are three arrangements**, so test the tablet in
both orientations rather than assuming.

What a simulator cannot show you: the Keychain across a real reinstall, a real network
drop, and anything about performance. Say so rather than implying it was covered.

**What Maestro will do to you.** Each of these was mistaken for a product failure while
these flows were being written, and each cost a run:

| It looks like                                                            | It is                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Signed in as" not found, on a screen that says "Signed in as QA Tester" | Text is matched as a WHOLE regex. Write `Signed in as.*`.                                                                                                                                                                                                                             |
| Two empty fields and a refusal                                           | A flow's own `env:` defaults shadow the values passed with `-e`. Declare no defaults.                                                                                                                                                                                                 |
| Text typed on top of other text                                          | `eraseText` clears 50 characters unless told otherwise, and `openLink` reaches a route without remounting the screen. Erase generously; a batch's reload remounts it.                                                                                                                 |
| Every element on the screen missing at once                              | An iOS dialog is over the app. "Save Password?" is turned off by `ios`: run it again if a batch says so.                                                                                                                                                                              |
| A check listed as "a driver crash", then the rest run on                 | Maestro's iOS driver died. Killed, it ends Maestro at once and the batch resumes straight away; answering 500 and hanging, it says nothing for five minutes, then the batch stops Maestro. Either way the batch runs the checks it never reached; re-run the crashed one alone, cold. |

**So: a failing flow is not a failing product until the screenshot says so.** Open the
failure screenshot before writing anything down. Of the first five failures these flows
produced, four were the flow and one was real — and the real one was only visible in the
picture: a password field holding nine characters of a twenty-eight character password,
because a controlled `TextInput` re-renders between keystrokes and drops what it does not
catch. No test caught that; no reading of the code caught it; a screenshot caught it.

### Screenshots

Into `~/Projects/soirely-qa<n>/.qa/`, which is gitignored. `xcrun simctl io "Soirely QA<n> iPhone" screenshot .qa/<name>.png`
for a simulator — never `booted`, which is whichever simulator answers first, the driver's own screenshot for a browser.

- **Every failure, always.** A failure with no picture is an opinion.
- **Every side-by-side row's pair**, product and demo, named as section 3 says.
- **The main state of each surface that passed**, so the report shows what was looked at.
- Name them for what they show: `.qa/web-sign-in-refused.png`, not `.qa/shot1.png`.

## 6. How to judge a result

- **PASS means observed.** Not inferred from the code, not "the unit test covers it". If
  you did not see it, it did not pass.
- **Check the harness before blaming the product.** Most first failures are the flow, the
  selector or a dialog in the way. The table above is the local version of that.
- **Reproduce a failure before reporting it.** Twice. A failure that happens once is
  reported as flaky, with both outcomes and what differed — which is more useful than a
  confident FAIL that nobody can reproduce.
- **A failure is four sentences**: what you did, what the AC says should happen (quote it),
  what happened instead, and where the evidence is.
- **"Not testable yet" is a real answer.** No screen, no endpoint, a dependency that does
  not exist. Never a pass, never a failure: a line under Outstanding items saying which
  criterion is unverifiable and why. A side-by-side row against a demo is the exception:
  unrun, it holds the story back from Passed QA (section 3).
- **A bullet only a real device, a person or production can show is owed.** Soirely has
  no manual tester for now (owner, 10 Dec 2026, sc-146500). Run every other bullet on the
  stack, simulators, emulators and browser you have. A bullet that asks for a real phone,
  a call, text or email to a real number or inbox, a real card, or production is owed; a
  bullet that names a simulator, an emulator or a QA stack is run there. Each owed bullet
  goes under **Outstanding items**, word for word, after `Owed (real device):` or
  `Owed (production):`, with what it needs (a real iPhone, a real Android phone, a computer
  with WhatsApp signed in, a real SIM or inbox, the owner's console, production). An owed
  bullet is never a PASS and never a FAIL. Then:
  - At least one bullet ran and every bullet that ran passed: **Passed QA**. With any
    bullet `Owed (real device)`, add `sq qa label sc-N --add "device owed"`. With any
    `Owed (production)`, tell the product manager, who moves it to Waiting On Owner:
    `sq qa comment sc-N --to pm --text "Passed with bullets owed to production"`.
  - A bullet that ran failed: **Failed QA**, as always, with the owed bullets listed too.
  - No bullet could run: post no report. Leave it In QA and say why in
    `sq qa comment sc-N --to pm`.
  - An iPhone or iPad bullet is never owed for want of Xcode: `needs ios` still sends the
    story to a tester who has it. A side-by-side row against a demo is never owed.
- **Separate a broken criterion from a doubt.** A criterion that is not met is a FAIL.
  Something that works as specified and is still wrong — a confusing sentence, a state
  nobody designed — is an outstanding item, not a FAIL. Both go in the report.

## 7. The report

The house format, which is the one everybody here reads. Exactly these sections, in this
order, and **nothing else**:

```markdown
Tested on the QA stack (`~/Projects/soirely-qa<n>`), PR #36 (`feature/sc-55/…`) at `1a8b4cc`.

Test URLs:

http://127.0.0.1:15173/sign-in
http://127.0.0.1:18080/api/auth/login
app: Expo Go on Soirely QA<n> iPhone and Soirely QA<n> iPad

Test description:

sign in with the right password
sign in with the wrong password
exceed the sign-in limit
assert the session survives a reload and ends on sign-out

Test results:

Signing in with the primary address and the right password reaches the product - PASS ✅
A wrong password and an unknown address give the same message - PASS ✅
Exceeding the limit says when to try again - FAIL ❌ — the banner reads "Try again at NaN:NaN" when the API answers without `Retry-After` (see web-sign-in-locked.png)
A reload keeps the session without a sign-in screen - PASS ✅
Signing out ends it, and the devices list loses the row - PASS ✅

Screenshots and docs:

web-sign-in.png
web-sign-in-refused.png
web-sign-in-locked.png
mobile-signed-in.png

No outstanding items.
```

The conventions that matter:

- **One line per criterion**, in the AC's own words where possible, then ` - PASS ✅` or
  ` - FAIL ❌`. A FAIL carries the reason on the same line and names its screenshot.
- **An edge case is labelled**: `(edge case)` at the start of the line, so nobody reads a
  failure against something the AC never asked for as a broken criterion.
- **`No outstanding items.`** when there are none — the line is the signal that the author
  looked. Otherwise `Outstanding items:` and one line each.
- **Emoji nowhere else in this product.** This format is the exception, because it is how a
  reader scans a hundred lines of results in Shortcut.

## 8. Posting it

One command, with the report verbatim on stdin:

```sh
cd ~/Projects/soirely-qa && sq qa report sc-55 passed --files .qa/web-sign-in.png .qa/mobile-signed-in.png < .qa/report.md
```

It uploads the screenshots first, because a comment that names a screenshot nobody uploaded
is a dead end, then posts the report, moves the story to **Passsed QA** or **Failed QA**
(three s's — Shortcut's spelling), and sets `qa passed` or `qa failed`, dropping `needs qa`
on a pass and keeping every other label. A story you claimed always leaves `In QA`,
whichever way the pass went. Leaving it there means the other testers treat it as taken
until the claim goes stale. It refuses a story you have not claimed. The one exception is a
pass whose only gap is a side-by-side row that could not run and nothing failed: post no
report, leave the story In QA, and tag the blocker `[ops]` with the pairs taken attached
(sections 2 and 3).

A follow-up pass on a story already passed is not a report: post it with
`sq qaN comment sc-N --to pm --files …`, which uploads the screenshots the same way.

Then **tag what needs another role** — one `sq qa comment sc-55 --to <role>` per Outstanding
item that someone else has to decide or fix: `[pm]` for an undecided behaviour, `[ux]` for a
missing state on an artboard, `[dev]` for a question about the build. See `role-comments`.
**End each device pass by closing what it opened**: stop the background `ios` or `android`
command (it is the bundler), or run `node .qa/bin/qa-env.mjs ios --stop`, which stops only
the bundler on your own port. Never `pkill -f qa-env.mjs`: it matches every tester's
bundler. Then the device, with `node .qa/bin/qa-env.mjs android --stop`
or `xcrun simctl shutdown "Soirely QA<n> iPhone"` (and `iPad`, `iPhone SE`). A bundler left running
holds your worker as busy, and an emulator holds several GB.
Finish with `sq qa done <id> --note "<one line>"`; the note is what your next run on the
story sees.

| State              | Who moves it there                                     |
| ------------------ | ------------------------------------------------------ |
| In Progress        | the developer, when it claims the story                |
| In Review          | the developer, when the PR is open and green           |
| Passed Code Review | the lead, passing the pull request                     |
| **Ready For QA**   | **the developer, after the lead's pass and the merge** |
| **In QA**          | **you, when you claim it**                             |
| **Passsed QA**     | **you**                                                |
| **Failed QA**      | **you**                                                |
| Done               | the user, after a merge. Never you.                    |

If `report` says a state has gone missing, the screenshots and the report are already
posted, so do not post them again:

- leave the story in the state it is in,
- label it with `sq qa label sc-55 --add "qa passed" --remove "needs qa"` (or
  `--add "qa failed"`) — both labels exist already, so use those two spellings rather than
  creating a third; the other labels are kept,
- and say in your reply to the user that the state does not exist and that adding it is
  **Settings → Workflows** in Shortcut.

Never move a story to **Done** — that is the user's, after a merge — and never merge
anything.

## A plan for a person

**Off for now.** Soirely has no manual tester (owner, 10 Dec 2026, sc-146500): sq makes no
plan item, offers a story labelled `manual qa` or owned by a listed tester to you, and
refuses to add `manual qa`. Bullets only a person can show are owed instead (section 6).
What follows is how it works once manual testing is back on (`MANUAL_TESTING` in
`tools/queue/soirely_queue/roles.py`).

A person on the QA team tests whole stories too, on their own phone and laptop, and they are
new to writing test plans. `manualTesters` in `agents.json` lists them by Shortcut mention
name, such as `@tester-one`, with the machine their stack runs on. A story they own,
or one reaching Ready For QA labelled `manual qa`, is theirs: sq never offers it to you to
test, and comes to you as a `plan` item instead. A plan comes after your inbox and before a
new story, and never by stopping a pass you are in.

**Writing the plan.** Plan; do not test, and do not claim the story.

1. **Their stack runs latest `main`, never a story's merge commit.** It is one stack for
   every story they have open, and a story reaches Ready For QA only once merged, so `main`
   holds them all. It is served on the machine's network address (`QA_LAN_ADDRESS`), so
   their phone and laptop reach it. From your checkout:
   - No `~/Projects/soirely-qa-lan` yet: `node scripts/qa-env.mjs --tester lan setup`, once.
     It starts from an empty database.
   - `git -C ~/Projects/soirely-qa-lan fetch -q origin`, then compare
     `git -C ~/Projects/soirely-qa-lan rev-parse --short HEAD origin/main`. When they
     differ, `node scripts/qa-env.mjs --tester lan checkout --keep-data`: no target is
     `main`. When they match, leave the stack as it is: no checkout and no rebuild.
   - Always `--keep-data`. A checkout without it drops the database, and with it the
     accounts a plan they are still working through gave them.
   - The story's merge commit must be in it:
     `git -C ~/Projects/soirely-qa-lan merge-base --is-ancestor <merge commit> HEAD`. When
     it is not, write no plan, and ask `[ops]` on the story why `main` lacks it.
   - The stack moves only here, when you write a plan. A checkout restarts the API and,
     with step 3, the bundler under them for a few minutes, even mid-pass: note the time
     it finished for the comment.
2. **Make every account the plan needs, new for this plan**, with the harness in their
   worktree, which step 1 left at latest `main` like the API it talks to:
   `node ~/Projects/soirely-qa-lan/scripts/qa-env.mjs --tester lan account` (`--ready` for a
   complete profile owning an organisation, `--two-factor` when the AC needs it). Never its
   `.qa/bin` copy, which nothing brings forward, nor your own worktree's, which may be at
   an older commit. One per part the AC names (the organiser, the member they invite, the
   guest), with the data each step starts from already made. Never hand them an account
   from another plan, or one that two of their stories share.
3. **The bundler for their phone.** After a checkout,
   `node ~/Projects/soirely-qa-lan/scripts/qa-env.mjs --tester lan serve` restarts the
   bundler, left running after your run ends, and prints the Expo Go link and the path of
   its QR code image. Without a checkout, re-run it only when the bundler does not answer:
   the Expo Go link with `http://` for `exp://`, plus `/status`, answers
   `packager-status:running`. The QR code stays at
   `~/Projects/soirely-qa-lan/.qa/expo-go-qr.png`.
4. Post **one comment** to them, `sq qa comment sc-N --to @name`, a beginner can follow
   without asking:
   - **What it runs**: `main` at its short commit, from
     `git -C ~/Projects/soirely-qa-lan rev-parse --short HEAD`, so a FAIL is traced to the
     code it ran. When step 1 moved the stack, the time it restarted: a step of another
     plan that failed in those minutes is re-run, not reported as a FAIL.
   - **Where to open it**: the web address, the Expo Go link `serve` printed and its QR code
     attached with `--files`, and Mailpit's address for emails.
   - **The certificate, once per person.** The stack serves https from a CA made on this
     machine, which `--tester lan status` names (`~/.soirely/qa-lan-ca/ca.crt`). In your
     first plan to them, or when `checkout` printed "a new CA", attach that `ca.crt` (never
     `ca.key`) with `--files` and give the steps:
     - **Mac**: open `ca.crt`, so Keychain Access adds it to the login keychain; double-click
       "Soirely QA LAN CA (<host>)", open Trust, set "When using this certificate" to Always Trust,
       close the window and enter the Mac password.
     - **iPhone or iPad**: AirDrop or email `ca.crt` to it and open it; Settings › Profile
       Downloaded › Install; then Settings › General › About › Certificate Trust Settings,
       turn on "Soirely QA LAN CA (<host>)".
     - Write `<host>` out as this machine's name, from `hostname`, so they match the exact
       words they see.
     - Then the web address opens in Safari with no warning. A warning means the
       certificate is not trusted yet: they stop and say so, and report no FAIL.
     - **An Android phone installs no certificate.** Android apps ignore a CA the user
       installed, so for the app they open the **Android** line `serve` printed (plain http
       for the API, Mercure and the sign-in sandbox only) in Expo Go. The web steps still
       need the CA in the phone's browser.
   - **The accounts**, one line each, ready to copy: what it is for (which steps, on which
     device), the email, the password, and, for a two-factor account, its `TOTP_SECRET` as
     the setup key to add to an authenticator app by "enter a setup key". Say where any
     code the steps ask for arrives (Mailpit's address, or Smocker's for an SMS), and that
     these are test accounts on their stack only. A step that needs an account they do not
     have is a plan they cannot finish.
   - **Each AC line as numbered steps**: what to tap or type, then "You should see: …" in
     the words the screen uses. One step per action.
   - **The edge cases the AC implies** (section 3), as steps of the same shape.
   - **The layouts and the one locale** to check, and how to switch to each.
   - **The screenshots to attach**: which step, and what must be in the frame.
   - **How to report**: a comment starting `[qa] (from @name)`, `PASS` or `FAIL` per step.
   - The last line, alone: `QA claim: @name`. It marks the story theirs, so a Failed QA
     retest goes back to them, and their `[qa]` comments to you.
5. `sq qa done`. Their questions come back to you as inbox items: answer each in its
   thread, plainly, with the exact step and what they should see. Never take the pass over.

**Handing a story you claimed to a person** is off for now. Never give a story back for a
person: test what you can, and list the rest as owed (section 6). Once manual testing is
back on, add `manual qa` with `sq qa label sc-N --add "manual qa"`, then give it back with
`sq qa unclaim sc-N --text "<why a person has to test it>"`. It goes back to Ready For QA,
and a plan item follows.

## 9. Re-testing after a fix

- **A new comment, never an edit.** The old report is the record of what was broken.
- Open it with what changed: the commit, and the previous run it answers.
- **Re-run the whole plan**, not only the failure. A fix moves things; the regression
  bullet at the end of the AC exists for this.

## 10. Before you report back

- [ ] Every AC bullet has a line in Test results, or a line under Outstanding items saying
      why it could not be tested.
- [ ] Every FAIL has a screenshot, and every screenshot named in the comment was uploaded.
- [ ] On a story with a demo, every screen × layout × state row, top included, has its
      product and demo pair attached, and none is under Outstanding items on a pass.
- [ ] Every surface the story touches was actually opened — including each layout.
- [ ] One non-English locale was looked at.
- [ ] The environment and the commit are named at the top.
- [ ] The story was moved, or you said why it could not be.
- [ ] You worked in `~/Projects/soirely-qa<n>`, against the QA stack, and the report says so.
- [ ] You changed no source file. `cd ~/Projects/soirely-qa<n> && git status` is clean apart
      from `.qa/` and any new Maestro flow, and nothing of yours is in `~/Projects/soirely`.

Then tell the user, in two or three lines: pass or fail, the count, the one thing most
worth their attention, and the story link.
