"""Every write a role makes, each checked against what that role may do before anything is
sent. A refusal says why and what to do instead."""

import datetime
import re
import socket
import time

from . import checkpoints, github, local, machine, store, sync
from . import roles as R
from . import text as T
from . import work as W
from .shortcut import Shortcut, ShortcutError


class Refused(RuntimeError):
    pass


class Context:
    def __init__(self, db, role, cache):
        self.db, self.role, self.cache = db, role, cache
        self._shortcut = None

    @property
    def shortcut(self):
        if not self._shortcut:
            self._shortcut = Shortcut()
        return self._shortcut

    def story(self, ref, fresh=True):
        story_id = story_number(ref)
        if fresh:
            return sync.refresh_story(self.db, self.shortcut, story_id)
        return store.story(self.db, story_id) or sync.refresh_story(self.db, self.shortcut,
                                                                     story_id)

    def refresh(self, story_id):
        from .cli import refresh_work
        story = sync.refresh_story(self.db, self.shortcut, story_id)
        refresh_work(self.db, time.time())
        return story

    def repository(self):
        found = store.get_meta(self.db, "repository")
        if not found:
            found = list(github.repository())
            store.set_meta(self.db, "repository", found)
        return found

    def pr(self, number):
        """A pull request as GitHub has it now: a decision is never made on a stale sync."""
        sync.sync_github(self.db)
        pr = store.pr(self.db, number)
        if not pr:
            raise Refused(f"PR #{number} is neither open nor recently merged")
        return pr

    def state_id(self, name):
        states = store.get_meta(self.db, "states") or sync.refresh_lookups(
            self.db, self.shortcut)[0]
        wanted = name.lower()
        for state_id, state in states.items():
            if state.lower() == wanted:
                return int(state_id), state
        raise Refused(f"no state {name!r}: one of {', '.join(sorted(set(states.values())))}")


def void_passes(c):
    """A push after the pass, such as main merged in to fix a conflict, sends the story back
    to In Review, so the board never shows a pass the head no longer has. No role makes the
    move, so it wakes the lead like any other."""
    moved = []
    for story, pr in W.voided_passes(store.stories(c.db), store.prs(c.db)):
        story = c.story(story["id"])
        if story["state"] != "Passed Code Review":
            continue
        state_id, state = c.state_id("In Review")
        c.shortcut.update(story["id"], workflow_state_id=state_id)
        c.shortcut.comment(story["id"], f"PR #{pr['number']} moved on to "
                                        f"{pr['head_sha'][:7]} after its pass: back to {state} "
                                        "for the lead.")
        c.story(story["id"])
        moved.append(story["id"])
    return moved


def hand_over_demos(c):
    """A demo its reviewer passed goes to the developers once it has merged: nothing about
    that is a judgment, so sq makes the move, which wakes a developer like any other."""
    moved = []
    prs = store.prs(c.db)
    for story in store.stories(c.db):
        if story["state"] != R.DEMO_PASSED or story.get("archived") \
                or W.demo_open(dict(story, state="Ready For Dev"), prs) or demo_missing(story):
            continue
        story = c.story(story["id"])
        if story["state"] != R.DEMO_PASSED or demo_missing(story):
            continue
        c.shortcut.update(story["id"], workflow_state_id=c.state_id("Ready For Dev")[0])
        c.story(story["id"])
        moved.append(story["id"])
    return moved


def story_number(ref):
    match = re.fullmatch(r"(?:sc-)?(\d+)", str(ref).strip())
    if not match:
        raise Refused(f"{ref} is not a story: write sc-<n>")
    return int(match.group(1))


def signature(role):
    return role


def resync(c):
    """The write is done by now, so a failed refresh must not read as a failed write: it
    is reported after what was done, and the next tick's sync catches up."""
    try:
        sync.sync_github(c.db)
    except github.GitHubError as error:
        return f" (done; the refresh after it failed: {error})"
    return ""


def guard(c, command):
    if not R.may(c.role, command):
        raise Refused(f"{c.role} may not {command}: see `sq {c.role} help`")


def design_only(c, command, branch, what):
    """The designer's pull request work is on its own ux/ branches only. Returns whether the
    branch is one."""
    design = R.is_design_branch(branch)
    if c.role == "ux" and not design:
        raise Refused(f"ux may {command} only on a ux/sc-N-<slug> branch, which builds a "
                      f"story's boards in the design demos ({', '.join(R.DEMO)}); {what} "
                      f"is on {branch or 'no branch'}")
    return design


def post(c, story, to, body, parent=None):
    head = " ".join([*(f"[{t}]" for t in to), f"(from {signature(c.role)})"])
    return c.shortcut.comment(story["id"], f"{head}\n{body.strip()}", parent)


def set_state(c, story, name, check=True, held=False):
    """`held`: the move is a merge with tasks left, the one In Progress `to-qa` may leave."""
    state_id, state = c.state_id(name)
    allowed = R.MOVES.get(c.role, {}).get(state, ())
    if check and not allowed:
        raise Refused(f"{c.role} never moves a story to {state}")
    if story["state"] == state:
        return state
    if check and story["state"] not in allowed:
        froms = " or ".join(allowed) if allowed else "nowhere"
        raise Refused(f"{c.role} moves a story to {state} only from {froms}; "
                      f"sc-{story['id']} is {story['state']}")
    moved = c.shortcut.update(story["id"], workflow_state_id=state_id)
    if moved and moved.get("moved_at"):
        store.mark_move(c.db, story["id"], state, moved["moved_at"], c.role)
        if held:
            store.mark_move(c.db, story["id"], W.HELD_AT_MERGE, moved["moved_at"], c.role)
    return state


def held_at_merge(c, story):
    return story["state"] == "In Progress" and \
        (story["id"], W.HELD_AT_MERGE, story["moved_at"]) in store.moves(c.db)


def set_labels(c, story_id, add=(), remove=(), granted=()):
    """Shortcut replaces the whole label set, so the update always sends the union. `granted`
    names labels a command may set beyond the role's own."""
    if c.role != "pm":
        own = R.OWN_LABELS.get(c.role, set()) | set(granted)
        stray = (set(add) | set(remove)) - own
        if stray:
            raise Refused(f"{c.role} may only touch the labels {', '.join(sorted(own))}")
    current = {label["name"] for label in c.shortcut.story(story_id).get("labels", [])}
    wanted = (current | set(add)) - set(remove)
    if wanted != current:
        c.shortcut.update(story_id, labels=[{"name": name} for name in sorted(wanted)])
    return sorted(wanted)


# Comments and notes


