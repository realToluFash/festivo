"""What a pick or a sweep starts from: one line per candidate, never whole stories. The role
opens the one it chooses with `sq <role> story sc-<n>`."""

import re
import subprocess
import time

from . import machine, store
from . import roles as R
from . import text as T
from . import views as V
from . import work as W

SQ = V.SQ
RECENT_DAYS = 14


def open_stories(db):
    return [s for s in store.stories(db) if not s["done"]]


def ordered(stories):
    return sorted(stories, key=lambda s: s["position"] or 0)


def line(story, extra=""):
    return (f"  sc-{story['id']} [{story['state']}] {story['name']} · "
            f"{story['epic'] or 'no epic'}{' · ' + extra if extra else ''}")


def recent(at, days=RECENT_DAYS):
    when = T.epoch(at)
    return when is not None and time.time() - when < days * 86400


def section_names(story):
    return [h for h, _, _ in T.sections(story["description"])]


def qa_outstanding(stories):
    """Outstanding items from the latest QA report on each recently tested story."""
    found = []
    for story in stories:
        report = V.latest_qa_report(story)
        if report and recent(report["at"]):
            items = T.outstanding_items(report["text"])
            if items:
                found.append((story, report, items))
    return found


def untaken(db, role, stories):
    """Stories no other role has claimed from the state they are in now."""
    held = {row["key"]: row["role"] for row in db.execute("select key, role from claims")}
    return [s for s in stories
            if held.get(f"{s['id']}:{s['state']}:{s['moved_at']}", role) == role]


def developer(p, db, stories):
    epics = store.get_meta(db, "epics")
    # Done stories too, so a blocker that is Done is seen to have merged.
    mine = untaken(db, p.role, W.queued(p.role, store.stories(db), epics,
                                           prs=store.prs(db)))
    order = {state: i for i, state in enumerate(R.BUILD_QUEUE)}
    # Rework longest-waiting first; the rest epic by epic, as `work.epic_order` ranks them.
    rework = ("Failed Code Review", "Failed QA")
    by_epic = W.epic_order(epics)
    mine.sort(key=lambda s: (order[s["state"]], s["moved_at"] or "" if s["state"] in rework
                             else "", by_epic(s)))
    p.add(f"Your queue ({len(mine)}), in the order the skill picks:")
    p.add(*[line(s, ", ".join(s["labels"]) or "-") for s in mine[:12]])
    if mine:
        top = mine[0]
        todo = [s for s in mine if s["state"] == "Ready For Dev"]
        own = [s for s in todo if R.OWN_LABELS[p.role] & set(s["labels"])]
        # Developer N takes the Nth shared story, so developers reaching Ready For Dev
        # together part; a story labelled for this developer alone comes before them all.
        shared = [s for s in todo if not set(R.DEVELOPERS.values()) & set(s["labels"])]
        nth = R.number(p.role)
        if top["state"] == "Ready For Dev":
            top = own[0] if own else shared[nth - 1] if len(shared) >= nth else top
        verb = "story" if R.OWN_LABELS[p.role] & set(top["labels"]) else "claim"
        p.add("", "Next:", f"  {SQ} {p.role} {verb} sc-{top['id']}")


def tester(p, db, stories):
    ready = sorted(untaken(db, p.role, W.queued(p.role, stories)), key=lambda s: s["updated_at"] or "")
    people = machine.manual_testers()
    stuck = [s for s in stories if s["state"] == "In QA" and not s["done"]
             and R.can_take(p.role, s, machine.has_xcode) and not R.kept_for_person(s, people)]
    p.add(f"Ready For QA ({len(ready)}), oldest first:")
    p.add(*[line(s) for s in ready])
    if stuck:
        p.add("", "In QA:")
        for story in stuck:
            claim = R.last_claim(story)
            said = claim and R.claim_line(claim["text"])
            p.add(line(story, f"{said} at {claim['at'][11:16]}" if said else "no claim"))
    if ready:
        number = R.number(p.role)
        pick = ready[number - 1] if len(ready) >= number else ready[0]
        p.add("", "Next:", f"  {SQ} {p.role} claim sc-{pick['id']}")


DESIGN_STEPS = (
    ("Demo Failed", "answer the demo reviewer's findings in the demo, then send it back"),
    ("Design Failed", "answer the design lead's findings on the board, then send it back"),
    ("Design Passed", "build the demo, or move it to Ready For Dev when it has none to build"),
    ("In Demo", "being built: finish it, then send it to Demo Review"),
    ("In Design", "being drawn: finish it, then send it to Design Review"),
    (R.DEMO_PASSED, "sq moves it to Ready For Dev once every pull request on its Demo: line has "
                    "merged; one that stays needs its Demo: line put right"),
)


