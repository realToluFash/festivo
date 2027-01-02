"""Who each role is, what it watches, and how a comment says who it is for."""

import re

DEVELOPERS = {"dev": "dev1", "dev2": "dev2", "dev3": "dev3", "dev4": "dev4", "dev5": "dev5"}
DEVS = tuple(DEVELOPERS)

TRANSLATION_QUEUE = ["To Do", "Ready For Dev", "Failed Code Review", "In Progress", "Failed QA"]
# A developer's queue, rework first: findings, then a failed test, then its own build, then
# a new story. Passed Code Review is not queued: the pull request's pass wakes the merge.
BUILD_QUEUE = ["Failed Code Review", "Failed QA", "In Progress", "Ready For Dev"]
# The designer's drawing is reviewed by the design lead and its demo by the demo reviewer, each
# before the next step.
DESIGN_REVIEW, DEMO_REVIEW, DEMO_PASSED = "Design Review", "Demo Review", "Demo Passed"
REVIEWED_IN = {"uxr": DESIGN_REVIEW, "demo": DEMO_REVIEW}
IN_DESIGN = ("In Design", DESIGN_REVIEW, "Design Failed", "Design Passed",
             "In Demo", DEMO_REVIEW, "Demo Failed", DEMO_PASSED)
# The designer's own queue, what came back from review first. Demo Passed is not in it: sq
# moves the story on once its demo has merged (`actions.hand_over_demos`).
DESIGN_QUEUE = ["Failed QA", "Demo Failed", "Design Failed", "Design Passed", "In Demo",
                "In Design", "Needs Design"]
# The roles that may run more than one worker (`workers` in agents.json): none uses a
# stack, so a second worker needs only a checkout of its own. The lead reviews each pull
# request in a worktree of its own (review.py).
PARALLEL = ("pm", "ux", "bm", "cd", "lead")
# Taken epic by epic: the build, and the stories the product manager grooms for it.
EPIC_ORDERED = (*BUILD_QUEUE, "To Do", "Backlog")
TESTERS_LABELS = {"qa": "qa1", **{f"qa{n}": f"qa{n}" for n in range(2, 9)}}
# A story failed and sent back is offered first to the tester who failed it, for this long.
RETEST_MINUTES = 30


# A story labelled `ops` is infra work ops filed for itself: ops builds it, the lead reviews
# it, and no other role's queue lists it.
OPS_LABEL = "ops"


def developer_of(labels):
    names = set(labels or [])
    for role, label in DEVELOPERS.items():
        if label in names:
            return role
    return "dev"


def builder_of(labels):
    """Who opens and merges the story's pull request, and is woken by its checks."""
    return "ops" if OPS_LABEL in set(labels or []) else developer_of(labels)


def not_translation(labels, state):
    return "translation" not in labels and OPS_LABEL not in labels


def ops_story(labels, state):
    return OPS_LABEL in labels


def translation(labels, state):
    return "translation" in labels


def number(role):
    """Developer `dev` is 1, `devN` is N; the testers count the same way."""
    return int(role.lstrip("devqa") or 1)


def developer_filter(role):
    """Ready For Dev with no developer label is one shared pool; beyond that a developer
    sees only its own label, and developer 1 also what carries none."""
    own = DEVELOPERS[role]

    def keep(labels, state):
        if "translation" in labels or OPS_LABEL in labels:
            return False
        taken = set(DEVELOPERS.values()) & set(labels)
        if own in taken:
            return True
        if taken:
            return False
        return state == "Ready For Dev" or number(role) == 1
    return keep


def everything(labels, state):
    return True


