"""Pulls Shortcut and GitHub into the store. One sync serves every role's tick."""

import contextlib
import datetime
import time
from concurrent.futures import ThreadPoolExecutor

from . import github, roles, store, work
from .shortcut import OutOfTime, Shortcut, ShortcutError, history_moves, history_vcs, slim

FRESH_SECONDS = 60
FULL_EVERY_SECONDS = 15 * 60
# A sync reads what changed since the last whole one, from this long before it, so a story
# updated while that sync ran is not missed.
OVERLAP_SECONDS = 2 * 60
# Ready For Dev is searched on its own more often, so a developer is not left idle.
READY_EVERY_SECONDS = 5 * 60
INBOX_DAYS = 14
LOOKUP_EVERY_SECONDS = 60 * 60
# An epic's state decides whether its Ready For Dev stories are offered, so epics are read
# on every sync, not with the hourly lookups.
EPICS_EVERY_SECONDS = 60
# The timer fires every minute and skips a fire while a tick still runs, so a sync stops
# here and the roles are ticked from the last whole one.
BUDGET_SECONDS = 25
# Shortcut stops this long before the budget ends, so GitHub always gets a turn.
GITHUB_SECONDS = 5
# How many of main's runs ops is shown; the self-update looks further back for a pass.
LATEST_RUNS = 5
# A demo-only story's demo that merged before the sync's window of 15 merges is found by
# search, and searched for again this often while the story waits on it.
DEMO_SEARCH_SECONDS = 24 * 60 * 60
# A story waiting on its hand-over whose merge left the window is searched for this often
# while the search finds nothing, and once a day once it has found it.
MERGE_SEARCH_SECONDS = 60 * 60
# Bumped when `shortcut.slim` keeps new fields, so stories stored before are fetched again.
SLIM_VERSION = 3


def stalled(db, now):
    """Why no whole sync has completed for FULL_EVERY_SECONDS, or None: when the last one
    completed and each part the last tick cut."""
    last = store.get_meta(db, "synced_ok_at")
    if not last or now - last < FULL_EVERY_SECONDS:
        return None
    cut = (store.get_meta(db, "sync_report") or {}).get("cut")
    since = "the last whole sync completed " + datetime.datetime.fromtimestamp(
        last, datetime.UTC).strftime("%-d %b %H:%M UTC")
    return since + (f"; the last tick cut {', '.join(cut)}" if cut else "")


def _lookups(db, shortcut, now):
    """Workflow states change rarely, so they are refreshed hourly; epics every minute."""
    states, epics = store.get_meta(db, "states"), store.get_meta(db, "epics")
    if now - store.get_meta(db, "lookups_at", 0) >= LOOKUP_EVERY_SECONDS:
        states = {str(s["id"]): s["name"] for w in shortcut.workflows() for s in w["states"]}
        store.set_meta(db, "states", states)
        store.set_meta(db, "epic_states", {str(s["id"]): s["name"]
                                           for s in shortcut.epic_states()})
        store.set_meta(db, "lookups_at", now)
        store.set_meta(db, "epics_at", 0)
    if now - store.get_meta(db, "epics_at", 0) >= EPICS_EVERY_SECONDS:
        names = store.get_meta(db, "epic_states") or {}
        epics = {str(e["id"]): {"name": e["name"], "state": e.get("state"),
                                "state_name": names.get(str(e.get("epic_state_id"))),
                                "updated_at": e.get("updated_at"),
                                "position": e.get("position")}
                 for e in shortcut.epics() if not e.get("archived")}
        store.set_meta(db, "epics", epics)
        store.set_meta(db, "epics_at", now)
    return states, epics


