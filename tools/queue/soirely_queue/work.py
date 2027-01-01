"""Turns what the sync stored into the work each role has waiting. No network here."""

import re
import time

from . import machine
from . import roles as R
from . import text as T

FINISHING, INBOX, PULL_REQUEST, REVIEW, QUEUE, SWEEP = 5, 10, 20, 30, 40, 90
DAY = 24 * 60 * 60
# A story one step from Ready For QA, or sent back, goes ahead of everything else its role
# has waiting, its comments included; so does a pull request waiting on the lead's review,
# one passed and waiting to merge, and one that conflicts with main.
FINISHING_STATES = ("Passed Code Review", "Failed QA", "Failed Code Review", "Design Failed",
                    "Demo Failed")
# A role's own pull request that is red, reviewed or passed comes before any comment.
FINISHING_KINDS = ("to-qa", "review", "threads", "merge", "conflict", "checks-red",
                   "answer-threads", "to-review", "findings")


def threads(story):
    """Each top-level comment with its replies, oldest first."""
    comments = sorted(story["comments"], key=lambda c: (c["at"] or "", c["id"]))
    roots = {c["id"]: [c] for c in comments if not c["parent"]}
    for comment in comments:
        if comment["parent"]:
            roots.setdefault(comment["parent"], []).append(comment)
    return list(roots.values())


def said(comment, story, testers=None):
    """`(to, from)`: who a comment is for and who wrote it. One a listed tester's account
    wrote with no header is theirs, for qa; and qa, from a person, is the tester that wrote
    their plan."""
    to, by = R.addressees(comment["text"], story["labels"]), R.author(comment["text"])
    person = R.person_of(comment.get("author"), testers)
    if person and by is None:
        to, by = ["qa"], person
    if R.is_person(by):
        planner = R.planner(story) or "qa"
        to = [planner if tag == "qa" else tag for tag in to]
    return to, by


def open_for(role, story, handled=frozenset(), testers=None):
    """Comments addressed to the role, with no later reply from it in their thread, that no
    finished run has already dealt with."""
    found = []
    for thread in threads(story):
        for index, comment in enumerate(thread):
            to, by = said(comment, story, testers)
            if role not in to or by == role:
                continue
            if any(R.author(later["text"]) == role for later in thread[index + 1:]):
                continue
            if (role, comment["id"]) in handled:
                continue
            found.append(comment)
    return found


def involves(role, thread, story, testers=None):
    return any(role in to or by == role
               for to, by in (said(c, story, testers) for c in thread))


def latest_verdict(pr):
    """The newest by review id: GitHub moves an old review's time forward, never its id."""
    return max(pr["lead"], key=lambda v: (v.get("id") or 0, v["at"])) if pr["lead"] else None


def covers(verdict, sha, carried=None):
    if not (verdict and verdict["sha"]):
        return False
    return sha.startswith(verdict["sha"]) or carried == verdict["sha"]


def carried(pr, cache, same_change, before=None):
    """The passed sha whose change the head still makes, as after merging main in. `cache`
    holds each answer by sha pair, since a pair's answer never changes. A merged head is part
    of main, so nothing can compare it: it keeps the carry `before`, last sync's record, made."""
    verdict = latest_verdict(pr)
    if not verdict or verdict["verdict"] != "pass" or not verdict["sha"] \
            or covers(verdict, pr["head_sha"]):
        return None
    if pr["state"] != "open":
        before = before or {}
        kept = before.get("carried") if before.get("head_sha") == pr["head_sha"] else None
        return kept if kept == verdict["sha"] else None
    key = f"{verdict['sha']}..{pr['head_sha']}"
    if key not in cache:
        cache[key] = same_change(verdict["sha"], pr["head_sha"])
    return verdict["sha"] if cache[key] else None


def open_threads(pr):
    return [t for t in pr["threads"] if not t["resolved"]]


SIGNED = re.compile(r"\(from ([a-z0-9]+)\)")


def answered_threads(pr):
    """Open threads with a reply whose last word is not the lead's, so the lead has a reply
    to check and a thread to resolve or answer. Whoever opened it: a thread QA or the owner
    started, once answered, holds the merge as surely as a finding does."""
    found = []
    for t in open_threads(pr):
        first, last = (t["comments"][0], t["comments"][-1]) if t["comments"] else (None, None)
        if not first or last is first:
            continue
        signed = SIGNED.findall(last["text"])
        if signed and signed[-1] == "lead":
            continue
        found.append(t)
    return found


def unanswered_by(role, pr):
    """Open threads whose last word is not the role's own, so the role has a reply to give."""
    found = []
    for t in open_threads(pr):
        if not t["comments"]:
            continue
        signed = SIGNED.findall(t["comments"][-1]["text"])
        if signed and signed[-1] == role:
            continue
        found.append(t)
    return found


def _item(fingerprint, pool, roles, kind, reason, priority, story=None, pr=None, comments=None,
          rank=0):
    return {"fingerprint": fingerprint, "pool": pool, "roles": roles, "kind": kind,
            "reason": reason, "priority": priority, "rank": rank, "comments": comments,
            "story_id": story["id"] if story else None, "pr": pr["number"] if pr else None}


IDEA_ACCEPTED = "idea accepted"


def open_ideas(stories):
    """The creative director's ideas the cap and both digests count: in Backlog and not yet
    accepted, parked ones included. An accepted idea may wait in Backlog for its epic."""
    return [s for s in stories if "idea" in s["labels"] and s["state"] == "Backlog"
            and IDEA_ACCEPTED not in s["labels"] and not s.get("done")]


def finished(story):
    """Done but not archived: its comments and follow-up pull requests still wake roles, and
    it stays Done."""
    return bool(story.get("done")) and not story.get("archived")