def comment(c, a):
    guard(c, "comment")
    story = c.story(a.story, fresh=False)
    to = [t for t in (a.to or "").replace(",", " ").split() if t]
    people = machine.manual_testers()
    if to and a.untagged:
        raise Refused("--untagged posts no tag: drop --to, or drop --untagged to address it")
    untagged, text = a.untagged, a.text
    parent = None
    if a.reply_to:
        replied = next((x for x in story["comments"] if x["id"] == a.reply_to), None)
        if not replied:
            story = c.story(a.story)
            replied = next((x for x in story["comments"] if x["id"] == a.reply_to), None)
        if not replied:
            raise Refused(f"no comment #{a.reply_to} on sc-{story['id']}")
        # Shortcut threads one level deep, so a reply to a reply goes on the thread's root.
        parent = replied["parent"] or replied["id"]
        asker = R.author(replied["text"]) or R.person_of(replied.get("author"), people)
        if not to and not untagged:
            text, untagged = self_signed(text, c.role)
        if not to and not untagged and asker:
            raise Refused(f"#{a.reply_to} is from {asker}: add --to {asker} if the reply gives "
                          f"them something to do (an answer, a question, a change to check), "
                          "or --untagged if it only confirms, which wakes nobody")
    if not to and not untagged:
        raise Refused("say who it is for: --to pm,ux, or --untagged for a record or a "
                      "confirmation that wakes nobody")
    unknown = [t for t in to if t not in R.ROLES and t != "dev" and t not in R.LOCALES
               and t not in people]
    if unknown:
        raise Refused(f"no role {', '.join(unknown)}, nor a tester in manualTesters")
    if to and story.get("archived"):
        raise Refused(f"sc-{story['id']} is archived, so a comment there wakes nobody: ask on "
                      "the story that replaced it, or an open one")
    files = a.files or []
    if files:
        c.shortcut.upload(story["id"], files)
    posted = post(c, story, to, text, parent)
    if a.reply_to:
        store.mark_handled(c.db, c.role, [a.reply_to])
    c.refresh(story["id"])
    if to and story["done"]:
        woken = ", ".join(sorted({R.builder_of(story["labels"]) if t == "dev"
                                  else R.FORMER.get(t, t) for t in to}))
        return (f"posted #{posted['id']} on sc-{story['id']}{with_files(files)}, which is Done: "
                f"it wakes {woken}. New work goes on an open story or a new one")
    return (f"posted #{posted['id']} on sc-{story['id']}"
            f"{with_files(files)}")


def self_signed(text, role):
    """`(text, True)` without its opening `(from <role>)` when the role signed its reply that
    way, which is how an untagged reply reads; `(text, False)` as it is otherwise."""
    sign = f"(from {signature(role)})"
    body = (text or "").lstrip()
    if body.startswith(sign):
        return body[len(sign):].lstrip(), True
    return text, False


def with_files(files):
    if not files:
        return ""
    return f" with {len(files)} file{'' if len(files) == 1 else 's'}"


def note(c, a):
    story_id = story_number(a.story)
    store.add_note(c.db, c.role, story_id, a.text)
    return f"noted on sc-{story_id}, for your next run"


def checkpoint(c, a):
    guard(c, "checkpoint")
    story_id, text = story_number(a.story), a.text.strip()
    if not text:
        raise Refused("an empty checkpoint would lose the last one: nothing saved")
    if len(text) > checkpoints.LIMIT:
        raise Refused(f"{len(text)} characters, and a checkpoint takes {checkpoints.LIMIT}: "
                      "keep what the next run needs and name where the rest is")
    saved = checkpoints.save(c.cache.parent, c.role, story_id, text)
    return f"checkpoint saved for your next run on sc-{story_id}: {saved}"


def to_draw(c, a):
    """An unattended run has no Artifact tool, so it lists the screens it cannot draw for
    the owner, who pastes the prompt into a `/soirely-designer` session."""
    guard(c, "to-draw")
    story = c.story(a.story, fresh=False)
    if R.owner_draws(story):
        raise Refused(f"sc-{story['id']} is in an epic the owner's design session draws "
                      f"({story['epic'] or story['epic_id']}): sq starts nothing there. "
                      "Leave it to that session")
    prompt = a.text.strip()
    if not prompt.startswith("/soirely-designer"):
        prompt = f"/soirely-designer Draw sc-{story['id']} ({story['name']}). {prompt}"
    store.add_drawing(c.db, story["id"], story["name"], prompt)
    return f"sc-{story['id']} is on the owner's list to draw (sq web)"


def drawn(c, a):
    guard(c, "drawn")
    story_id = story_number(a.story)
    if not store.drop_drawing(c.db, story_id):
        return f"sc-{story_id} was not on the list to draw"
    return f"sc-{story_id} is off the list to draw"


def not_drawn(c, a):
    """A drawing that cannot be made ends here, rather than on a question nobody answers."""
    guard(c, "not-drawn")
    story_id = story_number(a.story)
    why = " ".join((a.text or "").split())
    if not why:
        raise Refused("say what stopped it, and what would let it be drawn, with --text")
    if story_id not in {d["story_id"] for d in store.drawings(c.db)}:
        return f"sc-{story_id} was not on the list to draw"
    store.hold_drawing(c.db, story_id, why)
    store.add_note(c.db, c.role, story_id, f"Not drawn: {why}")
    return (f"sc-{story_id} stays on the list, not drawn again until `sq ux to-draw` gives it "
            "a new prompt")


# Moving and labelling


def holder(c, story):
    """Who is working on an In Progress story, or None. A pull request that only mentions a
    story moves it through Shortcut's GitHub link, and nobody holds it then."""
    moved_by = store.moves(c.db).get((story["id"], story["state"], story["moved_at"]))
    if moved_by:
        return f"{moved_by} moved it there"
    labelled = sorted(set(story["labels"]) & set(R.DEVELOPERS.values()))
    if labelled:
        return f"it carries {', '.join(labelled)}"
    try:
        sync.sync_github(c.db)
    except github.GitHubError as error:
        return f"its open pull requests could not be read ({error})"
    branch = re.compile(rf"(?<!\d)sc-{story['id']}(?!\d)")
    open_prs = [pr for pr in store.prs(c.db)
                if pr["state"] == "open" and branch.search(pr.get("branch") or "")]
    if open_prs:
        return f"PR #{open_prs[0]['number']} is open on its branch"
    return None


def ops_only(c, story):
    if c.role == "ops" and R.OPS_LABEL not in story["labels"]:
        raise Refused(f"ops moves only its own stories, labelled {R.OPS_LABEL}; "
                      f"sc-{story['id']} is not")


def linguists_own(c, story, state):
    if c.role in R.DEVS and W.linguists(story) \
            and c.state_id(state)[1] in ("In Review", "Ready For QA"):
        raise Refused(f"sc-{story['id']} is a translation ticket, the linguist's to move. A "
                      "pull request on it goes to the lead and is merged with the ticket left "
                      "where it stands")


def holding_now(c, story):
    """The blockers holding the story, each as Shortcut has it now."""
    if story["state"] not in W.HOLDABLE:
        return []
    return W.holding(story, {b: c.story(b) for b in W.blockers(story)})


def drawn_before_its_demo(c, story, state):
    """The designer hands a story on by the same Demo: line a developer's claim reads."""
    if c.role != "ux" or c.state_id(state)[1] != "Ready For Dev" \
            or story["state"] not in R.MOVES["ux"]["Ready For Dev"]:
        return
    missing = demo_missing(story)
    if missing:
        raise Refused(f"sc-{story['id']} is not ready to build without its demo: {missing[1]}. "
                      f"It stays {story['state']}: move it once every pull request on the "
                      "Demo: line has merged")


def demo_not_begun(c, story, state):
    """A drawing is reviewed before its demo is built. A story whose demo has a pull request
    already, drawn before there was a review or sent back for a state, goes straight to it."""
    if c.role != "ux" or c.state_id(state)[1] != "In Demo" or story["state"] != "Needs Design":
        return
    begun = any(W.design_pr(pr) for pr in store.prs_for_story(c.db, story["id"])) \
        or W.demo_line(story) and not demo_missing(story)
    if not begun:
        raise Refused(f"sc-{story['id']} has no demo pull request yet: move it to In Design, "
                      f"draw it, and send it to {R.DESIGN_REVIEW} first")


def move(c, a):
    guard(c, "move")
    story = c.story(a.story)
    demo_not_begun(c, story, a.state)
    ops_only(c, story)
    linguists_own(c, story, a.state)
    drawn_before_its_demo(c, story, a.state)
    state = set_state(c, story, a.state, check=c.role != "pm")
    moved = c.refresh(story["id"])
    holders = holding_now(c, moved) if state == "Ready For Dev" else []
    if holders:
        return (f"sc-{story['id']} is now {state}, {W.held_by(holders)}: no developer is "
                "offered it until they merge")
    return f"sc-{story['id']} is now {state}"


