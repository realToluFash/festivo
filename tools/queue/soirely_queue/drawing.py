"""The designer's drawings, made unattended. A `claude -p` worker has no Artifact tool, so ux
lists what it could not draw (`sq ux to-draw`), and the manager draws the list one story at a
time in a background session (`claude --bg`), which has it. The session runs under ux's
Claude account, in ux's checkout. It ends with `sq ux drawn`, or `sq ux not-drawn` and why,
and the manager then closes it."""

import subprocess
import time

from . import background, machine, permissions, roles, runlog, store
from . import sessions as worker_sessions

WORKER = "ux-draw"
MAX_TRIES = 2
# How long a session that has said it is finished may take over its last message.
FINISH_SECONDS = 180
# How long one that ended on a question keeps the list waiting for the owner.
ANSWER_SECONDS = 600
UNATTENDED = """

You run unattended, started by sq: nobody answers here. Draw this one story, write its Design
section, and send it to Design Review as the skill's section 8 says. Ask `[pm]` on the story
about anything you cannot settle, as the skill says, and draw your proposal meanwhile.

`sq ux story sc-{story}` prints your checkpoint on it, if an earlier session left one: start from
that, and open only what changed since or what it leaves out. Before you end, save a new one with
`sq ux checkpoint sc-{story}`, for the session that draws the next round.

End with one of these two commands, then a short last message that asks nothing:

- `sq ux drawn sc-{story}` once it is in Design Review.
- `sq ux not-drawn sc-{story} --text "<what stopped you, and what would let it be drawn>"` if you
  cannot finish it. First ask whoever can settle it on the story, with `--to`. Do not wait for
  the answer: sq closes this session, and draws the story again once ux lists it with a new
  prompt."""


def environment(config, values):
    from .runner import command
    folder = machine.claude_dir(config, "ux")
    _, env = command(values, folder)
    env["SOIRELY_WORKER"] = WORKER
    return folder, env


def known(db, config, values, current, seen, folder):
    """The drawing with what the daemon now says of its session: its state, and once, its
    full id, under which `sq web` shows it as it shows a worker's."""
    state = seen.get("state") or seen.get("status")
    found = dict(current, state=state)
    if seen.get("sessionId") and not current.get("session_id"):
        found["session_id"] = seen["sessionId"]
        worker_sessions.begin(db, WORKER, {
            "at": current["at"], "role": "ux", "worker": WORKER, "item": None,
            "story": current["story_id"], "session": seen["sessionId"],
            "bg": current["session"], "model": values["model"], "effort": values["effort"],
            "folder": str(folder), "cwd": str(machine.checkout(config, "ux")),
            "account": machine.account(folder)})
    if found != current:
        store.set_meta(db, "drawing", found)
    return found, state


def start(drawing, values, home, config, cwd, run=subprocess.run, daemon=None):
    """`daemon`, the platform's, starts the account's daemon outside the tick's unit, whose
    end would otherwise take down every session of an account ux shares."""
    folder, env = environment(config, values)
    if daemon:
        daemon(env)
    allowed = permissions.for_role(permissions.applied(), "ux")
    denied = permissions.denied(home / "sq" / "sq", folder)
    # ux draws in the artifact, so its session is the one not kept to reading.
    argv, _ = background.command(
        values, folder, f"draw sc-{drawing['story_id']}",
        drawing["prompt"] + UNATTENDED.format(story=drawing["story_id"]), allowed, denied,
        extra={"SOIRELY_WORKER": WORKER}, read_only=False)
    return background.start(argv, cwd, env, run)


def said_finished(db, current, listed, now):
    """The drawing with its outcome, once its session has run `drawn` or `not-drawn`. It is
    kept, as ux may list the story again before the session has closed."""
    story = current["story_id"]
    why = (store.get_meta(db, "not_drawn") or {}).get(str(story))
    drew = story not in {d["story_id"] for d in listed}
    if current.get("outcome") or not (drew or why):
        return current
    found = dict(current, drew=drew, finishing=now,
                 outcome=f"drew sc-{story}" if drew else f"sc-{story} not drawn: {why}")
    store.set_meta(db, "drawing", found)
    return found