def follow_up(story):
    """Past QA's hand-over, or Done: an open pull request on it is a follow-up, reviewed and
    merged while the story keeps its state."""
    return finished(story) or story["state"] in R.FOLLOWING_UP and not story.get("archived")


# The notes `review` and `to-qa` post as they move a story: the move queues the role told,
# whose run on the story reads the note, so the note itself wakes nobody.
HANDOFF = re.compile(r"PR #\d+ passed review at \w+:|Review of PR #\d+ at \w+: \d+ blocking\.|"
                     r"PR #\d+ merged as \w+\.")


def wakes(role, comment, story):
    """Whether a comment open for the role is a reason to run it now. A story in Ready For QA
    waits there until a tester picks it, and the pick shows every comment to the testers. A
    round sent to the design lead is the same: the move into review queues it."""
    body = (comment["text"] or "").partition("\n")[2]
    if HANDOFF.match(body):
        return False
    if role == "uxr" and story["state"] in (R.DESIGN_REVIEW, R.DEMO_REVIEW):
        return False
    return not (role in R.TESTERS and story["state"] == "Ready For QA")


TAKEN_OVER_GRACE = 60 * 60


def read_before_takeover(stories, roles, handled, testers, before):
    """Comments still open for roles this machine has just taken from another, posted before
    `before`. The machine that held the role read them, and only its own queue knows which it
    settled without a reply, so they would all wake the role here at once."""
    found = {}
    for story in stories:
        if story.get("archived"):
            continue
        for role in roles:
            for comment in open_for(role, story, handled, testers):
                at = T.epoch(comment.get("at"))
                if at is not None and at < before:
                    found.setdefault(role, []).append(comment["id"])
    return found


def inbox_items(stories, handled=frozenset(), testers=None):
    """A comment on a Done story wakes as on any other, if it came after the story was done:
    what was left open before then was settled by finishing it."""
    items = []
    for story in stories:
        if story.get("archived"):
            continue
        for role in R.ROLES:
            waiting = [c for c in open_for(role, story, handled, testers)
                       if wakes(role, c, story)]
            if finished(story):
                waiting = [c for c in waiting if (c["at"] or "") > (story["moved_at"] or "")]
            if waiting:
                ids = ", ".join(f"#{c['id']}" for c in waiting)
                items.append(_item(f"{role}:inbox:sc-{story['id']}:{waiting[-1]['id']}", role,
                                   [role], "inbox", f"comments for you on sc-{story['id']}: {ids}",
                                   INBOX, story, comments=[c["id"] for c in waiting]))
    return items


def held_epic(story, epics):
    """The epic holding back a Ready For Dev story, or None. Only an epic in progress offers
    its stories to build; To Do and Waiting for Owner Approval hold them until it is."""
    epic = (epics or {}).get(str(story.get("epic_id")))
    if story["state"] != "Ready For Dev" or not epic or epic.get("state") == "in progress":
        return None
    return epic


# A story merges after the lead's pass and goes to Ready For QA, so from there on its code
# is on main, whatever QA makes of it.
MERGED = ("Ready For QA", "In QA", "Passsed QA", "Failed QA", "Done")
# Claimed, a story is its developer's: a blocks link added after the claim holds nothing.
HOLDABLE = ("Backlog", "To Do", "Needs Design", *R.IN_DESIGN, "Ready For Dev")


def blockers(story):
    """The stories a blocks link names as blocking this one."""
    return sorted({link["subject"] for link in story.get("links") or []
                   if link["verb"] == "blocks" and link["object"] == story["id"]
                   and link["subject"] != story["id"]})


def merged(story):
    return bool(story.get("archived")) or story["state"] in MERGED


def holding(story, stories):
    """The blockers that have not merged and so hold the story back from its builder. One
    the sync has not stored holds it as unknown; a translation ticket's links hold nothing."""
    if story["state"] not in HOLDABLE:
        return []
    by_id = stories if isinstance(stories, dict) else {s["id"]: s for s in stories}
    found = []
    for blocker_id in blockers(story):
        blocker = by_id.get(blocker_id)
        if blocker and (merged(blocker) or "translation" in blocker["labels"]):
            continue
        found.append(blocker or {"id": blocker_id, "state": "unknown"})
    return found


def held_by(holders):
    return "held by " + ", ".join(f"sc-{s['id']} ({s['state']})" for s in holders)


# A blocker in one of these is waiting for a role to pick it up; from Needs Design on, one is.
IDLE_BLOCKER = ("Backlog", "To Do", R.WAITING)


def idle(blocker, epics):
    """A blocker no role will pick up: one waiting in an idle state, or one ready to build
    whose own epic is not in progress, so no developer is offered it."""
    return not blocker.get("archived") and (blocker["state"] in IDLE_BLOCKER
                                            or bool(held_epic(blocker, epics)))


def stuck_blockers(stories, epics):
    """Each idle blocker with the stories it holds in epics in progress, most held first:
    the holds no role will clear, because nobody is working on the story that clears them."""
    by_id = {s["id"]: s for s in stories}
    held = {}
    for story in stories:
        if story.get("archived") or held_epic(dict(story, state="Ready For Dev"), epics):
            continue
        for blocker in holding(story, by_id):
            if idle(blocker, epics):
                held.setdefault(blocker["id"], []).append(story)
    found = [(by_id[b], sorted(h, key=lambda s: s["id"])) for b, h in held.items()]
    return sorted(found, key=lambda pair: (-len(pair[1]), pair[0]["id"]))



