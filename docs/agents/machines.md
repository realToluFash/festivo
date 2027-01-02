# Machines

Where the agents run: the per-machine `agents.json`, setting up from a fresh clone on Linux
or a Mac, running agents on more than one computer without conflicts, and keeping every
checkout on the latest `main`.

**Status: agreed with the owner on 20 Oct.** #276 builds `agents.json`, `just agents` and
staying on `main`, for Linux. #279 builds more than one machine, ops on every machine and
the permission asks. sc-5147 builds the Mac runner. Each line below marked _(later)_ is
later work.

## `agents.json`

Each machine has its own file at `~/.config/soirely/agents.json`. It lives outside the
repository because it describes the machine, not the project. The repository ships
`agents.example.json`, and `just agents setup` creates the file from it.

```json
{
  "machine": "tolu-linux",
  "workspace": "~/personal",
  "mainCheckout": "festivo",
  "claudeConfigDir": "~/.claude-soirely",
  "roles": {
    "dev": {},
    "dev2": {},
    "ops": {},
    "qa": { "memoryMax": "8G" },
    "qa2": { "standby": true },
    "lead": { "effort": "high" },
    "ux": { "checkout": "~/design/soirely-ux" }
  },
  "defaults": {
    "model": "claude-opus-5-6",
    "effort": "medium",
    "memoryMax": "3G",
    "maxRuntime": "90m",
    "maxBudgetUsd": null
  }
}
```

