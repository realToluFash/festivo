"""The SQLite file every role reads, and the claims that keep two runs off one item."""

import json
import sqlite3
import time

from . import roles

SCHEMA = """
create table if not exists meta (key text primary key, value text);
create table if not exists stories (
  id integer primary key, state text, updated_at text, json text not null
);
create table if not exists prs (
  number integer primary key, story_id integer, head_sha text, json text not null
);
create table if not exists work (
  id integer primary key autoincrement,
  fingerprint text unique not null,
  pool text not null,
  roles text not null,
  kind text not null,
  story_id integer,
  pr integer,
  reason text not null,
  priority integer not null,
  rank integer not null default 0,
  comments text,
  status text not null default 'open',
  claimed_by text,
  worker text,
  lease_until real,
  first_seen real not null,
  done_at real,
  note text,
  solo integer not null default 0,
  reopened integer not null default 0
);
create index if not exists work_open on work (status, priority, first_seen);
create table if not exists runs (role text primary key, last_done real);
create table if not exists shown (
  run text not null, key text not null, version text, at real, primary key (run, key)
);
create table if not exists seen (
  role text not null, key text not null, version text, at real, primary key (role, key)
);
create table if not exists notes (
  id integer primary key autoincrement, role text not null, story_id integer not null,
  note text not null, at real not null
);
create table if not exists drawings (
  story_id integer primary key, name text not null, prompt text not null, at real not null
);
create table if not exists claims (
  key text primary key, role text not null, at real not null
);
create table if not exists handled (
  role text not null, comment_id integer not null, primary key (role, comment_id)
);
create table if not exists places (
  role text not null, work_id integer not null, place integer not null,
  primary key (role, work_id)
);
create table if not exists moves (
  story_id integer not null, state text not null, moved_at text not null, role text not null,
  primary key (story_id, state, moved_at)
);
"""

LEASE_MINUTES = 90
# A review finished while its head still has no verdict was never posted (sc-56909).
REVIEW_RETRY_MINUTES = 30
REVIEW_RETRIES = 3
# A tester that ended a run with a story still In QA under its claim was waiting on someone,
# and nothing else wakes it for that story once the wait is over.
HELD_RETRY_MINUTES = 120
HELD_RETRY_MOST_MINUTES = 24 * 60
# Work the owner put in a role's queue from `sq web`. No sync derives it, so none retires it.
OWNER = "owner"
OWNER_PRIORITY = 0


def connect(path, threads=False):
    """`threads`: the caller passes the connection between threads, one at a time."""
    db = sqlite3.connect(path, timeout=30, isolation_level=None, check_same_thread=not threads)
    db.row_factory = sqlite3.Row
    db.execute("pragma journal_mode = wal")
    db.executescript(SCHEMA)
    columns = {row["name"] for row in db.execute("pragma table_info(work)")}
    if "rank" not in columns:
        db.execute("alter table work add column rank integer not null default 0")
    if "worker" not in columns:
        db.execute("alter table work add column worker text")
    if "solo" not in columns:
        db.execute("alter table work add column solo integer not null default 0")
    if "reopened" not in columns:
        db.execute("alter table work add column reopened integer not null default 0")
    if not get_meta(db, "linguists_merged"):
        db.execute("begin immediate")
        merge_linguists(db)
        set_meta(db, "linguists_merged", True)
        db.execute("commit")
    return db


def merge_linguists(db):
    """What the four locale roles dealt with and noted is the l10n role's, so their old
    comments do not come back to it as new. Repeating it changes nothing."""
    former = ", ".join(f"'{locale}'" for locale in roles.FORMER)
    db.execute("insert or ignore into handled (role, comment_id) select 'l10n', comment_id "
               f"from handled where role in ({former})")
    db.execute(f"update notes set role = 'l10n' where role in ({former})")


def get_meta(db, key, default=None):
    row = db.execute("select value from meta where key = ?", (key,)).fetchone()
    return json.loads(row["value"]) if row else default


def set_meta(db, key, value):
    db.execute("insert into meta (key, value) values (?, ?) "
               "on conflict (key) do update set value = excluded.value",
               (key, json.dumps(value)))


def put_story(db, story):
    db.execute("insert into stories (id, state, updated_at, json) values (?, ?, ?, ?) "
               "on conflict (id) do update set state = excluded.state, "
               "updated_at = excluded.updated_at, json = excluded.json",
               (story["id"], story.get("state"), story.get("updated_at"), json.dumps(story)))


def story(db, story_id):
    row = db.execute("select json from stories where id = ?", (story_id,)).fetchone()
    return json.loads(row["json"]) if row else None


def stories(db):
    return [json.loads(row["json"]) for row in db.execute("select json from stories")]