def blocking_loops(stories):
    """The stories whose blocks links run in a circle, each loop once with its stories in id
    order. Each waits on the next to merge, so no builder is ever offered any of them, and
    no blocker is idle for `stuck_blockers` to name."""
    by_id = {s["id"]: s for s in stories if not s.get("archived") and not s["done"]}
    waits = {i: [b["id"] for b in holding(s, by_id) if b["id"] in by_id]
             for i, s in by_id.items()}
    reach = {}
    for start, first in waits.items():
        seen, todo = set(), list(first)
        while todo:
            n = todo.pop()
            if n not in seen:
                seen.add(n)
                todo.extend(waits.get(n, ()))
        reach[start] = seen
    loops = {frozenset({n} | {m for m in reach[n] if n in reach[m]})
             for n in reach if n in reach[n]}
    return sorted(([by_id[i] for i in sorted(loop)] for loop in loops),
                  key=lambda loop: loop[0]["id"])


def loop_items(stories):
    """The product manager breaks each blocking loop: the links say which story is built
    first, and a loop has no first."""
    return [_item("pm:loop:" + "-".join(str(s["id"]) for s in loop), "pm", ["pm"], "loop",
                  ", ".join(f"sc-{s['id']}" for s in loop) + " block each other in a loop: "
                  "remove the link that is wrong, so one of them can be built",
                  QUEUE - 1, loop[0])
            for loop in blocking_loops(stories)]

def builds(role):
    return role in R.DEVS or role == "ops"


def queued(role, stories, epics=None, ios=None, testers=None, prs=None):
    config = R.ROLES[role]
    only = demo_only(stories, prs or [])
    has_ios = machine.has_xcode if ios is None else lambda: ios
    if testers is None and role in R.TESTERS:
        testers = machine.manual_testers()
    by_id = {s["id"]: s for s in stories}
    return [story for story in stories
            if not story["done"] and story["state"] in config["queue"]
            and config["filter"](set(story["labels"]), story["state"])
            and R.can_take(role, story, has_ios)
            and not (role in R.TESTERS and R.kept_for_person(story, testers))
            and not held_epic(story, epics)
            and not (builds(role) and holding(story, by_id))
            and not (builds(role) and story["id"] in only)
            and not (role == "ux" and story["state"] == "Failed QA"
                     and (story["id"] not in only or demo_fixing(story, prs or [])))
            and not (builds(role) and demo_open(story, prs or []))]


DEMO_LINE = re.compile(r"^[\s*_>-]*demo[*_]*:", re.I)
SHOWS_NOTHING = re.compile(r"^[\s*_>-]*demo[*_]*:[\s*_]*none(?:\s*[:.]|[\s*_]*$)", re.I)


def demo_line(story):
    design = T.find(story.get("description"), "Design")
    if not design:
        return None
    return next((x for x in design[2].splitlines() if DEMO_LINE.match(x)), None)


def demo_open(story, prs):
    """The pull requests a Ready For Dev story's Demo: line names that are still open. Its demo
    is drawn and waiting to merge, so no builder is offered it until then."""
    if story["state"] != "Ready For Dev":
        return []
    line = demo_line(story)
    if not line or SHOWS_NOTHING.match(line):
        return []
    open_ = {pr["number"] for pr in prs if pr.get("state") == "open"}
    return [n for n in dict.fromkeys(int(x) for x in re.findall(r"#(\d+)", line)) if n in open_]


def retester(story, now=None):
    """The tester a failed story is waiting for, while its retest window is open."""
    moved = T.epoch(story.get("moved_at"))
    if "qa failed" not in story["labels"] or moved is None:
        return None
    age = (now or time.time()) - moved
    return R.last_tester(story) if age < R.RETEST_MINUTES * 60 else None


def epic_order(epics):
    """A story's place in the build order: its epic's place in Shortcut's epic list, then its
    own place in the story list. A story in no epic comes after every epic's."""
    epics = epics or {}

    def key(story):
        epic = epics.get(str(story.get("epic_id"))) or {}
        place = epic.get("position") or story.get("epic_id")
        return (place is None, place or 0, story.get("position") or 0)
    return key


HELD_AT_MERGE = "In Progress, tasks left at its merge"


def queue_items(stories, moves=None, now=None, epics=None, ios=None, released=None,
                unlinked=None, testers=None, prs=None):
    """A story entering a role's queue is work once, unless the role moved it there itself.
    One sitting there waits for a pick. A failed story back in Ready For QA is offered only
    to the tester who failed it, until its retest window closes."""
    moves = moves or {}
    released = released or {}
    unlinked = unlinked or {}
    merged = {}
    build_order = {s["id"]: i for i, s in enumerate(sorted(stories, key=epic_order(epics)))}
    by_id = {s["id"]: s for s in stories}
    for role, config in R.ROLES.items():
        for story in queued(role, stories, epics, ios, testers, prs):
            # The product manager takes a story up into To Do, then grooms it there. Its own
            # move parks a story only while a blocker holds it, and the last one merging
            # wakes it as a builder's is woken.
            grooming = role == "pm" and story["state"] == "To Do" \
                and not holding(story, by_id)
            # A merge with tasks left is the builder's own move, and still its next work.
            if moves.get((story["id"], story["state"], story["moved_at"])) == role \
                    and (story["id"], HELD_AT_MERGE, story["moved_at"]) not in moves \
                    and not grooming:
                continue
            pool = R.pool(role, story["state"], story["labels"])
            fingerprint = f"{pool}:story:sc-{story['id']}:{story['state']}:{story['moved_at']}"
            # Offered once its last blocker merges, as new work, though it was offered before
            # the link was made.
            after = sorted({*blockers(story), *unlinked.get(str(story["id"]), [])})
            if (builds(role) and story["state"] in HOLDABLE or grooming) and after:
                fingerprint += ":after:" + ",".join(f"sc-{b}" for b in after)
            # Or once the link that last held it is removed, though merged blockers stay linked.
            if builds(role) and story["state"] in HOLDABLE and str(story["id"]) in released:
                fingerprint += f":released:{released[str(story['id'])]}"
            if role in R.TESTERS and story["state"] == "Ready For QA":
                first = retester(story, now)
                if first and first != role:
                    continue
                if first:
                    fingerprint += f":retest:{first}"
            if fingerprint in merged:
                merged[fingerprint]["roles"].append(role)
                continue
            merged[fingerprint] = _item(
                fingerprint, pool, [role], "story", f"sc-{story['id']} moved to {story['state']}",
                QUEUE + config["queue"].index(story["state"]), story,
                rank=build_order[story["id"]] if story["state"] in R.EPIC_ORDERED else 0)
    return list(merged.values())