OPS_TAKES = ("Backlog", "Ready For Dev", "In Progress")


def take_over(c, story):
    """Only a story nobody is building, so no product story reaches Done unseen."""
    if R.OPS_LABEL in story["labels"]:
        return
    if story["state"] not in OPS_TAKES:
        raise Refused(f"sc-{story['id']} is {story['state']}; ops takes over only a story in "
                      f"{', '.join(OPS_TAKES)}")
    taken = {*R.DEVELOPERS.values(), "translation"} & set(story["labels"])
    if taken:
        raise Refused(f"sc-{story['id']} is labelled {', '.join(sorted(taken))}, so it is "
                      "another role's to build")
    held = story["state"] == "In Progress" and holder(c, story)
    if held:
        raise Refused(f"sc-{story['id']} is In Progress and held: {held}")


def label(c, a):
    guard(c, "label")
    story_id = story_number(a.story)
    if R.MANUAL_QA in (a.add or ()) and not R.MANUAL_TESTING:
        raise Refused(f"no story is labelled {R.MANUAL_QA} while Soirely has no manual "
                      f"tester: run what the stack can, and list the rest as owed (a tester "
                      f"labels a pass with a bullet owed to a real device {R.DEVICE_OWED})")
    taking = c.role == "ops" and R.OPS_LABEL in (a.add or ())
    if c.role == "ops":
        story = c.story(story_id)
        if taking:
            take_over(c, story)
        if set(a.add or ()) - {R.OPS_LABEL} or a.remove:
            ops_only(c, story)
    labels = set_labels(c, story_id, a.add or (), a.remove or ())
    if taking and R.OPS_LABEL not in story["labels"]:
        post(c, story, ["pm"], f"sc-{story_id} is now ops' to build, labelled "
             f"{R.OPS_LABEL}, and has left your queue. A merged ops story goes to Done "
             "without QA unless it carries needs qa.", None)
    c.refresh(story_id)
    return f"sc-{story_id} labels: {', '.join(labels) or 'none'}"


STALE_CLAIM_HOURS = 3
NEEDS_IOS = ("sc-{} needs iOS, and this machine has no Xcode: it is for a tester on the Mac, "
             "pick another")
NEEDS_XCODE = ("sc-{} needs xcode, and this machine has no Xcode: it is for a developer on the "
               "Mac. Nothing claimed: pick another")


def stack_up(c, story, held=False):
    """A tester claims only what its own stack can test, so a dead stack strands nothing."""
    problem = local.stack_problem(c.role)
    if not problem:
        return
    if held:
        raise Refused(f"your QA stack cannot be tested against: {problem}. sc-{story['id']} "
                      "is still In QA under your claim: bring the stack up, or give it back "
                      f"with `sq {c.role} unclaim sc-{story['id']} --text \"<why>\"`")
    raise Refused(f"your QA stack cannot be tested against: {problem}. Nothing claimed: "
                  "bring the stack up, or leave the story for another tester")


NOT_BUILT = re.compile(r"\b(being built|not built)\b", re.I)
DEMO_OPEN = "open"
DEMO_ABSENT = "absent"


def demo_missing(story):
    """(kind, why) for a story the designer drew that is not ready to build, or None.
    DEMO_OPEN waits: a pull request on its Demo line is still open, or GitHub could not say.
    DEMO_ABSENT sends it back: no demo, or none of its pull requests merged. A closed one was
    superseded. A story with no Design section, or whose Demo line reads `none`, shows
    nothing, so nothing is missing, whatever numbers the rest of the line cites."""
    if not T.find(story.get("description"), "Design"):
        return None
    line = W.demo_line(story)
    if line is None:
        return DEMO_ABSENT, "its Design section has no Demo: line"
    if NOT_BUILT.search(line):
        return DEMO_ABSENT, "its Demo: line says the demo is not built"
    if W.SHOWS_NOTHING.match(line):
        return None
    numbers = [int(n) for n in re.findall(r"#(\d+)", line)]
    if not numbers:
        return DEMO_ABSENT, "its Demo: line names no pull request"
    states = {n: pr_state(n) for n in dict.fromkeys(numbers)}
    states = {n: state for n, state in states.items() if state != NOT_A_PR}
    if not states:
        return DEMO_ABSENT, "its Demo: line names no pull request"
    unread = [f"#{n}" for n, state in states.items() if state is None]
    if unread:
        return DEMO_OPEN, (f"GitHub did not answer for {', '.join(unread)}, so its demo is not "
                           "known merged")
    open_ = [f"#{n}" for n, state in states.items() if state not in ("MERGED", "CLOSED")]
    if open_:
        return DEMO_OPEN, f"its demo {', '.join(open_)} is not merged yet"
    if "MERGED" not in states.values():
        closed = ", ".join(f"#{n}" for n in states)
        return DEMO_ABSENT, f"its demo {closed} was closed without merging"
    return None


NOT_A_PR = "NOT_A_PR"


def pr_state(number):
    """A number GitHub has no pull request for, such as a comment cited beside the demo, is
    NOT_A_PR rather than unread, so it is skipped instead of blocking the claim."""
    try:
        return github.live(number)["state"]
    except github.GitHubError as error:
        return NOT_A_PR if github.http_status(error) == 404 else None


def claim(c, a):
    guard(c, "claim")
    story = c.story(a.story)
    if c.role in R.DEVS:
        if story["state"] not in R.BUILD_QUEUE \
                or not R.ROLES[c.role]["filter"](set(story["labels"]), story["state"]):
            raise Refused(f"sc-{story['id']} is {story['state']} "
                          f"({', '.join(story['labels']) or 'no labels'}), not in your queue")
        if not R.can_take(c.role, story, machine.has_xcode):
            raise Refused(NEEDS_XCODE.format(story["id"]))
        held = W.held_epic(story, store.get_meta(c.db, "epics"))
        if held:
            raise Refused(f"sc-{story['id']} is in epic {held['name']}, which is "
                          f"{held.get('state_name') or held.get('state')}: its stories wait "
                          "until the owner moves it to In Progress")
        holders = holding_now(c, story)
        if holders:
            raise Refused(f"sc-{story['id']} is {W.held_by(holders)}: it is offered once "
                          "they merge, at Ready For QA or later. Nothing claimed: pick another")
        kind, missing = (story["state"] == "Ready For Dev" and demo_missing(story)) or (None, None)
        if kind == DEMO_OPEN:
            raise Refused(f"sc-{story['id']} is not built without its demo: {missing}. Nothing "
                          "claimed: wait for the merge, and pick another. It stays Ready For "
                          "Dev; the demo is drawn, so do not send it back to Needs Design")
        if missing:
            raise Refused(f"sc-{story['id']} is not built without its demo: {missing}. Nothing "
                          f"claimed. Send it back for one:\n  sq {c.role} move sc-{story['id']} "
                          f"\"Needs Design\"\n  sq {c.role} comment sc-{story['id']} --to ux "
                          "--text \"<each screen and state the demo lacks>\"")
        holder = store.take_story(c.db, story, c.role)
        if holder != c.role:
            raise Refused(f"{holder} claimed sc-{story['id']} first: pick another")
        set_labels(c, story["id"], add=R.OWN_LABELS[c.role])
        set_state(c, story, "In Progress")
    else:
        takeover = ""
        if R.kept_for_person(story, machine.manual_testers()):
            raise Refused(f"sc-{story['id']} is kept for a person who tests: plan it for them "
                          "when it comes to you as a plan, and leave the pass to them")
        if story["state"] == "In QA":
            last = R.last_claim(story)
            if last and R.last_tester(story) == c.role:
                stack_up(c, story, held=True)
                c.refresh(story["id"])
                return None
            if not R.can_take(c.role, story, machine.has_xcode):
                raise Refused(NEEDS_IOS.format(story["id"]))
            age = time.time() - datetime.datetime.fromisoformat(
                last["at"].replace("Z", "+00:00")).timestamp() if last else float("inf")
            if age < STALE_CLAIM_HOURS * 3600:
                raise Refused(f"sc-{story['id']} is In QA under \"{last['text']}\"; "
                              f"a claim goes stale after {STALE_CLAIM_HOURS} hours")
            if last:
                takeover = f", taking over from {R.claimant(last)}'s of {last['at'][11:16]}"
        elif story["state"] != "Ready For QA":
            raise Refused(f"sc-{story['id']} is {story['state']}, not Ready For QA")
        elif not R.can_take(c.role, story, machine.has_xcode):
            raise Refused(NEEDS_IOS.format(story["id"]))
        else:
            first = W.retester(story)
            if first and first != c.role:
                raise Refused(f"sc-{story['id']} came back after {first} failed it, and is "
                              f"{first}'s to retest for {R.RETEST_MINUTES} minutes: pick another")
        stack_up(c, story)
        holder = store.take_story(c.db, story, c.role)
        if holder != c.role:
            raise Refused(f"{holder} claimed sc-{story['id']} first: pick another")
        set_state(c, story, "In QA")
        set_labels(c, story["id"], add={R.TESTERS_LABELS[c.role]})
        c.shortcut.comment(story["id"], f"QA claim: {c.role}{takeover}")
    c.refresh(story["id"])
    return None