def put_prs(db, prs):
    """A sync sees every open pull request, so one it no longer sees has closed."""
    db.execute("delete from prs")
    for pr in prs:
        db.execute("insert into prs (number, story_id, head_sha, json) values (?, ?, ?, ?)",
                   (pr["number"], pr.get("story_id"), pr.get("head_sha"), json.dumps(pr)))


def put_pr(db, pr):
    db.execute("insert into prs (number, story_id, head_sha, json) values (?, ?, ?, ?) "
               "on conflict (number) do update set story_id = excluded.story_id, "
               "head_sha = excluded.head_sha, json = excluded.json",
               (pr["number"], pr.get("story_id"), pr.get("head_sha"), json.dumps(pr)))


def prs(db):
    return [json.loads(row["json"]) for row in db.execute("select json from prs order by number")]


def pr(db, number):
    row = db.execute("select json from prs where number = ?", (number,)).fetchone()
    return json.loads(row["json"]) if row else None


def prs_for_story(db, story_id):
    return [json.loads(row["json"]) for row in
            db.execute("select json from prs where story_id = ? order by number", (story_id,))]


def record(db, items, now=None):
    """Adds new work and retires open work that no longer applies.

    Open work follows the roles it is now derived for. Claimed work is left alone: the run
    holding it finishes or its lease runs out. A finished review still derived comes back
    up to `REVIEW_RETRIES` times, each wait twice the last. A finished reminder of a story
    held In QA comes back for as long as it is derived, each wait twice the last up to a day.
    """
    now = now or time.time()
    db.execute("begin immediate")
    try:
        current = {item["fingerprint"] for item in items}
        for item in items:
            db.execute(
                "insert into work (fingerprint, pool, roles, kind, story_id, pr, reason, "
                "priority, rank, comments, first_seen) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
                "on conflict (fingerprint) do update set priority = excluded.priority, "
                "rank = excluded.rank, "
                "roles = case work.status when 'claimed' then work.roles else excluded.roles end, "
                "status = case work.status when 'gone' then 'open' else work.status end",
                (item["fingerprint"], item["pool"], ",".join(item["roles"]), item["kind"],
                 item.get("story_id"), item.get("pr"), item["reason"], item["priority"],
                 item.get("rank", 0), ",".join(map(str, item.get("comments") or [])), now))
        for row in db.execute("select id, fingerprint from work where status = 'open' "
                              "and kind != ?", (OWNER,)):
            if row["fingerprint"] not in current:
                db.execute("update work set status = 'gone' where id = ?", (row["id"],))
        db.execute("update work set status = 'open', claimed_by = null, worker = null, "
                   "lease_until = null where status = 'claimed' and lease_until < ?", (now,))
        for row in db.execute("select id, fingerprint from work where status = 'done' "
                              "and kind = 'review' and reopened < ? "
                              "and done_at <= ? - ? * (1 << reopened)",
                              (REVIEW_RETRIES, now, REVIEW_RETRY_MINUTES * 60)).fetchall():
            if row["fingerprint"] in current:
                db.execute("update work set status = 'open', claimed_by = null, worker = null, "
                           "done_at = null, reopened = reopened + 1 where id = ?", (row["id"],))
        for row in db.execute("select id, fingerprint from work where status = 'done' "
                              "and kind = 'held' and done_at <= ? - min(?, ? * (1 << "
                              "min(reopened, 20)))", (now, HELD_RETRY_MOST_MINUTES * 60,
                                                      HELD_RETRY_MINUTES * 60)).fetchall():
            if row["fingerprint"] in current:
                db.execute("update work set status = 'open', claimed_by = null, worker = null, "
                           "done_at = null, reopened = reopened + 1 where id = ?", (row["id"],))
        db.execute("delete from places where work_id not in "
                   "(select id from work where status in ('open', 'claimed'))")
        db.execute("commit")
    except BaseException:
        db.execute("rollback")
        raise


def held_by(db, role, now=None, worker=None):
    """The item the role holds; with `worker`, the one that worker holds, the top of its
    batch. A worker is named for its role, or `pm-2` and on for a role that runs more than
    one."""
    rows = held(db, role, now, worker)
    return rows[0] if rows else None


def held(db, role, now=None, worker=None):
    """Every item the worker holds, in the order `waiting` had them: one, or an inbox
    batch."""
    now = now or time.time()
    return db.execute("select work.*, places.place from work left join places "
                      "on places.work_id = work.id and places.role = work.claimed_by "
                      "where status = 'claimed' and claimed_by = ? "
                      "and lease_until >= ? and coalesce(worker, claimed_by) = "
                      "coalesce(?, worker, claimed_by) "
                      "order by places.place is null, places.place, priority, rank, "
                      "first_seen, id", (role, now, worker)).fetchall()