| Field                                     | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `machine`                                 | this machine's name, in the run log and `sq status`, and shown to other machines for the roles it holds                                                                                                                                                                                                                                                                                                                                                                                                              |
| `workspace`                               | where checkouts live: each role's is `<workspace>/soirely-<role>`                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `mainCheckout`                            | the folder of the main checkout, developer 1's. `festivo` here; `soirely` on a fresh machine                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `roles`                                   | the roles this machine may run. A role not listed never ticks here                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `checkout`                                | per role: overrides the path for that one role                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `standby`                                 | per role: runs here only while no other machine wants it. See [More than one machine](#more-than-one-machine)                                                                                                                                                                                                                                                                                                                                                                                                        |
| `model`, `effort`                         | per role, or in `defaults`. See [Models and effort](#models-and-effort)                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `memoryMax`, `maxRuntime`, `maxBudgetUsd` | per role, or in `defaults`. The budget is unset until the owner picks one                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `wakeEvery`                               | per role, or in `defaults`: how often the role may wake, `3m` by default                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `workers`                                 | per role: how many workers it runs at once, `1` by default. Only pm, ux, bm, cd and lead may run more, since none keeps a stack; each further worker (`pm-2`, `pm-3`) works in a checkout of its own beside the role's (`soirely-pm-2`), made as a worktree the first time, and never on a story another of them holds. Each lead run also reviews in a worktree beside its checkout (`soirely-lead-review`, `soirely-lead-2-review`) at the pull request's head with main's `.claude/`, which sq removes afterwards |
| `claudeConfigDir`                         | required: the Claude config folder, and so the account, the workers use; per role as well. See [Claude accounts](#claude-accounts)                                                                                                                                                                                                                                                                                                                                                                                   |
| `runtime`                                 | per role, or in `defaults`: `claude` (default) or `codex`. A Codex role runs as `codex exec`, needs a model that `models.json` lists for Codex, and takes no `maxBudgetUsd`, since Codex reports a run's tokens only as it ends. See [Codex](#codex)                                                                                                                                                                                                                                                                 |
| `codexHome`                               | the Codex home, and so the ChatGPT login, a Codex role's workers use; per role as well. Required for a role whose `runtime` is `codex`                                                                                                                                                                                                                                                                                                                                                                               |
| `codexVersion`                            | the pinned Codex CLI version, checked as `claudeVersion` is while a role runs on Codex                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `claudeVersion`, `onVersionDrift`         | the pinned CLI version, and `"warn"` (default) or `"stop"` when it drifts. See [Guards](README.md#guards-and-alerts)                                                                                                                                                                                                                                                                                                                                                                                                 |
| `dailyBudgetUsd`                          | no new worker once today's spend reaches it. Unset until the owner picks one                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `minFreeGb`                               | no new worker under this much free disk; 15 by default                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ignoredClaudeDirs`                       | Claude config folders sq leaves alone, such as `["~/.claude-work"]`: no role runs under one, and `sq web` neither lists it nor reads its login or usage                                                                                                                                                                                                                                                                                                                                                              |
| `sliceMemoryMax`                          | what every worker on the machine may use between them, the cap on systemd's `soirely.slice`; `16G` by default. Raise it before adding roles, since each worker's own `memoryMax` counts against it                                                                                                                                                                                                                                                                                                                   |
| `emulatorHost`                            | per tester role: the computer its Android emulator runs on, `"me@laptop"` or `{"ssh": "me@192.168.1.9", "name": "my-laptop", "gpu": "host", "sdk": "%LOCALAPPDATA%\\Android\\Sdk"}`. Unset, the emulator starts on this machine as always. A malformed value refuses only that role. See [An emulator on another computer](#an-emulator-on-another-computer)                                                                                                                                                         |
| `chromeProfiles`                          | the Chrome profile folder of an account whose Chrome profile is not signed in to Google with that address, for a login from `sq web`: `{"qa@example.com": "Profile 3"}`. See [Claude accounts](#claude-accounts)                                                                                                                                                                                                                                                                                                     |
| `manualTesters`                           | people who test, by Shortcut mention name: `{"@name": {"machine": "<the machine their stack runs on>", "member": "<Shortcut member id>"}}`. Kept out of the repository, which is public. A malformed entry is a warning in `sq status`, and stops no role. Lists no one while manual testing is off (sc-146500): emptying it is the owner's step on each machine                                                                                                                                                     |

- **Changes take effect within a minute.** `sq run` reads the file every minute. A removed
  role's running worker finishes its item and takes no more.
- **`~` is expanded**, so one file works for any user name, on Linux or a Mac.
- **Links are followed.** On this machine `~/Projects` links into `~/personal`, so either
  works as the workspace. `~/personal` is preferred, so paths show where files really are.
- **Mistakes are refused, never guessed.** An unknown role stops `sq run` with an `error:`
  naming the role and the file. A role whose checkout is missing is skipped, and `sq status`
  names the path it expected. A changed `workspace` moves nothing: each role not at the new
  path is reported, and `just agents setup` offers fresh checkouts there. It never moves or
  deletes old ones, which may hold work nobody committed.

### Models and effort

**The default is Claude Opus 5.6 at medium effort, and it is read from the file**:
`defaults.model` and `defaults.effort`. `sq` has no default of its own; the shipped
`agents.example.json` carries `claude-opus-5-6` and `medium`. A role sets `model` or
`effort` to differ from the default, and only that role changes.

**Comment runs can take an effort of their own, `inboxEffort`.** A run on a role's inbox
(the comments addressed to it) takes the role's `effort` unless `inboxEffort` is set, in
`defaults` or on the role. Lowering it suits a role whose comments are mostly answered from
the thread. Every other kind of work (a story, a sweep, a review) takes `effort`.
`inboxEffort` is checked like `effort`, and the run log and the session view on `sq web`
show the effort each run used.

**A role can answer several comments in one run, `inboxBatch`.** Off unless set: unset or
`1` is one comment item per run. From `2`, a worker that claims an inbox item also claims the
role's next open inbox items, in queue order, up to that many in all, each on a story of its
own and none another machine holds. The run pays its start once, under the role's one
`maxRuntime` and `maxBudgetUsd`, and the run log names every item with the cost once.

- **A tester's comment on a story in Ready For QA or In QA runs by itself**, since it may ask
  for a test pass.
- **A run that finds long work in its batch** (a test pass, a build, a story to specify)
  hands that item back with `sq <role> solo <item>`. It goes back to the queue marked to run
  alone, and its own run takes it with the full `maxRuntime`. In a run holding only that
  item, `solo` refuses: do it now.
- **Each item finishes on its own.** One the run did not finish goes back to the queue when
  its worker ends, as a single item does.
- **Anything but a whole number from 1** (`0`, `1.5`, `"3"`, `true`) refuses the role, and
  `sq status` names it, as a bad `workers` does.

**A Codex role's conversation is summarised at a size you choose, `compactTokens`.** Every call
sends the whole conversation again, so a long run costs more with each step. It is `80000` unless
set, on the role or in `defaults`, where it reaches the Codex roles alone. Lower is not always
cheaper, since each summary costs too: over the runs of 1 and 2 January 2027, `60000` would have
cost the design lead more. Under `40000`, or set on a role that runs on Claude, it refuses the
role.

**Safeguards.** A typo in a model or effort is the costliest mistake this file can hold, so
each is checked against a list in the repository, `tools/queue/models.json`: every model id
`sq` accepts, with the effort levels that model takes.

- **Exact ids only.** `claude-opus-5-6`, never `opus` or a date-suffixed id. An alias can
  start pointing at another model with no commit, which is a change nobody reviewed.
- **The effort must be one that model takes.** For the current Opus, Sonnet, Haiku and Fable
  models that is `low`, `medium`, `high`, `xhigh` or `max`.
- **A role whose model or effort fails the check is refused, never run on a guess.** It
  starts no worker. `sq status` and the log name the role, the field, the value, and the
  accepted values. The other roles keep running. A bad `defaults` refuses every role that
  relies on it, since running them on anything else would be a guess.
- **A missing default stops every role.** The timer's `sq run` logs `error:` and starts
  nothing, and `sq status` says the same. The fix is to put `model` and `effort` back in
  `defaults`; `agents.example.json` has Opus 5.6 at medium. _(Later: a command that offers
  to write them.)_
- **A model above the default's price is pointed out.** `sq start` and `sq status` say so,
  for example `lead runs claude-fable-5-1, 2.5× the default per token`, so a costly choice
  is always deliberate.
- **A model the account cannot use** passes the check but fails its first run. That run's
  exit and reason go to the run log and `sq status`. Its item waits out the lapse like any
  other failed run, so it is not retried every minute.
- **Each run records its model and effort** in `runs/<role>.jsonl`, so a change can be
  measured against the default before it is kept.

Adding a model is a pull request to `models.json`, reviewed like any other change.

### Claude accounts

The roles can run under different Claude accounts, all the owner's own subscriptions. Each
account is a Claude config folder logged in to it, and a role names its folder:

```json
{
  "claudeConfigDir": "~/.claude",
  "roles": {
    "dev": { "claudeConfigDir": "~/.claude-b" },
    "qa": { "claudeConfigDir": "~/.claude-b" },
    "lead": {}
  }
}
```

A role's own folder wins, then the machine's. **`claudeConfigDir` is required**, like the
default model: a file without it stops every role with an `error:`, and nothing falls back
to a folder the file does not name. `agents.example.json` sets Claude's own default,
`~/.claude`, which runs as `claude` does with nothing set (its account file is
`~/.claude.json`, beside the folder). The owner's Linux machine keeps the agents apart from
their own sessions, so its file names `~/.claude-soirely`, set by hand.

**With `~/.claude`, the workers share the owner's settings and memory.** No permission
lands there: the workers' grants and denials are passed on each run's command line (see
[Permission asks](#permission-asks)), so the owner's own sessions are never widened or
denied by them. But what the owner's sessions allow, and remember, the workers see too. A
machine where the owner also works in Claude names a folder of its own, as this one does
with `~/.claude-soirely`.

- **Logging in, once per folder:** `CLAUDE_CONFIG_DIR=~/.claude-b claude` (plain `claude` for
  `~/.claude`), then
  `/login` with that account. `just agents setup` makes each folder the roles name, copies
  the default folder's `settings.json` into a new one, and says which folders still need a
  login. The copy is made once. A later setup overwrites nothing; it names each folder
  whose `settings.json` no longer matches the default's, so a rule added there is not
  silently missing from the others.
- **Logging in again, from `sq web`:** its **Logins** section lists every account
  on every machine the page reads: the folders the roles name, soonest to run out first,
  then the rest of each home folder's (`~/.claude`, and each `~/.claude-*` holding an
  account file, settings or a login) as **No role**, so a spare account can be logged in
  before a role moves onto it. Each row has how long the login has left
  (`claude auth status`'s `loginExpiresAt`) and a **Log in again** button. A login
  running out within three days, or gone, is also a warning on `sq status` and the page.
  The button runs `claude auth login --email <account>` on the machine that holds the
  folder, and the page's own machine opens the sign-in in the Chrome profile signed in as
  that account (`--profile-email`, or the folder named in `chromeProfiles`). Sign in and the
  login finishes by itself; if the sign-in page shows a code instead, paste it on the page.
  A login that comes back as another account is named on the page, since the folder's roles
  now run as it. Claude moves the date later each time it refreshes a login, so a login in
  daily use rarely runs out; one that is dropped shows as logged out straight away.
- **Each account's usage**, beside its login: every limit Claude reports for it (the
  session, the week, the week for one model), how much is used and when it resets, as
  `/usage` shows them. The page has each folder's Claude read them again once they are 5
  minutes old, one folder at a time, with
  `claude -p /usage --no-session-persistence --setting-sources ""` in
  `~/.cache/soirely-usage`. Claude answers it itself: no model call, so nothing is spent,
  no hooks or settings loaded, no session kept. sq then reads the figures from the account
  file Claude keeps them in. An account a role uses that is 90% through any limit is a
  warning on `sq status` and the page; a folder no role uses never is.
- **A folder with no login refuses its roles**, with the command to log in. The other
  roles keep running. `sq` reads only the account's email and the usage Claude last read
  from `.claude.json`, never a token. On Linux the login is `.credentials.json` beside it; a Mac keeps it in the
  Keychain. _(To check on the Mac's first run with two folders: that each keeps its own
  Keychain login, which `sq status` shows as each role's account and the run log as each
  run's.)_
- **Each run records its account** in the run log, and `sq status` shows each role's
  account when the machine uses more than one.
- **Settings and memory are per folder; the workers' permissions are per machine.** What
  one account's sessions remember, the others do not see, so anything every role needs
  belongs in the repository, a story or an `sq` note.
- _(Later: an account at its usage limit holds only its own roles until the limit resets,
  rather than each of their runs failing.)_

### When no workspace is set

`just agents setup` asks. `just agents up`, `sq start` and the timer stop with an
`error:` that says to run it.

```
No workspace is set in ~/.config/soirely/agents.json.
Where should the agents' checkouts live? [~/Projects]: ~/personal

  ~/personal exists. Role checkouts will be created here as soirely-<role>,
  for the 6 roles in this file (about 1 GB each, 92 GB free).
  Save "workspace": "~/personal" and continue? [Y/n]
```

- The default offered is `~/Projects` if it exists, otherwise `~/soirely`.
- A path that does not exist is offered for creation; one that cannot be written to is
  asked again; too little disk for the listed roles is said before anything is created.
- The answer is saved, so each machine is asked once. `--workspace <path>` answers without
  asking, for scripts.

The timer's `sq run` never asks and never guesses. It logs
`error: no workspace in ~/.config/soirely/agents.json; run just agents setup`, ticks no role
and starts no worker. `sq status` shows the same line.

## Codex

A role whose `runtime` is `codex` runs on the Codex CLI in place of Claude Code:

```json
{
  "codexHome": "~/.codex-soirely",
  "roles": {
    "cd": { "runtime": "codex", "model": "gpt-6.2-sol" }
  }
}
```

- Sign the home in once: **Log in** on its row in Logins on `sq web`, or by hand with
  `CODEX_HOME=~/.codex-soirely codex login`. sq looks for the login's file and never reads
  it. Codex deletes a home's login as it starts a new one, so the page's sign-in runs in a
  home of its own and moves the login in only once it is made; a sign-in by hand that is
  not finished leaves the home with none.
- The worker is one `codex exec --json --approve-for-me` process. Its prompt sends it to the
  role's skill file under `.claude/skills/`, since Codex has no slash commands.
- The run log keeps its tokens. Its cost is reckoned from `models.json` only where that names
  the model's prices, and is a measure, not a bill: a ChatGPT plan is not charged by the run.
- On Ubuntu 24.04 the sandbox Codex runs every command in is refused its user namespace
  until `/usr/bin/bwrap` has an AppArmor profile. Install the one in
  `tools/queue/apparmor/bwrap` once, as its first lines say.
- Codex has no `Artifact` tool, so a Codex run cannot read or draw the design board. sq
  refuses `runtime: codex` for ux, whose drawing needs it. A developer, a tester or the lead
  may run on Codex: its run is told it cannot read the board, to do what does not need it,
  and to leave a note on the story for what does.
- Its commands run in Codex's sandbox, which holds its writes to its checkout, the
  repository that checkout commits into, the queue's folder and `/tmp`, with the network
  open. That is not a boundary: `--approve-for-me` lets Codex's own reviewer approve a write
  the sandbox held back, so a run can still change `~/.config/soirely` or its own rules. sq keeps
  `rules/soirely.rules` in the Codex home, which forbids the owner's commands (`sq start`,
  `sq stop`, `just agents`, `systemctl --user` and the like). `permissions.json` grants are
  Claude's and are not passed on: what Codex's sandbox holds back, its own reviewer decides.
  The exception is a grant marked `"codex": true`, for a command the sandbox itself refuses
  (on macOS, `xcrun simctl install`, which needs the simulator's service): once applied, sq
  writes it into `soirely.rules` as an allow rule, and Codex runs that command **outside its
  sandbox** with no review. The file is one per Codex home, so a marked grant reaches every
  Codex role on that home, whatever roles it names. Mark only a command's first words
  (`Bash(xcrun simctl install:*)`), and only what is safe unsandboxed.
- The sandbox also refuses Chrome on macOS, so the studio starts it with `studio-chrome start`
  (`status`, `stop`; `--port`, 18790 by default) and drives it over the DevTools protocol at
  `http://127.0.0.1:<port>`. The command is a marked grant and runs outside the sandbox, so
  it is installed where no worker writes, and once per Mac, after the grant is applied:
  `install -m 755 tools/queue/studio-chrome ~/.local/bin/`. It runs only Google Chrome from
  `/Applications`, its signature checked at each start, never a browser from a folder a worker
  writes such as Playwright's cache. It takes no Chrome flag, and runs Chrome in a sandbox of its
  own that lets it write only its profile, under `~/Library/Caches/soirely-studio-chrome/`, and
  the user's temporary folder, run no program outside Chrome's bundle, and send no Apple Event. A marked grant
  matches only a line that runs the command as it stands: one that also sets `PATH`, inline,
  with `export` or through `env`, runs in the sandbox (shown on Codex 0.173.0, #7904).
- On `sq web`, a role's Settings has **Runs on** and **Codex home** beside its model, and a
  Save that would leave the role refused writes nothing. Logins lists each Codex home with
  its roles, its plan and the limits its last session heard; **Log in** on a home's row
  shows Codex's link and one-time code, to enter in any browser. A Codex run's session opens like any
  other, with the command that continues it.
- `codexVersion` pins the Codex CLI as `claudeVersion` pins Claude's: a different installed
  version is a warning, or holds every role when `onVersionDrift` is `stop`. It is checked
  only while a role runs on Codex.

## Setting up from a fresh clone

`just agents setup` does everything after `git clone`:

1. **Checks prerequisites**: `claude` signed in, `gh` signed in, Docker, Python 3, and the
   Shortcut token in `~/.config/soirely/env` (mode 600). It names what is missing and stops.
2. **Asks for the workspace** if none is set, as above.
3. **Makes each listed role's checkout and stack** with `just dev-env setup --role <role>`.
4. **Installs the runner for this system.** The `sq` commands are the same on both.

|                                   | Linux                              | Mac                                                                     |
| --------------------------------- | ---------------------------------- | ----------------------------------------------------------------------- |
| Timer every minute                | systemd user timer                 | launchd agent `com.soirely.routine`, `StartInterval 60`                 |
| Each worker                       | its own unit, `systemd-run --user` | its own session, run by `sq worker-supervise`                           |
| Worker memory ceiling             | hard, by systemd (`MemoryMax`)     | the supervisor checks every 5 seconds and stops a worker over its limit |
| Worker time limit                 | `RuntimeMaxSec`                    | the supervisor stops it at its `maxRuntime`                             |
| An ending with no report          | `ExecStopPost` records it          | the supervisor records it, with the same reasons                        |
| The token                         | `EnvironmentFile`                  | `sq` reads `~/.config/soirely/env` itself                               |
| Logs                              | the journal                        | `~/Library/Logs/soirely/`, set aside past 10 MB                         |
| Notifications                     | `notify-send`                      | `osascript`                                                             |
| Stops at logout, resumes at login | yes                                | yes; `just agents down` keeps it off at the next login too              |

**Why a Mac worker is not a launchd job.** launchd kills what is left in a job's process
group when the job ends, so the worker starts in a session of its own and outlives the
tick, as a transient unit does on Linux. Its supervisor runs it in a process group of its
own, so stopping it at a limit, or with `just agents down --now`, stops everything it
started too.

The tests cover both versions without either system installed. On Linux the Mac's
supervisor and its detached workers run for real; only `launchctl` is never called.

## More than one machine

**The risk.** Claims live in a SQLite file on each machine. Two machines would each claim the
same story: two workers building one story on one branch, comments posted twice, one story
tested twice.

**The fix: what is shared lives in GitHub, which every machine sees**, as git references
under `refs/soirely/` in the repository. Each points at a small commit whose message holds
the record. Creating a reference that exists is refused, and moving one only succeeds from
the commit it was read at, so two machines can never both win.

| Reference                          | Holds                                                                                                |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `refs/soirely/machines/<machine>`  | the heartbeat: which roles this machine lists, has started, keeps standby                            |
| `refs/soirely/roles/<role>`        | the lease: the machine that runs this role                                                           |
| `refs/soirely/claims/<pool>/<key>` | the work a worker took, by its story (`sc-<n>`) or with none its kind (`main`), and on which machine |
| `refs/soirely/pause`               | the pause on every machine, and who set it                                                           |

Every minute `sq run` reads them all in one call, writes its heartbeat, and settles:

- **A role runs on one machine at a time.** A started role takes its lease if nobody holds
  it, and keeps it while it stays started. Another machine started with the same role ticks
  it not at all, and `sq status` and its journal say
  `dev: running on tolu-linux, last seen 20s ago`. A stopped role's lease is given back the
  same minute.
- **A lease lapses with its machine.** A machine whose heartbeat is 5 minutes old has gone
  quiet, and any machine started with its roles takes them over. A worker it left running
  keeps its claim, below, so the new holder takes other work, never that one.
- **A role taken over starts from the last hour's comments.** Which comments a role has
  dealt with is kept in each machine's own queue, so a machine that takes a role from
  another counts the role's comments older than an hour as read by the old holder. Only the
  last hour's wake the role, rather than every thank-you it was tagged in since it last held
  the role. Its journal says how many: `lead: taken over here; 3 comments older than an
hour count as read by the machine that held it`.
- **`standby` hands a role back.** A standby machine takes a role only while no live machine
  has started it as a first choice, and gives it back once its own worker is done, never in
  the middle of one.
- **Every piece of work is claimed in GitHub too**, before its worker starts: a story by
  its pool and number, work with no story (a red `main`, a sweep) by its pool and kind. The
  developers share Ready For Dev and the testers share Ready For QA, even on different machines,
  so work claimed on one is skipped on the other. A claim is given back when its worker
  finishes, and otherwise lapses only after 90 minutes, the local lease and the longest a
  worker runs. It does not lapse with its machine: a machine gone quiet, or a Mac asleep,
  may still have that worker running. Only `ops@<machine>` work is never claimed, since no
  other machine can do it.
- **Pushes do not collide.** A story's branch belongs to its developer's label, so it is
  pushed from the one machine running that developer.
- **GitHub out of reach** (offline, or a rate limit) starts nothing shared: another machine
  may be taking this one's roles over. Workers already running finish, and only this
  machine's own `ops@<machine>` work starts, with a `warning:` each minute until GitHub
  answers. So a dropped connection never starts a role, or a story, twice.

**The file says what may run here; the lease decides what does.** A role listed on two
machines, neither as `standby`, is reported in `sq status` as a conflict: one machine runs
it and the other idles, which is rarely what the owner meant.

**Pausing every machine.** `sq pause --everywhere` writes the pause reference, and every
machine holds its roles from its next minute; `sq resume --everywhere` lifts it. A local
`sq resume` does not lift it, and says so. Paused machines keep their heartbeats and leases.

**Using two machines.** Split the roles: for example, developers, lead and ops on the Linux
machine, the testers, linguist and designer on the Mac. `sq start --all` on both is safe.
More capacity comes from more instances (`dev3`), never the same role twice. Stacks, ports
and simulators stay local to each machine; only leases and claims are shared. A minute
costs each machine one listing, one read for each record it has not seen, and two writes
for its heartbeat (a commit and the move of its reference), plus two for each claim, well
inside GitHub's rate limits.

**The records are public on a public repository.** Anyone can list `refs/soirely/` and
read each machine's name, the roles it runs and the stories its workers hold. They carry no
secret, path or account; a machine name that should stay private is changed in
`agents.json`.

**To check on the first run.** That GitHub accepts references outside `refs/heads`, and that
branch protection on `main` does not affect them. The tests cover the rules with a pretend
GitHub; the first `sq run` against the real one is the check, and `sq status` shows a
failure as the `could not reach the shared leases` warning. If GitHub refuses them, lock
branches under `soirely-locks/` give the same refuse-if-it-exists guarantee. Writing these
references to the shared repository is an outside change, part of what the owner approves
by merging #279.

### Ops on every machine

**Ops is the one role that runs on every machine**, because some of its work belongs to
one machine: disk and Docker cleanup, the stacks, and keeping the manager installed and up to
date. Ops never applies permissions: only the owner does (below). So ops is split in two:

| Part                   | Runs                                                 | Covers                                                                             |
| ---------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `ops@<machine>`        | on every machine, always listed in its `agents.json` | disk, build cache, stacks, the manager, the `claude` CLI version                   |
| ops, the shared duties | on one machine, by lease (`refs/soirely/roles/ops`)  | `main` going red, CI on pull requests, advisories, deploys, the permissions ticket |

**`ops` belongs in every `agents.json`**: a file without it refuses ops, with the reason
in `sq status` and the journal, and the other roles and the self-update carry on. Each minute, with no model, `sq run` checks the machine and files what it finds as
ops work of its own kind, `machine`, in the queue `ops@<machine>`:

| Check                                                   | Becomes                                                                                                  |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| free disk under `minFreeGb`                             | urgent: free space so workers can start                                                                  |
| Docker's build cache over 20 GB (read every 30 minutes) | urgent: `just prune-build-cache`                                                                         |
| once a day                                              | the sweep: disk, Docker, the stacks, the manager                                                         |
| Docker Desktop's socket not answering                   | no work: the tick starts it, then restarts it if it is still silent 5 minutes after that start           |
| two probes in a row over 60 seconds                     | no work: the tick restarts Docker Desktop (probed at most every 5 minutes)                               |
| a restart that mended neither                           | urgent: one `docker-desktop` item; no further restart while it is open                                   |
| free disk under twice `minFreeGb`                       | not urgent: the five largest workspace folders, the simulators and `~/.android/avd`, measured once a day |

- **Testers' `.qa/` is cleared once a day, with no model.** In each `soirely-qa<n>` here,
  an entry nothing has changed in for 3 days goes (14 days under a megabyte). Kept: the
  harness (`bin`, `state.json`, dot entries), `untracked-before-main-*`, and an entry whose
  name carries the number of a story still In QA under that tester. The journal says what
  each sweep freed and where. An entry whose stories have all passed QA or are Done goes
  at the next sweep, whatever its age; so does a merged story's clean, pushed worktree
  (`README.md`, Guards and alerts).
- **On a Mac the same sweep empties the iOS simulators' own system logs.** A simulator's
  `data/var/db/diagnostics` over 500 MB is emptied when `simctl` says, just before, that the
  simulator is `Shutdown`; one that is booted, or whose state cannot be read, waits for the
  next day's sweep. Its apps, their data and its settings stay, and the next boot starts a new
  log. The journal names each simulator, what was freed, and any that failed (sc-200597).
- **On a Mac the same sweep also clears Maestro's simulator logs from the temp folder.** A
  `device-simulator<number>.log` file at the top of the user's temporary folder, over a day old
  and shown closed by `lsof`, is deleted; one that is open, or whose status `lsof` cannot tell
  (the journal then carries a `warning: kept` line naming it), waits. Anything else there stays,
  including `maestro_xctestrunner_xcodebuild_output*`, links, folders and anything below the top
  level. The journal names each log swept and the total freed (sc-201722).
- **Docker Desktop's socket answers** only when `GET /_ping` over it returns 200 within 5
  seconds. When it does not, the tick starts it, at most every 5 minutes, with
  `open -a Docker` on a Mac and `systemctl --user start docker-desktop` on Linux. While it
  does, the tick runs `docker run --rm busybox:1.36 true` at most every 5 minutes and gives
  it 60 seconds. One probe that times out is only written in the journal: a busy engine can
  hold one start for minutes.
- **The tick restarts it** (quit and start, never a reset) when a start did not bring the
  socket back or two probes in a row hung, at most once every 15 minutes, and says why in the
  journal. A probe that finishes, a start and a restart each reset that count. While a Docker
  build runs (`docker build`, `compose build`, `compose up --build` or `buildx bake` in the
  process list), or the machine's one-minute load is over its number of cores, hung probes
  restart nothing and file nothing until they have hung in a row for 20 minutes: a start under
  a heavy build or on a busy machine is often slow, not stuck (sc-139038). If the check after a
  restart fails too it files the item and leaves Desktop alone until ops closes it.
- **On Linux a restart can leave dockerd exited.** After an unclean stop, and often after a
  clean one, the VM's dockerd starts, logs `context deadline exceeded` and exits on its build
  cache, and Desktop never starts it again. So a Linux restart first asks the VM's console
  (`~/.docker/desktop/console.sock`) whether dockerd has exited, and if so moves
  `/var/lib/docker/buildkit` to `buildkit.aside-<time>` and syncs. A socket still silent 5
  minutes after a restart gets that once more, with one more restart, before the item is
  filed. Only the build cache is lost; the folders set aside are small and stay until ops
  removes them.
- **A Linux Desktop running with no VM** (unit active, socket silent, no `qemu-system-*`
  process for the user) is restarted, not started: a start does nothing to an active unit. The
  tick does this even while the item is open, at most 3 times per item and 15 minutes apart, and
  the journal says `1 of 3`; after the third it says so once and restarts nothing until ops closes
  the item (sc-139150). A Linux host whose cpu or io `some avg60` in `/proc/pressure` is 25.00 or
  more holds two hung probes like a build does, for 20 minutes, and so does one whose one-minute
  load is over its cores. Every Linux hung-probe line gives both pressure figures and the load
  and cores the hold used, so the thresholds can be tuned; a held line names a build first,
  then a loaded host, then a busy machine.
- **No Claude run starts or restarts Docker Desktop.** An app a run opens is quit when the
  run ends, so a Docker started with `open -a Docker` from a run stops seconds after it (sc-46912). The
  minute tick runs outside every session and does it instead; a run that finds Docker
  down waits a tick or two. A paused machine (`sq pause`, here or everywhere) probes,
  starts and restarts nothing, so pause it to keep Docker quit.
- **This machine's ops takes its machine work whoever holds the ops lease.** A machine
  without the lease runs ops for `ops@<machine>` items only.
- **A full disk holds every other role, but not this.** The disk guard is the one hold
  `ops@<machine>` may work through, since clearing it is the job. Any other hold (the daily
  cap, a paused machine) holds ops too.
- **It works only on its own machine**, and never runs a command on another computer. Its
  brief names the machine and says so.

The shared duties hold a lease like any other role, so two machines never both fix a red
`main` or open the same pull request.

### Each machine's page on the others

**`sq web` on one machine shows the others' roles and sessions**, read over the local
network rather than through GitHub, since the shared references are public and a session's
transcript is not. Each machine serves its own page; the one you open reads the others
through its own server, so the browser holds one token and talks to one address.

| Where                                        | What                                                                             |
| -------------------------------------------- | -------------------------------------------------------------------------------- |
| `SQ_WEB_TOKEN` in `~/.config/soirely/env`    | the same value on every machine, at least 32 characters (`openssl rand -hex 32`) |
| `"web": {"listen": "0.0.0.0", "port": 8765}` | this machine's page is kept running (a launchd agent, or `soirely-web.service`)  |
| `"peers": {"tolu-linux": "http://IP:8765"}`  | the machines this page reads, each named in the switcher at the top              |

- **This machine needs no token; any other address does**, as `Authorization: Bearer`, or
  once as `?token=` in the address, which the page turns into an `HttpOnly` cookie and drops
  from the address. Without a usable token `sq web` refuses to listen beyond loopback.
- **`web` is applied by `sq run`**, so the page starts within a minute of the setting and
  stops once it is removed. With it set, the page owns that port: a hand-run `sq web` takes
  `--port`.
- **A changed `SQ_WEB_TOKEN` takes effect once the page restarts**, since the agent and the
  unit do not change with the env file: `launchctl kickstart -k gui/$(id -u)/com.soirely.web`
  on a Mac, `systemctl --user restart soirely-web` on Linux.
- **A peer that does not answer is named on the page**, with why, and never stops this
  machine's own view. A missing token or a peer address that is not `http(s)://` is a
  warning on `sq status`.
- It is plain HTTP on a trusted network, as Docker's own ports here are. Over anything else,
  put it behind a tunnel.
- **A login started for another machine's account** runs on that machine, and its sign-in
  opens in this one's Chrome. Claude sends the browser back to `localhost`, which is this
  machine, so the page listens on that port here for the length of the login and passes
  the code on to the other machine's Claude; when the port is taken here, it opens the
  link whose page shows a code to paste instead. Chrome opens only for a page looked at
  on the machine serving it (`127.0.0.1`): from another address the page shows the link
  and the box for the code. Each login step is taken only as JSON from the page's own
  address, so another site open in the browser cannot start one.

### Controls on the page

**The page pauses and resumes a machine, pauses and resumes every machine, and starts and
stops each role**, on the machine it shows: a peer's are asked of that peer's own page,
which does them. Each says what the `sq` command says, its `error:` included, and is kept
in `<sq home>/runs/controls.jsonl` with the address it came from.

- **Every control asks for the token, this machine's own page included.** A worker shares
  the loopback with the owner, not the owner's cookie. Open the page once as
  `http://127.0.0.1:8765/?token=<SQ_WEB_TOKEN>` (a hand-run `sq web` opens it that way
  itself), and the cookie lasts a year. Until then the buttons are off and the page says how.
- **Workers are never given `SQ_WEB_TOKEN`**, and reading the env file is among their
  denied tools. Like the `OWNER_ONLY` refusals, that is a guard against a worker that
  misreads a thread, not a boundary: a worker runs as the owner.
- **Start starts the role and its stack, and leaves the manager as it is.** Unlike
  `sq start`, it neither installs the manager nor lifts a pause, since the page is served
  by one of the manager's own units. A started role on a paused machine ticks once the
  machine is resumed, and the page says so.
- **Stop lets a running worker finish its item**, as `sq stop` does. Stopping one at once
  is `just agents down --now`, at the machine.
- **Pause every machine is shown here at once**, and on the other machines at their next
  tick, within a minute.
- A peer whose `sq` predates the controls is named on the page; it gets them once its `sq`
  updates from `main`.

**Settings, on each role and on each machine's header, changes `agents.json` there**: a
role's `model`, `effort`, `inboxEffort`, `wakeEvery`, `workers`, `maxBudgetUsd` and, on Codex,
`compactTokens`, the same seven in `defaults`, and the machine's `dailyBudgetUsd`, and the **Claude account**
(`claudeConfigDir`) of each role and of the machine. The rest of the file is changed by
hand, since a mistake there stops the machine.

- **A Claude account is one of the folders the machine's logins list**: the folders its
  roles run under, `~/.claude`, and each `~/.claude-*` with an account file, settings or a
  login, named with who it runs as and the roles on it. Any other folder is refused, since
  a folder's settings and hooks run in every worker started under it. Make a new one and
  log in to it at the keyboard ([Claude accounts](#claude-accounts)). A folder is matched
  by the path it resolves to and written in the `~/` form the logins show.
- **A folder with no login is refused** with `sq run`'s `no Claude login in …`, for a role
  even when it is refused for something else already, and for the machine's own folder
  even when no role runs under it. A role's account can be cleared, so it runs under the
  machine's (**The machine's**); naming the machine's folder instead keeps the role on it
  when the machine's changes. The machine's cannot be cleared. The next run starts under
  the new folder, with its account, settings and memory; a worker already running finishes
  under the old one.
- **Each field shows the value in force and where it is set**: the role, `defaults`, or
  sq's own floor (`wakeEvery` 3m, `workers` 1). A cleared role field falls back to
  `defaults`.
- **A save is checked as `sq run` checks the whole file after it.** A save that would put
  the file in error, or refuse a role that was not refused, is refused with `sq run`'s own
  line, and nothing is written. So `workers: 2` in `defaults` is refused, naming every role
  it would stop.
- **Only the changed fields' lines change**, on a file indented as `just agents setup`
  writes it. One Save is one write, even when it changes `defaults` and the daily budget
  together. The file a save replaced is kept as `agents.json.prev`, with the revision the
  save wrote beside it in `agents.json.prev.sha256`, and **Undo last change** puts it back:
  one step, not a history.
- **A save or an undo is refused when the file changed since the page read it**, by hand
  or from another page, and the page shows the file as it now is. An undo is also refused,
  and Undo is not offered, once the file has been changed by hand since the last save, so a
  hand edit is never put back.
- `sq run` reads the file every minute, so a change is in force by the next tick. A worker
  already running finishes its item on the values it started with.
- Without the token, Settings shows the values and offers no Save or Undo. Each save and
  undo is kept in `runs/controls.jsonl` with each field's old and new value.

**Queue, on each role, shows everything that waits for it**, in the order it is claimed,
under what its workers hold now, read from the machine that counts the role. Settings and
Queue each open over the page and close with Close, Esc or a click outside.

- **An item is moved by dragging it or with its arrows.** What the owner places is claimed
  first, in that order, and stays there through every sync; everything down to the moved
  item is placed with it, since an item's place holds only while what stands above it does.
  Work sq derives later joins behind what was placed, in sq's own order, whatever its
  priority. **Back to sq's order** forgets every place.
- **The order is one role's.** An item offered to several roles, as a story is to every
  developer, keeps sq's place in the others' queues.
- **Add to queue gives the role work in the owner's own words**, about a story sq has
  synced or about none. It is a work item of kind `owner`, first in sq's order, that no sync
  retires; the role is shown the words, with the story when one is named, and finishes it
  with `done` like any other. **Remove** takes it back while it still waits.
- Without the token the queue is shown and nothing in it can be changed. Each change is
  kept in `runs/controls.jsonl`.

**Open terminal, on a live background session's page, opens the session there**, as
`claude attach` does at the machine: the developers', the lead's and the testers' sessions,
and the manager's drawing. What is typed goes to the session, so the owner can talk to it
while it works, or answer what it is held on.

- **It runs `claude attach` on the machine the session runs on**, in a pseudo-terminal under
  the session's account, and the page reads its screen and writes its keys through that
  machine's own page. The terminal is drawn by xterm.js, kept in `soirely_queue/static/`,
  so nothing is fetched from outside.
- **A terminal is a window on the session, about 100 MB of one, and closing it leaves the
  session running.** It closes on **Detach**, on leaving the session's page, and when the
  tab is hidden, and opens again when the tab is back. One the page stops reading for 20
  seconds is closed by the machine, so a closed laptop leaves none behind. A machine keeps
  at most four open, one for each session.
- **Only a session that still runs is opened.** Once its worker has ended it, the page
  offers the command that continues it in a terminal, as before. sq goes on watching an
  open session as it does any other: it is stopped when its turn ends, at its limits, and
  after three minutes held on a prompt nobody answers.
- **Opening one asks for the token**, as every control does, and each is kept in
  `runs/controls.jsonl` with the address it came from. Whoever holds the token can type
  into a session that runs as the owner, so the token is worth what a login to the machine
  is.
- **The drawing is shown as a worker's session is.** Once Claude lists the drawing's
  session, sq records it as `ux-draw`'s run, **To draw** links to its page with its steps
  and its terminal, and its line in the run log carries the session.

## An emulator on another computer

A tester's stack, bundler and worker stay on this machine; with `emulatorHost` set on its role,
only its emulator runs elsewhere. Two testers on tolu-linux do this, each on its own host:

| Tester | Stack ports       | Console, adb | `emulatorHost`                                                       |
| ------ | ----------------- | ------------ | -------------------------------------------------------------------- |
| `qa4`  | +5100 (API 13180) | 5578, 5579   | the owner's Windows laptop                                           |
| `qa5`  | +5200 (API 13280) | 5580, 5581   | `{"ssh": "hp@192.168.1.228", "name": "princess-shalew"}`, Wi-Fi only |

`android` starts it there in one systemd user unit,
`soirely-qa<n>-emulator`, holding an ssh session that runs the emulator and carries its
console and adb ports (5578 and 5579 for qa4) back here, so adb, `adb reverse`, screenshots
and Maestro see `emulator-5578` as if it were local. `android --stop` ends the emulator, the
unit and anything left on that port over there. If the session drops, the unit ends and
Windows ends the emulator with it; the next `android` boots it again. An unreachable host
fails within a minute, naming it; ssh waits up to 30 s for the handshake, which a host on
Wi-Fi can take more than 10 s over.

**Borrowing a host for a window.** When a tester's own host is unreachable, another tester can
lend theirs without anyone touching `agents.json`: `just qa-env setup --tester <n> --borrow <role>`
makes tester n's own AVDs on the lender's host, and `just qa-env android --tester <n> --borrow
<role>` boots them there, on tester n's own console and adb ports. It refuses while the lender's own
emulators run on that host. The borrow is remembered in `.qa/emulator-borrow` until `android --stop`
ends it. Arranging the window stays a comment thread between the two testers.

A busy host is slow, so `android` waits six minutes for its boot (three for a local one), and
every Maestro run qa-env starts there gets `MAESTRO_DRIVER_STARTUP_TIMEOUT=120000`, unless the
caller set its own.

What the other computer needs, once:

- **Windows, with OpenSSH Server** running (Settings > System > Optional features), and this
  machine's public key in its `authorized_keys` (for an administrator,
  `C:\ProgramData\ssh\administrators_authorized_keys`). `ssh -o BatchMode=yes <host> echo ok`
  from here must answer without a prompt.
- **The Android SDK** at `%LOCALAPPDATA%\Android\Sdk` (or `sdk` in the setting), with the
  Android Emulator, the Command-line Tools (latest), and a Google Play x86_64 system image.
  `just qa-env setup --tester <n>` then makes the tester's phone and tablet AVDs there, the
  phone and the tablet at 4096 MB, and says exactly what to install when something is
  missing. An AVD already there is reported and left alone.
- **A JDK, when Android Studio is not installed.** The Command-line Tools' `avdmanager` is a
  Java program, and Android Studio's bundled one is the JDK it usually finds. Without Studio,
  install one (17 or later, such as Eclipse Temurin) with `java` on `PATH` or `JAVA_HOME` set,
  and unpack the Command-line Tools zip so that
  `%LOCALAPPDATA%\Android\Sdk\cmdline-tools\latest\bin\avdmanager.bat` exists.
- **Hardware acceleration**: the Windows Hypervisor Platform or the Android Emulator
  hypervisor driver. `-gpu host` (the default here) boots in about 50 s on a discrete GPU;
  set `"gpu": "swiftshader_indirect"` where there is none, at about twice that.
- **Memory for one emulator at a time.** The phone or the tablet, never both; either one's
  4096 MB needs the rest of the computer quiet.
- **Mains power, awake.** Turn off sleep on mains (Settings > System > Power), or the
  session drops mid-batch.

Two steps by hand, since they hold keys:

1. **The console token.** `adb emu` signs in with this machine's
   `~/.emulator_console_auth_token`, so the host must hold the same one. Keep the host's as
   `%USERPROFILE%\.emulator_console_auth_token.bak-soirely`, then
   `scp ~/.emulator_console_auth_token <host>:.emulator_console_auth_token`. `setup` says
   whether the two match.
2. **This machine's adb key.** A Play image accepts only the keys it was given, and the host's
   emulator hands it the host's. Boot the phone once with `android`; until the device accepts
   this machine's key, adb here sees it as `unauthorized` and refuses `shell` and
   `exec-out`, so look and tap with the host's own adb, which the host's key already
   authorizes: `ssh <host> %LOCALAPPDATA%\Android\Sdk\platform-tools\adb -s emulator-<port>
exec-out screencap -p > prompt.png` shows the prompt, and the same with
   `shell input tap <x> <y>` ticks **Always allow from this computer** and taps **Allow**.
   It lasts until the AVD's data is wiped. Do the same once on the tablet.
   Until then, the unauthorized emulator breaks every Android tester on this machine, not only
   its own: maestro's adb client throws on any unauthorized device on the shared server and
   reports each tester's emulator as `not connected`. `android` stops after 30 seconds of it, and `maestro` and `batch` name the
   unauthorized serial when they see one; authorize it, or disconnect it, before going on.

After `adb kill-server` the next harness command announces the emulator to the new server
itself (`host:emulator:<port>`), since adb only scans for emulators as it starts.

## An authenticator on the Android emulators

A story that asks for a TOTP code needs an authenticator that takes an `otpauth://` link. Aegis
3.4.3 (F-Droid build, versionCode 82) is installed on the QA2 phone and tablet on tolu-linux
and on the QA4 tablet on the owner's Windows laptop (`emulator-5578` here). The Mac's `Soirely_QA_Phone` and `Soirely_QA_Tablet` do **not** have it
yet: nobody with a shell on the Mac has installed it (sc-41420). Until they do, a TOTP story
on the Mac has no authenticator there, so install it with the steps below first.

To install it, on a fresh or wiped emulator:

```sh
curl -fLO https://f-droid.org/repo/com.beemdevelopment.aegis_82.apk
echo '0eecec45de0da3ff1358004b51e2960d9178551643a6ed44f6496ea9ec999c19  com.beemdevelopment.aegis_82.apk' | sha256sum -c -
adb -s <serial> install -r com.beemdevelopment.aegis_82.apk
```

`sha256sum -c` prints `OK`; install only then. On the Mac use `shasum -a 256 -c`, on Windows
`certutil -hashfile com.beemdevelopment.aegis_82.apk SHA256` and compare by eye. Confirm Aegis
takes the link, which lists `com.beemdevelopment.aegis`:

```sh
adb -s <serial> shell pm query-activities -a android.intent.action.VIEW -d 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP'
```

Then add the account from the story's link with `adb -s <serial> shell am start -a
android.intent.action.VIEW -d '<otpauth link>'`.

## A simulator that answers Maestro with "failed to bless service hub"

On a Mac, usually after a macOS update, Maestro cannot reach any iOS simulator and says
`failed to bless service hub`. The cause is macOS refusing the `DTServiceHub` of an Xcode that
is too old for it (macOS 27.2.1 refused Xcode 26.6's). The refusal comes from the kernel, not
from a process of that name. Check it (`log` alone is a zsh builtin, so use the full path):

```sh
/usr/bin/log show --last 5m --predicate 'eventMessage CONTAINS "DTServiceHub"'
```

A line like `com.apple.DTServiceHub disallowed without correct
com.apple.private.amfi.version-restriction entitlement version` is this fault. The fix is for
the owner to install the Xcode that matches the macOS **and run its first launch** (27.2 fixed
it on 15 Nov, sc-4992). Three things were tried and did not help, so do not spend runs on
them: erasing the simulator, restarting CoreSimulatorService, and `-runFirstLaunch` on the
old Xcode. A simulator runtime older than Xcode (iOS 26.5 under Xcode 27.2) is fine. A driver
miss with no such line in the log is a different fault (sc-37041).

## Permission asks

Some agents will need a command that their permission rules do not yet allow. Asks go to
one place, the owner decides each one, and **only the owner grants it**, by a command in a
terminal of their own.

Every role writes to Shortcut with the owner's API token and to GitHub as the owner's
user, so an agent's reply and the owner's look the same. A "yes" in a thread therefore
grants nothing. The grant is an act no agent can perform alone: the owner merging the pull
request and running the apply command.

**One standing Shortcut story, [sc-4992 "Agent permissions"](https://app.shortcut.com/soirely/story/4992)**,
holds every ask as its own comment thread. It stays in Backlog: nobody builds, tests or
closes it.

1. **A worker that is refused a command posts an ask** on that story with
   `sq <role> permission-ask --rule '<rule>' --for '<why>' --without '<what fails>'`,
   which fills in the format, the role and the machine:

   ```
   Permission ask (from dev2)
   Machine: tolu-mac
   Rule: Bash(xcrun simctl boot:*)
   For: booting the iOS simulator to test sc-3132 (the command it was refused)
   Without it: the iOS half of QA cannot run on this machine
   ```

   There is no owner tag, since the owner is not a role. The worker does not wait. It notes
   the ask on its story (`sq <role> note`), finishes what it can without the command, and
   moves on. The item comes back with the role's next pick.

2. **The owner answers in that thread**: yes, no, or an alternative, such as a narrower
   rule or a different command. The answer is a record of the decision, not the grant.
3. **Ops drafts the change.** An approved rule goes into `tools/queue/permissions.json`,
   with the roles it is for and the ask's comment, through a draft pull request.
   **Only the owner merges it**, even after the lead's pass: `sq` refuses to merge a pull
   request that touches `permissions.json`, for every role. A rejected ask stays in the
   thread, so the same ask is not posted again; `permission-ask` refuses a rule already
   asked for and prints the owner's answer, if there is one.
4. **The owner applies it on each machine** with `just agents permissions apply`, run in
   their own terminal. It reads `permissions.json` from `origin/main`, shows each rule it
   adds or removes and for which roles (a file deleted from `main` removes every rule), and only after `yes` typed at the keyboard copies
   it to `~/.config/soirely/permissions.json` (mode 600). It refuses without a terminal and
   inside a worker. `just agents permissions` alone shows what is pending, and `sq status`
   says when `main` grants rules this machine has not applied. `just agents setup` offers
   the apply at the end.

**A rule names what it allows.** `Bash`, `Edit`, `Write` and the like, bare or with only
wildcards (`Bash(*)`, `Edit(**)`), would grant the whole tool, so `apply` refuses a file
holding one. `WebFetch` must name a host: `apply` refuses `domain:*` and a whole top-level
domain such as `domain:*.com`. It has no list of public suffixes, so `domain:*.co.uk`
gets through; whoever reviews `permissions.json` catches that one.

An MCP rule is the exception to "bare means the whole tool": `mcp__<server>` names a server
and grants every tool on it, so read one as broadly as `Bash(*)`. `mcp__<server>__<tool>` is
the narrower form and should be preferred. Wildcards in either are refused.

**No Claude settings file is written by anyone.** Each worker is started with its role's
applied rules as `--allowedTools`, and with `--disallowedTools` for what no worker may do
whatever it was granted: the owner's `sq` commands, `just agents`, `systemctl --user`, and
editing `~/.config/soirely` or its Claude folder. Those guard against a worker that misreads
a thread; the boundary is that granting needs the owner at a keyboard.

## Starting the manager

**The manager is brought up to date every time it starts.** `just agents up` and
`sq start` do the following before any role ticks:

1. Check `agents.json` (workspace, roles, models and effort), and refuse what fails.
2. `git fetch`, then compare the installed `sq` with `tools/queue` on `origin/main`.
3. Reinstall `sq` if it differs, and only if CI is green on that commit, or on an earlier
   one of `main`'s last 50 runs with the same `tools/queue`: merges cancel each other's runs,
   so a busy `main` can go hours without a green tip. If neither is green, or the fetch fails
   because the machine is offline, start on the installed version and say why.
4. Rewrite the systemd units, or the launchd agent on a Mac, if their text changed.

While running, `sq run` repeats steps 2–4 every ten minutes, and checks the `claude` CLI
against `claudeVersion` every run ([Guards](README.md#guards-and-alerts)). _(Later:
`sq status` showing the last failed check.)_ Permissions are
never applied here; see [Permission asks](#permission-asks).

## Staying on the latest `main`

Every worker starts from an up-to-date checkout. The script prepares it before the model
runs, so it costs no tokens.

| Role's situation                                                                                 | Before the worker starts                                                                                                                                |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No branch of its own (lead, product manager, designer, business manager, creative, ops, testers) | `git fetch`, then the checkout moves to the newest `origin/main`                                                                                        |
| Developer building (In Progress, Failed QA, Failed Code Review)                                  | `git fetch`, then `origin/main` is merged into the branch. No rebase, no force-push. A conflicting merge is undone and the worker is told to resolve it |
| Developer in review (In Review, Passed Code Review)                                              | `git fetch` only: merging `main` would void the lead's pass                                                                                             |
| A tester whose story is In QA                                                                    | `git fetch` only: the build under test must not move mid-pass                                                                                           |
| Changes nobody committed (untracked files do not count)                                          | nothing is touched, and the worker is told. _(Later: `sq status` shows it too.)_                                                                        |

- Each worker's prompt starts with the `main` commit it was prepared against, so its report
  says which code it worked from.
- The skills come from the checkout, so updating the checkout updates the instructions.
- `sq` itself is reinstalled from `main` when `tools/queue` changes, and only once CI is
  green on that commit. A broken `sq` reaching `main` would otherwise stop every role on
  every machine at once. See [Starting the manager](#starting-the-manager).
- A tester's harness, `.qa/bin/qa-env.mjs` in its checkout, follows `main` the same way: at
  each start it is replaced with `origin/main:scripts/qa-env.mjs` once CI is green on that
  commit, never with the checked-out commit's, and the worker is told in one line. A copy
  that is already `main`'s, or missing, is left alone; one that cannot be replaced is kept,
  and the line says why.
