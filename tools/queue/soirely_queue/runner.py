"""`sq run`: once a minute, with no model, sync once and tick each started role whose minute
it is. A wake starts one worker, `sq worker`, which runs `claude -p` for that one item.

Everything a run decides is printed, one line each, for the journal."""

import contextlib
import datetime
import json
import os
import shutil
import signal
import subprocess
import sys
import threading
import time

from . import (background, checkout, desktop, drawing, harness, leftovers, local, machine, permissions,
               review,
               roles, runlog, runtimes, sessions, shared, store, sync, update, work)
from .runtimes import codex

VERSION_EVERY_SECONDS = 10 * 60
# `claude -p` stays up while a background shell it started still runs, so a run whose item
# is done and whose answer is written is given this long to exit, then ended.
SETTLE_SECONDS = 15
STOP_GRACE_SECONDS = 5
READER_SECONDS = 5
MILESTONES = ("At each milestone (a branch pushed, a part built, a result found) write one "
              "line with `sq {role} note sc-<n> --text '…'` and push what you have, so a "
              "run stopped part way loses minutes, not the thread.\n"
              "If a story comes with your checkpoint, start from it: take what it says as read "
              "and checked, and open only what changed since or what it leaves out. Where your "
              "skill asks for a full pass, such as the lead's re-review, still do all of it. "
              "Before `done`, save a new one with `sq {role} checkpoint sc-<n>`, so your next run "
              "on the story need not read again what you read.")


SLOW_SECONDS = 30


def due(role, minute, every=3):
    """A role wakes once every `every` minutes; the testers' offsets keep them apart."""
    return minute % every == roles.ROLES[role].get("offset", 0) % every


def started(db):
    return set(store.get_meta(db, "started") or [])


def set_started(db, role_names, on):
    now = started(db)
    store.set_meta(db, "started", sorted(now | set(role_names) if on else now - set(role_names)))


def paused(db):
    return store.get_meta(db, "paused")


def once(db, key, value):
    """True the first time `value` is seen under `key`, so a warning is given once."""
    if store.get_meta(db, key) == value:
        return False
    store.set_meta(db, key, value)
    return True


def installed_claude():
    try:
        out = subprocess.run(["claude", "--version"], capture_output=True, text=True,
                             timeout=30).stdout
    except (OSError, subprocess.TimeoutExpired):
        return None
    return out.split()[0] if out.strip() else None


def claude_version(db, now, probe=installed_claude):
    seen = store.get_meta(db, "claude_version") or {}
    if now - seen.get("at", 0) >= VERSION_EVERY_SECONDS:
        seen = {"at": now, "version": probe()}
        store.set_meta(db, "claude_version", seen)
    return seen.get("version")


def drift(config, version):
    pinned = config.get("claudeVersion")
    if not pinned or not version or version == pinned:
        return None
    return (f"claude is {version}, but agents.json pins {pinned}: set claudeVersion to "
            f"{version} once you are happy with it, or install {pinned} again")


def codex_version(db, now, probe=codex.installed):
    seen = store.get_meta(db, "codex_version") or {}
    if now - seen.get("at", 0) >= VERSION_EVERY_SECONDS:
        seen = {"at": now, "version": probe()}
        store.set_meta(db, "codex_version", seen)
    return seen.get("version")


def codex_drift(config, version):
    pinned = config.get("codexVersion")
    if not pinned or not version or version == pinned:
        return None
    return (f"codex is {version}, but agents.json pins {pinned}: set codexVersion to "
            f"{version} once you are happy with it, or install {pinned} again")


def guards(config, home, platform, db, ready, say):
    """Reasons no new worker may start right now, each told to the owner once a day."""
    reasons = {}
    free, floor = machine.free_gb(config), config.get("minFreeGb", 15)
    if floor and free < floor:
        reasons["disk"] = f"only {free:.0f} GB free, under minFreeGb {floor}: no new workers"
    cap = config.get("dailyBudgetUsd")
    if cap:
        total = sum(runlog.spent(home, ready).values())
        if total >= cap:
            reasons["budget"] = (f"${total:.2f} spent today, at dailyBudgetUsd {cap}: "
                                 "no new workers")
    today = datetime.date.today().isoformat()
    for guard, reason in reasons.items():
        say(f"held: {reason}")
        if once(db, f"told:{guard}", today):
            platform.notify("Soirely agents held", reason)
    return reasons


def holding(db, now):
    """The (pool, claim key) pairs this machine's workers hold right now."""
    return {(row["pool"], store.claim_key(row)) for row in db.execute(
        "select pool, story_id, kind from work where status = 'claimed' and lease_until >= ? "
        "and kind != 'machine'", (now,))}


def void_passes(db, now, say):
    from . import actions
    from .cli import refresh_work
    try:
        moved = actions.void_passes(actions.Context(db, "runner", None))
    except Exception as error:  # noqa: BLE001 — Shortcut down: the lead's review item stands
        return say(f"warning: could not move a voided pass back to In Review ({error})"[:240])
    for story_id in moved:
        say(f"sc-{story_id}: pushed after its pass, back to In Review")
    if moved:
        refresh_work(db, now)
    return None


