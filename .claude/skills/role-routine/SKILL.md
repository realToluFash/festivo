---
name: role-routine
description: How a /soirely-* role keeps itself running — a three-minute tick that costs one shell command when nothing has changed, and a fresh worker agent when something has. Covers scheduling the routine at the end of a run started by hand, what the tick does, and how an unattended run behaves. Use at the end of every /soirely-* run started by hand, and in every run a routine woke.
user-invocable: false
---

# Roles as routines

Each role is always on. Once you start it by hand, it checks every three minutes for
something that needs it, and does the work only when there is some. The check, not the work,
is what runs every three minutes, so a quiet tick has to cost almost nothing.

Throughout, `sq` means `python3 <git common dir>/soirely-roles/sq/sq`, the copy that
`python3 tools/queue/sq install` puts where no branch switch removes it, and every command
names its role first: `sq <role> tick`, `sq l10n next`, `sq dev2 done 41`.

- **The check is a script, not a reading.** `sq <role> tick` reads one SQLite
  file that a single sync fills from Shortcut and GitHub, at most once a minute, for every
  role at once. A quiet tick is one command and one word back: `idle`. No skill is loaded,
  no story is read, and no MCP call is made.
- **Only change wakes a role.** That means a story entering its queue, a comment addressed
  to it that no run has dealt with, or a pull request reaching a step that is the role's:
  - for the lead, a green head no review covers;
  - for the developer, red checks, a green pull request it has not handed to review, a pass
    to merge, and a
    merge to move to Ready For QA;
  - for ops, `main` going red.

  A story that has sat in the queue since the last run does not wake it again, and nor does
  a story leaving the queue, or one the role moved into its own queue itself. `sq status`
  lists what each role holds and has waiting.

- **The work runs in a fresh agent.** A woken tick hands the work to a background agent,
  which loads the skill, does the run with a clean context and reports back. The session
  holding the routine stays small, so the thousands of quiet ticks each day stay cheap. Each
  run also starts clean, rather than carrying the last story's context into the next.
- **One run at a time, one piece of work per run.** A woken tick claims one work item for
  the role, and ticks answer `busy` until the worker finishes it. A claim not finished
  within 90 minutes lapses, and the item goes back to the queue. Testers share Ready For QA,
  and the developers share unlabelled Ready For Dev stories, so one of them claims each
  story.
- **A heartbeat catches what change misses.** Some work nobody files, such as the
  designer's backlog sweep, the product manager's AC audit, ops' advisories and the business
  manager's stale costs. So after a quiet spell a sweeping role gets a sweep, and any other
  role with stories in its queue gets a pick, which lists the queue for the skill to choose
  from:

| Role                        | Woken by                                                                                                                         | Heartbeat                                             |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `/soirely-product-manager`  | `[pm]`, new in To Do                                                                                                             | 2 hours; a sweep every 4 hours however busy           |
| `/soirely-designer`         | `[ux]`, new in Needs Design, Design Failed, Design Passed, Demo Failed                                                           | 2 hours; a sweep every 4 hours however busy           |
| `/soirely-design-lead`      | `[uxr]`, new in Design Review                                                                                                    | 30 minutes, if work is waiting                        |
| `/soirely-demo-reviewer`    | `[demo]`, new in Demo Review                                                                                                     | 30 minutes, if work is waiting                        |
| `/soirely-developer` (×N)   | its tag, new in Failed Code Review, Failed QA, In Progress, Ready For Dev; its PR's checks finish, its pass                      | 30 minutes, if work is waiting                        |
| `/soirely-qa-tester` (×3)   | its tag (`[qa]`, `[qa2]`, `[qa3]`), new in Ready For QA                                                                          | 30 minutes, if work is waiting                        |
| `/soirely-tech-lead`        | `[lead]`, new in In Review, a push after a pass                                                                                  | 30 minutes, if work is waiting                        |
| `/soirely-business-manager` | `[bm]`, new in Backlog                                                                                                           | 12 hours                                              |
| `/soirely-ops`              | `[ops]`, `main` red; its `ops` stories and their PRs, as a developer's                                                           | 6 hours                                               |
| `/soirely-linguist`         | `[l10n]`, a translation ticket new in To Do, Ready For Dev, Failed Code Review, In Progress or Failed QA; its PR's checks finish | 30 minutes, if work is waiting; a sweep every 2 hours |
| `/soirely-creative`         | `[cd]`                                                                                                                           | 24 hours                                              |
| `/soirely-legal`            | `[legal]`                                                                                                                        | 24 hours                                              |
| `/soirely-marketing`        | `[mkt]`                                                                                                                          | 24 hours                                              |
| `/soirely-studio`           | `[studio]`                                                                                                                       | 24 hours                                              |