def held_items(stories, prs=None, moves=None, now=0, ios=None):
    """A story left In QA under a tester's claim is that tester's before anything new in Ready
    For QA, to test or to give back with `unclaim`, so no tester strands one and moves on.
    A story left In Progress with no open pull request is its builder's the same way, and
    comes back each day it stays so."""
    items = held_builds(stories, prs or [], moves or {}, now, ios)
    for story in stories:
        if story["done"] or story["state"] != "In QA":
            continue
        tester = R.last_tester(story)
        if tester:
            items.append(_item(f"{tester}:held:sc-{story['id']}:{story['moved_at']}", tester,
                               [tester], "held",
                               f"sc-{story['id']} is In QA under your claim with no report",
                               QUEUE - 1, story))
    return items


def held_builds(stories, prs, moves, now, ios=None):
    has_ios = machine.has_xcode if ios is None else lambda: ios
    building = {pr["story_id"] for pr in prs if pr["state"] == "open" and pr.get("story_id")}
    items = []
    for story in stories:
        if story["done"] or story.get("archived") or story["state"] != "In Progress" \
                or story["id"] in building or "translation" in story["labels"]:
            continue
        if (story["id"], HELD_AT_MERGE, story["moved_at"]) in moves:
            continue
        role = R.builder_of(story["labels"])
        if not R.can_take(role, story, has_ios):
            continue
        moved = T.epoch(story.get("moved_at"))
        if moves.get((story["id"], story["state"], story["moved_at"])) != role \
                and moved is not None and 0 <= now - moved < DAY:
            continue
        items.append(_item(
            f"{role}:held:sc-{story['id']}:{story['moved_at']}:{int(now // DAY)}", role, [role],
            "held", f"sc-{story['id']} is In Progress under your claim with no pull request",
            QUEUE - 1, story))
    return items


PLANNING = ("Ready For QA", "In QA")
PLAN = QUEUE - 2


def plan_fingerprint(story, person):
    return f"qa:plan:sc-{story['id']}:{person}:{story['moved_at']}"


def planned_for(fingerprint):
    """The person a plan item is for: a mention name holds no colon, the moment after it may."""
    return fingerprint.split(":")[3]


def plan_items(stories, testers, here):
    """A story a person on this machine is to test, owned by them in Ready For QA or In QA,
    or reaching Ready For QA labelled `manual qa`: one plan for the testers to write, until
    a plan claims it for them. Back in Ready For QA after that claim, it is planned again."""
    if not R.MANUAL_TESTING:
        return []
    items = []
    for story in stories:
        if story["done"] or story["state"] not in PLANNING:
            continue
        person = R.owner_of(story, testers)
        if not person and R.MANUAL_QA in story["labels"] and story["state"] == "Ready For QA":
            person = next(iter(testers or {}), None)
        if not person or testers[person].get("machine") != here:
            continue
        claim = R.last_claim(story)
        if claim and R.claimant(claim) == person and (
                story["state"] == "In QA" or (claim["at"] or "") >= (story["moved_at"] or "")):
            continue
        items.append(_item(plan_fingerprint(story, person), "qa",
                           list(R.TESTERS), "plan",
                           f"sc-{story['id']} is {person}'s to test: write their plan", PLAN,
                           story))
    return items


# A push after the pass leaves the story in Passed Code Review, but the pass no longer
# covers its head, so the lead looks again.
REVIEWED = ("In Review", "Passed Code Review")
REVIEW_COMING = ("In Progress", "Failed Code Review", "In Review")


