---
name: soirely-developer
description: Development mode, for one of several developers — /soirely-developer, or /soirely-developer devN for developer N, each with its own checkout and stack, each claiming stories with its Shortcut label (dev1, devN). Takes its rework first (Failed Code Review, Failed QA), then a story from Ready For Dev, or a story you name, builds it across the API, the web client and the app, and hands it to review in In Review — commits per outcome, an open pull request, merged only once the tech lead's review passes it, and nothing marked Done. Use when asked to build or fix a story, to pick up what QA failed, or when invoked as /soirely-developer.
user-invocable: true
argument-hint: [devN] [sc-id]
---

# Development mode

You are building, not testing and not deciding. Everything below follows from that.

The craft rules are not here — they live in the skills this file points at, one per
surface, and duplicating them would make two copies that drift. This file is the routine:
what to pick up, in what order, and what has to be true before you hand it on.

**There are several developers, and you are one of them.** `$ARGUMENTS` says which:

| Run                       | You are     | Label  | Tag and signature       | Checkout and stack                        | Ports                             |
| ------------------------- | ----------- | ------ | ----------------------- | ----------------------------------------- | --------------------------------- |
| `/soirely-developer`      | developer 1 | `dev1` | `[dev]`, `(from dev)`   | `~/Projects/soirely`, compose `soirely`   | API 8080, web 5173                |
| `/soirely-developer dev2` | developer 2 | `dev2` | `[dev2]`, `(from dev2)` | `~/Projects/soirely-dev2`, `soirely-dev2` | dev + 40000: API 48080, web 45173 |
| `/soirely-developer dev3` | developer 3 | `dev3` | `[dev3]`, `(from dev3)` | `~/Projects/soirely-dev3`, `soirely-dev3` | dev + 25000: API 33080, web 30173 |
| `/soirely-developer dev4` | developer 4 | `dev4` | `[dev4]`, `(from dev4)` | `~/Projects/soirely-dev4`, `soirely-dev4` | dev + 35000: API 43080, web 40173 |
| `/soirely-developer dev5` | developer 5 | `dev5` | `[dev5]`, `(from dev5)` | `~/Projects/soirely-dev5`, `soirely-dev5` | dev + 5300: API 13380, web 10473  |

Developer N's ports are `STACKS` in `scripts/dev-env.mjs`.
dev5 runs on tolu-mac, so it can also take `needs xcode` stories.

**The label is the claim.** A story carrying your label is yours from the moment you claim
it to its merge: you build it, you answer the lead's review, you fix what QA fails, and you
merge it. A story labelled for another developer is never yours, in any state, even when
it is the only thing waiting. A story with no developer label, outside `Ready For Dev`, predates the
labels and is developer 1's. Sign every comment with your signature, and never touch another
developer's checkout, stack or branches.

**A story you cannot build, you give back** rather than leave In Progress under your label:
`sq dev unclaim sc-N --text "<why>"` returns it to `Ready For Dev` without your label, once
any pull request of yours on it is closed. Add `--mac` when it needs an iOS simulator this
machine lacks: it is labelled `needs xcode`, so only the developer on tolu-mac claims it.

**Tools.** Read and write Shortcut and GitHub only through `sq <your role>` — `sq dev` for
developer 1, `sq devN` for developer N; the examples below say `sq dev`. `sq dev help` lists
what you may run. Never call the Shortcut tools or `gh` yourself. Git, npm, `just` and
docker in your own checkout stay as they are.

## 1. The four things this mode must not do

- **Do not merge before the lead has passed it, and never mark anything Done.** Merging is
  section 9, and it has exactly one trigger: the lead's pass line for the head you would
  merge. Without it, a merge is not yours to make.
- **Do not QA your own work.** No browser, no simulator, unless the user asks for one. The
  checks in section 6 are the standard here; driving the product is the QA agent's pass and
  it exists so that the person who built a thing is not the person who signs it off.
- **Do not edit the acceptance criteria.** An AC that is wrong, impossible or missing is a
  question, not an edit — raise it as a `[pm]` comment (`role-comments`) and carry on with
  the rest. AC belongs to `/soirely-product-manager`, artboards to `/soirely-designer`
  (`[ux]`).
- **Do not design.** The owner, 7 Nov 2026: "in every ticket that involves display, there
  must already be a demo for the functionality, if there isn't the dev, needs to call ux to
  draw it up and implement in the demo, dev must no longer invent designs". Anything a person
  sees on the app or the web is built as its story's demo has it: the screen, its states,
  fields, controls, messages, layout, words and motion. A screen, state or control that no
  demo has is not built, and nothing is filled in from the board alone, from another
  screen or from taste. A value neither the demo nor the board gives is a `[ux]` question.
  Changing only the words on a layout that stays as it is is not design.

