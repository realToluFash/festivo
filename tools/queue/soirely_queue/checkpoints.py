"""What a role knows about a story, kept as one file between its runs: `checkpoints/<role>/
sc-<n>.md` in the queue's home. Each save replaces the last, so the next run reads one short
page in place of everything the earlier ones read."""

import os
import pathlib
import time

LIMIT = 6000
KEEP_DAYS = 60
# The work that reads a whole story, so leaves something worth keeping.
LONG = ("story", "held", "review", "findings", "unblocked", "plan")


def path(home, role, story_id):
    return pathlib.Path(home) / "checkpoints" / role / f"sc-{story_id}.md"


def save(home, role, story_id, text, now=None):
    now = now or time.time()
    target = path(home, role, story_id)
    target.parent.mkdir(parents=True, exist_ok=True)
    fresh = target.with_name(f"{target.name}.{os.getpid()}")
    fresh.write_text(text.strip() + "\n")
    os.utime(fresh, (now, now))
    os.replace(fresh, target)
    prune(target.parent, now)
    return target


def read(home, role, story_id):
    target = path(home, role, story_id)
    try:
        return {"at": target.stat().st_mtime, "text": target.read_text().strip()}
    except OSError:
        return None


def prune(folder, now):
    for each in folder.iterdir():
        try:
            if now - each.stat().st_mtime > KEEP_DAYS * 86400:
                each.unlink()
        except OSError:
            continue


def reminder(home, role, row):
    """What `done` says when the run leaves a story with no checkpoint, or an old one."""
    if not row["story_id"]:
        return None
    saved = read(home, role, row["story_id"])
    if saved and saved["at"] >= row["first_seen"]:
        return None
    if not saved and row["kind"] not in LONG:
        return None
    return (f"sc-{row['story_id']}'s checkpoint is {'from an earlier run' if saved else 'missing'}"
            f": save what you learned now, with `sq {role} checkpoint sc-{row['story_id']}`, "
            "or your next run reads it all again")
