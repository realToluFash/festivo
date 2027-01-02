# sq: the roles' one way in

One sync pulls Shortcut and GitHub into a SQLite file. Every role reads its work from it and
writes through it, so no role calls the Shortcut tools or `gh` itself. Python's standard
library only, so there is nothing to install.

```sh
sq <role> help                    # the commands this role may run, and no others
sq <role> next                    # claim your next work and print what it needs
sq <role> done <id> --note "…"    # finish it; the note is what your next run on the story sees
sq status | sync [--full] | install
```

`sq` is `python3 .git/soirely-roles/sq/sq` once installed (`python3 tools/queue/sq install`),
so a branch switch never takes it away. Roles: pm, ux, uxr, demo, dev, dev2, dev3, dev4, dev5, qa, qa2, qa3, qa4, qa5, qa6, qa7, qa8, lead, bm,
ops, en, es, fr, pt, cd, legal, mkt, studio.

## Reads print each thing once

Every read goes through a ledger of what the role has already been shown.

- **Within a run** (one claimed work item), a second request for the same section, comment,
  thread or file prints `… (shown above)`.
- **Across runs**, something the role read before and that has not changed prints as one
  line, `… (unchanged since you read it on 18 Oct)`, with the role's own notes on that story
  from `done --note` and `note`. Anything that changed prints in full. The role's checkpoint on
  the story comes first, in full, since the run reading it is not the one that read the rest.
- **What the work needs is always in full**: the AC for a developer building or a tester
  testing, the Design section for a tester, the PR's Risks for a tester and for the lead,
  the latest QA report on a Failed QA story, the review on a Failed Code Review one, and every comment still open for the role.
- `--again` on any read prints it in full regardless.

| Read                                                        | Prints                                                                                                                                                                        |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `next`                                                      | the payload for the work item's kind (below)                                                                                                                                  |
| `queue`                                                     | the role's pick or sweep list, one line per story                                                                                                                             |
| `story sc-N [--section S \| --headings]`                    | the story as the role works on it, or one section, or the section names                                                                                                       |
| `comments sc-N [--open \| --all] [--from R] [--since ID]`   | the threads involving the role; the rest as one line each                                                                                                                     |
| `pr N [--section S]`                                        | status, lead verdict, open threads; or one section of the body                                                                                                                |
| `diff N [paths… \| --all]`                                  | the file list with +/-; or those files' diffs, cached by head sha                                                                                                             |
| `checks N [--names] [--wait [--head SHA] [--timeout M]]`    | failing checks with the last 40 lines of each failed log; `--wait` returns once none is pending, exits 1 unless every check passed, when none appear, or after M minutes (20) |
| `runs`, `find "<query>"`, `epics`, `epic N`, `history sc-N` | one line per run, story, epic or state change                                                                                                                                 |
| `states sc-N sc-M … [--body DIR]`                           | one line per id, read fresh: state, epic, name; a missing id says so and the rest still print; `--body` saves each description as `DIR/sc-N.md`                               |
| `attachments sc-N [--get ID\|NAME… \| all] [--to DIR]`      | one line per file on the story: id, name, size, when; `--get` saves those files in `DIR`, or the run's scratch folder, and refuses a name the story lacks                     |

### Payloads by kind