def waiting(db, role):
    """The role's open work in the order it is claimed: what the owner placed first, as
    placed, then the rest in sq's order."""
    return db.execute("select work.*, places.place from work left join places "
                      "on places.work_id = work.id and places.role = ? "
                      "where status = 'open' and ',' || roles || ',' like ? "
                      "order by places.place is null, places.place, priority, rank, "
                      "first_seen, id", (role, f"%,{role},%")).fetchall()


def place(db, role, ids):
    """Puts these open items at the top of the role's queue, in this order, ahead of
    whatever sq derives later; none puts back sq's order. Returns the ids placed."""
    db.execute("begin immediate")
    try:
        open_ids = {row["id"] for row in waiting(db, role)}
        placed = [work_id for work_id in dict.fromkeys(ids) if work_id in open_ids]
        db.execute("delete from places where role = ?", (role,))
        db.executemany("insert into places (role, work_id, place) values (?, ?, ?)",
                       [(role, work_id, at) for at, work_id in enumerate(placed)])
        db.execute("commit")
        return placed
    except BaseException:
        db.execute("rollback")
        raise


def add_owned(db, role, reason, story_id=None, now=None):
    """Work the owner asks of one role, in their own words. Returns its id."""
    return db.execute(
        "insert into work (fingerprint, pool, roles, kind, story_id, reason, priority, "
        "first_seen) values (?, ?, ?, ?, ?, ?, ?, ?)",
        (f"{role}:{OWNER}:{time.time_ns()}", role, role, OWNER, story_id, reason,
         OWNER_PRIORITY, now or time.time())).lastrowid


def drop_owned(db, role, work_id):
    """Takes back work the owner added, while nobody holds it. Whether there was any."""
    return bool(db.execute(
        "update work set status = 'gone' where id = ? and kind = ? and status = 'open' "
        "and roles = ?", (work_id, OWNER, role)).rowcount)


def claim_key(row):
    """What a claim on another machine is about: the item's story, or with none its kind."""
    return f"sc-{row['story_id']}" if row["story_id"] else row["kind"]


def claim(db, role, now=None, kinds=None, skip=(), worker=None, workers=1, batch=1,
          alone=lambda row: False):
    """The role's top open item, or None. One claim per worker, at most `workers` per role,
    one per pool item, and never two on one story or one pull request. `kinds` limits it to some kinds of
    work; `skip` holds the (pool, claim key) pairs taken on another machine.

    With `batch` from 2, a top `inbox` item brings the role's next open `inbox` items with
    it, up to `batch` in all, each on a story of its own. An item marked solo, or that
    `alone` picks out, is neither batched nor joins a batch. The batch ends at the first
    item the owner placed that it cannot take, so nothing is claimed ahead of it."""
    now = now or time.time()
    db.execute("begin immediate")
    try:
        held = db.execute("select coalesce(worker, claimed_by) as worker, story_id, pr from work "
                          "where status = 'claimed' and claimed_by = ? and lease_until >= ?",
                          (role, now)).fetchall()
        holders = {row["worker"] for row in held}
        if len(holders) >= workers or (worker or role) in holders:
            db.execute("commit")
            return None
        busy = {row["story_id"] for row in held if row["story_id"]}
        reviewing = {row["pr"] for row in held if row["pr"]}
        rows = [row for row in waiting(db, role)
                if (kinds is None or row["kind"] in kinds)
                and (row["pool"], claim_key(row)) not in skip
                and row["story_id"] not in busy and row["pr"] not in reviewing]
        if not rows:
            db.execute("commit")
            return None
        top = rows[0]
        taken = [top]

        def batched(row):
            return row["kind"] == "inbox" and not row["solo"] and not alone(row)

        if batch > 1 and batched(top):
            stories = {top["story_id"]}
            for row in rows[1:]:
                if len(taken) >= batch:
                    break
                if batched(row) and (row["story_id"] is None or row["story_id"] not in stories):
                    taken.append(row)
                    stories.add(row["story_id"])
                elif row["place"] is not None:
                    break
        db.executemany("update work set status = 'claimed', claimed_by = ?, worker = ?, "
                       "lease_until = ? where id = ?",
                       [(role, worker, now + LEASE_MINUTES * 60, row["id"]) for row in taken])
        db.execute("commit")
        return db.execute("select * from work where id = ?", (top["id"],)).fetchone()
    except BaseException:
        db.execute("rollback")
        raise