def reviewer(p, db, stories):
    waiting = sorted([s for s in stories if s["state"] in R.ROLES[p.role]["queue"]],
                     key=lambda s: s["moved_at"] or "")
    p.add(f"Waiting for your review ({len(waiting)}), longest first:", *[line(s) for s in waiting])


def owners_drawings(p, db, stories):
    """The open stories the owner's design session draws, and which hold a comment for it."""
    theirs = [s for s in ordered(stories) if R.owner_draws(s)]
    if not theirs:
        return
    handled = store.handled(db)
    asked = [f"sc-{s['id']}" for s in theirs if W.open_for("ux", s, handled)]
    p.add("", f"The owner's design session draws {len(theirs)} more, in "
              + ", ".join(sorted({s["epic"] or f"epic {s['epic_id']}" for s in theirs}))
              + ": an unattended run leaves them alone.",
          f"  [ux] comments waiting for that session: {', '.join(asked) or 'none'}")


def designer(p, db, everything):
    stories = [s for s in everything if not R.owner_draws(s)]
    failed = [s for s in ordered(W.queued(p.role, stories, prs=store.prs(db)))
              if s["state"] == "Failed QA"]
    if failed:
        p.add(f"Failed QA, demo only ({len(failed)}): fix the demo on a ux/ branch; once it "
              "merges pm moves it to Ready For QA:", *[line(s) for s in failed], "")
    waiting = [s for s in ordered(stories) if s["state"] == "Needs Design"
               and "translation" not in s["labels"]]
    for state, step in DESIGN_STEPS:
        held = [s for s in ordered(stories) if s["state"] == state
                and "translation" not in s["labels"]]
        if held:
            p.add(f"{state} ({len(held)}): {step}:", *[line(s) for s in held], "")
    p.add(f"Needs Design ({len(waiting)}): move one to In Design and draw it:")
    p.add(*[line(s) for s in waiting])
    candidates = [s for s in ordered(stories) if s["state"] in ("To Do", "Backlog")
                  and "translation" not in s["labels"]
                  and not any(T.is_design(h) for h in section_names(s))]
    p.add("", f"Not yet in Needs Design, with no Design section ({len(candidates)}), first 12:")
    p.add(*[line(s) for s in candidates[:12]])
    changed = []
    for story in ordered(stories):
        if story["state"] not in ("Ready For Dev", "In Progress") \
                or "translation" in story["labels"]:
            continue
        design = T.find(story["description"], "design")
        ac = T.find(story["description"], "ac")
        if design and ac:
            key = f"story:{story['id']}:section:{ac[0]}"
            seen = db.execute("select version from seen where role = ? and key = ?",
                              (p.role, key)).fetchone()
            if seen and seen["version"] != T.digest(ac[2]):
                changed.append(story)
    if changed:
        p.add("", "AC changed since you designed them:", *[line(s) for s in changed])
    owners_drawings(p, db, everything)


def stuck(p, every, epics):
    found = W.stuck_blockers(every, epics)
    if not found:
        return
    p.add("Stuck: held by a story nobody is working on")
    for blocker, held in found:
        holds = "holds " + ", ".join(f"sc-{s['id']} ({s['state']})" for s in held)
        epic = W.held_epic(blocker, epics)
        if epic:
            p.add(line(blocker, f"{holds} · waits on its epic, {epic['name']}, "
                                f"to be in progress"))
        elif blocker["state"] == R.WAITING:
            p.add(line(blocker, f"{holds} · waits on the owner"))
        elif blocker["state"] == "Backlog":
            p.add(line(blocker, holds), f"    Next: {SQ} pm move sc-{blocker['id']} \"To Do\"")
        else:
            p.add(line(blocker, holds), f"    Next: {SQ} pm story sc-{blocker['id']}")
    p.add("")