def unhold(c, a):
    """The product manager hands a story a person holds to the agent testers: the listed
    testers leave Owners, `manual qa` comes off, and the person's claim is released."""
    guard(c, "unhold")
    story = c.story(a.story)
    sid = story["id"]
    if story["state"] not in ("Ready For QA", "In QA"):
        raise Refused(f"sc-{sid} is {story['state']}: unhold takes a story in Ready For QA "
                      "or In QA")
    people = machine.manual_testers()
    if not R.held_for_person(story, people):
        raise Refused(f"sc-{sid} is not kept for a person: nothing changed")
    why = (a.text or "").strip()
    if not why:
        raise Refused("say why, with --text")
    owners = list(story.get("owners") or [])
    named = [name for name, entry in people.items() if entry.get("member") in owners]
    claim = R.last_claim(story)
    claimed = R.claimant(claim) if claim else None
    if R.is_person(claimed) and claimed not in named:
        named.append(claimed)
    members = {entry.get("member") for entry in people.values()}
    if any(owner in members for owner in owners):
        c.shortcut.update(sid, owner_ids=[o for o in owners if o not in members])
    set_labels(c, sid, remove={R.MANUAL_QA})
    set_state(c, story, "Ready For QA", check=False)
    text = f"{R.RELEASED} pm, {why}"
    if named:
        text += "\n" + " ".join(named)
    c.shortcut.comment(sid, text)
    c.refresh(sid)
    return f"sc-{sid} is back in Ready For QA for the agent testers"


def unclaim(c, a):
    """A tester that cannot test a story it holds gives it back to Ready For QA, and a
    developer that cannot build one gives it back to Ready For Dev, so it never sits under a
    claim nobody is working on."""
    guard(c, "unclaim")
    story = c.story(a.story)
    if c.role in R.DEVS:
        return give_back(c, a, story)
    if story["state"] != "In QA" or R.last_tester(story) != c.role:
        raise Refused(f"sc-{story['id']} is {story['state']} and not under your QA claim")
    if not a.text.strip():
        raise Refused("say why it was not tested, with --text")
    set_state(c, story, "Ready For QA", check=False)
    set_labels(c, story["id"], remove={R.TESTERS_LABELS[c.role]})
    c.shortcut.comment(story["id"], f"{R.RELEASED} {c.role}, {a.text.strip()}")
    c.refresh(story["id"])
    return f"sc-{story['id']} is back in Ready For QA for any tester"


def give_back(c, a, story):
    """A developer that cannot build a story it holds gives it back to Ready For Dev without
    its label, so another developer can claim it. One that needs a simulator this machine
    lacks is labelled needs xcode with `--mac`, so only a developer on the Mac claims it
    next. A story is held as its wake routes it: developer 1 holds an unlabelled one, and
    ops one labelled ops."""
    mine = R.DEVELOPERS[c.role]
    if story["state"] != "In Progress" or R.builder_of(story["labels"]) != c.role:
        raise Refused(f"sc-{story['id']} is {story['state']} and not under your claim")
    if not a.text.strip():
        raise Refused("say why you give it back, with --text")
    open_ = [pr["number"] for pr in store.prs_for_story(c.db, story["id"])
             if pr["state"] == "open" and not W.design_pr(pr)]
    if open_:
        raise Refused(f"sc-{story['id']} has open pull requests "
                      f"({', '.join(f'#{n}' for n in open_)}): close them first, saying "
                      "what is in them, or carry on building it")
    # The state first: a story left In Progress without its label would be developer 1's.
    set_state(c, story, "Ready For Dev", check=False)
    set_labels(c, story["id"], add={R.NEEDS_XCODE} if a.mac else set(),
               remove={mine} & set(story["labels"]), granted={R.NEEDS_XCODE})
    c.shortcut.comment(story["id"], f"Given back unbuilt by {c.role}: {a.text.strip()}")
    c.refresh(story["id"])
    return (f"sc-{story['id']} is back in Ready For Dev for "
            + ("a developer on the Mac" if a.mac else "any developer"))


def report(c, a):
    guard(c, "report")
    story = c.story(a.story)
    if story["state"] != "In QA":
        raise Refused(f"sc-{story['id']} is {story['state']}: claim it before reporting")
    if a.files:
        c.shortcut.upload(story["id"], a.files)
    posted = c.shortcut.comment(story["id"], a.text.strip())
    passed = a.result == "passed"
    set_state(c, story, "Passsed QA" if passed else "Failed QA")
    set_labels(c, story["id"], add={"qa passed" if passed else "qa failed"},
               remove={"qa failed", "needs qa"} if passed else {"qa passed"})
    c.refresh(story["id"])
    return (f"reported #{posted['id']} on sc-{story['id']}"
            f"{with_files(a.files)}; "
            f"it is now {'Passsed QA' if passed else 'Failed QA'}")


# Writing stories and epics


def description_of(c, target):
    if target.startswith("epic-"):
        epic_id = int(target[5:])
        return lambda: c.shortcut.epic(epic_id), lambda body: c.shortcut.update_epic(
            epic_id, description=body)
    story_id = story_number(target)

    def save(body):
        c.shortcut.update(story_id, description=body)
        c.refresh(story_id)
    return lambda: c.shortcut.story(story_id), save


def rewrite(c, target, change, attempts=3):
    """Saves change(description) only if the story still reads as the version it was worked
    out from. Shortcut's PUT takes no precondition, so a save landing between that last
    read and this one is still written over: this narrows the window, it does not close it."""
    read, save = description_of(c, target)
    raw = read()
    seen, body = raw.get("updated_at"), raw.get("description") or ""
    for _ in range(attempts):
        changed = change(body)
        latest = read()
        if latest.get("updated_at") == seen:
            save(changed)
            return
        seen, body = latest.get("updated_at"), latest.get("description") or ""
    raise Refused(f"{target} kept changing while this edit was saving; nothing saved, "
                  f"run it again")