The other roles' queues leave out stories labelled `translation`, which are the linguist's,
and stories labelled `ops`, which are ops' own infra work.
The developers share unlabelled Ready For Dev stories, but see only their own work beyond it: a
story labelled `devN` is developer N's, and one with no developer label is developer 1's. A bare `[dev]` comment, and a pull
request's checks, wake only the developer whose label the story carries.
The linguist is one role for all four locales: `sq l10n tick`.

The sync reads Shortcut through `SHORTCUT_API_TOKEN`, the owner's API token from Shortcut,
Settings, API Tokens, exported in `~/.zshrc`, and GitHub through `gh`. When either fails,
ticks carry on from the last good sync, and `sq status` shows the error.

## 1. Scheduling, at the end of a run started by hand

A run the owner started, as opposed to one a tick woke, ends by making sure its routine
exists. Do this after the report, every time.

**Where the manager is installed** (`sq status` starts with `<machine>: manager …`; see
`docs/agents`), the routine is the systemd timer, not this session. Run `sq start <role>`
and tell the owner in one line that the role now ticks within a minute, with no terminal
left open and no expiry. If it is refused because the role is not in this machine's
`agents.json`, say so and stop: which roles a machine runs is the owner's choice. Never
also schedule a `CronCreate` job for a role the manager runs, or the role works twice.

**Elsewhere**, it takes three steps and stops at the first that says it is already done.

1. **`CronList`.** A job whose prompt starts `Soirely <role> routine` means it is already
   scheduled. Say so in one line and stop.
2. **`python3 tools/queue/sq install`**, from the checkout you are in. It copies `sq` to
   `<git common dir>/soirely-roles/sq/`, which no branch switch can remove, and prints the
   installed path. The first install also counts every comment already on a story as dealt
   with, so the first ticks start from what arrives next.
