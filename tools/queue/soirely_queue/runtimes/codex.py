"""A worker run as `codex exec`: one process, its prompt on stdin, its events as JSON lines on
stdout, and its last message in a file. It never asks: `--approve-for-me` has Codex's own
reviewer answer what its sandbox holds back.

Codex writes a turn's tokens only as the turn ends, so nothing here can stop a run on its
spend; `machine.check` refuses a `maxBudgetUsd` on a Codex role."""

import json
import pathlib

from .. import machine

LAST_MESSAGE = "last.txt"
RULES = "soirely.rules"
REPORT_CHARS = 2000
# Where an account pays less for input it has sent before, and models.json names no price.
CACHED_INPUT = 0.1


def command(values, home, cwd, scratch, writable=()):
    """`writable` is every folder outside the checkout the run must write to: the queue's
    home, and the repository a role's worktree commits into."""
    argv = ["codex", "exec", "--json", "--approve-for-me", "--model", values["model"],
            "-c", f"model_reasoning_effort={json.dumps(values['effort'])}",
            "-c", "sandbox_workspace_write.network_access=true",
            "--cd", str(cwd), "--output-last-message", str(last_message(scratch))]
    for folder in dict.fromkeys(str(each) for each in (scratch, *writable)):
        argv += ["--add-dir", folder]
    # The prompt is read from stdin.
    argv.append("-")
    return argv, machine.codex_env(machine.expand(home))


def rules(sq):
    """What no worker may run, as Codex's rules write it: the commands that start, stop and
    set up the agents, which need the owner at a keyboard. No path is ruled: the sandbox holds
    writes outside the checkout and the folders `command` names, but `--approve-for-me` lets
    Codex's reviewer let one through, so the owner's config is not guarded here."""
    from ..cli import OWNER_ONLY
    held = [[*start, command] for command in OWNER_ONLY
            for start in (["python3", str(sq)], [str(sq)], ["sq"])]
    held += [["just", "agents"], ["systemctl", "--user"], ["launchctl"]]
    return "".join(f'prefix_rule(pattern={json.dumps(words)}, decision="forbidden")\n'
                   for words in held)


def install_rules(home, sq):
    """Keeps the home's rules file as `rules` writes it, rewriting it only when it differs."""
    path = machine.expand(home) / "rules" / RULES
    text = rules(sq)
    try:
        if path.read_text() == text:
            return path
    except OSError:
        pass
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    return path


def last_message(scratch):
    return pathlib.Path(scratch) / LAST_MESSAGE


def events(stdout):
    found = []
    for line in (stdout or "").splitlines():
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(event, dict) and isinstance(event.get("type"), str):
            found.append(event)
    return found


def answered(lines):
    """Whether the run's turn has ended, as `run_until_done` asks of each new stretch."""
    return any(event["type"] == "turn.completed" for event in events("".join(lines)))


def failure(event):
    """What a failed turn or a stream error said, or None for any other event."""
    if event["type"] != "error" and not event["type"].endswith(".failed"):
        return None
    said = event.get("message") or (event.get("error") or {})
    if isinstance(said, dict):
        said = said.get("message")
    return str(said or event["type"])


def usage(turns):
    """The run's tokens under the names the run log keeps for Claude's. Codex counts what it
    read from its cache inside `input_tokens`; the log keeps the two apart."""
    total = {"input_tokens": 0, "output_tokens": 0, "cache_read_input_tokens": 0,
             "cache_creation_input_tokens": 0}
    for turn in turns:
        used = turn.get("usage") or {}
        cached = used.get("cached_input_tokens") or 0
        total["input_tokens"] += max((used.get("input_tokens") or 0) - cached, 0)
        total["cache_read_input_tokens"] += cached
        total["cache_creation_input_tokens"] += used.get("cache_write_input_tokens") or 0
        total["output_tokens"] += used.get("output_tokens") or 0
    return total


def cost(used, model, known=None):
    """What the tokens would cost at the model's prices in models.json, or None when it
    names none. A ChatGPT plan is not billed by the run, so this is a measure, not a bill."""
    prices = (known or machine.models()).get(model, {}).get("usdPerMillion")
    if not prices:
        return None
    given, made = prices["input"] / 1e6, prices["output"] / 1e6
    cached = prices["cachedInput"] / 1e6 if prices.get("cachedInput") is not None \
        else given * CACHED_INPUT
    return round((used["input_tokens"] + used["cache_creation_input_tokens"]) * given
                 + used["cache_read_input_tokens"] * cached
                 + used["output_tokens"] * made, 6)


def summary(stdout, stderr, last, model, known=None):
    """The run's result, shaped as `claude -p` writes one, with the session's id beside it.
    `last` is the last-message file's text, or None when the run wrote none."""
    found = events(stdout)
    turns = [event for event in found if event["type"] == "turn.completed"]
    failed = next(filter(None, map(failure, reversed(found))), None)
    messages = [event["item"].get("text") for event in found
                if event["type"] == "item.completed"
                and (event.get("item") or {}).get("type") == "agent_message"]
    report = (last or "").strip() or next(filter(None, reversed(messages)), None)
    if not report:
        report = failed or (stdout or stderr or "")[-REPORT_CHARS:] or None
    used = usage(turns)
    session = next((event.get("thread_id") for event in found
                    if event["type"] == "thread.started"), None)
    return {"result": report, "usage": used, "num_turns": len(turns), "duration_ms": None,
            "total_cost_usd": cost(used, model, known),
            "is_error": bool(failed) or not turns, "session": session}