def hand_over_demos(db, now, say):
    from . import actions
    from .cli import refresh_work
    try:
        moved = actions.hand_over_demos(actions.Context(db, "runner", None))
    except Exception as error:  # noqa: BLE001 — Shortcut down: the next minute tries again
        return say(f"warning: could not move a passed demo to Ready For Dev ({error})"[:240])
    for story_id in moved:
        say(f"sc-{story_id}: demo passed and merged, now Ready For Dev")
    if moved:
        refresh_work(db, now)
    return None


def any_active(platform, config, role):
    count = machine.settings(config, role).get("workers")
    return any(platform.worker_active(name) for name in machine.worker_names(role, count))


MERGE_TRIES = 3


def merge_passed(db, home, mine, now, say):
    """Merges a pull request the lead passed with nothing left open, as `sq <role> merge` would,
    rather than starting a worker only to run that command. A refusal (a conflict, a red
    check, a thread opened since the pass) leaves the item to the role, and so does any merge
    `work.merged_by_sq` keeps for it: a story in steps or split over pull requests, a
    translation ticket, a demo-only story's design."""
    import argparse

    from . import actions
    tried = store.get_meta(db, "merge_tried") or {}
    rows = db.execute("select * from work where kind = 'merge' and status = 'open'").fetchall()
    prs = store.prs(db)
    tried = {key: count for key, count in tried.items() if key in {str(r["id"]) for r in rows}}
    for row in rows:
        role = row["roles"].split(",")[0]
        pr = store.pr(db, row["pr"]) if row["pr"] else None
        story = store.story(db, row["story_id"]) if row["story_id"] else None
        if role not in mine or role in roles.LINGUISTS or not pr or not story \
                or tried.get(str(row["id"]), 0) >= MERGE_TRIES \
                or not work.merged_by_sq(story, pr, prs):
            continue
        taken = db.execute("update work set status = 'claimed', claimed_by = ?, worker = 'sq', "
                           "lease_until = ? where id = ? and status = 'open'",
                           (role, now + store.LEASE_MINUTES * 60, row["id"])).rowcount
        if not taken:
            continue
        try:
            said = actions.merge(actions.Context(db, role, home / "cache"),
                                 argparse.Namespace(pr=row["pr"], text=None))
        except Exception as error:  # noqa: BLE001 — Refused, or GitHub or Shortcut failing
            store.release(db, row["id"])
            # "Try again in a minute" while GitHub works out whether it merges; anything else
            # is the role's to act on.
            again = "try again" in str(error)
            tried[str(row["id"])] = tried.get(str(row["id"]), 0) + 1 if again else MERGE_TRIES
            if not again or tried[str(row["id"])] >= MERGE_TRIES:
                say(f"{role}: PR #{row['pr']} left to {role} to merge: {str(error)[:200]}")
            continue
        store.finish(db, row["id"], note=f"merged by sq: {said}")
        say(f"{role}: {said}")
    store.set_meta(db, "merge_tried", tried)


def agree(db, config, platform, now, say, remote, ready):
    """Settles with the other machines. Returns `(view, mine, elsewhere)`, or None when
    GitHub cannot be reached: then another machine may be taking this one's roles over, so
    nothing shared starts here, and only this machine's own ops work runs."""
    held_before = (store.get_meta(db, "shared_view") or {}).get("mine")
    try:
        agreed = shared.reconcile(remote, db, config, started(db) & ready,
                                  lambda role: any_active(platform, config, role),
                                  holding(db, now), now, bool(paused(db)))
    except Exception as error:  # noqa: BLE001 — offline, rate-limited, or GitHub refusing
        store.set_meta(db, "shared_unreachable", str(error)[:160])
        say(f"warning: could not reach the shared leases ({str(error)[:160]}); starting only "
            "this machine's own ops work until it can")
        return None
    store.set_meta(db, "shared_unreachable", None)
    if held_before is not None:
        take_over_inbox(db, agreed[1] - set(held_before), now, say)
    return agreed


TICK_SECONDS = 300
STALLED_SECONDS = 180


class TickTooLong(BaseException):
    """A BaseException, like KeyboardInterrupt, so no `except Exception` in a step swallows it."""


@contextlib.contextmanager
def time_limit(seconds):
    """Stops the tick `seconds` from now. Workers are their own units or sessions, so they
    carry on; the timer starts the next tick."""
    def stop(*_):
        raise TickTooLong(f"the tick ran past {seconds}s and was stopped")
    before = signal.signal(signal.SIGALRM, stop)
    signal.alarm(seconds)
    try:
        yield
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, before)


def take_over_inbox(db, roles_, now, say):
    """A role this machine has just taken from another starts from the comments of the last
    hour: what is older, the machine that held it has read."""
    if not roles_:
        return
    read = work.read_before_takeover(store.stories(db), sorted(roles_), store.handled(db),
                                     machine.manual_testers(), now - work.TAKEN_OVER_GRACE)
    for role in sorted(roles_):
        store.mark_handled(db, role, read.get(role, []))
        say(f"{role}: taken over here; {len(read.get(role, []))} comments older than an hour "
            "count as read by the machine that held it")
    if read:
        from .cli import refresh_work
        refresh_work(db, now)


