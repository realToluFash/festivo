---
name: fix-pr-checks
description: Watch a pull request's CI checks, diagnose failures, fix them in the commit that caused them rather than on top, and repeat until the checks pass. Invoke with a PR number.
disable-model-invocation: true
user-invocable: true
argument-hint: <pr-number>
arguments: [pr]
---

# Fix PR Checks Skill

You are getting PR `$pr` to green.

**Tools.** Read and write GitHub only through `sq <your role>` — `sq dev`, `sq devN` or
`sq ops`; the examples below say `sq dev`. `sq dev help` lists what you may run. Never call
`gh` yourself. Git in your own checkout stays as it is.

## The rule that shapes everything here

**A fix goes into the commit that caused it.** Not on top as `fix: CI`. The branch a
reviewer reads should look like the work was done right, because `making-commits` promises
that each commit passes its own tests — a branch with a "fix CI" commit at the end breaks
that promise for every commit before it.

That means the loop is: diagnose, fix, `--fixup` the right commit, autosquash,
force-with-lease, wait again with `sq dev checks <pr> --wait --head <sha>`.

## Step 1: Look

```bash
sq dev checks <pr>
```

It reads the checks live: the head it judged, how many checks there are, how many failed,
were cancelled or are still pending, and the last 40 lines of each failed log (`--tail N`
for more). While any are pending, wait with `sq dev checks <pr> --wait --head <sha>` as a
background command, `<sha>` being the commit you just pushed: it waits for the pull request
to reach that head, returns once nothing is pending, and exits non-zero unless every check
passed. Never write a polling loop of your own. `sq dev pr <pr>` gives the branch and
status.

If no checks appear at all, the head conflicts with `main` and GitHub runs no workflow on
it; drafts are checked too. `--wait` stops after a couple of minutes and says so with the
pull request's mergeable state. Merge `origin/main`, push, and wait again.

## Step 2: Diagnose before touching anything

Get the actual failure, not the summary — the failed log's lines that `sq dev checks`
printed. Then establish **which commit introduced it**. `git log main..HEAD` plus the failing file
usually settles it; `git log -S'<symbol>' main..HEAD` when it does not.

To reproduce a failure locally, run only what failed, with its output in your run's own
folder: the failing test's file or class when the check is a suite (`just test-api <Class>`,
`npm test -w apps/web -- <path>`), the check itself when it is a linter or a guard:
`npm run <check> >"${SQ_RUN_DIR:?export SQ_RUN_DIR=\$(mktemp -d) first}/<check>.out" 2>&1; echo "exit=$?"`. Never
pipe it into `tail` or `grep`, which reports the pipe's status rather than the check's, and
never write to a fixed name in `/tmp`. The full suite is CI's to run, on the pushed head.

Three failures worth recognising on sight:

- **Pre-existing.** The same check fails on `main` (`sq dev runs` lists main's last runs).
  Fix it in a separate PR, say so, and do not fold unrelated repair into this branch.
- **Environmental.** A flaky runner, a timeout, a cache miss. Re-run once with
  `sq dev rerun <pr>`, which reruns the failed jobs, before changing any code. Do not "fix" a test that is not
  broken.
- **Real.** Everything else.

## Step 3: Fix it in place

```bash
git add <paths>                      # explicitly, never -A
git commit --fixup <sha>
GIT_SEQUENCE_EDITOR=: git rebase -i --autosquash <sha>~1
git push --force-with-lease
```

`--force-with-lease`, never `--force`. If the lease is refused, somebody else has pushed —
stop and say so rather than overwriting them.

Where a fix genuinely belongs to no existing commit — a new CI config, a dependency the
branch never touched — a new commit is correct. Say why in its message.

## Step 4: Repeat

Back to Step 1, waiting on the new head with `--wait --head <sha>`. Each pass should reduce the failure count; if it does not, say what you
have tried and what you now think is happening rather than looping on the same fix.

**Stop and ask after three passes on the same check.** Three rounds that have not moved it
means the diagnosis is wrong, and more attempts will not fix a wrong diagnosis.

## Step 5: Report

- Which checks were failing and why, one line each
- Which commit each fix was folded into
- Anything you ruled pre-existing, and how you established that
- Anything still red, and what you think it is

Never report green without having seen it green.

## Guidelines

- Do not disable a test, loosen an assertion or add a skip to get past a failure. If that
  is genuinely right, it is a decision for the developer and you ask first.
- Do not reformat or "tidy" files you are in for an unrelated fix.
- Linter autofixes are fine, but check the diff before folding them in — autofixers
  sometimes reach well beyond the failing rule.