def product_manager(p, db, stories):
    every = store.stories(db)
    stuck(p, every, store.get_meta(db, "epics"))
    todo = ordered([s for s in stories if s["state"] == "To Do"
                    and "translation" not in s["labels"]])
    p.add(f"To Do ({len(todo)}), next 10: give each its AC, then move it to Needs Design, "
          "or to Ready For Dev when it needs no new screens:")
    for story in todo[:10]:
        flags = [] if any(T.is_ac(h) for h in section_names(story)) else ["no AC"]
        holders = W.holding(story, every)
        if holders:
            flags.append(W.held_by(holders))
        p.add(line(story, ", ".join(flags)))
    outstanding = qa_outstanding(stories)
    if outstanding:
        p.add("", "Outstanding items from QA reports:")
        for story, report, items in outstanding:
            p.add(f"  sc-{story['id']} #{report['id']}: "
                  + "; ".join(T.first_line(i, 90) for i in items[:3]))
    ideas = W.open_ideas(stories)
    if ideas:
        p.add("", "Ideas waiting on a decision:", *[line(s) for s in ideas])
    owner = [s for s in ordered(stories) if s["state"] == R.WAITING]
    if owner:
        p.add("", f"{R.WAITING} ({len(owner)}):", *[line(s) for s in owner])
    backlog = sorted([s for s in stories if s["state"] == "Backlog"
                      and "translation" not in s["labels"] and s not in ideas],
                     key=W.epic_order(store.get_meta(db, "epics")))
    p.add("", f"Backlog ({len(backlog)}), next 10: take it up into To Do, or archive it "
          f"(`{SQ} pm find state:Backlog` for all):")
    for story in backlog[:10]:
        flags = [] if any(T.is_ac(h) for h in section_names(story)) else ["no AC"]
        p.add(line(story, ", ".join(flags)))
    epics = store.get_meta(db, "epics") or {}
    started = [f"{e['name']} ({i})" for i, e in epics.items() if e.get("state") == "in progress"]
    if started:
        p.add("", "Epics in progress: " + "; ".join(started))


def business_manager(p, db, stories):
    decisions = [s for s in ordered(stories) if s["state"] == "Backlog"
                 and ("owner decision" in s["description"].lower() or "decision" in s["labels"])]
    p.add(f"Backlog stories awaiting an owner decision ({len(decisions)}):",
          *[line(s) for s in decisions])
    billing = [s for s in ordered(stories) if s["state"] in ("To Do", "Needs Design",
                                                             "Ready For Dev")
               and any(word in (s["epic"] or "").lower()
                       for word in ("billing", "enterprise", "pricing", "plan"))]
    if billing:
        p.add("", "Coming up in billing epics:", *[line(s) for s in billing])


def creative(p, db, stories):
    ideas = W.open_ideas(stories)
    p.add(f"Your open ideas ({len(ideas)}, at most 3):", *[line(s) for s in ideas])
    friction = qa_outstanding(stories)
    if friction:
        p.add("", "Friction QA reported:")
        for story, report, items in friction[:8]:
            p.add(f"  sc-{story['id']} #{report['id']}: "
                  + "; ".join(T.first_line(i, 90) for i in items[:3]))


LEGAL_WORDS = ("terms", "privacy", "consent", "gdpr", "ndpa", "dpa", "dpia", "cookie",
               "unsubscribe", "refund", "contract", "licence", "trade mark", "retention",
               "data export", "delete their account", "minimum age", "wallet", "app store")
MARKETING_WORDS = ("marketing", "pricing page", "front page", "landing", "launch", "listing",
                   "app store", "play store", "founding", "seo", "social", "press")
BEFORE_BUILD = ("To Do", "Needs Design", *R.IN_DESIGN, "Ready For Dev")


def mentions(story, words):
    text = f"{story['name']} {story['epic'] or ''}".lower()
    return any(re.search(rf"\b{re.escape(word)}\b", text) for word in words)


def counsel(p, db, stories):
    owner = [s for s in ordered(stories) if s["state"] == R.WAITING]
    p.add(f"{R.WAITING} ({len(owner)}): say on each what the law asks before the owner decides:",
          *[line(s) for s in owner])
    coming = [s for s in ordered(stories) if s["state"] in BEFORE_BUILD
              and mentions(s, LEGAL_WORDS)]
    if coming:
        p.add("", "Not built yet, and the law may have a say:", *[line(s) for s in coming[:15]])


def marketing(p, db, stories):
    site = [s for s in ordered(stories) if s["state"] in BEFORE_BUILD + (R.WAITING,)
            and mentions(s, MARKETING_WORDS)]
    p.add(f"The marketing site, the listings and the launch ({len(site)}):",
          *[line(s) for s in site[:15]])