class Phases:
    """How long each part of a tick took, said when the tick ran long or its sync stopped."""

    def __init__(self, clock):
        self.clock, self.began = clock, clock()
        self.at, self.took = self.began, {}

    def mark(self, name):
        at = self.clock()
        self.took[name] = self.took.get(name, 0) + at - self.at
        self.at = at

    def slow(self, db, now):
        self.mark("roles")
        total = self.at - self.began
        report = store.get_meta(db, "sync_report") or {}
        mine = report.get("at") == now
        if total <= SLOW_SECONDS and not (mine and report.get("cut")):
            return None
        parts = []
        for name, took in self.took.items():
            if name == "sync" and mine:
                inside = ", ".join(f"{part} {seconds:.1f}s"
                                   for part, seconds in report["took"].items())
                parts.append(f"sync {took:.1f}s ({inside})")
            else:
                parts.append(f"{name} {took:.1f}s")
        line = f"tick took {total:.1f}s: {'; '.join(parts)}"
        if mine and report.get("cut"):
            line += (f". Sync stopped at its {sync.BUDGET_SECONDS}s budget in "
                     f"{', '.join(report['cut'])}, so roles ticked from the last whole sync")
        return line


def run(db, home, platform, sq, python, now=None, dry_run=False, say=print,
        load=machine.load, probe=installed_claude, remote=None, clock=time.monotonic,
        codex_probe=codex.installed):
    now = now or time.time()
    try:
        config = load()
    except machine.ConfigError as error:
        return say(f"error: {error}")
    errors, refused, ready = machine.check(config)
    for error in errors:
        say(f"error: {error}")
    if errors:
        return None
    if not os.environ.get("SHORTCUT_API_TOKEN"):
        return say(f"error: SHORTCUT_API_TOKEN is not set in {machine.env_file()}; "
                   "nothing synced, no role ticked")
    version = claude_version(db, now, probe)
    late = drift(config, version)
    if late:
        say(f"warning: {late}")
        if once(db, "told:drift", version):
            platform.notify("Soirely: claude version drifted", late)
        if config.get("onVersionDrift") == "stop":
            return say("held: onVersionDrift is stop, so no role ticks until the pin matches")
    if any(values["runtime"] == runtimes.CODEX for values in ready.values()):
        late = codex_drift(config, codex_version(db, now, codex_probe))
        if late:
            say(f"warning: {late}")
            if once(db, "told:codex-drift", late):
                platform.notify("Soirely: codex version drifted", late)
            if config.get("onVersionDrift") == "stop":
                return say("held: onVersionDrift is stop, so no role ticks until the pin "
                           "matches")
    running = started(db)
    for role, why in refused.items():
        # A started role that cannot run is an error, for whatever alerts on the journal.
        say(f"{'error' if role in running else 'refused'}: {role}: {why}")
    phases = Phases(clock)
    try:
        done = tick(db, home, platform, sq, python, now, dry_run, say, remote, config, ready,
                    phases)
        if not dry_run:
            store.set_meta(db, "ticked_at", time.time())
        return done
    finally:
        slow = phases.slow(db, now)
        if slow:
            say(slow)