def edit_line(c, a):
    """One exact occurrence of --replace becomes --with, on every target or on none."""
    if c.role == "ux":
        raise Refused("the designer writes only the Design section: use --section Design")
    if c.role in R.DATED_ONLY:
        raise Refused(f"{c.role} adds a dated section and changes no other text: "
                      "use --dated <title>")
    if a.section or a.dated:
        raise Refused("--replace edits text wherever it is: drop --section and --dated")
    if a.with_ is None:
        raise Refused("say what replaces it: --with \"<new>\" (an empty one deletes it)")
    if not a.replace:
        raise Refused("--replace needs the text to find")

    def problem(target, body):
        count = body.count(a.replace)
        return None if count == 1 else (f"{target} has it {count} times" if count
                                         else f"{target} does not have it")
    problems = [p for target in a.targets
                if (p := problem(target, description_of(c, target)[0]().get("description")
                                 or ""))]
    if problems:
        raise Refused(f"{'; '.join(problems)}; nothing changed")
    if a.dry:
        return "would change " + ", ".join(a.targets)

    def change(target):
        def apply(body):
            if found := problem(target, body):
                raise Refused(f"{found} any more")
            return body.replace(a.replace, a.with_)
        return apply
    saved = []
    for target in a.targets:
        try:
            rewrite(c, target, change(target))
        except (ShortcutError, Refused) as error:
            rest = a.targets[len(saved) + 1:]
            raise Refused(f"changed {', '.join(saved) or 'nothing'}; {target} failed: {error}"
                          + (f"; not tried: {', '.join(rest)}" if rest else "")) from error
        saved.append(target)
    return "changed " + ", ".join(saved)


def edit(c, a):
    guard(c, "edit")
    if a.replace is not None:
        return edit_line(c, a)
    if a.with_ is not None or a.dry:
        raise Refused("--with and --dry go with --replace")
    if len(a.targets) > 1:
        raise Refused("--section and --dated edit one story: name one, "
                      "or use --replace for several")
    a.target = a.targets[0]
    if not (a.section or a.dated):
        raise Refused("say which part: --section <name> or --dated <title>, "
                      "or --replace <old> --with <new>")
    name = a.section or a.dated
    if c.role == "ux" and not a.target.startswith("epic-") and not T.is_design(name):
        raise Refused("the designer writes only the Design section")
    if c.role in R.DATED_ONLY and not a.dated:
        raise Refused(f"{c.role} adds a dated section and replaces none: use --dated <title>")
    if headed := [h for h, _, _ in T.sections(a.text) if h != T.TOP]:
        raise Refused(f"the text brings its own heading ({headed[0]}), which would add a "
                      f"section beside the one already there: edit that one with "
                      f"--section \"{headed[0]}\", one section per edit")
    target = a.target if a.target.startswith("epic-") else f"sc-{story_number(a.target)}"
    rewrite(c, target, lambda body: T.append_dated(body, a.dated, a.text) if a.dated
            else T.replace(body, a.section, a.text))
    what = "added " + a.dated if a.dated else "replaced " + a.section
    return f"epic {a.target[5:]}: {what}" if a.target.startswith("epic-") else \
        f"{target}: {what}"


MAX_IDEAS = 3


def new_story(c, a):
    guard(c, "new-story")
    if not a.epic:
        raise Refused(f"a new story belongs to an epic: pick one from `sq {c.role} epics`, or "
                      f"make one with `sq {c.role} new-epic` if none suits it, and pass --epic N")
    epic = (store.get_meta(c.db, "epics") or {}).get(str(a.epic))
    if not epic or epic.get("state") == "done":
        raise Refused(f"epic {a.epic} is {'done' if epic else 'not an open epic'}: pick one "
                      f"from `sq {c.role} epics`, or make one with `sq {c.role} new-epic`")
    labels = set(a.label or [])
    state = a.state or "Backlog"
    if c.role == "cd":
        labels.add("idea")
        state = "Backlog"
        ideas = W.open_ideas(store.stories(c.db))
        if len(ideas) >= MAX_IDEAS:
            named = ", ".join(f"sc-{s['id']}" for s in ideas)
            raise Refused(f"{len(ideas)} ideas are open already ({named}); at most {MAX_IDEAS}")
    if c.role in R.LINGUISTS:
        labels.add("translation")
    if c.role == "ops":
        labels.add(R.OPS_LABEL)
    # A translation ticket is ready to work once filed, so a linguist files it in To Do.
    # Ops files infra work as it starts it, or for later.
    allowed = {"Backlog", "To Do"} if c.role in R.LINGUISTS else \
        {"Backlog", "In Progress"} if c.role == "ops" else {"Backlog"}
    if state not in allowed and c.role != "pm":
        raise Refused("a new story starts in Backlog; the product manager moves it on")
    fields = {"name": a.name, "description": a.text, "story_type": a.type or "feature",
              "workflow_state_id": c.state_id(state)[0],
              "labels": [{"name": name} for name in sorted(labels)], "epic_id": a.epic}
    if a.estimate is not None:
        fields["estimate"] = a.estimate
    created = c.shortcut.create_story(**fields)
    c.refresh(created["id"])
    return (f"created sc-{created['id']} in {state}: {created.get('app_url')}\n"
            f"branch: {created.get('formatted_vcs_branch_name') or '-'}")


APPROVAL = "Waiting for Owner Approval"


def new_epic(c, a):
    """An epic a role creates waits for the owner's approval: none of its stories is built
    until the owner moves it to In Progress."""
    guard(c, "new-epic")
    waiting = next((s["id"] for s in c.shortcut.epic_states()
                    if s["name"].lower() == APPROVAL.lower()), None)
    if waiting is None:
        raise Refused(f"Shortcut's epic workflow has no {APPROVAL} state; ask the owner")
    created = c.shortcut.create_epic(name=a.name, description=a.text, epic_state_id=waiting)
    sync.refresh_lookups(c.db, c.shortcut)
    return (f"created epic {created['id']} in {APPROVAL}: {created.get('app_url')}; its "
            "stories are built once the owner moves it to In Progress")


def task(c, a):
    guard(c, "task")
    if not (a.add or a.done or a.undo):
        raise Refused("say what: --add <text>, --done <task id> or --undo <task id>")
    story_id = story_number(a.story)
    if a.add and c.role not in R.LINGUISTS + ("pm",):
        raise Refused("the product manager writes a story's tasks; you tick them with --done")
    if a.add:
        made = c.shortcut.add_task(story_id, a.add)
        out = f"task {made['id']} on sc-{story_id}"
    else:
        c.shortcut.complete_task(story_id, a.done or a.undo, complete=bool(a.done))
        out = f"task {a.done or a.undo} {'done' if a.done else 'reopened'}"
    c.refresh(story_id)
    return out


def relate(c, a):
    guard(c, "relate")
    subject, other = story_number(a.story), story_number(a.other)
    pairs = {(subject, other)} if a.verb != "relates to" else {(subject, other),
                                                                (other, subject)}
    links = [link for link in c.shortcut.story(subject).get("story_links", [])
             if link.get("verb") == a.verb]
    found = [link for link in links
             if (link.get("subject_id"), link.get("object_id")) in pairs]
    inverse = any((link.get("subject_id"), link.get("object_id")) == (other, subject)
                  for link in links)
    asked = f"sc-{subject} {a.verb} sc-{other}"
    if a.remove:
        if not found:
            return f"not linked: {asked}" + (
                f"; sc-{other} {a.verb} sc-{subject} is" if inverse else "")
        held = a.verb == "blocks" and subject in {b["id"] for b in holding_now(c, c.story(other))}
        for link in found:
            c.shortcut.unrelate(link["id"])
        if held and not holding_now(c, c.story(other)):
            released = store.get_meta(c.db, "released", {})
            released[str(other)] = time.time()
            store.set_meta(c.db, "released", released)
        elif a.verb == "blocks" and not held:
            # A link that held nothing leaves the story offered under its blocker, as it was.
            unlinked = store.get_meta(c.db, "unlinked", {})
            unlinked[str(other)] = sorted({*unlinked.get(str(other), []), subject})
            store.set_meta(c.db, "unlinked", unlinked)
        c.refresh(subject)
        c.refresh(other)
        return f"removed: {asked}"
    if found:
        return f"already linked: {asked}"
    if inverse:
        raise Refused(f"sc-{other} {a.verb} sc-{subject} exists: remove it first with --remove")
    c.shortcut.relate(subject, other, a.verb)
    c.refresh(subject)
    c.refresh(other)
    return asked