def sync_shortcut(db, shortcut, now, full=False):
    if store.get_meta(db, "slim_version") != SLIM_VERSION:
        db.execute("update stories set updated_at = null, json = json_remove(json, '$.updated_at')")
        store.set_meta(db, "lookups_at", 0)
        store.set_meta(db, "full_at", now - 24 * 60 * 60)
        store.set_meta(db, "slim_version", SLIM_VERSION)
        full = True
    states, epics = _lookups(db, shortcut, now)
    full_at = store.get_meta(db, "full_at", 0)
    # After a whole sync is cut, the next tick reads only what changed, so a slow Shortcut
    # search holds the board back one tick rather than until a whole sync gets through.
    # A cut short sync keeps it short. Stories left unread are read only by a whole sync,
    # so they keep it going.
    unread = db.execute("select 1 from stories where updated_at is null limit 1").fetchone()
    full = full or (now - full_at >= FULL_EVERY_SECONDS
                    and (unread is not None or not store.get_meta(db, "full_cut")))
    inbox = now - INBOX_DAYS * 24 * 60 * 60
    since = (max(full_at - OVERLAP_SECONDS, inbox) if full_at else inbox) if full else \
        max(store.get_meta(db, "shortcut_at", 0) - OVERLAP_SECONDS, now - 24 * 60 * 60)
    ready = full or now - store.get_meta(db, "ready_at", 0) >= READY_EVERY_SECONDS
    ids = {name: int(state_id) for state_id, name in states.items()}
    changed = datetime.datetime.fromtimestamp(since, datetime.UTC).isoformat()
    # Search leaves archived stories out, so the archived are asked for apart: archiving a
    # story updates it.
    asks = [{"updated_at_start": changed}, {"updated_at_start": changed, "archived": True}]
    asks += [{"workflow_state_id": ids[state]}
             for state in (roles.QUEUE_STATES if full else ["Ready For Dev"] if ready else [])
             if state in ids]
    before = {s["id"]: (s["state"], s.get("updated_at") is not None) for s in store.stories(db)}
    try:
        raws, read = _search_and_read(db, shortcut, asks, states, epics, full)
        undo_design_branch_moves(db, shortcut, raws, states, epics, before)
        fetched = read + sync_blockers(db, shortcut, states, epics)
    except OutOfTime:
        store.set_meta(db, "full_cut", full or bool(store.get_meta(db, "full_cut")))
        raise
    store.set_meta(db, "full_cut", False)
    store.set_meta(db, "shortcut_at", now)
    if full:
        store.set_meta(db, "full_at", now)
    if ready:
        store.set_meta(db, "ready_at", now)
    return fetched


def _search_and_read(db, shortcut, asks, states, epics, full):
    found = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        for hits in pool.map(lambda ask: shortcut.find(**ask), asks):
            found.update({s["id"]: s for s in hits})
        stale = [story_id for story_id, hit in found.items()
                 if (store.story(db, story_id) or {}).get("updated_at") != hit.get("updated_at")]
        if full:
            unread = db.execute("select id from stories where updated_at is null").fetchall()
            gone = set(store.get_meta(db, "missing_stories") or [])
            stale += [row["id"] for row in unread
                      if row["id"] not in found and row["id"] not in gone]
        raws, cut = read_stories(db, shortcut, pool, stale, states, epics)
    if cut:
        # What was read stays stored, so the next sync reads only what is left. The cut
        # keeps `shortcut_at`, `full_at` and `ready_at` where they were: the window is not
        # known to be searched until a sync gets through.
        raise cut
    return raws, len(stale)


def read_stories(db, shortcut, pool, stale, states, epics):
    """Reads each story, then stores what was read; returns it and the OutOfTime that cut
    the rest, if one did. A story whose ux/ push check a cut denied is
    stored without its `updated_at`, so the next sync reads it again and checks it."""
    def read(story_id):
        try:
            return shortcut.story(story_id)
        except OutOfTime as error:
            return error
        except ShortcutError as error:
            if " 404 " in str(error):
                return story_id
            raise

    results = list(pool.map(read, stale))
    gone = [result for result in results if isinstance(result, int)]
    if gone:
        # A story Shortcut no longer has is dropped and not asked for again, as a missing
        # blocker is.
        missing = set(store.get_meta(db, "missing_stories") or []) | set(gone)
        store.set_meta(db, "missing_stories", sorted(missing))
        db.executemany("delete from stories where id = ?", [(story_id,) for story_id in gone])
    raws = [raw for raw in results if not isinstance(raw, (OutOfTime, int))]
    cut = next((raw for raw in results if isinstance(raw, OutOfTime)), None)
    prs = store.prs(db) if cut else []
    for raw in raws:
        story = slim(raw, states, epics)
        if cut and states.get(str(raw.get("workflow_state_id"))) == "Ready For Dev" \
                and design_pull_requests(raw, prs):
            story = dict(story, updated_at=None)
        store.put_story(db, story)
    return raws, cut