def review_items(stories, prs):
    only = demo_only(stories, prs)
    demo_merged = {sid for sid, own in only.items() if any(pr["state"] == "merged" for pr in own)}
    by_story = {}
    for pr in prs:
        if pr["state"] == "open" and not pr["draft"] and pr["story_id"]:
            by_story.setdefault(pr["story_id"], []).append(pr)
    items = []
    for story in stories:
        if story.get("archived"):
            continue
        open_prs = by_story.get(story["id"], [])
        if story["state"] not in REVIEWED:
            open_prs = [pr for pr in open_prs if design_pr(pr) or side_pr(story, pr)
                        or follow_up(story) and not linguists(story)]
            if not open_prs:
                continue
        merged = any(pr["story_id"] == story["id"] and pr["state"] == "merged"
                     and not design_pr(pr) for pr in prs)
        if not [pr for pr in open_prs if not design_pr(pr)] and not merged \
                and story["state"] == "In Review" and story["id"] not in demo_merged:
            items.append(_item(f"lead:review:sc-{story['id']}:none:{story['moved_at']}", "lead",
                               ["lead"], "review",
                               f"sc-{story['id']} is In Review with no open pull request",
                               REVIEW, story))
        for pr in open_prs:
            design = design_pr(pr)
            # A story is In Review from the moment its pull request opens. The lead reads
            # only a green head that merges; red checks and a conflict wake the builder,
            # and a conflict keeps the checks of the head it had before main moved.
            if pr["checks"] != "green" or pr.get("mergeable") == "conflicting":
                continue
            verdict = latest_verdict(pr)
            sha = pr["head_sha"]
            returned = verdict and verdict["verdict"] == "back" and not follow_up(story) \
                and not design and (story["moved_at"] or "") > verdict["at"]
            if covers(verdict, sha, pr.get("carried")) and not returned:
                continue
            if verdict and verdict["verdict"] == "pass":
                why = f"pushed after the pass at {verdict['sha'][:7]}"
            elif verdict:
                why = "back in review after the last findings"
            else:
                why = "not reviewed yet"
            # A design pull request's story moves for other reasons, never for its review.
            moment = "design" if design else story["moved_at"]
            items.append(_item(f"lead:review:#{pr['number']}@{sha[:7]}:{moment}",
                               "lead", ["lead"], "review",
                               f"review sc-{story['id']}, {'design ' if design else ''}"
                               f"PR #{pr['number']} at {sha[:7]}: {why}",
                               REVIEW, story, pr))
    # A review item already shows every open thread; otherwise a reply in an open thread
    # is work of its own. Not while the story's own pull request has no pass at its head and
    # is still its builder's or waiting for green checks: the builder answers every thread
    # and hands it back, and the review that follows reads the replies.
    reviewing = {item["pr"] for item in items}
    by_id = {story["id"]: story for story in stories}
    for pr in prs:
        story = by_id.get(pr["story_id"])
        if pr["state"] != "open" or pr["number"] in reviewing or not story \
                or story.get("archived"):
            continue
        verdict = latest_verdict(pr)
        passed = verdict and verdict["verdict"] == "pass" \
            and covers(verdict, pr["head_sha"], pr.get("carried"))
        if story["state"] in REVIEW_COMING and not passed \
                and not (design_pr(pr) or side_pr(story, pr) or follow_up(story)):
            continue
        answered = answered_threads(pr)
        if answered:
            last = max(t["comments"][-1]["id"] for t in answered)
            items.append(_item(f"lead:threads:#{pr['number']}@{last}", "lead", ["lead"],
                               "threads", f"replies on open threads on PR #{pr['number']} "
                               f"(sc-{story['id']}): {len(answered)} open threads",
                               REVIEW, story, pr))
    return items


def side_pr(story, pr):
    """A developer's pull request on a linguist's ticket, such as a test that has to take the
    new wording. The lead reviews it and its developer merges it, while the ticket keeps the
    state the linguist gives it."""
    return ops_pr(story, pr) or linguists(story) \
        and not (pr.get("branch") or "").startswith("l10n/") and not design_pr(pr)


def ops_pr(story, pr):
    """Ops's pull request, from an ops/ branch, on a story another role builds, such as a
    tester's check put in the repository. The lead reviews it and ops answers its threads
    and merges it, while the story keeps its state."""
    return R.is_ops_branch(pr.get("branch")) and R.builder_of(story["labels"]) != "ops"


def merged_by_sq(story, pr, prs):
    """A passed pull request sq merges itself, since nothing around its merge is a judgment:
    one whose story stays where it is (a design pull request, ops's on another role's story,
    a follow-up's), or a story's only open one in Passed Code Review with no task left to
    tick. A story built in steps or split over pull requests, a translation ticket, and a
    demo-only story's design are left to their role, who ticks the task or moves the story."""
    if linguists(story) or side_pr(story, pr) and not ops_pr(story, pr):
        return False
    if design_pr(pr):
        return not (R.DEMO_ONLY in story["labels"] and story["state"] == "Needs Design")
    if ops_pr(story, pr) or follow_up(story):
        return True
    others = [other for other in prs if other.get("story_id") == story["id"]
              and other["state"] == "open" and other["number"] != pr["number"]
              and not design_pr(other)]
    return story["state"] == "Passed Code Review" and not others \
        and not any(not task["done"] for task in story.get("tasks") or [])


def design_pr(pr):
    """The designer's pull request, from a ux/ branch: the lead reviews it and the designer
    merges it whatever state its story is in, and the story stays there."""
    return R.is_design_branch(pr.get("branch"))


# Where a story waits on its build; a demo-only story's build is its merged demo.
DEMO_WAITING = ("Ready For Dev", "In Progress", "In Review", "Failed Code Review",
                "Passed Code Review")
# Where only a demo merged after the story's move counts: one merged before it is the demo
# the story was failed on, or sent back to the designer for.
DEMO_AFTER_MOVE = ("Failed QA", "Needs Design")


def demo_only(stories, prs):
    """Each story labelled `demo only` with no pull request off a ux/ branch, with its pull
    requests: its merged demo is its whole build, so no developer is offered it."""
    by_story = {}
    for pr in prs:
        if pr.get("story_id"):
            by_story.setdefault(pr["story_id"], []).append(pr)
    return {story["id"]: by_story.get(story["id"], []) for story in stories
            if R.DEMO_ONLY in story["labels"]
            and all(design_pr(pr) for pr in by_story.get(story["id"], []))}


def demo_fixing(story, prs):
    """Whether a failed demo-only story's fix is open, or pm's demo-merged item has it: ux's
    hold ends there. Read from `demo_items`, so it ends exactly where pm's begins."""
    return any(pr.get("story_id") == story["id"] and design_pr(pr) and pr["state"] == "open"
               for pr in prs) or bool(demo_items([story], prs))