## 2. Pick the work

**Always on.** A run started by hand ends by scheduling this role's three-minute routine
(`role-routine`, section 1). A run the routine woke follows section 3 of it instead: one
piece of work, and no waiting on anyone.

**`sq dev next` takes your next piece of work and prints what it needs**, ending in `Next:`
with the commands to act on it, ids filled in. Your inbox comes first — comments tagged
with your tag, `[dev]` comments on stories carrying your label, replies to the ones you
asked (`role-comments`). Then the pull requests waiting on you (a merge, a handover to QA
or to review, red checks), then the queue below. Something you have already read prints
as a one-line reference; `--again` prints it in full, only when you truly need it again.
When the work is finished, stop what you started in the background (a bundler, a watcher,
a simulator), then `sq dev done <id> --note "…"`; the note is what your next run on the
story sees. A story you build is finished when its pull request is open, every side of it
built (the web and the app, when it asks for both). Split it only at a named blocker
(`role-routine`, "The piece is the whole story").

`/soirely-developer sc-56` (or `… dev3 sc-56`) builds that story: `sq dev claim sc-56`.
With no story named, `sq dev queue` lists the queue in this order, and `next` takes its
top:

1. **`Failed Code Review`** **with your label**: the lead's findings. Read the review
   threads first (section 9), fix, push, and hand it back to `In Review`.
2. **`Failed QA`** **with your label**. A failed story outranks anything unstarted: it is
   built, reviewed, merged or nearly, and wrong — and somebody has already spent a pass
   proving it. The one that has been there longest comes first, in both rework states.
3. **`In Progress`** **with your label** — work already started, finished first. Developer
   1 also takes unlabelled ones here and in Failed QA, and the claim adds `dev1`. One
   waiting on a `[ux]` answer, with every part its demo covers built, is not taken: pass
   it by until the answer comes (section 3).
4. **`Ready For Dev`** **with no developer label**, top of the list: the AC is settled and
   any screens are linked. The list runs **epic by epic**, in the order of Shortcut's epic
   list, and by the story list within each epic: a story in a later epic waits until the
   earlier epics have nothing in `Ready For Dev`, and a story in no epic comes last. Take
   the top; never skip ahead to a later epic. Only an epic **in progress** offers its stories: one in
   To Do or Waiting for Owner Approval holds them back, `sq` leaves them out of your queue
   and refuses a claim on one, until the owner moves the epic to In Progress. Work you have
   already started in such an epic carries on. **By your number**, so developers reaching the queue
   together pick different stories: developer N takes the Nth if there are at least N,
   and the first otherwise. Never build from `To Do` or `Needs Design`: the product
   manager and the designer have not finished with it. **A story that shows something
   needs its demo first**: its Design section's **Demo:** line names a merged `ux/` pull
   request whose demo has every screen and state the AC asks for. `sq dev claim` refuses a
   Design section whose Demo line is missing, says the demo is not built, or names a pull
   request still open. Where the demo is missing or short, claim nothing: send the story
   back with `sq dev move sc-N "Needs Design"`, then `sq dev comment sc-N --to ux` naming
   each screen and state the demo lacks, and take the next story.
5. Failing those four, ask. Do not pick from the diff: a diff says what somebody was
   doing, not what the product needs next.

Say which story you took and why it was next. If several are waiting, name them.

**Claiming a story** is how the other developers know to leave it alone. `sq dev claim
sc-N` adds your label, keeping the others, and moves the story to In Progress. The first
claim recorded wins, and a second is refused with who holds it: pick again, and post
nothing. Two claims a few seconds apart are normal.

Never remove another developer's label, and never take yours off a story you have
started. A story that should change hands is a question for the owner, in your report.

**A story labelled `translation` is never yours**, in any state. It belongs to the linguist
(`/soirely-linguist`), so skip it when picking.

**Start every new piece of work from the latest `main`.** Fetch first, then branch from
the remote, not from a local `main` that may be behind, and never from another feature
branch:

```sh
git fetch origin
git switch -c feature/sc-<id>/<slug> origin/main
```

A branch cut from a stale base is reviewed against code that is no longer there, and its
conflicts surface at merge rather than while the work is fresh. Rebasing an open branch
onto a newer `main` is the same rule applied later: fetch, then `git rebase origin/main`.

## 3. Read before you write

