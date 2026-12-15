"""One JSON line per worker run, in `<sq home>/runs/<role>.jsonl`: what it cost and what it
reported. The owner reads it through `sq status` and `sq cost`."""

import datetime
import json
import re

OWNER = re.compile(r"waiting on (?:the )?owner|owner'?s? (?:decision|call|go-ahead)|"
                   r"needs the owner|for the owner to", re.IGNORECASE)

PARSED = {}


def folder(home):
    path = home / "runs"
    path.mkdir(parents=True, exist_ok=True)
    return path


def append(home, role, entry):
    with (folder(home) / f"{role}.jsonl").open("a") as out:
        out.write(json.dumps(entry) + "\n")


def entries(home, role):
    """Every run of the role, oldest first. A log is parsed once for as long as it is
    unchanged: a week of spend alone reads each role's seven times, and a log runs to
    thousands of lines."""
    path = folder(home) / f"{role}.jsonl"
    try:
        seen = path.stat()
    except FileNotFoundError:
        return []
    stamp = (seen.st_mtime_ns, seen.st_size)
    kept = PARSED.get(path)
    if not kept or kept[0] != stamp:
        found = []
        for line in path.read_text().splitlines():
            try:
                found.append(json.loads(line))
            except json.JSONDecodeError:
                continue
        kept = PARSED[path] = (stamp, found)
    return list(kept[1])


def last(home, role):
    found = entries(home, role)
    return found[-1] if found else None


def day(at):
    return datetime.datetime.fromtimestamp(at).date()


def spent(home, roles, on=None):
    """Dollars per role for one local day, today unless `on` names another."""
    on = on or datetime.date.today()
    return {role: sum(e.get("cost_usd") or 0 for e in entries(home, role)
                      if e.get("at") and day(e["at"]) == on) for role in roles}


def waits_on_owner(report):
    return [line.strip() for line in (report or "").splitlines() if OWNER.search(line)]


def from_result(result, exit_code):
    """The parts of a `claude -p` result worth keeping."""
    return {"exit": exit_code, "cost_usd": result.get("total_cost_usd"),
            "usage": result.get("usage"), "turns": result.get("num_turns"),
            "duration_ms": result.get("duration_ms"), "is_error": result.get("is_error"),
            "report": result.get("result")}


def story_runs(home, now, window=24 * 3600, least=10, recent=3 * 3600):
    """Runs that worked and their dollars per story over the last `window` seconds, with each
    role's runs and the runs of the last `recent` seconds, for the stories with at least
    `least` runs here: the page adds its peers' to find a story that is going round in
    circles, and is still going."""
    found = {}
    for path in folder(home).glob("*.jsonl"):
        for entry in entries(home, path.stem):
            story = entry.get("story")
            failed = entry.get("is_error") or str(entry.get("exit") or 0) != "0"
            if not story or failed or (entry.get("at") or 0) < now - window:
                continue
            row = found.setdefault(str(story), {"runs": 0, "cost": 0.0, "roles": {},
                                                "recent": 0})
            row["runs"] += 1
            row["recent"] += (entry.get("at") or 0) >= now - recent
            row["cost"] += entry.get("cost_usd") or 0
            role = entry.get("role") or path.stem
            row["roles"][role] = row["roles"].get(role, 0) + 1
    return {story: row for story, row in found.items() if row["runs"] >= least}