def demo_items(stories, prs):
    """A demo-only story moves on once its demo merges and none of its pull requests is open:
    the designer sends one in Needs Design to Demo Review, and from Ready For Dev the product
    manager moves it to Ready For QA, since no developer has anything to build. In Needs
    Design and Failed QA only a demo merged after the move counts."""
    items = []
    by_id = {story["id"]: story for story in stories}
    for story_id, own in demo_only(stories, prs).items():
        story = by_id[story_id]
        merged_ = sorted((pr for pr in own if pr["state"] == "merged"),
                         key=lambda pr: pr.get("merged_at") or "")
        if not merged_ or any(pr["state"] == "open" for pr in own) \
                or story.get("archived") or story["done"]:
            continue
        pr = merged_[-1]
        if story["state"] in DEMO_AFTER_MOVE:
            moved, merged_at = T.epoch(story.get("moved_at")), T.epoch(pr.get("merged_at"))
            if moved is None or merged_at is None or merged_at <= moved:
                continue
        elif story["state"] not in DEMO_WAITING:
            continue
        sha = pr["head_sha"][:7]
        verdict = latest_verdict(pr)
        reviewed = covers(verdict, pr["head_sha"], pr.get("carried")) \
            and verdict["verdict"] == "pass"
        if story["state"] == "Needs Design":
            # The designer sends a drawn story to review once its demo is whole, and may open more
            # than one pull request for it, so the move is the designer's to make.
            items.append(_item(f"ux:demo-merged:sc-{story['id']}:#{pr['number']}@{sha}", "ux",
                               ["ux"], "demo-merged",
                               f"sc-{story['id']}: its demo merged in PR #{pr['number']} at "
                               f"{sha}: send it to Demo Review once the demo is whole",
                               PULL_REQUEST, story, pr))
            continue
        items.append(_item(f"pm:demo-merged:sc-{story['id']}:#{pr['number']}@{sha}", "pm",
                           ["pm"], "demo-merged",
                           f"sc-{story['id']}: its demo merged in PR #{pr['number']} at {sha}: "
                           f"move it to Ready For QA{'' if reviewed else ' (no lead review)'}",
                           PULL_REQUEST, story, pr))
    return items


def linguists(story):
    return R.translation(story["labels"], None) and R.OPS_LABEL not in story["labels"]


# The states in which an open pull request is its developer's to act on.
BUILDING_PR = ("In Progress", "Failed Code Review", "In Review", "Passed Code Review")


def voided_passes(stories, prs):
    """Stories in Passed Code Review whose open pull request moved past the pass. A side
    pull request leaves the linguist's ticket where it is: `review_items` wakes the lead."""
    by_id = {story["id"]: story for story in stories}
    found = []
    for pr in prs:
        story = by_id.get(pr["story_id"])
        if not story or story["done"] or story["state"] != "Passed Code Review" \
                or pr["state"] != "open" or side_pr(story, pr) or design_pr(pr):
            continue
        verdict = latest_verdict(pr)
        if not (verdict and verdict["verdict"] == "pass"
                and covers(verdict, pr["head_sha"], pr.get("carried"))):
            found.append((story, pr))
    return found


def developer_items(stories, prs):
    by_id = {story["id"]: story for story in stories}
    building = {pr["story_id"] for pr in prs if pr["state"] == "open" and not design_pr(pr)}
    items = []
    for pr in prs:
        story = by_id.get(pr["story_id"])
        if not story:
            continue
        side, follow, design = side_pr(story, pr), follow_up(story), design_pr(pr)
        own = linguists(story) and not side and not design
        role = builder(story, pr)
        sha = pr["head_sha"][:7]
        verdict = latest_verdict(pr)
        covered = covers(verdict, pr["head_sha"], pr.get("carried"))
        number = pr["number"]

        def add(kind, reason, fingerprint=None):
            items.append(_item(fingerprint or f"{role}:{kind}:#{number}@{sha}", role, [role],
                               kind, reason, PULL_REQUEST, story, pr))

        if story.get("archived"):
            if pr["state"] == "open":
                add("close", f"PR #{number} is open on sc-{story['id']}, which is archived: "
                             "close it, saying why", f"{role}:close:#{number}")
            continue
        if pr["state"] == "merged":
            if story["state"] in R.MERGING and not linguists(story) and not design \
                    and not side:
                if covered and verdict["verdict"] == "pass":
                    if story["id"] in building \
                            or any(not t["done"] for t in story.get("tasks") or []):
                        # A step of a story built in steps: the last one's merge hands it over.
                        continue
                    after = "Ready For QA" if role != "ops" or "needs qa" in story["labels"] \
                        else "Done"
                    add("to-qa", f"PR #{number} merged at the passed {sha}: "
                                 f"move sc-{story['id']} to {after} with `to-qa`")
                else:
                    add("merged-unpassed", f"PR #{number} merged at {sha}, "
                                           "which no lead pass covers: ask [lead]")
            continue
        if own:
            # The linguist merges its own once green, with no lead pass to wait for.
            if pr["state"] == "open" and pr["mergeable"] == "conflicting" \
                    and not pr.get("draft"):
                add("conflict", f"PR #{number} conflicts with main at {sha}: merge origin/main "
                                "into the branch, resolve it and push")
            elif pr["state"] == "open" and pr["checks"] == "red":
                add("checks-red", f"PR #{number} checks are red at {sha}")
            elif pr["state"] == "open" and pr["checks"] == "green":
                add("merge", f"PR #{number} is green at {sha}: merge it")
            continue
        if pr["state"] != "open" or not (side or follow or design
                                         or story["state"] in BUILDING_PR):
            continue
        if pr["mergeable"] == "conflicting" and not pr.get("draft"):
            add("conflict", f"PR #{number} conflicts with main at {sha}: merge origin/main into "
                            "the branch, resolve it and push")
        elif pr["checks"] == "red":
            add("checks-red", f"PR #{number} checks are red at {sha}")
        elif pr["checks"] == "green" and story["state"] in ("In Progress", "Failed Code Review") \
                and not covered and not linguists(story) and not design and not side:
            add("to-review", f"PR #{number} is green at {sha}: move sc-{story['id']} "
                             "to In Review")
        elif (side or follow or design) and covered and verdict["verdict"] == "back":
            # Its story is not in Failed Code Review, so no queue offers the findings.
            add("findings", f"PR #{number} failed review at {sha}: fix the findings and push")
        elif pr["checks"] == "green" and (side or follow or design
                                          or story["state"] in R.MERGING
                                          and not linguists(story)) \
                and covered and verdict["verdict"] == "pass":
            if open_threads(pr):
                unanswered = unanswered_by(role, pr)
                if unanswered:
                    last = max(t["comments"][-1]["id"] for t in unanswered)
                    items.append(_item(f"{role}:answer-threads:#{number}@{sha}:{last}", role,
                                       [role], "answer-threads",
                                       f"PR #{number} passed at {sha} with {len(unanswered)} "
                                       "open threads to answer or fix before it can merge",
                                       PULL_REQUEST, story, pr))
                continue
            add("merge", f"PR #{number} passed at {sha}: merge it")
    return items