| Kind                           | Who                                            | Prints                                                                                                                                                                                                                                                                                              |
| ------------------------------ | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inbox`                        | any                                            | the threads with a comment open for the role, in full; the story's section names; the PR's status                                                                                                                                                                                                   |
| `story`                        | the queue's                                    | the story through the ledger, AC (and Design for a tester) in full, tasks, links, involving threads, PRs                                                                                                                                                                                            |
| `review`                       | lead                                           | the AC, the involving threads, PR status with open and resolved threads, Risks, the diff stat, what changed since the last verdict; a design PR says it is one                                                                                                                                      |
| `threads`                      | lead                                           | the PR's status with every open thread, when a reply lands on any open thread, whoever opened it; on a story's own PR with no pass at its head, not while the story is In Progress, Failed Code Review or In Review, whose review shows the replies                                                 |
| `merge`                        | developers, designer                           | only a merge sq could not make itself (a refusal, a story in steps or split over PRs, a translation ticket, a demo-only story's design): the PR's status, read live; a conflict says to bring main in rather than merge; a design PR, that it merges from the design demos only and its story stays |
| `conflict`                     | builders                                       | an open PR that conflicts with main in any state, the linguist's own too: how to bring main in; ahead of comments                                                                                                                                                                                   |
| `answer-threads`               | developers, designer                           | the PR's status with every open thread, when the lead passed the head but a thread it has not had your reply on holds the merge                                                                                                                                                                     |
| `to-qa`                        | developers                                     | the merge commit, and the one command that hands the story to QA                                                                                                                                                                                                                                    |
| `to-review`, `merged-unpassed` | developers                                     | the PR's status and the command to run                                                                                                                                                                                                                                                              |
| `checks-red`                   | developers, designer                           | each failing check with its log's last 40 lines, only once sq has rerun the failed jobs at that head and they failed again                                                                                                                                                                          |
| `findings`                     | designer, ops, a side pull request's developer | a failed review on a pull request whose story is not in Failed Code Review: fix the findings and push                                                                                                                                                                                               |
| `main`                         | ops                                            | main's last runs and the failed log                                                                                                                                                                                                                                                                 |
| `close`                        | the builder                                    | a pull request open on an archived story, once, and the `pr-close` to run                                                                                                                                                                                                                           |
| `stranded`                     | ops                                            | each open PR with no story, or untouched for 24 hours: its age, its story's state and whose step it waits on; at most once a day                                                                                                                                                                    |
| `owner`                        | the role it was added for                      | what the owner wrote in **Add to queue** on `sq web`, with the story when one is named                                                                                                                                                                                                              |
| `pick`, `sweep`                | the role                                       | the role's digest (below)                                                                                                                                                                                                                                                                           |

The digests: queue order for developers and testers; To Do and Waiting On Owner for the PM, the design states for the designer and its two reviewers, QA outstanding items,
ideas and epics for the PM; stories with no Design section, or whose AC changed since, for
the designer; owner-decision and billing stories for the BM; ideas and QA friction for the
creative; translation tickets with their tasks and blocking stories for linguists; main's
runs for ops. Every payload ends with `Next:`, the commands to act with, ids filled in.

## Writes are checked before they are sent

`sq <role> help` lists only what the role may run. Each write also checks the state of the
story or pull request, read fresh rather than from the last sync, and says why it refused.

| Write                                                                            | Who                                            | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `comment sc-N --to r,r \| --reply-to ID [--files …]`                             | all                                            | posts `[r] (from role)`; `en`, `es`, `fr` and `pt` post their language tag and reach the linguist; a reply goes on the thread's root and names its choice: `--to <asker>` when it gives them something to do, or `--untagged`, which posts `(from role)` alone, a record or a reply that only confirms, and wakes nobody. A reply that names neither is refused, unless its text opens with the role's own `(from role)`, which posts it untagged. `--files` uploads to the story first, for screenshots outside a claim                                                                                                                                                                                                           |
| `note sc-N`                                                                      | all                                            | a private line the role's next run on the story sees                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `checkpoint sc-N`                                                                | all                                            | the one page the role's next run on the story starts from; replaces the last, at most 6,000 characters                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `claim sc-N`                                                                     | developers, testers                            | developer: adds its label, moves to In Progress; from Ready For Dev, a story whose Design section's **Demo:** line names no merged pull request is refused, with the move to Needs Design and the `[ux]` comment to send instead (sc-30407). Tester: only while its stack's API answers, then In QA plus `QA claim: qaN`; its own held story again; a claim over three hours old can be taken over. The first claim recorded wins. Prints the story                                                                                                                                                                                                                                                                                |
| `move sc-N "<state>"`                                                            | per `roles.MOVES`                              | only the moves the role's skill makes, from the states it makes them from; the PM moves any story from any state to any other                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `label sc-N --add … --remove …`                                                  | per `roles.OWN_LABELS`                         | sends the union, so no other label is lost                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `report sc-N passed\|failed [--files …]`                                         | testers                                        | uploads, posts the report, moves to Passsed QA or Failed QA, sets `qa passed` or `qa failed`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `unclaim sc-N [--mac]`                                                           | testers, developers                            | a tester gives back a story In QA under its own claim: Ready For QA, its label removed, `QA claim released: qaN, <why>`, open to any tester. A developer gives back a story In Progress under its own claim with no open pull request: Ready For Dev, its label removed, `Given back unbuilt by devN: <why>`; `--mac` labels it `needs xcode`, so only the developer on the Mac claims it                                                                                                                                                                                                                                                                                                                                          |
| `unhold sc-N --text <why>`                                                       | pm                                             | hands a story a person tests, in Ready For QA or In QA, to the agent testers: listed testers off Owners, `manual qa` off, In QA back to Ready For QA, `QA claim released: pm, <why>` naming each person released                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `edit sc-N\|epic-N --section S \| --dated T \| --replace OLD --with NEW [--dry]` | pm, ux (Design), bm, cd, legal, mkt, linguists | replaces one section, or adds a dated one, leaving the rest as it was. `legal` and `mkt` may only add a dated one. `--replace` takes several targets and changes all or none: OLD must appear exactly once in each; `--dry` names what would change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `new-story`, `new-epic`, `task`, `relate`, `archive`                             | per `roles.MAY`                                | a new story starts in Backlog unless the PM says otherwise; a new story needs `--epic` naming an open epic, and any role that files stories may make one; a new epic starts in Waiting for Owner Approval; the creative's carry `idea`, at most three open; `relate` on a pair already linked answers `already linked`                                                                                                                                                                                                                                                                                                                                                                                                             |
| `pr-create --head B --title T`                                                   | developers, linguists, ops, ux                 | ready for review, never a draft; refuses a body missing any of the five headings (levels 1–3), and names them. The designer opens only from a `ux/sc-N-<slug>` branch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `review N --pass\|--back --findings F`                                           | lead                                           | one review: the summary from stdin, each `## path:line blocking\|should\|nit` block in F inline, and the pass or back line at the live head. A pass tells `[qa]` (`--qa`), unless two or more of the story's tasks are open; back moves the story to Failed Code Review and tells its developer. On a design PR the story stays where it is, a pass tells nobody, and back tells `[ux]`                                                                                                                                                                                                                                                                                                                                            |
| `resolve N <comment id> [--text]`                                                | lead                                           | replies in the thread, then resolves it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `pr-reply N <comment id>`                                                        | developers, linguists, lead, ops, ux           | replies in the thread holding that comment, signed `(from role)` so the queue knows whose word it ends on; the designer on its `ux/` branches only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `merge N`                                                                        | developers, linguists, ux                      | developer: only with the lead's pass at the live head, no open thread, green checks and MERGEABLE; merges with `--match-head-commit`, moves the story to Ready For QA and tells `[qa]` the merge commit; with a task of the story still open, it moves it to In Progress instead, names the tasks left in a comment to no role, and tells no tester. Linguist: its own locale files only, merge commit, branch deleted. Designer: only its own `ux/` branch, and only when every file it changes is under `apps/mobile/src/demo/`, `apps/mobile/app/demo/` or `apps/web/src/demo/` (the refusal names the rest), with the developer's guards; the story keeps its state and no tester is told. No other role merges a `ux/` branch |
| `to-qa sc-N`                                                                     | developers                                     | for a PR that merged at a head the pass covers, carried over a merge of main included: Ready For QA, and `[qa]` told the merge commit. From In Progress too, only while the story is where a merge with tasks left put it and those tasks are now ticked; refused while any task is open, and from an In Progress the story reached any other way                                                                                                                                                                                                                                                                                                                                                                                  |
| `pr-close N --text WHY`                                                          | developers, linguists, ops, ux                 | posts WHY on the pull request, then closes it unmerged. The builder of its story closes its own, the developers each other's; the linguist alone a translation ticket's; the designer alone a `ux/` branch's; ops any                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `pr-edit N --section NAME --text NEW`                                            | developers, linguists, ops, ux                 | replaces the text under one heading of an open or merged pull request's body, every other byte kept; the name matches as `pr N --section` does, and one matching none or several is refused with the headings. Empty text is refused: a section that does not apply says `None.`. Whoever may `pr-close` it may edit it. No commit, no state change, no wake                                                                                                                                                                                                                                                                                                                                                                       |
| `rerun N \| --run ID`                                                            | developers, linguists, ops, ux                 | reruns the failed jobs; the designer by pull request number, on its `ux/` branches only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## How work is found