def linguist(p, db, stories, pick=False):
    merged = {pr["story_id"] for pr in store.prs(db) if W.frees_translation(pr)}
    if pick:
        # The skill's order: Failed QA first, then the rest of the queue oldest first.
        tickets = sorted(W.queued(p.role, stories, store.get_meta(db, "epics")),
                         key=lambda s: (s["state"] != "Failed QA", s["moved_at"] or ""))
        p.add(f"Your queue ({len(tickets)}), in the order the skill picks:")
    else:
        tickets = ordered([s for s in stories if "translation" in s["labels"]])
        p.add(f"Translation tickets ({len(tickets)}):")
    for story in tickets:
        tasks = ", ".join(f"{'✓' if t['done'] else '·'} {t['text']}" for t in story["tasks"])
        waiting = [f"sc-{c}" for c in W.covered(story) if c not in merged]
        extra = tasks or "no tasks yet"
        if waiting:
            extra += f" · waits on {', '.join(waiting)}"
        p.add(line(story, extra))


def ops(p, db, stories):
    p.add("main, newest first:")
    for run in store.get_meta(db, "main_runs") or []:
        p.add(f"  {run['headSha'][:7]} {run['workflowName']} {run['conclusion'] or run['status']}"
              f" · {run['displayTitle']}")
    drafts = [pr for pr in store.prs(db) if pr["draft"]]
    if drafts:
        p.add("", "Draft PRs:", *[f"  #{pr['number']} {pr['title']}" for pr in drafts])


# Ops's queue in the order it picks: what came back from review or QA, then what it holds, then
# what waits to be built, oldest first in each.
OPS_ORDER = ("Failed QA", "Failed Code Review", "In Progress", "Ready For Dev", "To Do")


def pushed_branches(story_id):
    """The story's branches on origin, as last fetched: `ops/sc-N-slug` as well as
    `feature/sc-N/slug`."""
    try:
        out = subprocess.run(["git", "branch", "-r", "--list", f"origin/ops/sc-{story_id}-*",
                              f"origin/feature/sc-{story_id}/*"],
                             capture_output=True, text=True, timeout=10).stdout.split()
    except (OSError, subprocess.SubprocessError):
        return []
    return [name.removeprefix("origin/") for name in out]


def ops_pick(p, db, stories):
    prs = store.prs(db)
    stories = sorted(W.queued("ops", stories, store.get_meta(db, "epics"), prs=prs),
                     key=lambda s: (OPS_ORDER.index(s["state"]), s["moved_at"] or ""))
    p.add(f"Your queue ({len(stories)}), in the order you pick:")
    for story in stories:
        open_ = [f"PR #{pr['number']}" for pr in prs
                 if pr.get("story_id") == story["id"] and pr["state"] == "open"]
        merged = {pr.get("branch") for pr in prs
                  if pr.get("story_id") == story["id"] and pr["state"] == "merged"}
        branches = [b for b in pushed_branches(story["id"]) if b not in merged]
        p.add(line(story, ", ".join(open_) or (f"pushed, no PR: {', '.join(branches)}"
                                              if branches else "nothing pushed")))
    p.add("", "This is a pick, not a sweep: move the first story above on, one story this run. "
              "A pushed branch with no pull request: merge origin/main into it, check it, and "
              f"open it with `{SQ} ops pr-create`. Nothing pushed: build it. If it cannot be "
              "finished from this machine (a device, the Mac, a decision only the owner can "
              "make), say what it needs on the story and move it to Waiting On Owner, so it "
              "leaves your queue rather than coming back each pick.")


DIGESTS = {"pm": product_manager, "ux": designer, "uxr": reviewer,
           "demo": reviewer, "bm": business_manager, "cd": creative,
           "legal": counsel, "mkt": marketing, "studio": marketing,
           "ops": ops, **{d: developer for d in R.DEVS}, **{t: tester for t in R.TESTERS},
           **{lang: linguist for lang in R.LINGUISTS}}


def render(p, db, row=None):
    stories = open_stories(db)
    if row and row["kind"] == "pick" and p.role in R.LINGUISTS:
        linguist(p, db, stories, pick=True)
        p.add("", "This is a pick, not a sweep: take the first ticket above that waits on "
                  "nothing and do it (your skill's section 4), or hand one whose work is done "
                  "to QA (section 5). One ticket this run; file nothing new.")
    elif row and row["kind"] == "pick" and p.role == "ops":
        ops_pick(p, db, stories)
    else:
        DIGESTS.get(p.role, lambda *_: p.add("Nothing to sweep for this role."))(p, db, stories)
    if row:
        p.add("", f"Finish with `{SQ} {p.role} done {row['id']} --note \"<one line>\"`.")