TRANSLATING = ("To Do", "Ready For Dev", "In Progress")


def covered(ticket):
    """The stories a translation ticket covers: those it links to as the subject."""
    return [link["object"] for link in ticket.get("links") or []
            if link["subject"] == ticket["id"] and link["object"] != ticket["id"]]


def frees_translation(pr):
    """Whether a pull request's merge ends a translation ticket's wait on its story. A
    designer's demo or the linguist's own pull request leaves the feature's strings pending."""
    return bool(pr["state"] == "merged" and pr["story_id"] and T.epoch(pr.get("merged_at"))
                and not (pr.get("branch") or "").startswith("l10n/") and not design_pr(pr))


def last_worked(ticket, runs):
    """When the linguist last ran on the ticket: a finished item on it, or a comment signed
    by it, whichever is later."""
    signed = [T.epoch(c["at"]) for c in ticket["comments"] if R.author(c["text"]) == "l10n"]
    return max([t for t in signed if t] + [runs.get(ticket["id"]) or 0])


def unblocked_items(stories, prs, runs=None, raised=()):
    """A translation ticket waits on the pull requests of the stories it covers. Each one
    that merges after the linguist last worked on the ticket wakes it once. A wake already
    raised stays until the linguist works the ticket, though its PR has left the merged
    PRs a sync sees."""
    runs = runs or {}
    merged = {}
    for pr in prs:
        if frees_translation(pr):
            merged.setdefault(pr["story_id"], []).append(pr)
    items = []
    for ticket in stories:
        if ticket["done"] or "translation" not in ticket["labels"]:
            continue
        # A developer's pull request on the ticket itself wakes it in any state, since the
        # old flow left such tickets in review; one it covers, only while it is translated.
        own = ticket["state"] not in TRANSLATING
        since = last_worked(ticket, runs)
        wakes = []
        for story_id in sorted({ticket["id"]} if own else set(covered(ticket)) | {ticket["id"]}):
            for pr in merged.get(story_id, []):
                if T.epoch(pr["merged_at"]) <= since:
                    continue
                can = "go on" if story_id == ticket["id"] else "start"
                wakes.append(_item(f"l10n:unblocked:sc-{ticket['id']}:#{pr['number']}", "l10n",
                                   ["l10n"], "unblocked",
                                   f"PR #{pr['number']} (sc-{story_id}) merged: "
                                   f"sc-{ticket['id']} can {can}", INBOX, ticket, pr))
        seen = {item["fingerprint"] for item in wakes}
        wakes += [_item(row["fingerprint"], "l10n", ["l10n"], "unblocked", row["reason"], INBOX,
                        ticket, {"number": row["pr"]})
                  for row in raised if row["story_id"] == ticket["id"]
                  and row["fingerprint"] not in seen and row["first_seen"] > since
                  and not (own and not row["reason"].endswith("can go on"))]
        items += wakes
    return items


def main_items(main_run):
    if not main_run or main_run.get("conclusion") in (None, "", "success", "skipped"):
        return []
    sha = main_run["headSha"][:7]
    return [_item(f"ops:main:{sha}", "ops", ["ops"], "main",
                  f"main is {main_run['conclusion']} at {sha}: {main_run.get('url', '')}",
                  PULL_REQUEST)]


def heartbeat_items(stories, last_runs, busy_roles, now, epics=None, last_sweeps=None,
                    testers=None, prs=None, last_picks=None):
    """After a quiet spell, a sweeping role sweeps and any other role with a queue picks. A
    role with `sweepEvery` picks too, and sweeps once that long has passed since its last.
    A role with `sweepOverdue` never goes longer than that without a sweep: once it is
    overdue the sweep is offered though the role is busy, ahead of its comments, and stays
    the same work until a sweep is finished. A role whose `heartbeatFrom` is "queue" counts
    its quiet spell from its last pick or sweep, so other work cannot keep its queue away."""
    items = []
    for role, config in R.ROLES.items():
        overdue = config.get("sweepOverdue")
        last_sweep = (last_sweeps or {}).get(role)
        if overdue and not (last_sweep and now - last_sweep < overdue * 60):
            items.append(_item(f"{role}:sweep:overdue:{int(last_sweep or 0)}", role, [role],
                               "sweep", f"your sweep, overdue: none for {overdue} minutes",
                               INBOX - 1))
            continue
        if role in busy_roles:
            continue
        period = config["heartbeat"] * 60
        last = ((last_picks or {}) if config.get("heartbeatFrom") == "queue"
                else last_runs).get(role)
        if last and now - last < period:
            continue
        every = config.get("sweepEvery")
        swept = (last_sweeps or {}).get(role)
        if config.get("sweeps") and not (every and swept and now - swept < every * 60):
            kind, reason = "sweep", f"your sweep, {every or config['heartbeat']} minutes on"
        elif (waiting := queued(role, stories, epics, testers=testers, prs=prs)):
            kind, reason = "pick", f"{len(waiting)} stories in your queue"
        else:
            continue
        items.append(_item(f"{role}:{kind}:{int(now // period)}", role, [role], kind, reason,
                           SWEEP))
    return items