def finish(db, work_id, note=None, now=None):
    now = now or time.time()
    row = db.execute("select * from work where id = ?", (work_id,)).fetchone()
    if not row:
        return None
    db.execute("update work set status = 'done', done_at = ?, note = ?, lease_until = null "
               "where id = ?", (now, note, work_id))
    if row["comments"]:
        mark_handled(db, row["claimed_by"] or row["roles"].split(",")[0],
                     [int(c) for c in row["comments"].split(",")])
    if row["claimed_by"]:
        mark_run(db, row["claimed_by"], now)
    if note and row["story_id"]:
        add_note(db, row["claimed_by"] or row["roles"].split(",")[0], row["story_id"], note, now)
    return row


def release(db, work_id):
    db.execute("update work set status = 'open', claimed_by = null, worker = null, "
               "lease_until = null where id = ? and status = 'claimed'", (work_id,))


def hand_back(db, work_id):
    """Back to the queue unclaimed, to be claimed by itself until it is done."""
    db.execute("update work set status = 'open', claimed_by = null, worker = null, "
               "lease_until = null, solo = 1 where id = ? and status = 'claimed'", (work_id,))


def mark_run(db, role, now=None):
    db.execute("insert into runs (role, last_done) values (?, ?) "
               "on conflict (role) do update set last_done = excluded.last_done",
               (role, now or time.time()))


def last_run(db, role):
    row = db.execute("select last_done from runs where role = ?", (role,)).fetchone()
    return row["last_done"] if row else None


def worked_on(db, role):
    """When the role last finished an item on each story."""
    return {row["story_id"]: row["at"] for row in db.execute(
        "select story_id, max(done_at) as at from work where status = 'done' "
        "and story_id is not null and claimed_by = ? group by story_id", (role,))}


def item(db, work_id):
    return db.execute("select * from work where id = ?", (work_id,)).fetchone()


def mark_handled(db, role, comment_ids):
    db.executemany("insert or ignore into handled (role, comment_id) values (?, ?)",
                   [(role, c) for c in comment_ids])


def handled(db):
    return {(row["role"], row["comment_id"]) for row in db.execute("select * from handled")}


def mark_move(db, story_id, state, moved_at, role):
    db.execute("insert or replace into moves (story_id, state, moved_at, role) "
               "values (?, ?, ?, ?)", (story_id, state, moved_at, role))


def moves(db):
    return {(row["story_id"], row["state"], row["moved_at"]): row["role"]
            for row in db.execute("select * from moves")}


def add_note(db, role, story_id, note, now=None):
    db.execute("insert into notes (role, story_id, note, at) values (?, ?, ?, ?)",
               (role, story_id, note, now or time.time()))


def add_drawing(db, story_id, name, prompt, now=None):
    """A new prompt gets its own tries. One the story's drawing session wrote does not, or a
    drawing that fails and lists itself again would never stop."""
    db.execute("insert or replace into drawings (story_id, name, prompt, at) "
               "values (?, ?, ?, ?)", (story_id, name, prompt, now or time.time()))
    current = get_meta(db, "drawing") or {}
    if current.get("story_id") != story_id or current.get("outcome"):
        forget_tries(db, story_id)


def hold_drawing(db, story_id, why):
    """Keeps the story on the list but undrawn until it has a new prompt."""
    set_meta(db, "not_drawn", {**(get_meta(db, "not_drawn") or {}), str(story_id): why})


def forget_tries(db, story_id):
    for key in ("draw_tries", "not_drawn"):
        kept = get_meta(db, key) or {}
        if kept.pop(str(story_id), None) is not None:
            set_meta(db, key, kept)


def drop_drawing(db, story_id):
    forget_tries(db, story_id)
    return db.execute("delete from drawings where story_id = ?", (story_id,)).rowcount


def drawings(db):
    """The stories to draw: those the design lead sent back first, then the oldest."""
    return [dict(r) for r in db.execute(
        "select story_id, name, prompt, at from drawings d order by coalesce(("
        "select state = 'Design Failed' from moves m where m.story_id = d.story_id "
        "and state in ('Design Failed', 'Design Passed') order by moved_at desc limit 1), 0) "
        "desc, at")]


def notes(db, role, story_id, limit=3, since=0):
    return db.execute("select note, at from notes where role = ? and story_id = ? and at > ? "
                      "order by at desc limit ?", (role, story_id, since, limit)).fetchall()


def take_story(db, story, role, now=None):
    """The first role to claim a story from the state it is in now holds it, so two testers
    or two developers reaching it together cannot both win. Returns the holder."""
    key = f"{story['id']}:{story['state']}:{story['moved_at']}"
    db.execute("insert or ignore into claims (key, role, at) values (?, ?, ?)",
               (key, role, now or time.time()))
    return db.execute("select role from claims where key = ?", (key,)).fetchone()["role"]