def archive(c, a):
    guard(c, "archive")
    story_id = story_number(a.story)
    c.shortcut.update(story_id, archived=True)
    c.refresh(story_id)
    return f"archived sc-{story_id}"


# Pull requests


FINDING = re.compile(r"^##\s+(\S+?):(\d+)\s*(.*)$")


def findings(path):
    """`## path:line severity` headings, each followed by its comment."""
    found = []
    for raw in open(path).read().splitlines():
        match = FINDING.match(raw)
        if match:
            severity = match.group(3).strip().lower()
            found.append({"path": match.group(1), "line": int(match.group(2)),
                          "severity": severity, "blocking": "blocking" in severity, "body": []})
        elif found:
            found[-1]["body"].append(raw)
    for item in found:
        item["body"] = "\n".join(item["body"]).strip()
        if not item["body"]:
            raise Refused(f"the finding at {item['path']}:{item['line']} has no text")
        # The developer reads the severity first, so the comment opens with it.
        if item["severity"] and not item["body"].lower().startswith(item["severity"]):
            item["body"] = f"{item['severity']}: {item['body']}"
    return found


def review(c, a):
    guard(c, "review")
    if a.verdict not in ("pass", "back"):
        raise Refused("say the verdict: --pass or --back")
    pr = c.pr(a.pr)
    story = c.story(pr["story_id"]) if pr["story_id"] else None
    live = github.live(a.pr)
    head = live["headRefOid"]
    items = findings(a.findings) if a.findings else []
    blocking = sum(1 for item in items if item["blocking"])
    if a.verdict == "pass" and blocking:
        raise Refused(f"{blocking} findings are marked blocking: a pass has none")
    if a.verdict == "back" and not blocking:
        raise Refused("back needs at least one finding marked blocking")
    summary = (open(a.summary).read() if getattr(a, "summary", None) else a.text).strip()
    if not summary:
        raise Refused(f"{a.summary} is empty: the review needs its summary")
    if not summary.startswith("## Review (from lead)"):
        summary = "## Review (from lead)\n\n" + summary
    last = github.PASS_LINE.format(sha=head) if a.verdict == "pass" else \
        github.BACK_LINE.format(blocking=blocking)
    owner, name = c.repository()
    posted = github.post_review(owner, name, a.pr, head, f"{summary}\n\n{last}",
                                [{"path": i["path"], "line": i["line"], "body": i["body"]}
                                 for i in items])
    url = posted.get("html_url", pr["url"])
    design = W.design_pr(pr)
    # Only a story in review moves: a linguist's ticket, say, keeps its own state.
    keeps = story and (W.side_pr(story, pr) or design)
    if story and story["state"] in W.REVIEWED and not keeps:
        set_state(c, story, "Passed Code Review" if a.verdict == "pass" else "Failed Code Review")
    # A follow-up's story, or a linguist's ticket, keeps its state: a push alone wakes the lead.
    follow_up = story and W.follow_up(story)
    if story and a.verdict == "pass":
        # A developer's change on a linguist's ticket is not the ticket ready for QA.
        # Two tasks open: the next pull request is not the last, so QA has nothing coming.
        if not keeps and not follow_up and len(open_tasks(story)) < 2:
            post(c, story, ["qa"], f"PR #{a.pr} passed review at {head[:7]}: {pr['url']}\n\n"
                                   f"{a.qa or 'Nothing beyond the AC to look at hard.'}")
    elif story:
        post(c, story, [W.builder(story, pr) if design or W.ops_pr(story, pr)
                        else R.builder_of(story["labels"])],
             f"Review of PR #{a.pr} at {head[:7]}: {blocking} blocking. {url}\n"
             + ("Answer each finding in its thread, fix and push; the lead is woken by the push."
                if follow_up or keeps else
                "Answer each finding in its thread, fix, push, and hand it back to In Review."))
    stale = resync(c)
    if story:
        c.refresh(story["id"])
    return f"posted the review on PR #{a.pr} ({len(items)} inline, {last}){stale}"


def thread_of(pr, comment_id):
    for t in pr["threads"]:
        if any(x["id"] == comment_id for x in t["comments"]):
            return t
    raise Refused(f"no review thread on PR #{pr['number']} holds comment {comment_id}")


def pr_reply(c, a):
    guard(c, "pr-reply")
    owner, name = c.repository()
    pr = c.pr(a.pr)
    design_only(c, "pr-reply", pr.get("branch"), f"PR #{a.pr}")
    first = thread_of(pr, a.comment)["comments"][0]["id"]
    # Signed, so the queue knows whose word a thread ends on.
    github.reply(owner, name, a.pr, first, f"{a.text.rstrip()} (from {signature(c.role)})")
    return f"replied on PR #{a.pr}{resync(c)}"


def resolve(c, a):
    guard(c, "resolve")
    owner, name = c.repository()
    pr = c.pr(a.pr)
    found = thread_of(pr, a.comment)
    # Resolving first: when GraphQL is spent it fails, and nothing is posted to be repeated.
    github.resolve(found["id"])
    if a.text:
        github.reply(owner, name, a.pr, found["comments"][0]["id"], a.text)
    return f"resolved {found['path']}:{found['line'] or '-'} on PR #{a.pr}{resync(c)}"


def ops_branch(c, head, title):
    """Ops's pull request on a story another role builds is ops's only from an ops/ branch:
    from any other, its merge, threads and findings go to the story's developer."""
    number = github.story_of(head, title)
    if c.role != "ops" or R.is_ops_branch(head) or not number:
        return
    story = c.story(number, fresh=False)
    builder = R.builder_of(story["labels"])
    if builder != "ops":
        raise Refused(f"sc-{number} is {builder}'s to build, so a pull request from {head} "
                      f"would be {builder}'s to answer and merge, not yours: push the branch as "
                      f"{R.OPS_BRANCH}sc-{number}-<slug> and open it from there")


PR_SECTIONS = ("Description", "Risks", "References", "Evidence of work", "Next Steps")


def pr_create(c, a):
    guard(c, "pr-create")
    if a.draft:
        raise Refused("pull requests open ready for review, not as drafts, so the lead is "
                      "woken for them")
    if design_only(c, "pr-create", a.head, "the pull request") and not github.STORY.search(a.head):
        raise Refused(f"{a.head} names no story: name it ux/sc-N-<slug>, so the lead reviews it "
                      "against the story")
    ops_branch(c, a.head, a.title)
    headings = {h.lower() for h, _, _ in T.sections(a.text)}
    if missing := [h for h in PR_SECTIONS if h.lower() not in headings]:
        deeper = {h.lower(): level for h, level, _ in T.sections(a.text, T.DEEPER) if level}
        levels = "".join(f"; {h} is at level {deeper[h.lower()]}" for h in missing
                         if h.lower() in deeper)
        raise Refused(f"the body has no {', '.join(missing)} heading at levels 1-3{levels}; "
                      f"open it in create-pr's shape, since pr-edit can only replace a section "
                      f"it can find")
    own = github.story_of(a.head, a.title)
    title, in_title = github.unlink_others(a.title, own)
    body, in_body = github.unlink_others(a.text, own)
    url = github.create_pr(a.head, title, body, draft=a.draft)
    return f"opened {url}{unlinked(in_title + in_body)}{resync(c)}"


def unlinked(count):
    if not count:
        return ""
    return (f"; {count} mention{'s' if count != 1 else ''} of other stories written sc\u2011N, "
            "so Shortcut does not move them on merge")