UNKNOWN_PULL_REQUEST = object()
DESIGN_STATES = ("Needs Design", *roles.IN_DESIGN)
# Where the integration's own move to Ready For Dev is right, once the demo has merged. From
# any other design state the drawing or the demo still has its review to pass.
MERGE_STANDS = ("Needs Design", roles.DEMO_PASSED)


def design_branch_move(history, states, branches):
    """The design state a ux/ branch or pull request moved a story out of, to Ready For Dev, if
    its last move was that one; UNKNOWN_PULL_REQUEST if that move names a pull
    request `branches` does not hold yet; otherwise None. `branches` names each pull request's branch, by number."""
    for entry in reversed(history):
        moves = history_moves(entry)
        if not moves:
            continue
        old = states.get(str(moves[0].get("old")))
        if old not in DESIGN_STATES or states.get(str(moves[0].get("new"))) != "Ready For Dev":
            return None
        for thing in history_vcs(entry):
            kind = thing["entity_type"]
            name = thing.get("name") if kind == "branch" else \
                branches.get(thing.get("number")) if kind == "pull-request" else None
            if roles.is_design_branch(name):
                return old
        if any(thing["entity_type"] == "pull-request" and thing.get("number") not in branches
               for thing in history_vcs(entry)):
            return UNKNOWN_PULL_REQUEST
        return None
    return None


def design_pull_requests(raw, prs):
    """Each ux/ branch naming a story, with its pull requests by number, each True once merged
    or closed. Shortcut's record and sq's GitHub view are both read, and either seeing a pull
    request finished settles it, since the other may not have caught up with the merge."""
    found = {}

    def see(branch, number, finished):
        if not roles.is_design_branch(branch):
            return
        pulls = found.setdefault(branch, {})
        if number is not None:
            pulls[number] = pulls.get(number, False) or bool(finished)

    for branch in raw.get("branches") or []:
        see(branch.get("name"), None, False)
        for pr in branch.get("pull_requests") or []:
            see(branch.get("name"), pr.get("number"), pr.get("merged") or pr.get("closed"))
    for pr in raw.get("pull_requests") or []:
        see(pr.get("branch_name"), pr.get("number"), pr.get("merged") or pr.get("closed"))
    for pr in prs:
        if pr.get("story_id") == raw["id"] or pr.get("branch") in found:
            see(pr.get("branch"), pr["number"], pr.get("state") in ("merged", "closed"))
    return found


def pull_request_branches(raw, prs):
    """Each pull request's branch, by number, from sq's GitHub view and the story's own
    record, so a move naming one GitHub no longer lists is still placed."""
    branches = {pr["number"]: pr.get("branch") for pr in prs}
    for branch in raw.get("branches") or []:
        for pr in branch.get("pull_requests") or []:
            if pr.get("number") is not None:
                branches[pr["number"]] = branch.get("name")
    for pr in raw.get("pull_requests") or []:
        if pr.get("number") is not None and pr.get("branch_name"):
            branches[pr["number"]] = pr["branch_name"]
    return branches


def demo_unmerged(pulls):
    """A ux/ branch with an open pull request, or with none sq can match, is demo work still
    to merge."""
    return any(not numbers or not all(numbers.values()) for numbers in pulls.values())


def undo_design_branch_moves(db, shortcut, raws, states, epics, before=None):
    """Shortcut's GitHub integration moves a story to Ready For Dev when a branch naming it is
    pushed, a designer's ux/ branch too, while its demo is still under review. Ready For Dev
    means a merged demo, so the move is undone while a ux/ branch naming the story has not
    merged, or while its review is still to pass (`MERGE_STANDS`). `before` is each story's
    state and `updated_at` as last stored: a merged demo is looked into only where the story
    left a design state, or a sync before this one could not settle it.
    A story Shortcut fails on, or whose move names a pull request neither sq's GitHub view nor
    the story's record holds yet, is stored without its `updated_at`, so the next sync tries again."""
    ids = {name: int(state_id) for state_id, name in states.items()}
    if "Needs Design" not in ids:
        return
    before = before or {}
    prs = store.prs(db)
    for raw in raws:
        if states.get(str(raw.get("workflow_state_id"))) != "Ready For Dev":
            continue
        pulls = design_pull_requests(raw, prs)
        unmerged = demo_unmerged(pulls)
        state, settled = before.get(raw["id"], (None, True))
        if not pulls or not unmerged and settled and state not in roles.IN_DESIGN:
            continue
        branches = pull_request_branches(raw, prs)
        try:
            found = design_branch_move(shortcut.history(raw["id"]), states, branches)
            if found is UNKNOWN_PULL_REQUEST:
                store.put_story(db, dict(slim(raw, states, epics), updated_at=None))
            elif found and (unmerged or found not in MERGE_STANDS):
                moved = shortcut.update(raw["id"], workflow_state_id=ids[found])
                store.put_story(db, slim(moved or shortcut.story(raw["id"]), states, epics))
        except ShortcutError:
            store.put_story(db, dict(slim(raw, states, epics), updated_at=None))