- **`sync.py`** runs at most once a minute, whichever tick asks first. It does a full pass
  over the queue states every 15 minutes (Ready For Dev alone every 5), and otherwise refetches only the stories updated
  since yesterday whose `updated_at` changed. GitHub is one GraphQL query over the open and
  recently merged pull requests (about 13 points of the 5,000 an hour), and the last five
  runs on main.
- **When GraphQL is spent**, the sync reads the same pull requests over REST, which has its
  own hourly budget, and refetches only those whose `updated_at` or head changed, or whose
  checks were pending. REST cannot say whether a thread is resolved, so a known thread keeps
  what the last GraphQL sync saw and a new one counts as open. Reads and writes that REST
  does as well (`live`, files, diff, merge, pr-create, reviews, replies) always use REST;
  `checks` falls back to it. Only `resolve` needs GraphQL, and it says so rather than reply
  and fail. Every `gh` call names the repository, so `sq` works from any directory.
- **`work.py`** turns the stored stories and pull requests into work items, with no network
  calls. Each item has a fingerprint, such as `lead:review:#176@e9ced78:<moved_at>`, so
  finished work stays finished and a change makes a new item. Every move a role makes
  through `sq` is recorded with the `moved_at` it landed at, and a story a role moved into
  its own queue is no work for it; the same move by anyone else still is.
  A role takes its items in this order: anything on a story in Passed Code Review, Failed
  QA or Failed Code Review, a merged story's move to Ready For QA, and the lead's reviews
  and review threads (`FINISHING`); then
  comments; then pull request work; then reviews; then its queue; then sweeps.
  A developer's queue runs epic by epic (`work.epic_order`): by the epic's place in
  Shortcut's epic list, then the story's place in the story list, with stories in no epic
  last.
  Only an epic in progress offers its Ready For Dev stories (`work.held_epic`): one in To
  Do or Waiting for Owner Approval holds them, and they come back when it moves to In
  Progress. Epics are read on every sync, so the change reaches the queue within a minute.