def machine_items(checks):
    """ops@<machine>'s work, from this machine's own checks. A finding wakes ops once a day
    at most, and the sweep once a day."""
    if not checks:
        return []
    name, items = checks["machine"], []
    for found in checks["found"]:
        items.append(_item(f"ops@{name}:{found['key']}:{found['period']}", f"ops@{name}", ["ops"],
                           "machine", found["reason"],
                           PULL_REQUEST if found.get("urgent") else SWEEP))
    return items


def builder(story, pr):
    if design_pr(pr):
        return "ux"
    if ops_pr(story, pr):
        return "ops"
    return "l10n" if linguists(story) and not side_pr(story, pr) else R.builder_of(story["labels"])


def waits_on(story, pr):
    """The role whose step an open pull request waits for, and the step."""
    if not story:
        named = f"sc-{pr['story_id']} is not in Shortcut" if pr["story_id"] \
            else "no sc-N in its branch or title"
        return None, f"a story ({named})"
    role = "owner" if design_pr(pr) and R.owner_draws(story) else builder(story, pr)
    verdict = latest_verdict(pr)
    covered = covers(verdict, pr["head_sha"], pr.get("carried"))
    passed = covered and verdict["verdict"] == "pass"
    if story.get("archived"):
        return role, f"{role} to close it: sc-{story['id']} is archived"
    if pr["draft"]:
        return role, f"{role} to mark it ready for review"
    if pr.get("mergeable") == "conflicting":
        return role, f"{role} to merge main in"
    if pr["checks"] == "pending":
        return role, "its checks, or a push to start them"
    if pr["checks"] == "red":
        return role, f"{role} to fix its red checks"
    if role == "l10n" or passed:
        if role != "l10n" and open_threads(pr):
            return role, f"{role} to answer its open threads, and lead to resolve them"
        return role, f"{role} to merge it"
    returned = not story["done"] and story["state"] in REVIEWED and not design_pr(pr) \
        and (story["moved_at"] or "") > verdict["at"] if verdict else False
    if covered and verdict["verdict"] == "back" and not returned:
        return role, f"{role} to fix the findings and push"
    if story["state"] in ("In Progress", "Failed Code Review") and not side_pr(story, pr) \
            and not design_pr(pr):
        return role, f"{role} to move sc-{story['id']} to In Review"
    if story["state"] == R.WAITING and not side_pr(story, pr) and not design_pr(pr):
        return "owner", f"the owner: sc-{story['id']} is in {R.WAITING}"
    return "lead", "lead to review it"


def stranded(stories, prs, now):
    """Open pull requests with no story, or untouched for a day: each with its age in hours,
    its story and the role whose step it waits on."""
    by_id = {story["id"]: story for story in stories}
    found = []
    for pr in prs:
        if pr["state"] != "open":
            continue
        story = by_id.get(pr["story_id"])
        idle = now - (T.epoch(pr.get("updated_at")) or now)
        if story and idle < DAY:
            continue
        role, step = waits_on(story, pr)
        found.append({"pr": pr, "story": story, "hours": int(idle // 3600), "role": role,
                      "step": step})
    return found


def stranded_items(stories, prs, now):
    """Ops sees the stranded pull requests once a day at most, and tags or closes each."""
    found = stranded(stories, prs, now) if now else []
    if not found:
        return []
    numbers = ", ".join(f"#{f['pr']['number']}" for f in found)
    return [_item(f"ops:stranded:{int(now // DAY)}", "ops", ["ops"], "stranded",
                  f"{len(found)} pull requests stranded: {numbers}", SWEEP)]


def finishing_first(items, stories):
    finishing = {s["id"] for s in stories if not s["done"] and s["state"] in FINISHING_STATES}
    for item in items:
        if item["story_id"] in finishing or item["kind"] in FINISHING_KINDS:
            item["priority"] = FINISHING
    return items


def left_to_the_owner(items, stories):
    """Drops ux's work on the epics the owner's design session draws, its comments and pull
    requests included. A merge stays: sq makes it, and nobody else would."""
    owners = {s["id"] for s in stories if R.owner_draws(s)}
    return [item for item in items if item["pool"] != "ux" or item["kind"] == "merge"
            or item["story_id"] not in owners]


def derive(stories, prs, main_run=None, last_runs=None, busy_roles=(), now=0,
           handled=frozenset(), moves=None, checks=None, epics=None, translated=None,
           raised=(), last_sweeps=None, released=None, unlinked=None, testers=None, here=None,
           last_picks=None):
    items = (
        inbox_items(stories, handled, testers) + developer_items(stories, prs)
        + demo_items(stories, prs)
        + loop_items(stories)
        + unblocked_items(stories, prs, translated, raised)
        + review_items(stories, prs) + held_items(stories, prs, moves, now) + plan_items(stories, testers, here)
        + queue_items(stories, moves, now, epics, released=released, unlinked=unlinked,
                      testers=testers, prs=prs)
        + main_items(main_run)
        + heartbeat_items(stories, last_runs or {}, set(busy_roles), now, epics, last_sweeps,
                          testers, prs, last_picks)
        + machine_items(checks) + stranded_items(stories, prs, now))
    return finishing_first(left_to_the_owner(items, stories), stories)