ROLES = {
    # A Backlog story reaches the product manager once, and it is as rarely quiet as the
    # designer: it has the designer's `sweepOverdue` (sc-102264).
    "pm": {"skill": "soirely-product-manager", "queue": ["To Do", "Backlog"],
           "filter": not_translation, "heartbeat": 120, "sweeps": True, "sweepOverdue": 240},
    # A demo-only story's merged demo is its whole build, so its Failed QA is ux's rework,
    # ahead of new drawing (`work.queued` keeps any other Failed QA story from ux).
    # The designer is rarely quiet for its heartbeat, so a story left in Needs Design after
    # its one offer would wait for good: `sweepOverdue` minutes after its last sweep it
    # sweeps ahead of its comments, busy or not (sc-102245).
    "ux": {"skill": "soirely-designer", "queue": DESIGN_QUEUE,
           "filter": not_translation, "heartbeat": 120, "sweeps": True, "sweepOverdue": 240},
    # The design lead reads each round from a folder of images, not the board, so it is not
    # `background` and may run on Codex.
    "uxr": {"skill": "soirely-design-lead", "queue": [DESIGN_REVIEW],
            "filter": not_translation, "heartbeat": 30},
    # The demo reviewer runs the demo itself: a bundler, a web server and a simulator's driver.
    "demo": {"skill": "soirely-demo-reviewer", "queue": [DEMO_REVIEW],
             "filter": not_translation, "heartbeat": 30, "memoryMax": "8G"},
    # `background`: the worker runs as `claude --bg`, which has the Artifact tool the design
    # is read with.
    **{role: {"skill": "soirely-developer", "queue": BUILD_QUEUE,
              "filter": developer_filter(role), "heartbeat": 30, "prs": True,
              "background": True,
              **({"invoke": f"/soirely-developer {role}", "offset": number(role) - 1}
                 if role != "dev" else {})}
       for role in DEVS},
    "qa": {"skill": "soirely-qa-tester", "queue": ["Ready For QA"], "filter": everything,
           "heartbeat": 30, "memoryMax": "8G", "background": True},
    "qa2": {"skill": "soirely-qa-tester", "invoke": "/soirely-qa-tester qa2",
            "queue": ["Ready For QA"], "filter": everything, "heartbeat": 30, "offset": 1,
            "memoryMax": "8G", "background": True},
    "qa3": {"skill": "soirely-qa-tester", "invoke": "/soirely-qa-tester qa3",
            "queue": ["Ready For QA"], "filter": everything, "heartbeat": 30, "offset": 2,
            "memoryMax": "8G", "background": True},
    "qa4": {"skill": "soirely-qa-tester", "invoke": "/soirely-qa-tester qa4",
            "queue": ["Ready For QA"], "filter": everything, "heartbeat": 30, "offset": 3,
            "memoryMax": "8G", "background": True},
    "qa5": {"skill": "soirely-qa-tester", "invoke": "/soirely-qa-tester qa5",
            "queue": ["Ready For QA"], "filter": everything, "heartbeat": 30, "offset": 4,
            "memoryMax": "8G", "background": True},
    "qa6": {"skill": "soirely-qa-tester", "invoke": "/soirely-qa-tester qa6",
            "queue": ["Ready For QA"], "filter": everything, "heartbeat": 30, "offset": 5,
            "memoryMax": "8G", "background": True},
    "qa7": {"skill": "soirely-qa-tester", "invoke": "/soirely-qa-tester qa7",
            "queue": ["Ready For QA"], "filter": everything, "heartbeat": 30, "offset": 6,
            "memoryMax": "8G", "background": True},
    "qa8": {"skill": "soirely-qa-tester", "invoke": "/soirely-qa-tester qa8",
            "queue": ["Ready For QA"], "filter": everything, "heartbeat": 30, "offset": 7,
            "memoryMax": "8G", "background": True},
    "lead": {"skill": "soirely-tech-lead", "queue": [], "filter": everything,
             "heartbeat": 30, "reviews": True, "background": True},
    "bm": {"skill": "soirely-business-manager", "queue": ["Backlog"],
           "filter": not_translation, "heartbeat": 720, "sweeps": True},
    # Ops sweeps as often as it did, and picks from its queue in between: a story it was woken
    # for once, and left, otherwise never comes back to it. Merges and review threads wake ops
    # all day, so its heartbeat counts from its last pick or sweep, not from its last run.
    "ops": {"skill": "soirely-ops", "queue": BUILD_QUEUE + ["To Do"],
            "filter": ops_story, "heartbeat": 120, "sweeps": True, "sweepEvery": 360,
            "heartbeatFrom": "queue",
            "main": True, "prs": True},
    # The linguist both files tickets and works them: a quiet half hour picks from its queue,
    # and a sweep comes once `sweepEvery` minutes have passed without one.
    "l10n": {"skill": "soirely-linguist", "queue": TRANSLATION_QUEUE, "filter": translation,
             "heartbeat": 30, "sweeps": True, "sweepEvery": 120},
    "cd": {"skill": "soirely-creative", "queue": [], "filter": everything, "heartbeat": 1440,
           "sweeps": True},
    # Counsel and marketing answer what they are tagged on, and sweep once a day for what
    # nobody asked: a story about to ship something the law or the launch plan touches.
    "legal": {"skill": "soirely-legal", "queue": [], "filter": everything, "heartbeat": 1440,
              "sweeps": True},
    "mkt": {"skill": "soirely-marketing", "queue": [], "filter": everything,
            "heartbeat": 1440, "sweeps": True},
    # The studio renders in a headless browser and cuts video, so it gets a tester's memory.
    "studio": {"skill": "soirely-studio", "queue": [], "filter": everything,
               "heartbeat": 1440, "sweeps": True, "memoryMax": "8G"},
}