def sync_blockers(db, shortcut, states, epics):
    """The stories that block one not yet claimed, since a blocker the searches miss (Done
    long ago, or in a state no queue reads) still decides whether the story is held. Once
    stored, a blocker is kept current by the searches for what changed, archived or not.
    One Shortcut does not have is not asked for again."""
    missing = set(store.get_meta(db, "missing_stories") or [])
    wanted = set()
    for story in store.stories(db):
        if story["done"] or story["state"] not in work.HOLDABLE:
            continue
        for blocker_id in work.blockers(story):
            if blocker_id not in missing and not store.story(db, blocker_id):
                wanted.add(blocker_id)
    def fetch(blocker_id):
        try:
            return blocker_id, shortcut.story(blocker_id)
        except OutOfTime:
            raise
        except ShortcutError as error:
            return blocker_id, error

    with ThreadPoolExecutor(max_workers=8) as pool:
        for blocker_id, raw in pool.map(fetch, sorted(wanted)):
            if not isinstance(raw, ShortcutError):
                store.put_story(db, slim(raw, states, epics))
            elif " 404 " in str(raw):
                missing.add(blocker_id)
    store.set_meta(db, "missing_stories", sorted(missing))
    return len(wanted)


def refresh_story(db, shortcut, story_id, now=None):
    states, epics = _lookups(db, shortcut, now or time.time())
    story = slim(shortcut.story(story_id), states, epics)
    store.put_story(db, story)
    return story


def pr_stories(db, shortcut, now):
    """The story of every open pull request, however long ago it was last updated, so a
    pull request on an old Done or archived story is still seen. Once stored, it is kept
    current by the searches for what changed, archived or not, as a blocker is. A story
    Shortcut does not have is remembered as missing and not asked for again."""
    missing = set(store.get_meta(db, "missing_stories") or [])
    wanted = sorted({pr["story_id"] for pr in store.prs(db)
                     if pr["state"] == "open" and pr["story_id"]
                     and pr["story_id"] not in missing and not store.story(db, pr["story_id"])})
    for story_id in wanted:
        try:
            refresh_story(db, shortcut, story_id, now)
        except OutOfTime:
            raise
        except ShortcutError as error:
            if " 404 " in str(error):
                missing.add(story_id)
    store.set_meta(db, "missing_stories", sorted(missing))


def refresh_lookups(db, shortcut):
    store.set_meta(db, "lookups_at", 0)
    return _lookups(db, shortcut, time.time())


def sync_github(db):
    # Written only once: a write waits on another process's write lock, up to SQLite's
    # busy timeout, before the deadline is ever checked.
    if not store.get_meta(db, "repository"):
        store.set_meta(db, "repository", list(github.repository()))
    owner, name = store.get_meta(db, "repository")
    known = {pr["number"]: pr for pr in store.prs(db)}
    prs = github.pull_requests(owner, name, known)
    cache, kept = store.get_meta(db, "carried", {}), {}
    for pr in prs:
        try:
            pr["carried"] = work.carried(pr, cache, github.same_change,
                                         known.get(pr["number"]))
        except github.OutOfTime:
            raise
        except github.GitHubError:
            pr["carried"] = None
        kept.update({key: cache[key] for key in cache if key.endswith(f"..{pr['head_sha']}")})
    store.set_meta(db, "carried", kept)
    hold_red(prs, store.get_meta(db, "reran_red") or {}, time.time())
    store.put_prs(db, prs)
    runs = github.main_runs()
    store.set_meta(db, "main_history", runs)
    store.set_meta(db, "main_runs", runs[:LATEST_RUNS])
    store.set_meta(db, "main_run", runs[0] if runs else None)