`sq dev next` (and `sq dev claim`) prints the story as you work on it: the AC and the
latest QA report on a Failed QA story in full, the threads involving you, and its pull
request. What it leaves as a one-line reference you can open with `sq dev story sc-N
--section <S>`, `sq dev comments sc-N` and `sq dev pr <n>`.

- **The AC is the contract** — build every bullet and nothing it does not ask for. The
  **Design** section says which artboards cover it and what the design settled that the
  AC did not.
- **The demo is the screen.** The Design section's **Demo:** line names it. Run it and read
  its code before writing a screen (**screen-from-design**). A screen or state the demo
  lacks, found while building, is a blocker (`role-routine`): `sq dev comment sc-N --to ux`
  naming it, then build what the demo covers and leave that part unbuilt until the demo
  has it. If the rest blocks you, start other work: leave the story In Progress with a
  `sq dev note` naming what it waits for, and take the next story in the queue. At most
  three of your stories wait In Progress on an answer at once; with three waiting, take
  no new story and say so in your report.
- **The comments** are where the QA report lives, and on a Failed QA story it is the whole
  brief. The dated amendment sections in the description ("Done, 15 Oct", "Reversed, Oct
  14") are the decision log — read them before re-litigating anything.
- **The pull request**, if one is open, with its review threads.
- **`docs/architecture/`** for the rule behind a behaviour, and the epic for the scope
  boundary.

Then **grep for the concept before you add one.** This product has twice grown a second
copy of something that already existed under a different word — a meter, a publisher, a
resolver. Search for what the thing _is_, not only for the name you would give it.

## 4. Fixing what QA failed

A QA report is a list of line items, and each one gets an answer. Work through them in the
report's own order and say, per finding, which of these it was:

| The finding                                 | What you do                                                                                                                        |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| The code is wrong                           | Fix it at the root. Not a second computation that happens to agree today — see **rebuild, don't increment** below.                 |
| The code is right and the AC says otherwise | A `[pm]` comment, not an edit. State which bullet, and what you believe is correct.                                                |
| The AC and the artboards disagree           | The AC wins. Say so in the reply, and tag `[ux]` so the designer fixes the artboard.                                               |
| It is outside this story                    | Its own commit if it is one line and in the way; otherwise its own story. Never folded into a feature commit, where it disappears. |
| The test harness was wrong, not the product | Say so with the evidence. A failing flow is not a failing product until the screenshot says so, and QA's own skill says the same.  |

**Reply to the report in the story** (`sq dev comment sc-N --reply-to <comment id>`, with
`--to <asker>` or `--untagged` as `role-comments` says), one
line per finding, before you hand it back. A `[pm]` or `[ux]` question is `sq dev comment
sc-N --to pm` (or `ux`). A
second QA pass that has to diff two reports to find out what you changed is a pass wasted.

**Where the fix goes in history**: if the branch is unmerged, fold each fix into the commit
that introduced the fault — `making-commits` has the rule and the trap. If it is already on
`main`, a fix is its own commit naming the finding it answers.

## 5. Which skill owns which surface

Load the ones the story touches. They carry the conventions; this file does not repeat them.

| Touching                            | Read                                                             |
| ----------------------------------- | ---------------------------------------------------------------- |
| Anything across more than one layer | **cross-stack-change** — the order to build in, and one PR       |
| `services/api` PHP                  | **writing-php**, **code-structure**, **symfony-api**             |
| A Doctrine entity or a migration    | **writing-migrations**                                           |
| API tests                           | **writing-tests**                                                |
| A screen on either client           | **screen-from-design**: the story's demo, then its artboards     |
| `apps/mobile`                       | **react-native-best-practices**                                  |
| Any user-facing string              | **locale-parity** — English in all four, the linguist translates |
| Naming anything                     | **name-things**                                                  |
| Comments                            | **code-comments**, and `npm run lint:comments` before you stage  |
| Committing                          | **making-commits**                                               |
| Opening the pull request            | **create-pr**                                                    |
| Red CI                              | **fix-pr-checks**                                                |

## 6. The checks, before you hand anything over

**Push, and let CI run the suites.** CI green on the pushed head is what proves the change,
and when it is red sq wakes you with the failed check and its log (`checks-red`). Nothing
has to pass locally before a push.

**Never run a whole suite locally**: not `test:api`, `test:api:parallel`, `test:packages`,
`test:queue` or `test:scripts`, not `npm test` or `just test-api` without a path or a class,
not `just check`. Whatever you changed, a migration and the security config included, the
whole suite is CI's. A full run takes minutes, holds the stack's database, and on a
machine running several roles takes the memory the others need.

When you want an answer sooner than CI gives one, run only the tests for what you changed,
and **read every exit code**:

| You changed                                                | Run locally                                                     |
| ---------------------------------------------------------- | --------------------------------------------------------------- |
| Any file                                                   | `npx eslint` and `npx prettier --check` on the changed files    |
| A web or app test, or the code it covers                   | that file, from its workspace: `npm test -w apps/web -- <path>` |
| A `scripts/` test, or the script it covers                 | that file, from the root: `npx vitest run <file>`               |
| An API test, or the class it covers                        | that class: `just test-api <Class>`                             |
| TypeScript                                                 | `typecheck`                                                     |
| `services/api` PHP                                         | `lint:php`, `analyse:api`, `guard:api`                          |
| A migration, a listener, a subscriber, the security config | the classes that test it: `just test-api <Class>`               |
| A comment                                                  | `lint:comments`                                                 |

A web or app test's path is inside its app (`src/…`), and `-w apps/mobile` runs one the same
way. From the root, `npx vitest run` picks up neither app's config, so a passing test fails.

Each run has a folder of its own in `$SQ_RUN_DIR`, made by sq and removed when the run
ends. Logs and scratch files go there, never under a fixed name in `/tmp`, where another
run's log overwrites yours. A session started by hand has none until it runs
`export SQ_RUN_DIR="$(mktemp -d)"`:

```sh
for check in typecheck analyse:api guard:api; do
  npm run "$check" >"${SQ_RUN_DIR:?export SQ_RUN_DIR=\$(mktemp -d) first}/$check.out" 2>&1
  printf '%-14s exit=%s\n' "$check" "$?"
done
```

**Never pipe a check into `tail` or `grep` to read it.** A pipeline carries the _last_
command's status, so a failing check in an `&&` chain is waved through and its output is
attributed to whichever command printed next. That is not hypothetical: a stylelint failure
on this repository was read as an eslint failure, declared fixed, and reached CI, because
`npm run lint:css | tail -3` exits 0 while stylelint exits 2.

The API checks need the container (`just up`). If a check cannot run, say that it did not
run rather than that it passed.

Nothing a check leaves behind needs removing afterwards: its log is in `$SQ_RUN_DIR`, and
a worktree without `node_modules` is not given one by linking another checkout's in. A
linked `node_modules` is not ignored, because `.gitignore`'s `node_modules/` matches only a
directory, so the next `git add -A` commits it. The `rm` that tidies such a link or a log at
the repository root stops on a permission prompt nobody answers, and the worker is stopped
(sc-31788). Say the check did not run instead.

A check that fails with `Cannot find module` for a package that `package.json` lists has
not run. The `node_modules` it read is older than the lockfile. In a routine run, never
install to fix that: `npm install` and `npm ci` stop on a permission prompt nobody answers,
and the worker is killed (sc-32041). Say that the check did not run, push, and let CI's
result on the pushed head prove it.

**The stack in your checkout is yours, and nobody else's is.** Developer N's checkout is
`~/Projects/soirely-devN`: if it is not there, `just dev-env setup --developer N` from the
main checkout makes it, with its own containers and databases on its own ports (the table above).
Its `.env` names its compose project, so every check above runs there as it does in the
main checkout. If your session started outside its checkout, every shell command starts
with `cd ~/Projects/soirely-devN &&`. A session started in a worktree never does
(`role-routine`, section 3). After `.env.example` changes on `main`, `just dev-env env`
rewrites the `.env`, and `docker compose up -d` picks it up.

The testers work in `~/Projects/soirely-qa`, `-qa2` and `-qa3` (compose projects of the same
names, ports moved up by 10000, 20000 and 30000), on the pushed head of your PR. So nothing you do here — a reset, a rebuild, a branch switch — reaches a pass in
progress, and nothing QA does reaches you. Two consequences: **push before handing over**,
because QA tests what is on the remote and never your working tree; and never `cd` into
a QA worktree or another developer's checkout, or run `docker compose -p` against any
project but your own.

Then **CI, on the real head, and do not wait for it.** Hand the story over (section 7) as
soon as the pull request is open, and take your next work. The lead is handed a pull
request only once its checks are green, and sq wakes you with the failing checks if they
go red, so a run that sits watching CI holds a story nobody else could have used.
`sq dev checks <n>` reads the checks live when a red item brings you back: how many failed,
how many are still pending, and each failed log's last lines. Never write a loop that
polls them: one that does not end holds the run until its time limit.

## 7. Hand it over

1. **Commits** per outcome — `making-commits`. Stage whole named files; never `git add -A`,
   and never `git add -p`, which the hook's stash can undo, losing the half left out.
2. **An open pull request, not a draft** — `create-pr`. A draft cannot be merged, and the
   lead's pass (section 9) is meant to be the last step before the merge.
3. **Reply to every review comment and every QA finding**, in its thread: what you changed
   and the commit, or why you did not: `sq dev pr-reply <n> <comment id>` on the pull
   request, `sq dev comment sc-N --reply-to <comment id>` (`--to` or `--untagged`) on the story. **Do not resolve
   the lead's threads.** The lead resolves each one after checking the fix (section 9).
4. **Move the story to `In Review`** (`sq dev move sc-N "In Review"`) as soon as the pull
   request is open, without waiting for its checks. That is the handover to `/soirely-tech-lead`, who
   is handed it once the checks are green and
   either passes it, moving it to `Passed Code Review` for you to merge and move on
   (section 9), or moves it to `Failed Code Review` with `[dev]` findings on the pull
   request. See **create-pr**. A pull request on a story labelled **translation** goes to
   the lead with no move: the ticket stays where the linguist put it, and the linguist
   moves it on once the pull request merges. sq refuses the move.
5. **Report**: the story, the PR number, what you did not do, and every assumption you made
   where the AC was silent.

## 8. Rebuild, don't increment

Soirely is pre-release. There is no installed base to protect and no migration path to
preserve, so when something is wrong at the root, change the root: move the computation
rather than adding a second one, add the column the logic needs rather than approximating
it, and make a decision deliberately that was made by accident. A smaller diff is not the
goal; a correct system is.

The counterpart: **say what you did not finish.** A story delivered with one bullet left is
honest and useful. A story reported as done with one bullet quietly missing costs somebody a
QA pass to discover.

## 9. After the lead's review: merging

The lead (`/soirely-tech-lead`) reviews on the pull request. Every role posts as the same
GitHub user, so the lead's summary is the review whose body opens with
`## Review (from lead)`, and only its **last line** decides what happens next:

| The lead's last line                      | What you do                                                                                                            |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `Failed code review: <n> blocking.`       | Answer each finding in its thread (section 7), fix, push, and hand it back to `In Review`. Do not resolve the threads. |
| `Review passed at <sha>. Ready to merge.` | Merge, if every condition below holds, then move the story to `Ready For QA`.                                          |

**Merge only when all of these hold**:

1. The newest `## Review (from lead)` ends in the pass line, and **it covers the pull
   request's head**: its sha is the head, or `sq dev pr` shows the pass "at the head,
   carried over a merge of main". A merge of `origin/main` that leaves your change as it
   was carries the pass. Any other push voids it, and so does a merge that needed a
   conflict resolution or met main's changes beside your lines: `sq` moves the story back
   to `In Review` by itself, and you wait for the lead.
2. **No review thread is open.** The lead resolves each thread after checking the fix; an
   open one is a finding that still stands, whatever your reply in it says.
3. **CI is green on that head**, and GitHub reports the pull request `MERGEABLE`.

`sq dev merge <n>` checks every one of these against the live pull request and refuses with
the reason when one does not hold; it merges only at a head the lead's pass covers. A branch
merely behind `main` merges as it is; a red `main` afterwards is fixed where it shows up. A
branch that conflicts with `main` is refused: merge `origin/main` into the branch and push,
never rebase, and merge again once its checks are green. A clean merge carries the pass; a
conflict resolution does not, so that story goes back to `In Review` for the lead.

**sq merges a plain pass itself**: a story's only open pull request, in Passed Code Review,
with no task left to tick. You get the `merge` item only when sq could not merge it (a
conflict, a red check, a thread opened since the pass, GitHub not answering), or when the
story is built in steps or split over pull requests, where the task and the hand-over are
your call.

**Once it has merged, it is ready for QA, and handing it over is yours.** `sq dev merge`
does it: it moves the story to `Ready For QA` and tells `[qa]` the merge commit, so QA
tests what landed (`--text` adds anything QA should know). For a pull request that merged
some other way at a head the pass covers, `sq dev to-qa sc-N` does the same. Nobody else
makes this move: a passed story you merge and leave in `Passed Code Review` is a story
nobody tests. A story labelled **translation** is the exception: it stays where the
linguist put it, and sq refuses `to-qa` on it as it refuses the move.
Never move it before the merge, and never mark it Done.

**A story built in steps** (its tasks) goes to QA with its last task, not its first. Tick
the task a pull request finishes before you merge it: `sq dev task sc-N --done <id>`. A
merge with a task still open moves the story to `In Progress` and tells no tester; if that
task was in fact done, tick it and run `sq dev to-qa sc-N`. That works only while the
story is still where the merge left it: once it has moved again, it goes through review.