QUEUE_STATES = sorted({state for role in ROLES.values() for state in role["queue"]}
                      | {"In Review", DEMO_PASSED})


def invoke(role):
    config = ROLES[role]
    return config.get("invoke", f"/{config['skill']}")


def skill_file(role):
    return f".claude/skills/{ROLES[role]['skill']}/SKILL.md"


def pool(role, state, labels):
    """Roles that share a queue claim from one pool, so two never take the same story."""
    if role.startswith("qa"):
        return "qa"
    if role in DEVELOPERS and state == "Ready For Dev" and not set(DEVELOPERS.values()) & set(labels):
        return "dev"
    return role


LOCALES = ("en", "es", "fr", "pt")
# The four linguists became one; their tags and signatures still mean it.
FORMER = {locale: "l10n" for locale in LOCALES}

# A role, or a person who tests (`manualTesters` in agents.json) by their Shortcut mention name.
NAME = r"(?:@[a-z0-9][a-z0-9_.-]*|[a-z0-9]+)"
HEADER = re.compile(rf"^\s*((?:\[{NAME}\]\s*)+)\(from ({NAME})\)")
AUTHOR = re.compile(rf"\(from ({NAME})\)")
PERSON = re.compile(r"@[a-z0-9][a-z0-9_.-]*")


def header(text):
    first = (text or "").split("\n", 1)[0]
    match = HEADER.match(first)
    if match:
        return {"to": re.findall(rf"\[({NAME})\]", match.group(1)), "from": match.group(2)}
    author = AUTHOR.search(first)
    return {"to": [], "from": author.group(1)} if author else None


def addressees(text, labels):
    """`[dev]` means whoever builds the story: ops on an ops story, else its developer."""
    parsed = header(text)
    if not parsed:
        return []
    return [builder_of(labels) if tag == "dev" else FORMER.get(tag, tag)
            for tag in parsed["to"]]


def author(text):
    parsed = header(text)
    return FORMER.get(parsed["from"], parsed["from"]) if parsed else None


# Every role that opens pull requests merges its own, once the lead has passed it.
BUILDERS = DEVS + ("l10n", "ops", "ux")
TESTERS = ("qa", "qa2", "qa3", "qa4", "qa5", "qa6", "qa7", "qa8")
LINGUISTS = ("l10n",)

# The designer builds a story's boards, working, in the dev-only design demos (the app's,
# and the web's for desktop web boards), on a branch of its own. Its pull request is the
# designer's to open and merge, and leaves the story where it is.
DESIGN_BRANCH = "ux/"
DEMO = ("apps/mobile/src/demo/", "apps/mobile/app/demo/", "apps/web/src/demo/")


# The epics whose design goes to the owner and never to ux: Soirely guest app. Nothing on
# their stories wakes ux, which drew the same screens twice when it did.
OWNER_DRAWS = (221885,)


def owner_draws(story):
    return bool(story) and story.get("epic_id") in OWNER_DRAWS


def is_design_branch(branch):
    return (branch or "").startswith(DESIGN_BRANCH)


OPS_BRANCH = "ops/"


def is_ops_branch(branch):
    return (branch or "").startswith(OPS_BRANCH)


def demo_file(path):
    return path.startswith(DEMO)


NEEDS_IOS = "needs ios"
IOS_NAME = re.compile(r"\s*(?:On an? (?:real )?(?:iPhone|iPad)\b|On iOS\b|iOS:)", re.IGNORECASE)


def needs_ios(story):
    return (NEEDS_IOS in set(story.get("labels") or [])
            or bool(IOS_NAME.match(story.get("name") or "")))


NEEDS_XCODE = "needs xcode"


def needs_xcode(story):
    return NEEDS_XCODE in set(story.get("labels") or [])


def can_take(role, story, has_ios):
    """A tester on a machine with no iOS simulator never takes a story that needs one, and a
    developer there never picks up one whose build needs Xcode from Ready For Dev. A
    story already claimed stays with whoever holds it. `has_ios` asks the machine, and is
    called only for such a story."""
    held = (needs_ios(story) if role in TESTERS
            else role in DEVS and story.get("state") == "Ready For Dev" and needs_xcode(story))
    return not held or has_ios()