- **A Done story still wakes.** A comment addressed to a role after the story went Done
  wakes it, and its payload says the story is Done and new work goes on an open story. An
  open pull request on a Done story, or on one in Ready For QA, In QA, Failed QA or Passsed
  QA, is a follow-up, reviewed and merged like any other: the lead reviews it, its builder
  is woken by its checks, by the pass and by a conflict with main, and `merge` leaves the
  story where it is, with no tester told. An archived story wakes nobody by comment, and its
  open pull request wakes its builder once to close it. The sync fetches the story of every
  open pull request however old it is, and remembers one Shortcut does not have.
- **A design pull request** comes from a `ux/sc-N-<slug>` branch: the designer builds the
  story's boards, working, in the design demos: the app's (`apps/mobile/src/demo/`,
  `apps/mobile/app/demo/`) and, for a desktop web board, the web's (`apps/web/src/demo/`). The lead reviews it whatever the story's state, when it has no
  verdict yet or a push came after the last one, and never while its checks are red. Its red
  checks, a conflict, the pass and the open threads after it wake the designer, never the
  story's developer. Review and merge both leave the story where it is, and it holds no
  developer's hand-over to QA.
- **Nothing is stranded.** An open pull request with no story, or untouched for 24 hours,
  is listed in ops' `stranded` item, at most once a day, with the step it waits on. Ops
  tags that role on the story, or closes the pull request with the reason.