def tick(db, home, platform, sq, python, now, dry_run, say, remote, config, ready,
         phases):
    errors = sync.sync(db, now)
    phases.mark("sync")
    if errors and not store.get_meta(db, "synced_ok_at"):
        return say(f"error: {'; '.join(errors)}")
    if not dry_run:
        try:
            sync.rerun_red(db, now, say)
        except Exception as error:  # noqa: BLE001 — a rerun is a saving, never a reason to stop
            say(f"warning: could not rerun red checks ({str(error)[:160]})")
        phases.mark("reruns")
    from .cli import refresh_work
    local.checks(db, config, now, dry_run=dry_run)
    if not dry_run:
        if local.sweep_scratch(db, config, now, say):
            local.measure_litter(config, True)
        stop_leftovers(db, home, platform, say)
    phases.mark("local checks")
    refresh_work(db, now)
    if not dry_run:
        void_passes(db, now, say)
        hand_over_demos(db, now, say)
    if not dry_run and update.check(db, home, now, say):
        say("the new sq takes over from the next minute")
        platform.restart_web()
    if not dry_run:
        platform.install(sq, machine.env_file(), python)
    remote = remote or shared.GitHubRefs()
    # Settled even while paused, so a pause here never hands this machine's roles away.
    agreed = None if dry_run else agree(db, config, platform, now, say, remote, set(ready))
    if paused(db):
        return say(f"paused since {paused(db)}: sq resume starts the roles again")
    held = guards(config, home, platform, db, list(ready), say)
    if agreed:
        view, mine, elsewhere = agreed
        if view.paused():
            pause = view.paused()
            return say(f"paused everywhere by {pause.get('machine')}: sq resume --everywhere "
                       "starts every machine again")
        skip = view.taken_elsewhere()
    else:
        view, mine, elsewhere, skip = None, set(), {}, set()
    if not dry_run:
        desktop.wake_docker(db, now, say)
    phases.mark("update and lease")
    if not dry_run and not held:
        merge_passed(db, home, mine, now, say)
    minute = int(now // 60)
    # A dry run previews every ready role, started or not, whatever the minute.
    for role in sorted(set(ready) if dry_run else set(ready) & started(db)):
        if not dry_run and not due(role, minute, machine.minutes(ready[role]["wakeEvery"])):
            continue
        # ops@<machine> runs on every machine; the lease decides only ops' shared duties.
        kinds = None
        if role not in mine and not dry_run:
            if role != "ops":
                where = elsewhere.get(role)
                say(f"{role}: running on {where[0]}, last seen {where[1]}s ago" if where
                    else f"{role}: not held here" if view else f"{role}: held back, offline")
                continue
            kinds = ("machine",)
        if dry_run:
            waiting = store.waiting(db, role)
            say(f"{role}: would wake for {waiting[0]['reason']}" if waiting else f"{role}: idle")
            continue
        for name in machine.worker_names(role, ready[role].get("workers")):
            if not wake(db, config, platform, role, name, ready[role], now, say, sq, python,
                        kinds, held, skip, view, remote):
                break
    if not dry_run and not held and "ux" in mine and "ux" in started(db):
        drawing.tick(db, home, config, ready["ux"], platform, now, say)
    if not dry_run:
        # Last, because a wedged Docker holds the probe for a minute.
        phases.mark("roles")
        desktop.probe_docker(db, now, say)
        phases.mark("docker probe")
    return None


def wake(db, config, platform, role, name, values, now, say, sq, python, kinds, held, skip,
         view, remote):
    """Starts worker `name` on the role's next item. False when the role has nothing more
    to start this minute, so its further workers are not tried."""
    if platform.worker_active(name):
        say(f"{name}: worker still running")
        return True
    claimed = store.held(db, role, now, worker=name)
    if claimed and claimed[0]["worker"]:
        # Its worker is gone without finishing them, a crash or a kill; a role run by hand
        # claims with no worker, so only a worker's items are given back.
        for row in claimed:
            store.release(db, row["id"])
            say(f"{name}: item {row['id']} given back, its worker ended without "
                "finishing it")
        claimed = None
    if claimed:
        say(f"{name}: busy")
        return True
    if held:
        # A full disk is the one hold ops@<machine> exists to clear.
        if role != "ops" or set(held) - {"disk"}:
            return False
        kinds = ("machine",)
    values = dict(values, maxRuntimeMinutes=machine.minutes(values["maxRuntime"]))
    row = store.claim(db, role, now, kinds=kinds, skip=skip, worker=name,
                      workers=values.get("workers") or 1, batch=machine.inbox_batch(values),
                      alone=lambda item: testing(db, role, item))
    if not row:
        say(f"{name}: idle")
        return False
    batch = store.held(db, role, now, worker=name)
    for item in batch:
        key = store.claim_key(item)
        try:
            taken = view and item["kind"] != "machine" and \
                not shared.claim_item(remote, view, item["pool"], key, role)
        except RuntimeError as error:
            for each in batch:
                store.release(db, each["id"])
            say(f"error: {name}: could not claim {key} ({error}); "
                f"{items(batch)} released")
            return False
        if taken and item["id"] == row["id"]:
            for each in batch:
                store.release(db, each["id"])
            say(f"{name}: {key} was just taken on another machine")
            return True
        if taken:
            store.release(db, item["id"])
            say(f"{name}: {key} was just taken on another machine; item {item['id']} left out")
    batch = store.held(db, role, now, worker=name)
    try:
        path = machine.checkout(config, role, name)
        if name != role:
            checkout.ensure(machine.checkout(config, role), path)
        platform.launch(name, row["id"], values, sq, python, path, machine.env_file())
    except (OSError, subprocess.CalledProcessError, checkout.Unprepared) as error:
        for item in batch:
            store.release(db, item["id"])
        say(f"error: {name}: the worker did not start ({error}); {items(batch)} released")
        return False
    if len(batch) > 1:
        say(f"{name}: woke for {len(batch)} comments ({items(batch)})")
    else:
        say(f"{name}: woke for {row['reason']} (item {row['id']})")
    return True


def items(rows):
    return ("item " if len(rows) == 1 else "items ") + ", ".join(str(r["id"]) for r in rows)


def testing(db, role, item):
    """A tester's comment on a story waiting for or in QA may ask for a test pass, so it runs
    by itself."""
    if role not in roles.TESTERS or not item["story_id"]:
        return False
    return (store.story(db, item["story_id"]) or {}).get("state") in ("Ready For QA", "In QA")


def prompt(rows, role, main, note, runtime=runtimes.CLAUDE):
    from .cli import brief
    lines = [f"Your checkout was brought up to origin/main at {main[:7]} before this run."]
    if note:
        lines.append(note)
    return "\n".join(lines + ["", brief(rows, role, runtime), MILESTONES.format(role=role)])


def settled(db, ids, name):
    """Every item of the run is done, or handed back to run by itself, whether it waits in
    the queue or another worker has claimed it since."""
    for work_id in ids:
        row = store.item(db, work_id)
        if not row or not (row["status"] == "done" or (row["solo"] and row["worker"] != name)):
            return False
    return True


def command(values, config_dir, allowed=(), denied=(), session=None):
    argv = ["claude", "-p", "--model", values["model"], "--effort", values["effort"],
            "--permission-mode", "auto", "--output-format", "stream-json", "--verbose"]
    if session:
        argv += ["--session-id", session]
    if values.get("maxBudgetUsd"):
        argv += ["--max-budget-usd", str(values["maxBudgetUsd"])]
    if allowed:
        argv += ["--allowedTools", *allowed]
    if denied:
        argv += ["--disallowedTools", *denied]
    return argv, account_env(config_dir)


def account_env(config_dir):
    return machine.account_env(machine.expand(config_dir))


def process_table():
    """`{pid: (parent pid, command)}` for every process on the machine."""
    out = subprocess.run(["ps", "-A", "-o", "pid=,ppid=,command="], capture_output=True,
                         text=True).stdout
    table = {}
    for line in out.splitlines():
        parts = line.split(None, 2)
        if len(parts) >= 2 and parts[0].isdigit() and parts[1].isdigit():
            table[int(parts[0])] = (int(parts[1]), parts[2] if len(parts) > 2 else "")
    return table


def descendants(pid, table):
    """Every process started under `pid`, however many sessions down: claude starts each
    background shell in a session of its own, out of reach of its process group."""
    found, frontier = [], [pid]
    while frontier:
        parent = frontier.pop()
        children = [child for child, (ppid, _) in table.items() if ppid == parent]
        found += children
        frontier += children
    return found


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def stop_tree(pid, running, table=process_table, sleep=time.sleep):
    """Ends `pid` and everything under it, and returns the commands left running under it.
    `running()` says whether `pid` itself is still up: it is our own child, so `alive` would
    see it until it is reaped."""
    snapshot = table()
    left = descendants(pid, snapshot)
    for target in [pid, *left]:
        try:
            os.kill(target, signal.SIGTERM)
        except (ProcessLookupError, PermissionError):
            pass
    for _ in range(STOP_GRACE_SECONDS * 10):
        if not running() and not any(alive(target) for target in left):
            break
        sleep(0.1)
    for target in ([pid] if running() else []) + [target for target in left if alive(target)]:
        try:
            os.kill(target, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
    return [snapshot[target][1] for target in left if target in snapshot]


def run_until_done(argv, input, cwd, env, finished, poll=1.0, clock=time.monotonic,
                   sleep=time.sleep, stop=stop_tree, wrote_answer=None):
    """Runs the model, reading its stream as it comes. Once the run has written its own answer
    and `finished()` says its item is done, anything it left running is ended. Returns
    `(exit status, stdout, stderr, the commands that were ended)`. `wrote_answer` says
    whether a stretch of the stream holds the answer; claude's result line unless given."""
    wrote_answer = wrote_answer or (lambda fresh: own_result(fresh) is not None)
    child = subprocess.Popen(argv, cwd=cwd, env=env, stdin=subprocess.PIPE,
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    lines, errors = [], []
    readers = [threading.Thread(target=lambda: lines.extend(child.stdout), daemon=True),
               threading.Thread(target=lambda: errors.extend(child.stderr), daemon=True)]
    for reader in readers:
        reader.start()
    try:
        child.stdin.write(input)
        child.stdin.close()
    except BrokenPipeError:
        pass
    settled, ended, read, answered = None, None, 0, False
    while child.poll() is None:
        if not answered:
            fresh = lines[read:]
            read += len(fresh)
            answered = wrote_answer(fresh)
        if settled is None and answered and finished():
            settled = clock()
        if settled is not None and clock() - settled >= SETTLE_SECONDS:
            ended = stop(child.pid, lambda: child.poll() is None)
            break
        sleep(poll)
    child.wait()
    for reader, pipe in zip(readers, (child.stdout, child.stderr)):
        reader.join(timeout=READER_SECONDS)
        if not reader.is_alive():
            pipe.close()
    return (0 if ended is not None else child.returncode), "".join(lines), "".join(errors), \
        ended


def results(stdout):
    found = []
    for line in (stdout or "").splitlines():
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(event, dict) and event.get("type") == "result":
            found.append(event)
    return found


def own_result(lines):
    """The run's own answer: a later result answers a background task's notice, such as the
    bundler it left running ending, and is not the report."""
    own = [event for event in results("".join(lines))
           if (event.get("origin") or {}).get("kind") != "task-notification"]
    return own[-1] if own else None


def run_dir(home, name, item_id):
    """The run's own scratch folder, named so `worker_ended` finds it after a timeout."""
    return home / "scratch" / f"{name}-{item_id}"


NO_TOOL = "its sessions have no Artifact tool"
NOT_SHARED = "its Artifact read was refused: the artifact may not be shared with the account"


def tell_ops(story_id, role, text, shortcut=None):
    """A worker that never got a turn cannot say so on its story, so sq says it for it."""
    from .shortcut import Shortcut
    (shortcut or Shortcut()).comment(story_id, f"[ops] (from {role})\n{text}")


def artifact_outcome(db, role, entry, why=None, seen=None, told=None):
    """What `sq status` says of the role's sessions and the Artifact board: None once one has
    read it, else the last account and why it could not. `told` lists the stories already
    given the no-tool comment, kept until a session of the role reads a board."""
    store.set_meta(db, f"artifact:{role}", None if not why else {
        "at": entry["at"], "worker": entry.get("worker", role), "account": entry.get("account"),
        "folder": entry.get("folder"), "told": sorted(told or ()), "why": why, "seen": seen})


def prompt_outcome(db, role, entry, told=None):
    """What `sq status` says of a role whose last session was stopped on a permission prompt,
    cleared by the role's next run that is not, and the stories ops has been told of, kept."""
    told = sorted(told or ())
    store.set_meta(db, f"prompt:{role}", ({"told": told} if told else None) if entry is None
                   else {"at": entry["at"], "worker": entry.get("worker", role),
                         "item": entry["item"], "story": entry.get("story"),
                         "wanted": entry.get("wanted"), "told": told})


def unnamed(entry):
    gap = entry.get("unnamed")
    return "a command it did not name" + (f" ({gap})" if gap else "")


def prompt_text(name, entry):
    wanted = f"`{entry['wanted']}`" if entry.get("wanted") else unnamed(entry)
    story = f"sc-{entry['story']}" if entry.get("story") else "no story"
    return (f"{name}'s worker for item {entry['item']} ({story}) was stopped: its "
            f"`claude --bg` session {entry.get('bg') or ''} under "
            f"{entry.get('account') or entry['folder']} waited over "
            f"{background.PROMPT_GRACE_SECONDS // 60} minutes on a permission prompt nobody can "
            f"answer, asking to run {wanted}. Whatever it had not committed is still in its "
            "worktree, and the item went back to the queue for the role's next run. Ops: allow "
            "it (permissions.json, which the owner merges and applies, or the worker's "
            "--allowedTools), or say in the role's skill how to do without it (sc-26428).")


def stopped_on_prompt(db, name, entry, ids, tell):
    """Tells ops once per story what the session wanted, and hands the run's items back."""
    role = entry["role"]
    told = set((store.get_meta(db, f"prompt:{role}") or {}).get("told") or ())
    entry["report"] = (f"stopped on a permission prompt, wanting "
                       f"{entry.get('wanted') or unnamed(entry)}"
                       + (f"; it had said: {entry['report']}" if entry.get("report") else ""))
    if entry.get("story") and entry["story"] not in told:
        try:
            tell(entry["story"], role, prompt_text(name, entry))
            told.add(entry["story"])
        except (RuntimeError, OSError) as failed:
            entry["report"] += f"; the [ops] comment failed too: {failed}"
    for work_id in ids:
        store.release(db, work_id)
    prompt_outcome(db, role, entry, told)


def told_stories(db, role):
    return set((store.get_meta(db, f"artifact:{role}") or {}).get("told") or ())


def end_run(scratch, session, stop=leftovers.stop_run, close=leftovers.close):
    """Whatever way a run ends: every process its session started is stopped, and its
    scratch and task-output folders go."""
    stop(scratch)
    shutil.rmtree(scratch, ignore_errors=True)
    close(scratch)
    for folder in leftovers.task_folders(session) if session else []:
        shutil.rmtree(folder, ignore_errors=True)


def stop_leftovers(db, home, platform, say, find=leftovers.ended, stop=leftovers.stop,
                   big=leftovers.oversized, prune=leftovers.prune):
    """The tick's net under `end_run`: a process still up from an ended run is named and
    stopped, and the owner told once for it, as for a task output past its limit."""
    for path, size in big():
        said = f"{path} is {size >> 20} MB"
        say(f"warning: task output past its limit: {said}")
        if once(db, f"told:oversized:{path}", True):
            platform.notify("Soirely: a task's output is past 1 GB", said)
    left = find(home)
    for each in left:
        said = leftovers.describe(each)
        say(f"warning: stopped a leftover process: {said}")
        if once(db, f"told:leftover:{each['worker']}", each["item"]):
            platform.notify("Soirely: a worker left a process running", said)
    if left:
        stop([each["pid"] for each in left])
    prune(home)


def in_background(db, platform, name, entry, values, folder, text, cwd, ids, allowed, denied,
                  scratch, run_background):
    """The worker's item as a background session. Returns what `claude -p` would have:
    `(result, exit status, ended)`; `ended` is None, as no shell it left is ended here."""
    def begun(short, session):
        entry.update(bg=short, session=session)
        sessions.begin(db, name, entry)

    entry["session"] = None
    result, code, why, _ = run_background(
        values, folder, f"{name} item {entry['item']}", text, cwd,
        lambda: settled(db, ids, name), allowed, denied, extra=leftovers.run_env(scratch),
        on_start=begun, daemon=getattr(platform, "claude_daemon", None))
    if why not in ("ended", "settled"):
        entry["stopped"] = why
    if why == "prompt":
        entry["wanted"] = result.get("wanted")
        if result.get("unnamed"):
            entry["unnamed"] = result["unnamed"]
    result.pop("wanted", None)
    result.pop("unnamed", None)
    refused = result.pop("artifact_refused", None)
    read = result.pop("artifact_read", False)
    if read:
        artifact_outcome(db, entry["role"], entry)
    elif refused:
        artifact_outcome(db, entry["role"], entry, NOT_SHARED, refused,
                         told_stories(db, entry["role"]))
    return result, code, None


def git_folders(cwd):
    """The repository a worktree commits into, and the worktree's own folder inside it, which
    both lie outside the worktree. Codex holds a worktree's own git folder read-only even under
    a writable repository, so it is named by itself: without it no index.lock, FETCH_HEAD or
    switch can be written there."""
    found = []
    for asked in ("--git-common-dir", "--absolute-git-dir"):
        try:
            out = subprocess.run(["git", "rev-parse", "--path-format=absolute", asked],
                                 cwd=cwd, capture_output=True, text=True, timeout=30)
        except (OSError, subprocess.TimeoutExpired):
            continue
        if out.returncode == 0 and out.stdout.strip():
            found.append(out.stdout.strip())
    return list(dict.fromkeys(found))


def in_codex(db, home, name, entry, values, folder, text, cwd, ids, scratch, run_codex):
    """The worker's item as `codex exec`. Returns what `claude -p` would have:
    `(result, exit status, the commands that were ended)`."""
    argv, env = codex.command(values, folder, cwd, scratch,
                              [home, *git_folders(cwd)])
    env.update(leftovers.run_env(scratch))
    codex.install_rules(folder, home / "sq" / "sq",
                        permissions.for_codex(permissions.applied()))
    def begun(session):
        entry["session"] = session
        sessions.begin(db, name, entry)

    entry["session"] = None
    sessions.begin(db, name, entry)
    code, stdout, stderr, ended = run_codex(argv, text, cwd, env,
                                            lambda: settled(db, ids, name), begun)
    try:
        last = codex.last_message(scratch).read_text()
    except OSError:
        last = None
    result = codex.summary(stdout, stderr, last, values["model"])
    entry["session"] = result.pop("session") or entry["session"]
    return result, code if code or not result["is_error"] else 1, ended


def run_codex_until_done(argv, input, cwd, env, finished, begun):
    """`begun` is told the session's id as soon as Codex writes it, so `sq web` can show the
    run while it works rather than once it has ended."""
    def answered(fresh):
        session = codex.thread(codex.events("".join(fresh)))
        if session:
            begun(session)
        return codex.answered(fresh)

    return run_until_done(argv, input, cwd, env, finished, wrote_answer=answered)


def worker(db, home, platform, name, item_id, run_claude=run_until_done, load=machine.load,
           prepare=checkout.prepare, make_review=review.make, refresh_harness=harness.refresh,
           now=None, run_background=None, tell=tell_ops, run_codex=run_codex_until_done):
    """Runs inside the worker's unit: prepares the checkout, runs the model, records the
    run. `name` is the role, or `pm-2` and on for a further worker of it."""
    role = machine.worker_role(name)
    run_background = run_background or background.run
    config = load()
    row = store.item(db, item_id)
    batch = store.held(db, role, now, worker=name) if row else []
    batch = batch if len(batch) > 1 and any(r["id"] == item_id for r in batch) else [row]
    values = machine.settings(config, role)
    values = dict(values, effort=machine.effort_for(values, row["kind"] if row else None))
    story = store.story(db, row["story_id"]) if row and row["story_id"] else None
    on_codex = values["runtime"] == runtimes.CODEX
    entry = {"at": now or time.time(), "item": item_id, "role": role,
             "model": values["model"], "effort": values["effort"]}
    if on_codex:
        entry["runtime"] = runtimes.CODEX
        entry["codex"] = (store.get_meta(db, "codex_version") or {}).get("version")
    else:
        entry["claude"] = (store.get_meta(db, "claude_version") or {}).get("version")
    if name != role:
        entry["worker"] = name
    if len(batch) > 1:
        entry["items"] = [r["id"] for r in batch]
    path = machine.checkout(config, role, name)
    try:
        main, note = prepare(path, role, story)
        if role in roles.TESTERS:
            note = "\n".join(filter(None, [note, refresh_harness(db, path, main)]))
        cwd = path
        if role in review.ROLES:
            pr = row["pr"] if row else None
            head = (store.pr(db, pr) or {}).get("head_sha") if pr else None
            base = machine.checkout(config, role)
            cwd = make_review(path, base, head or main, pr if head else None, rules=main)
            note = "\n".join(filter(None, [note, review.note(cwd, head or main,
                                                              pr if head else None, base)]))
    except checkout.Unprepared as error:
        entry["report"] = f"the worker could not prepare its checkout: {error}"
        runlog.append(home, role, entry)
        platform.notify(f"Soirely: {name}'s worker stopped", entry["report"][:300])
        return entry
    entry["main"] = main
    folder = machine.run_folder(config, role, values["runtime"])
    entry["account"] = machine.codex_account(folder) if on_codex else machine.account(folder)
    entry.update(session=sessions.new_id(), folder=str(folder), cwd=str(cwd),
                 story=row["story_id"] if row else None)
    allowed = permissions.for_role(permissions.applied(), role)
    denied = permissions.denied(home / "sq" / "sq", folder)
    scratch = run_dir(home, name, item_id)
    scratch.mkdir(parents=True, exist_ok=True)
    ids = [r["id"] for r in batch] if row else [item_id]
    text = prompt(batch, role, main, note, values["runtime"])
    try:
        if on_codex:
            result, code, ended = in_codex(db, home, name, entry, values, folder, text, cwd,
                                           ids, scratch, run_codex)
        elif roles.ROLES[role].get("background"):
            result, code, ended = in_background(db, platform, name, entry, values, folder,
                                                text, cwd, ids, allowed, denied, scratch,
                                                run_background)
        else:
            argv, env = command(values, folder, allowed, denied, entry["session"])
            sessions.begin(db, name, entry)
            env.update(leftovers.run_env(scratch))
            code, stdout, stderr, ended = run_claude(argv, text, cwd, env,
                                                     lambda: settled(db, ids, name))
            every = results(stdout)
            own = own_result([stdout])
            if own:
                result = dict(own, total_cost_usd=every[-1].get("total_cost_usd"))
            else:
                result = {"result": (stdout or stderr or "")[-2000:]}
    except background.NotStarted as error:
        entry["report"] = f"the worker's background session did not start: {error}"
        if isinstance(error, background.NoArtifactTools):
            # The item comes back on every lease; its story is told once, and only a
            # comment that was posted counts as telling it.
            told = told_stories(db, role)
            if entry["story"] and entry["story"] not in told:
                try:
                    tell(entry["story"], role, no_tool_text(name, entry, error.short))
                    told.add(entry["story"])
                except (RuntimeError, OSError) as failed:
                    entry["report"] += f"; the [ops] comment failed too: {failed}"
            artifact_outcome(db, role, entry, NO_TOOL, error.short, told)
        runlog.append(home, role, entry)
        platform.notify(f"Soirely: {name}'s worker stopped", entry["report"][:300])
        return entry
    finally:
        end_run(scratch, entry.get("session"))
        if cwd != path:
            review.remove(path)
    entry.update(runlog.from_result(result, code))
    if ended is not None:
        entry["ended"] = ended
    if entry.get("stopped") == "prompt":
        stopped_on_prompt(db, name, entry, ids, tell)
    elif ((held := store.get_meta(db, f"prompt:{role}") or {}).get("at")
          and held.get("worker", role) == name):
        # Another worker's prompt stays until that worker's next run settles it.
        prompt_outcome(db, role, None, held.get("told"))
    runlog.append(home, role, entry)
    waits = runlog.waits_on_owner(entry["report"])
    if waits:
        store.set_meta(db, f"owner:{role}", {"at": entry["at"], "lines": waits, "worker": name})
        platform.notify(f"Soirely: {role} needs you", "\n".join(waits)[:300])
    elif (store.get_meta(db, f"owner:{role}") or {}).get("worker", role) == name:
        # Another worker's question stays until that worker's next run settles it.
        store.set_meta(db, f"owner:{role}", None)
    return entry


def no_tool_text(name, entry, short):
    return (f"{name}'s worker for item {entry['item']} never started: its `claude --bg` "
            f"session under {entry.get('account') or entry['folder']} ({entry['folder']}) "
            f"came up twice without the Artifact tools, last as {short}. Nothing was built, "
            "passed or failed. sq posted this for the worker; `sq status` shows it until a "
            "session of the role reads a board (sc-25203).")


def worker_ended(home, platform, name, item_id, now=None, load=machine.load, db=None):
    """`ExecStopPost`: a run stopped by its memory or time limit, or a crash, writes no
    report of its own, so this leaves the record, and takes its review worktree away."""
    role = machine.worker_role(name)
    live = sessions.current(db, name) if db is not None else None
    ours = live if live and live.get("item") == item_id else {}
    if ours.get("bg"):
        # The session runs under the daemon, so the worker's end does not end it.
        background.stop(ours["bg"], account_env(ours["folder"]))
    end_run(run_dir(home, name, item_id), ours.get("session"))
    if role in review.ROLES:
        try:
            review.remove(machine.checkout(load(), role, name))
        except (machine.ConfigError, OSError) as error:
            platform.notify(f"Soirely: {name}'s review worktree is still there", str(error))
    if any(e.get("item") == item_id for e in runlog.entries(home, role)[-20:]):
        return None
    reason = os.environ.get("SERVICE_RESULT", "unknown")
    status = os.environ.get("EXIT_STATUS")
    said = f"it exited with status {status}" if reason == "exit-code" and status else reason
    entry = {"at": now or time.time(), "item": item_id, "role": role,
             "exit": status, "stopped": reason,
             "report": f"the worker ended without a report: {said}"}
    if name != role:
        entry["worker"] = name
    run = sessions.current(db, name) if db is not None else None
    if run and run.get("item") == item_id:
        stopped_at = entry["at"]
        entry = {**run, **entry, "at": run.get("at", stopped_at)}
        entry["duration_ms"] = int((stopped_at - entry["at"]) * 1000)
    runlog.append(home, role, entry)
    platform.notify(f"Soirely: {name}'s worker stopped", entry["report"])
    return entry