EVERYONE = tuple(ROLES)

# What each role may write, from the "must not" sections of the skills. A command not
# listed for a role is refused before anything is sent.
MAY = {
    "comment": EVERYONE,
    "note": EVERYONE,
    "checkpoint": EVERYONE,
    "permission-ask": EVERYONE,
    "claim": DEVS + TESTERS,
    "move": DEVS + TESTERS + LINGUISTS + ("lead", "pm", "ux", "uxr", "demo", "ops"),
    "label": DEVS + TESTERS + LINGUISTS + ("pm", "cd", "ops"),
    "edit": LINGUISTS + ("pm", "ux", "cd", "bm", "legal", "mkt"),
    "new-story": DEVS + LINGUISTS + ("pm", "cd", "ops"),
    # Whoever files a story makes the epic it needs; a new epic waits for the owner.
    "new-epic": DEVS + LINGUISTS + ("pm", "cd", "ops"),
    # A developer, or ops, ticks the tasks a story is built in: a merge with one left keeps it.
    "task": DEVS + LINGUISTS + ("pm", "ops"),
    "relate": LINGUISTS + ("pm", "cd"),
    "archive": ("pm",),
    "to-draw": ("ux",),
    "drawn": ("ux",),
    "not-drawn": ("ux",),
    "report": TESTERS,
    "unclaim": TESTERS + DEVS,
    "unhold": ("pm",),
    "pr-create": BUILDERS,
    "review": ("lead",),
    "pr-reply": DEVS + LINGUISTS + ("lead", "ops", "ux"),
    "resolve": ("lead",),
    "merge": BUILDERS,
    "pr-close": BUILDERS,
    "pr-edit": BUILDERS,
    "to-qa": DEVS + ("ops",),
    "rerun": DEVS + LINGUISTS + ("ops", "ux"),
}

# Counsel and marketing record a decision as a dated section, and rewrite nothing.
DATED_ONLY = ("legal", "mkt")

# The states each role may move a story into, and from. The product manager moves any
# story anywhere.
WAITING = "Waiting On Owner"
# Where a story waits for its merge: In Review only for one passed before these states.
MERGING = ("Passed Code Review", "In Review")
# A follow-up pull request on a story whose main one already went to QA merges and leaves it.
FOLLOWING_UP = ("Ready For QA", "In QA", "Failed QA", "Passsed QA")
MOVES = {
    "dev": {"In Progress": ("Ready For Dev", "Failed QA", "Failed Code Review", "In Review"),
            "In Review": ("In Progress", "Failed Code Review", "Passed Code Review"),
            "Needs Design": ("Ready For Dev", "In Progress"),
            "Ready For QA": ("In Review", "Passed Code Review"),
            WAITING: ("Ready For Dev", "In Progress", "Failed QA", "Failed Code Review")},
    # In Progress: a story handed over with no pull request or red checks is not ready.
    "lead": {"In Progress": ("In Review",), "Passed Code Review": ("In Review",),
             "Failed Code Review": ("In Review", "Passed Code Review")},
    # Ready For Dev from Design Passed is a story with no demo of its own to build.
    "ux": {"In Design": ("Needs Design", "Design Failed"), DESIGN_REVIEW: ("In Design",),
           "In Demo": ("Design Passed", "Demo Failed", "Needs Design"),
           DEMO_REVIEW: ("In Demo",), "Ready For Dev": ("Design Passed", DEMO_PASSED),
           WAITING: ("Needs Design", "In Design", "Design Failed", "In Demo", "Demo Failed")},
    "uxr": {"Design Passed": (DESIGN_REVIEW,), "Design Failed": (DESIGN_REVIEW,)},
    "demo": {DEMO_PASSED: (DEMO_REVIEW,), "Demo Failed": (DEMO_REVIEW,)},
    "qa": {"In QA": ("Ready For QA", "In QA"), "Passsed QA": ("In QA",),
           "Failed QA": ("In QA",)},
    # From review too: a developer's pull request on the ticket can leave it there.
    "l10n": {"In Progress": ("To Do", "Ready For Dev", "Failed QA", "Failed Code Review",
                             *MERGING),
             "Ready For QA": ("In Progress", *MERGING)},
    # Only on a story labelled ops. Ready For QA and Done come with the merge. Ops claims
    # nothing, so a story it built may still be where it was filed when its PR opens.
    "ops": {"In Progress": ("Backlog", "To Do", "Ready For Dev", "Failed QA",
                            "Failed Code Review", "In Review"),
            "In Review": ("Backlog", "To Do", "Ready For Dev", "In Progress",
                          "Failed Code Review", "Passed Code Review"),
            WAITING: ("In Progress", "Ready For Dev")},
}
for _developer in DEVS:
    MOVES[_developer] = MOVES["dev"]