def finish(session, env, keep, run=subprocess.run):
    background.stop(session, env, run)
    if not keep:
        run(["claude", "rm", session], capture_output=True, env=env)


def tick(db, home, config, values, platform, now=None, say=print, run=subprocess.run):
    """One minute of the drawing: settle the session that is running, or start the next."""
    now = now or time.time()
    current = store.get_meta(db, "drawing")
    listed = store.drawings(db)
    if current:
        story = current["story_id"]
        folder, env = environment(config, values)
        seen = (background.listed(env, run) or {}).get(current["session"]) or {}
        current, state = known(db, config, values, current, seen, folder)
        limit = machine.minutes(values["maxRuntime"]) * 60
        current = said_finished(db, current, listed, now)
        if state != "blocked" and current.get("blocked_at"):
            current = dict(current, blocked_at=None)
            store.set_meta(db, "drawing", current)
        if current.get("outcome"):
            working = state not in (None, "blocked", *background.ENDED)
            if working and now - current["finishing"] < FINISH_SECONDS:
                return say(f"{WORKER}: sc-{story} is finishing")
            outcome, failed = current["outcome"], False
        elif state is None or state in background.ENDED:
            outcome, failed = f"sc-{story}: the session ended without `sq ux drawn`", True
        elif now - current["at"] > limit:
            outcome, failed = f"sc-{story}: stopped at its time limit", True
        elif state == "blocked":
            if not current.get("blocked_at"):
                current = dict(current, blocked_at=now)
                platform.notify("Soirely: a drawing waits for you",
                                f"sc-{story} is blocked: claude attach {current['session']}")
                store.set_meta(db, "drawing", current)
            if now - current["blocked_at"] < ANSWER_SECONDS:
                return say(f"{WORKER}: sc-{story} waits for you, "
                           f"claude attach {current['session']}")
            outcome, failed = f"sc-{story}: it asked something and nobody answered", True
        else:
            return say(f"{WORKER}: drawing sc-{story}")
        # One that did not draw is kept, so its conversation can be read with `claude attach`.
        finish(current["session"], env, keep=not current.get("drew"), run=run)
        begun = worker_sessions.current(db, WORKER) or {}
        begun = begun if begun.get("session") == current.get("session_id") else {}
        entry = {**begun, "at": current["at"], "role": "ux", "worker": WORKER, "item": None,
                 "story": story, "session": current.get("session_id") or current["session"],
                 "bg": current["session"], "exit": 1 if failed else 0,
                 "duration_ms": int((now - current["at"]) * 1000), "report": outcome}
        runlog.append(home, "ux", entry)
        if failed:
            tries = store.get_meta(db, "draw_tries") or {}
            tries[str(story)] = tries.get(str(story), 0) + 1
            store.set_meta(db, "draw_tries", tries)
            if tries[str(story)] >= MAX_TRIES:
                platform.notify("Soirely: a drawing failed twice",
                                f"{outcome}; it stays on the list for /soirely-designer")
        elif not current.get("drew"):
            platform.notify("Soirely: a drawing could not be made", outcome)
        store.set_meta(db, "drawing", None)
        return say(f"{WORKER}: {outcome}")
    tries = store.get_meta(db, "draw_tries") or {}
    held = store.get_meta(db, "not_drawn") or {}
    waiting = [d for d in listed if tries.get(str(d["story_id"]), 0) < MAX_TRIES
               and str(d["story_id"]) not in held
               and not roles.owner_draws(store.story(db, d["story_id"]))]
    if not waiting:
        return None
    drawing = waiting[0]
    cwd = machine.checkout(config, "ux")
    try:
        session = start(drawing, values, home, config, cwd, run,
                        daemon=getattr(platform, "claude_daemon", None))
    except (OSError, RuntimeError) as error:
        return say(f"error: {WORKER}: sc-{drawing['story_id']} did not start ({error})")
    store.set_meta(db, "drawing", {"story_id": drawing["story_id"], "session": session,
                                   "at": now})
    return say(f"{WORKER}: drawing sc-{drawing['story_id']} in session {session}")