3. **`CronCreate`** with `cron: "*/3 * * * *"`, `recurring: true`. QA testers 2 and 3 use
   `"1-59/3 * * * *"` and `"2-59/3 * * * *"`, so the three reach the queue a minute apart,
   and developers 2 and 3 use `"1-59/3 * * * *"` and `"2-59/3 * * * *"` for the same reason
   (developer 4 shares developer 1's minute; the Nth-story rule keeps them apart). The prompt
   is below; fill in your role (a tester's is `qa`, `qa2` or `qa3`, a developer's `dev` or `devN`, a
   linguist's `l10n`) and the installed path the previous step printed:

   ```text
   Soirely <role> routine tick. Run `python3 <git common dir>/soirely-roles/sq/sq <role> tick`
   and nothing else.
   If it prints one word (idle or busy), reply with that word only: stop there.
   If it prints a line starting "error:", reply with that line only.
   If it prints "wake:", start one background general-purpose Agent whose prompt is
   everything after the "---" line, and reply with the wake line only.
   When that Agent finishes, relay its report in five lines or fewer.
   ```

Then tell the owner three things, in one short paragraph:

- when the next tick fires;
- that the routine lives in this session, so this terminal stays open;
- that it expires after seven days, and running the role by hand again renews it.

The owner stops a routine by saying so. Use `CronDelete`.

## 2. The tick

A tick follows its prompt to the letter. One command, and one line back. A quiet tick calls
no other tool: no `CronList`, no story lookup, no summary of what it did. The script
remembers between ticks, so you do not need to.

`idle` and `busy` mean stop. Only `wake` starts a worker, and the worker, not the tick,
finishes the item with `sq <role> done`. When a worker reports back, relay the report and
nothing more. The worker's tool output never enters this session.

## 3. An unattended run

The worker is the role's own skill, run as usual, with these differences. Nobody is
watching, so:

- **Start with `sq <role> next`.** It prints what the work item needs, by its kind (an
  inbox's open threads in full, a story's AC, a pull request's status and open threads), and
  ends with `Next:`, the commands to act with, ids filled in. Something you already read
  prints as a one-line reference with your notes on it; `--again` prints it in full, and only
  when you truly need it. Do not fetch anything with the Shortcut tools or `gh`.
- **Work through `sq <role>`.** `sq <role> help` lists every read and write the role may
  run; each write checks the story or pull request fresh and says why it refused. The
  comment header, the reply threading, label unions and state names are all done for you.

- **A command refused by your permissions is asked for, not worked around.** Post it on
  sc-4992 with `sq <role> permission-ask --rule '<rule>' --for '<why>' --without '<what
fails>'`, note it on your story, do what you can without it, and move on. Only the owner
  grants a rule, at their own keyboard.

- **One piece of work, then stop.** One story built, one pull request reviewed, one story
  tested, one memo. Whatever else is waiting is already queued, and the next tick starts a
  fresh worker for it. Several small runs beat one long run whose context fills with the
  first story.
- **The piece is the whole story, not a part of it.** A run that starts building a story
  ends with its pull request open, or with a blocker it names. A branch pushed with half a
  story on it, and no pull request, is not a place to stop: the next run picks the top of
  the queue, which may be another story, and the half waits unseen. What this machine
  cannot check (an iPhone on Linux, say) is not a blocker: build it, and list it in the
  pull request for QA. A blocker is a question only another role or the owner can answer.
  Ask it in a tagged comment, then build what it does not block.
- **Never wait for an answer.** Wherever the skill says to ask or to show the owner first,
  do not stop. A question for another role is a tagged comment (`role-comments`). A decision
  only the owner can make — merging, Done, money, production, anything the skill reserves
  for them — goes in the report, and the run moves on to work that does not depend on it. A
  run that can do nothing without that decision says so and stops.
- **A Done story is still read, but not reopened.** A comment on it wakes whoever it
  names, and a follow-up pull request on it is reviewed and merged as usual; the story stays
  Done, and new work goes on an open story or a new one. A pull request on an archived story
  is closed by its builder with `pr-close`, saying why. Ops gets the stranded ones once a
  day and tags the role whose step each waits on.
- **An empty run is one line.** If the reason it woke turns out to need nothing, say so and
  finish. Do not go looking for work to justify the wake.
- **Stay out of each other's checkouts.** The routines run side by side:
  - Only developer 1 switches branches in `~/Projects/soirely`, and only developer N in its
    own checkout, `~/Projects/soirely-devN`.
  - QA tester N works in `~/Projects/soirely-qa<n>` (its skill, section 4).
  - Ops works in its own worktree, `../soirely-ops`.
  - The linguist works in its own worktree, `../soirely-l10n`.
  - The demo reviewer serves the commit it tests from `.demo-build/` in its own worktree,
    `../soirely-demo`, which stays on `main`.
  - The tech lead, product manager, designer, design lead, business manager and creative director read
    code at a pull request's head with `sq <role> diff <pr> [paths…]` and
    `git show origin/<branch>:<path>`, and never check anything out.
- **In an isolated worktree, no command starts with `cd`, git or not.** The session already
  starts in its worktree, and it asks before any `cd … &&`, a `grep` as much as a `git`. A
  worker for sc-29961 ran `grep … | head` without one, then the same command behind `cd`
  and was stopped on the prompt (sc-32033).
- **In an isolated worktree, run git one plain command per call.** A session started in a
  worktree refuses any git command it cannot prove stays inside it: git chained with `;`,
  `&&` or a pipe, or behind an `export`. In a background worker that refusal can sit as a
  prompt nobody answers, and the worker is stopped. `git add <paths>`, `git commit`, then
  `git push origin HEAD:<branch>`, each its own call, with no `cd`, no pipe and no
  redirect. A long message goes in a file passed as `git commit -F <file>`. `SQ_RUN_DIR`
  is already set; leave it alone. The export is what makes the worktree guard refuse the
  git command, and sq stops a run's processes by the `SQ_RUN_DIR` value they carry, so
  setting it to anything else hides what you start from that clean-up (sc-28504).
- **Write a note at each milestone.** A branch pushed, a part built, a result found: one
  line with `sq <role> note sc-<n> --text "<what>"`, and push what you have. A run stopped by its
  time or memory limit writes no closing note, so these are what the next run picks up.
- **Leave a checkpoint, and start from the one you find.** `sq <role> checkpoint sc-<n>` saves
  one page for your next run on the story, which remembers nothing else of this one. It
  replaces the last, so carry over what still holds. Write, in this order:
  1. where the story stands: the state, the round, and the commit or file versions you saw;
  2. what is checked and need not be again, and on which commit;
  3. what is open, each with its id and what would close it;
  4. decisions made, and who made them;
  5. the commands, routes, accounts and file paths that worked;
  6. the next step.

  `next` and `story` print it back. Take it as read and checked: open what changed since, and
  what it leaves out, and nothing else. A full pass your skill asks for, such as the tech
  lead's re-review or a tester's AC, is still done in full. Where the page and the story
  disagree, the story wins. It stays on this machine, so a story that moves to another
  starts without it.

- **The report is ten lines at most.** What you did, which stories moved, the questions
  you left and where, and anything waiting on the owner. The evidence lives on the story
  and the pull request, not in the report.
- **Close what you opened before `done`.** A bundler, an emulator, a simulator or a watcher
  you started in the background is stopped first. A worker ends what is still running under
  it once its item is done and its answer written, but an emulator outlives that, and a run
  by hand keeps everything it left until someone notices.
- **Last step, always: `sq <role> done <id> --note "<one line>"`.** It retires the item and
  the comments it covered, and your next run on the story sees the note under your
  checkpoint. A run that could not finish still runs it, with a note that says why. A story
  still in the queue comes back with the role's next pick, and a released item would only
  wake the next tick into the same wall.