def needs_qa(story):
    """An ops story goes to QA only when labelled `needs qa`; every other story always does."""
    return R.OPS_LABEL not in story["labels"] or "needs qa" in story["labels"]


def open_tasks(story):
    return [t for t in story.get("tasks") or [] if not t["done"]]


def task_list(tasks):
    return ", ".join(f"{t['id']} {t['text']}" for t in tasks)


def hand_to_qa(c, story, pr, merge_sha, note=""):
    """Returns where the story went."""
    others = [p["number"] for p in store.prs_for_story(c.db, story["id"])
              if p["state"] == "open" and p["number"] != pr["number"] and not W.design_pr(p)]
    if others:
        # The story is done when its last pull request is.
        c.refresh(story["id"])
        return f"{story['state']}, waiting on #{', #'.join(map(str, others))}"
    if left := open_tasks(story):
        # A story built in steps is done at its last task: until then it holds what it blocks.
        set_state(c, story, "In Progress", check=False, held=True)
        post(c, story, [], f"PR #{pr['number']} merged as {merge_sha}. "
                           f"Tasks left: {task_list(left)}")
        c.refresh(story["id"])
        return f"In Progress, {len(left)} task{'s' if len(left) != 1 else ''} left: " \
               f"{task_list(left)}"
    if not needs_qa(story):
        set_state(c, story, "Done", check=False)
        post(c, story, [], f"PR #{pr['number']} merged as {merge_sha}. Infra with no QA "
                           "needed, so ops moved it to Done."
                           + (f"\n\n{note.strip()}" if note else ""))
        c.refresh(story["id"])
        return "Done"
    # From In Progress only where a merge left it, once the task forgotten there is ticked.
    set_state(c, story, "Ready For QA", check=c.role != "ops" and not held_at_merge(c, story))
    post(c, story, ["qa"], f"PR #{pr['number']} merged as {merge_sha}. Test what landed."
                           + (f"\n\n{note.strip()}" if note else ""))
    c.refresh(story["id"])
    return "Ready For QA"


def finish_handover(c, story, pr, note):
    verdict = W.latest_verdict(pr)
    if not (verdict and verdict["verdict"] == "pass"
            and W.covers(verdict, pr["head_sha"], pr.get("carried"))):
        raise Refused(f"PR #{pr['number']} merged at a head no lead pass covers: ask [lead]")
    went = hand_to_qa(c, story, pr, pr["merge_sha"], note)
    return f"sc-{story['id']} is {went} after {pr['merge_sha'][:7]}"


PERMISSIONS_STORY = 4992
ASK_PARTS = ("Machine", "Rule", "For", "Without it")


def this_machine():
    from . import machine
    try:
        return machine.machine_name(machine.load())
    except machine.ConfigError:
        return socket.gethostname()


def permission_ask(c, a):
    """An ask on the standing story, in the format the owner answers. The answer is a
    record; only the owner, merging permissions.json and applying it, grants anything."""
    guard(c, "permission-ask")
    rule = a.rule.strip()
    from .permissions import valid
    if not valid(rule):
        raise Refused(f"{rule!r} is not a permission rule such as Bash(xcrun simctl boot:*) "
                      "or mcp__playwright")
    story = c.story(PERMISSIONS_STORY)
    for thread in W.threads(story):
        if re.search(rf"^Rule: {re.escape(rule)}$", thread[0]["text"], re.M):
            answer = next((x["text"] for x in thread[1:] if not R.author(x["text"])), None)
            raise Refused(f"{rule} was asked in #{thread[0]['id']} on sc-{PERMISSIONS_STORY}"
                          + (f"; the owner answered: {answer.strip()[:200]}" if answer
                             else "; it is waiting on the owner. Note it on your story and "
                             "move on"))
    text = "\n".join([f"Permission ask (from {signature(c.role)})",
                      f"Machine: {this_machine()}", f"Rule: {rule}", f"For: {a.for_.strip()}",
                      f"Without it: {a.without.strip()}"])
    posted = c.shortcut.comment(PERMISSIONS_STORY, text, None)
    c.refresh(PERMISSIONS_STORY)
    return (f"asked in #{posted['id']} on sc-{PERMISSIONS_STORY}. Don't wait: note it on your story, finish what you can "
            "without it, and say so in your report")


def merge(c, a):
    guard(c, "merge")
    pr = c.pr(a.pr)
    design = design_only(c, "merge", pr.get("branch"), f"PR #{a.pr}")
    if design and c.role != "ux":
        raise Refused(f"PR #{a.pr} is on {pr['branch']}, the designer's: ux merges it, and its "
                      "story keeps its state")
    if pr["state"] == "merged" and pr["story_id"] and c.role not in R.LINGUISTS and not design:
        story = c.story(pr["story_id"])
        if story["state"] in R.MERGING and not W.linguists(story):
            return f"PR #{a.pr} was already merged; " + finish_handover(c, story, pr, a.text)
    if pr["state"] != "open":
        raise Refused(f"PR #{a.pr} is {pr['state']}")
    live = github.live(a.pr)
    head = live["headRefOid"]
    if pr["checks"] != "green":
        raise Refused(f"checks are {pr['checks']} at {head[:7]}")
    if live["mergeable"] == "CONFLICTING":
        raise Refused("it conflicts with main. Merge origin/main into the branch and push; "
                      "the push voids the pass, and the lead reviews the new head")
    if live["mergeable"] != "MERGEABLE":
        raise Refused(f"GitHub says {live['mergeable']}; try again in a minute")
    paths = [path for path, _, _ in github.files(a.pr)]
    if "tools/queue/permissions.json" in paths:
        raise Refused("it changes tools/queue/permissions.json, which grants the workers "
                      "commands: only the owner merges it, even after the lead's pass")
    if c.role in R.LINGUISTS:
        mine = R.linguist_files()
        stray = [path for path in paths if path not in mine]
        if stray:
            raise Refused(f"the linguist merges only locale files; this also changes "
                          f"{', '.join(stray[:5])}")
        github.merge(a.pr, head, delete_branch=True)
        return f"merged PR #{a.pr}"
    if design:
        stray = [path for path in paths if not R.demo_file(path)]
        if stray:
            raise Refused(f"a design pull request changes only the design demos "
                          f"({', '.join(R.DEMO)}); this also changes {', '.join(stray)}. Move "
                          "that work into the demo, or leave it to the story's developer")
    story = c.story(pr["story_id"]) if pr["story_id"] else None
    if not story:
        raise Refused(f"PR #{a.pr} names no story (sc-N in its branch or title), so nothing "
                      "says whose it is: ask [ops] to give it one or close it")
    if story.get("archived"):
        raise Refused(f"sc-{story['id']} is archived, so its PR merges nowhere: close it with "
                      f"`sq {c.role} pr-close {a.pr} --text \"<why>\"`")
    side = W.side_pr(story, pr)
    follow_up = not side and W.follow_up(story)
    if story["state"] not in R.MERGING and not side and not follow_up and not design:
        raise Refused(f"its story is {story['state']}, not Passed Code Review: move it to "
                      "In Review for the lead once its checks are green")
    whose = "ops" if W.ops_pr(story, pr) else R.builder_of(story["labels"])
    if not design and whose != c.role and not (c.role in R.DEVS and whose in R.DEVS):
        raise Refused(f"PR #{a.pr} is {whose}'s to merge" if W.ops_pr(story, pr)
                      else f"sc-{story['id']} is {whose}'s to merge")
    verdict = W.latest_verdict(pr)
    carried = pr.get("carried") if head == pr["head_sha"] else None
    if not (verdict and verdict["verdict"] == "pass" and W.covers(verdict, head, carried)):
        raise Refused(f"no lead pass covers the head {head[:7]}; wait for the lead's review")
    unresolved = W.open_threads(pr)
    if unresolved:
        raise Refused(f"{len(unresolved)} review threads are open; the lead resolves them")
    if live.get("draft"):
        github.ready(a.pr)
    github.merge(a.pr, head)
    merged = github.live(a.pr)["mergeCommit"]
    if design:
        return (f"merged PR #{a.pr} as {merged}; sc-{story['id']} stays {story['state']}, and "
                f"no tester is told{resync(c)}")
    if W.ops_pr(story, pr):
        return f"merged PR #{a.pr} as {merged}; sc-{story['id']} stays {story['state']}{resync(c)}"
    if side:
        return (f"merged PR #{a.pr} as {merged}; sc-{story['id']} stays {story['state']}, "
                f"the linguist's to move, and the linguist is woken{resync(c)}")
    if follow_up:
        return f"merged PR #{a.pr} as {merged}; sc-{story['id']} stays {story['state']}{resync(c)}"
    try:
        went = hand_to_qa(c, story, pr, merged, a.text)
    except ShortcutError as error:
        raise Refused(f"merged PR #{a.pr} as {merged}, but the handover failed "
                      f"({error}); run `sq {c.role} merge {a.pr}` again to finish it, or "
                      f"`sq {c.role} to-qa sc-{story['id']}` if the story already moved"
                      f"{resync(c)}") from error
    told = "; QA is told" if went == "Ready For QA" else ""
    return f"merged PR #{a.pr} as {merged}; sc-{story['id']} is {went}{told}{resync(c)}"