RERUN_GRACE = 5 * 60


def hold_red(prs, reran, now):
    """A red head sq is still to rerun, or reran in the last minutes while GitHub queues the
    jobs again, reads as pending: nobody is woken for a failure the rerun may clear. It keeps
    `held_red`, so `rerun_red` still knows it is red."""
    for pr in prs:
        entry = reran.get(str(pr["number"])) or {}
        if pr.get("checks") != "red" or entry.get("head") != pr.get("head_sha"):
            continue
        if entry.get("state") == "waiting" or \
                entry.get("state") == "reran" and now - entry.get("at", 0) < RERUN_GRACE:
            pr["checks"], pr["held_red"] = "pending", True


def rerun_red(db, now, say):
    """Reruns a pull request's failed jobs once at each red head, before anyone is woken: half
    the red checks a builder was woken for were flaky, or failed outside its diff. A run with
    jobs still going waits for them. A head red again after its rerun wakes its builder."""
    reran = store.get_meta(db, "reran_red") or {}
    prs = store.prs(db)
    live = {str(pr["number"]) for pr in prs if pr.get("state") == "open"}
    reran = {key: entry for key, entry in reran.items() if key in live}
    for pr in prs:
        key = str(pr["number"])
        red = pr.get("checks") == "red" or pr.get("held_red")
        entry = reran.get(key) or {}
        if pr.get("state") != "open" or pr.get("draft") or not red \
                or entry.get("head") == pr["head_sha"] and entry.get("state") != "waiting":
            continue
        try:
            found = github.pr_checks(pr["number"])
        except github.GitHubError as error:
            say(f"warning: PR #{key}: could not read its checks to rerun them ({error})")
            continue
        if any(check.get("bucket") == "pending" for check in found):
            reran[key] = {"head": pr["head_sha"], "at": now, "state": "waiting"}
            continue
        runs = sorted({match.group(1) for check in found if check.get("bucket") == "fail"
                       for match in [github.JOB_LINK.search(check.get("link") or "")] if match})
        try:
            for run in runs:
                github.rerun_failed(run)
        except github.GitHubError as error:
            say(f"warning: PR #{key}: could not rerun its failed jobs ({error})")
            runs = []
        reran[key] = {"head": pr["head_sha"], "at": now, "state": "reran" if runs else "red"}
        if runs:
            say(f"PR #{key}: reran the failed jobs of runs {', '.join(runs)} at "
                f"{pr['head_sha'][:7]}; its builder is woken only if they fail again")
    store.set_meta(db, "reran_red", reran)
    held = store.prs(db)
    hold_red(held, reran, now)
    for pr in held:
        if pr.get("held_red") or pr.get("checks") == "red":
            store.put_pr(db, pr)


def searched_merges(db, now, key, wanted, every, keep):
    """Merged pull requests the sync's window of 15 merges no longer holds, searched for each
    story `wanted(story, its stored pull requests)` picks and stored beside the window, with
    the searches cached under the meta `key`. A search stands `every(entry)` seconds, and
    `keep(story, found)` is what it keeps of the merges found. A failed search keeps what the
    last one found. A search cut short by the sync's budget keeps the searches it finished, so
    the next tick carries on from there rather than starting again."""
    stored = store.prs(db)
    by_story = {}
    for pr in stored:
        by_story.setdefault(pr.get("story_id"), []).append(pr)
    found, kept = store.get_meta(db, key) or {}, {}
    picked = [story for story in store.stories(db)
              if not story["done"] and not story.get("archived")
              and wanted(story, by_story.get(story["id"], []))]
    try:
        for story in picked:
            entry = found.get(str(story["id"]))
            if not entry or now - entry["at"] >= every(entry):
                try:
                    entry = {"at": now, "prs": keep(story, github.merged_for_story(story["id"]))}
                except github.OutOfTime:
                    raise
                except github.GitHubError:
                    pass
            if entry:
                kept[str(story["id"])] = entry
    except github.OutOfTime:
        older = {str(story["id"]): found[str(story["id"])] for story in picked
                 if str(story["id"]) in found}
        _store_searches(db, key, {**older, **kept}, stored)
        raise
    _store_searches(db, key, kept, stored)