- **Manual testing is off for now** (owner, 10 Dec 2026, sc-146500). While
  `MANUAL_TESTING` in `roles.py` is `False`, no `plan` item is made, a story labelled
  `manual qa`, owned by a listed tester or under a person's claim is offered to the agent
  testers, and `label` refuses to add `manual qa`. A tester labels `device owed` a story
  that passed with a bullet only a real device can show. Turning manual testing back on is
  that one switch set to `True`, with `manualTesters` listing the people again; what a
  person then owes is every story labelled `device owed`. The rest of this bullet is how
  it works when on.
- **A person tests too.** Each entry in `manualTesters` (agents.json) is a person on the QA
  team. A header may name one, `[qa] (from @name)` or `[@name] (from qa3)`, and a comment
  their account writes with no header is theirs, for `[qa]`. Their `[qa]` goes to the tester
  whose plan carries their `QA claim: @name`. A story they own in Ready For QA or In QA, or
  one reaching Ready For QA labelled `manual qa`, is one `plan` item for the testers of the
  machine their stack runs on, taken after comments and before a new story; no agent tester
  is offered such a story, or one under a person's claim, to test. Their one stack,
  `soirely-qa-lan`, runs latest `main` with its data kept, moved only when a plan is
  written, and each plan gives them the accounts it needs.
- **`store.py`** holds the claims. A role holds one item at a time, a pooled item (Ready For
  QA, unlabelled Ready For Dev) goes to one role only, and a claim lapses after 90 minutes.

The database is `.git/soirely-roles/queue.db`, shared by every worktree and never committed.
`SQ_HOME` points it somewhere else, for trying changes against a copy.

## Running unattended

`sq run` is what the systemd timer runs every minute: it syncs, then starts one worker,
`claude -p` in a capped unit of its own, for each started role whose minute it is and that
has work. `machine.py` reads `~/.config/soirely/agents.json`, `runner.py` decides and
launches, `systemd.py` writes the units, `checkout.py` brings each checkout up to `main`
before a worker starts, `update.py` keeps the installed `sq` on a `main` CI passed, and
`runlog.py` records each run's cost and report in `<sq home>/runs/<role>.jsonl`. Each
worker gets a private folder, `<sq home>/scratch/<worker>-<item>`, as `$SQ_RUN_DIR`,
removed when it ends, by `worker-ended` after a timeout or a crash. A worker
whose item is done and whose answer is written ends whatever it left running, such as a
bundler, since `claude -p` would otherwise wait on it until `maxRuntime`. The
design, the commands and the guards are in [docs/agents](../../docs/agents/README.md).

### Signing a role in with a token

A role runs as the account logged in under its `claudeConfigDir`. To sign it in with a
`claude setup-token` token instead, put the token in the env file under the folder's name:
for `~/.claude-soirely-3`, `CLAUDE_CODE_OAUTH_TOKEN_CLAUDE_SOIRELY_3=...`. A plain
`CLAUDE_CODE_OAUTH_TOKEN` there signs in every folder that has no token of its own. Claude
uses the token ahead of the folder's login, and a folder with one needs no login. A worker
is given its own folder's token and never another's, and `sq status` shows `token` and the
folder's name where it showed an email, since a token names no account.

The token only makes model requests: a role signed in with one cannot reach claude.ai
connectors, so keep a login for a role that reads or publishes the design boards.

## Tests

`npm run test:queue`. The write tests run against fakes and never reach Shortcut or GitHub.