def owns(c, story_id, branch, refusal):
    """The story's builder, or the developers on each other's, or ops on any. A design pull
    request is the designer's."""
    story = c.story(story_id) if story_id and not R.is_design_branch(branch) else None
    builder = ("ux" if R.is_design_branch(branch) else None if not story
               else "l10n" if W.linguists(story) else R.builder_of(story["labels"]))
    if c.role != "ops" and builder != c.role and not (
            c.role in R.DEVS and builder in R.DEVS):
        raise Refused(refusal.format(builder or "nobody"))


def pr_close(c, a):
    """Closes unmerged. The story's builder closes its own; ops, which keeps the queue, any."""
    guard(c, "pr-close")
    if not (a.text or "").strip():
        raise Refused("say why it closes unmerged: --text")
    pr = c.pr(a.pr)
    design_only(c, "pr-close", pr.get("branch"), f"PR #{a.pr}")
    if pr["state"] != "open":
        raise Refused(f"PR #{a.pr} is {pr['state']}")
    owns(c, pr["story_id"], pr.get("branch"), f"PR #{a.pr} is {{}}'s to close; ask [ops]")
    github.close(a.pr, f"{a.text.rstrip()} (from {signature(c.role)})")
    return f"closed PR #{a.pr} unmerged{resync(c)}"


def pr_edit(c, a):
    """One section of the body, read from GitHub now; a merged body is the record, so it is
    corrected too. The pull request is all that changes: no commit, no story, no wake."""
    guard(c, "pr-edit")
    if not (a.text or "").strip():
        raise Refused("the new text is empty; a section that does not apply says `None.`")
    if headed := [h for h, _, _ in T.sections(a.text) if h != T.TOP]:
        raise Refused(f"the text brings its own heading ({headed[0]}); send only the "
                      "section's text")
    live = github.live(a.pr)
    design_only(c, "pr-edit", live.get("branch"), f"PR #{a.pr}")
    if live["state"] == "CLOSED":
        raise Refused(f"PR #{a.pr} is closed unmerged")
    owns(c, live["story_id"], live.get("branch"), f"PR #{a.pr} is {{}}'s to edit; ask [ops]")
    found = [h for h in T.matching(live["body"], a.section) if h != T.TOP]
    text, count = github.unlink_others(a.text, live["story_id"])
    if found:
        verb = "replaced"
        heading = found[0]
        if len(found) != 1:
            raise Refused(f"{len(found)} headings match {a.section}; the body has: "
                          f"{existing_headings(live['body'])}")
        body = T.swap(live["body"], heading, text)
    else:
        heading = house_heading(live["body"], a.section)
        verb = "added"
        body = T.add_section(live["body"], heading, text, PR_SECTIONS)
    github.edit_body(a.pr, body)
    if known := store.pr(c.db, a.pr):
        store.put_pr(c.db, dict(known, body=body))
    return f"PR #{a.pr}: {verb} {heading}{unlinked(count)}"


def existing_headings(body):
    return "; ".join(h for h, _, _ in T.sections(body) if h != T.TOP) or "no headings"


def house_heading(body, name):
    """The one house heading the name asks for, matched as `pr --section` matches: exactly in
    any case, else by prefix. Refused when it is none, several, or already there too deep."""
    wanted = name.strip().lower()
    exact = [h for h in PR_SECTIONS if h.lower() == wanted]
    named = exact or [h for h in PR_SECTIONS if wanted and h.lower().startswith(wanted)]
    if not named:
        raise Refused(f"no heading matches {name}; the body has: {existing_headings(body)}; "
                      f"pr-edit can add {', '.join(PR_SECTIONS[:-1])} or {PR_SECTIONS[-1]}")
    if len(named) > 1:
        raise Refused(f"{name} matches {' and '.join(named)}; name one of them in full")
    deeper = {h.lower(): level for h, level, _ in T.sections(body, T.DEEPER) if level}
    if named[0].lower() in deeper:
        raise Refused(f"{named[0]} is at level {deeper[named[0].lower()]}; the body would carry "
                      "it twice: replace the text there, or move the heading to levels 1-3")
    return named[0]


def to_qa(c, a):
    guard(c, "to-qa")
    story = c.story(a.story)
    linguists_own(c, story, "Ready For QA")
    merged = [pr for pr in store.prs_for_story(c.db, story["id"])
              if pr["state"] == "merged" and not W.design_pr(pr)]
    if not merged:
        try:
            merged = [pr for pr in github.merged_for_story(story["id"]) if not W.design_pr(pr)]
        except github.GitHubError as error:
            raise Refused(f"sc-{story['id']} has no merged pull request in the last sync, "
                          f"and GitHub's search failed: {error}")
    if not merged:
        raise Refused(f"sc-{story['id']} has no merged pull request")
    if left := open_tasks(story):
        raise Refused(f"sc-{story['id']} has tasks left: {task_list(left)}: tick them with "
                      f"sq {c.role} task sc-{story['id']} --done <id>")
    if story["state"] == "In Progress" and not held_at_merge(c, story):
        raise Refused(f"sc-{story['id']} is In Progress for new work since its last merge: "
                      "move it to In Review for the lead")
    return finish_handover(c, story, merged[-1], a.text)


def rerun(c, a):
    guard(c, "rerun")
    if not (a.run or a.pr):
        raise Refused("say what to rerun: a pull request number, or --run <id>")
    if c.role == "ux":
        if a.run:
            raise Refused("ux reruns by pull request number, so the run is known to be its "
                          "own ux/ branch's: rerun <pr>")
        design_only(c, "rerun", c.pr(a.pr).get("branch"), f"PR #{a.pr}")
    if a.run:
        github.rerun_failed(a.run)
        return f"rerunning the failed jobs of run {a.run}"
    runs = sorted({github.JOB_LINK.search(x["link"]).group(1)
                   for x in github.pr_checks(a.pr)
                   if x.get("bucket") == "fail" and github.JOB_LINK.search(x.get("link") or "")})
    if not runs:
        raise Refused(f"no failed job on PR #{a.pr} to rerun")
    for run in runs:
        github.rerun_failed(run)
    return f"rerunning the failed jobs of runs {', '.join(runs)}"