for _tester in TESTERS:
    MOVES[_tester] = MOVES["qa"]

# A role that labels may only touch these labels; the product manager may touch any.
OWN_LABELS = {**{d: {label} for d, label in DEVELOPERS.items()}, "cd": {"idea"},
              **{t: {"qa passed", "qa failed", "needs qa", "manual qa", "device owed",
                  TESTERS_LABELS[t]}
                 for t in TESTERS},
              "l10n": {"translation"}, "ops": {OPS_LABEL, "needs qa"}}

CATALOGUES = [
    "apps/web/src/i18n/locales/{locale}.json",
    "apps/mobile/src/i18n/locales/{locale}.json",
    "apps/mobile/locales/{locale}.json",
    "services/api/translations/messages.{locale}.json",
    "services/api/translations/messages+intl-icu.{locale}.json",
    "services/api/translations/errors.{locale}.json",
    "services/api/translations/errors+intl-icu.{locale}.json",
    "services/api/translations/emails.{locale}.json",
    "services/api/translations/emails+intl-icu.{locale}.json",
    "docs/i18n/{locale}.md",
    "docs/i18n/same-as-english.json",
]


def locale_files(locale):
    return {path.replace("{locale}", locale) for path in CATALOGUES}


def linguist_files():
    return set().union(*(locale_files(locale) for locale in LOCALES))


CLAIMED, RELEASED = "QA claim:", "QA claim released:"


def claim_line(text):
    """The `QA claim:` a comment makes: its first line, or the last line of a plan."""
    lines = (text or "").strip().split("\n")
    for line in (lines[0], lines[-1]):
        if line.startswith(CLAIMED):
            return line
    return None


def last_claim(story):
    """The latest `QA claim:` comment, or None once a release came after it."""
    for comment in reversed(story.get("comments") or []):
        if comment["text"].startswith(RELEASED):
            return None
        if claim_line(comment["text"]):
            return comment
    return None


def last_tester(story):
    """The tester whose claim on the story came last, from its `QA claim:` comments."""
    claim = last_claim(story)
    who = claimant(claim) if claim else None
    return who if who in TESTERS else None


def claimant(claim):
    """The name a `QA claim:` comment gives."""
    return claim_line(claim["text"]).split(":", 1)[1].split(",")[0].strip()


MANUAL_QA = "manual qa"
# Off while Soirely has no manual tester (owner, 10 Dec 2026): nothing is kept or planned for
# a person, and `manual qa` is not added. Set True to turn manual testing back on; a person
# then owes every story labelled `device owed`.
MANUAL_TESTING = False
# Added by a tester to a story that passed with a bullet only a real device can show.
DEVICE_OWED = "device owed"
# Set by the product manager on a story whose every AC bullet is in a design demo.
DEMO_ONLY = "demo only"


def is_person(name):
    return bool(name) and name.startswith("@")


def person_of(member, testers):
    """The listed tester whose Shortcut account wrote a comment, or None."""
    for name, entry in (testers or {}).items():
        if member and entry.get("member") == member:
            return name
    return None


def owner_of(story, testers):
    """The listed tester who owns the story, or None."""
    owners = set(story.get("owners") or [])
    for name, entry in (testers or {}).items():
        if entry.get("member") in owners:
            return name
    return None


def kept_for_person(story, testers):
    """A story a person tests, so no agent tester takes it, while manual testing is on."""
    return MANUAL_TESTING and held_for_person(story, testers)


def held_for_person(story, testers):
    """Labelled `manual qa`, owned by a listed tester, or under a person's claim."""
    claim = last_claim(story)
    return (MANUAL_QA in set(story.get("labels") or []) or bool(owner_of(story, testers))
            or bool(claim and is_person(claimant(claim))))


def planner(story):
    """The tester that wrote the plan behind a person's latest claim on the story."""
    claim = last_claim(story)
    if not claim or not is_person(claimant(claim)):
        return None
    by = author(claim["text"])
    return by if by in TESTERS else None


def may(role, command):
    return role in MAY.get(command, ())