def _store_searches(db, key, kept, stored):
    store.set_meta(db, key, kept)
    numbers = {pr["number"] for pr in stored}
    extra = {pr["number"]: pr for entry in kept.values() for pr in entry["prs"]
             if pr["number"] not in numbers}
    if extra:
        store.put_prs(db, stored + list(extra.values()))


def demo_prs(db, now):
    """The merged pull requests of each demo-only story waiting on its build, so the role
    that moves it on, the designer or the product manager, is still told. Each story is
    searched once a day."""
    searched_merges(
        db, now, "demo_prs",
        lambda story, theirs: roles.DEMO_ONLY in story["labels"]
        and story["state"] in (*work.DEMO_WAITING, *work.DEMO_AFTER_MOVE) and not theirs,
        lambda entry: DEMO_SEARCH_SECONDS, lambda story, found: found)


def merged_prs(db, now):
    """The last merged pull request of each story in Passed Code Review that has none of its
    own in the window, so its builder is still told to move it on. A merge leaves the window
    within hours on a busy day, and its `to-qa` went with it. A pull request ops or a
    developer opened on another role's story is not its own. In Review is left out: a story
    there with no pull request of its own open is between a QA failure and its rework, and
    its last passed merge is the one QA failed."""
    def wanted(story, theirs):
        return story["state"] == "Passed Code Review" and roles.DEMO_ONLY not in story["labels"] \
            and not work.linguists(story) and not any(own_pr(story, pr) for pr in theirs)

    def last_own(story, found):
        own = [pr for pr in found if own_pr(story, pr)]
        return [max(own, key=lambda pr: pr.get("merged_at") or "")] if own else []

    searched_merges(db, now, "merged_prs", wanted,
                    lambda entry: DEMO_SEARCH_SECONDS if entry["prs"] else MERGE_SEARCH_SECONDS,
                    last_own)


def own_pr(story, pr):
    return not work.design_pr(pr) and not work.side_pr(story, pr)


def sync(db, now=None, force=False, full=False, budget=BUDGET_SECONDS, clock=time.monotonic,
         client=Shortcut):
    """Syncs unless another tick did within the last minute. Returns the errors, if any.
    A part that runs out of budget stops without an error; `sync_report` names it, with how
    long each part took."""
    now = now or time.time()
    db.execute("begin immediate")
    last = store.get_meta(db, "synced_at", 0)
    if not force and now - last < FRESH_SECONDS:
        db.execute("commit")
        return []
    store.set_meta(db, "synced_at", now)
    db.execute("commit")

    errors, cut, took = [], [], {}
    deadline = None if budget is None else clock() + budget

    def part(name, step):
        begun = clock()
        try:
            step()
        except (OutOfTime, github.OutOfTime):
            cut.append(name)
        except Exception as error:
            errors.append(str(error))
        took[name] = round(clock() - begun, 1)

    shortcut = client(deadline=None if deadline is None else deadline - GITHUB_SECONDS,
                      clock=clock)
    part("shortcut", lambda: sync_shortcut(db, shortcut, now, full))
    with github.deadline(deadline, clock) if deadline else contextlib.nullcontext():
        part("github", lambda: sync_github(db))
        if "github" not in cut and not errors:
            part("demo prs", lambda: demo_prs(db, now))
            part("merged prs", lambda: merged_prs(db, now))
    if not errors and not cut:
        part("pr stories", lambda: pr_stories(db, client(deadline=deadline, clock=clock), now))
    publish(db, now, errors, took, cut)
    return errors


def publish(db, now, errors, took, cut):
    """Stores the sync's report, unless a sync that started later has already stored its
    own: a late finisher does not describe the board."""
    db.execute("begin immediate")
    try:
        if (store.get_meta(db, "sync_report") or {}).get("at", 0) <= now:
            store.set_meta(db, "sync_errors", errors)
            store.set_meta(db, "sync_report", {"at": now, "took": took, "cut": cut})
        if not errors and not cut and store.get_meta(db, "synced_ok_at", 0) < now:
            store.set_meta(db, "synced_ok_at", now)
    except BaseException:
        db.execute("rollback")
        raise
    db.execute("commit")
