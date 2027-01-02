"""A worker run as `codex exec`: one process, its prompt on stdin, its events as JSON lines on
stdout, and its last message in a file. It never asks: `--approve-for-me` has Codex's own
reviewer answer what its sandbox holds back.

Codex writes a turn's tokens only as the turn ends, so nothing here can stop a run on its
spend; `machine.check` refuses a `maxBudgetUsd` on a Codex role."""

import json
import pathlib
import shlex
import subprocess
import time

from .. import machine

LAST_MESSAGE = "last.txt"
RULES = "soirely.rules"
REPORT_CHARS = 2000
# Where an account pays less for input it has sent before, and models.json names no price.
CACHED_INPUT = 0.1
# Every call sends the whole conversation again. Replayed over the runs of 1 and 2 Jan 2027, a
# summary at 80k saves the demo reviewer a quarter and costs no other role; at 60k the design
# lead pays more in summaries than it saves.
COMPACT_TOKENS = 80_000


def command(values, home, cwd, scratch, writable=()):
    """`writable` is every folder outside the checkout the run must write to: the queue's
    home, and the repository a role's worktree commits into."""
    argv = ["codex", "exec", "--json", "--approve-for-me", "--model", values["model"],
            "-c", f"model_reasoning_effort={json.dumps(values['effort'])}",
            "-c", "sandbox_workspace_write.network_access=true",
            "-c", f"model_auto_compact_token_limit={COMPACT_TOKENS}",
            "--cd", str(cwd), "--output-last-message", str(last_message(scratch))]
    for folder in dict.fromkeys(str(each) for each in (scratch, *writable)):
        argv += ["--add-dir", folder]
    # The prompt is read from stdin.
    argv.append("-")
    return argv, machine.codex_env(machine.expand(home))


def rules(sq, allowed=()):
    """What no worker may run, as Codex's rules write it, and then what the owner granted Codex
    outside its sandbox (`permissions.for_codex`). Held are the commands that start, stop and
    set up the agents, which need the owner at a keyboard. No path is ruled: the sandbox holds
    writes outside the checkout and the folders `command` names, but `--approve-for-me` lets
    Codex's reviewer let one through, so the owner's config is not guarded here."""
    from ..cli import OWNER_ONLY
    held = [[*start, command] for command in OWNER_ONLY
            for start in (["python3", str(sq)], [str(sq)], ["sq"])]
    held += [["just", "agents"], ["systemctl", "--user"], ["launchctl"]]
    return "".join(f'prefix_rule(pattern={json.dumps(words)}, decision="forbidden")\n'
                   for words in held) \
        + "".join(f'prefix_rule(pattern={json.dumps(words)}, decision="allow")\n'
                  for words in allowed)


def install_rules(home, sq, allowed=()):
    """Keeps the home's rules file as `rules` writes it, rewriting it only when it differs."""
    path = machine.expand(home) / "rules" / RULES
    text = rules(sq, allowed)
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


def thread(found):
    """The session's id from its opening event, or None until Codex has written it."""
    return next((event.get("thread_id") for event in found
                 if event["type"] == "thread.started"), None)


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
    session = thread(found)
    return {"result": report, "usage": used, "num_turns": len(turns), "duration_ms": None,
            "total_cost_usd": cost(used, model, known),
            "is_error": bool(failed) or not turns, "session": session}


FRESH_SECONDS = 60
HOME_FILES = ("auth.json", "config.toml")
# The plan's limits by the length of their window, as the logins page names Claude's.
WINDOWS = {300: "Session", 10080: "Week"}
_kept = {}


def installed(run=subprocess.run):
    """The Codex CLI's version, from `codex --version` (`codex-cli 0.172.0`), or None."""
    try:
        out = run(["codex", "--version"], capture_output=True, text=True, timeout=30).stdout
    except (OSError, subprocess.TimeoutExpired):
        return None
    return out.split()[-1] if out.strip() else None


def found(home=None):
    """The Codex homes in the home folder, whether or not a role uses them: `~/.codex`, and
    each `~/.codex-*` holding a login or a config."""
    home = pathlib.Path.home() if home is None else home
    return [path for path in [home / ".codex", *sorted(home.glob(".codex-*"))]
            if path.is_dir() and any((path / name).exists() for name in HOME_FILES)]


def folders(config, home=None):
    """`{home: [roles]}` for each Codex home on this machine: the ones its Codex roles run
    under, then the rest of the home folder's, with no roles."""
    held, seen = {}, {}
    for role in config.get("roles") or {}:
        folder = machine.codex_home(config, role)
        if folder and machine.settings(config, role).get("runtime") == "codex":
            folder = seen.setdefault(folder.resolve(), folder)
            held.setdefault(folder, []).append(role)
    for folder in found(home):
        if folder.resolve() not in seen:
            seen[folder.resolve()] = folder
            held[folder] = []
    return held


def forget(folder):
    """Has the home's login asked of Codex again at the next reading."""
    _kept.pop(pathlib.Path(folder), None)


def login_status(folder, run=subprocess.run):
    """`codex login status` for the home: whether it is logged in, and how it says so."""
    try:
        answer = run(["codex", "login", "status"], capture_output=True, text=True, timeout=20,
                     env=machine.codex_env(folder))
    except (OSError, subprocess.TimeoutExpired) as error:
        return {"error": f"codex login status failed ({error})"}
    said = ((answer.stdout or "") + (answer.stderr or "")).strip().splitlines()
    line = said[-1].strip() if said else f"codex login status exited {answer.returncode}"
    return {"logged_in": answer.returncode == 0 and line.lower().startswith("logged in"),
            "said": line}


def transcript(folder, session_id):
    """The session's file, which Codex keeps by the day it began."""
    found = sorted(machine.expand(folder).glob(f"sessions/*/*/*/rollout-*-{session_id}.jsonl"))
    return found[0] if found else None


def latest(folder):
    """The home's most recently written session file, or None."""
    files = list(machine.expand(folder).glob("sessions/*/*/*/rollout-*.jsonl"))
    return max(files, key=lambda path: path.stat().st_mtime) if files else None


def rate_limits(lines):
    """The plan and its limits as the session last heard them, or None."""
    for line in reversed(lines):
        payload = line.get("payload") or {}
        if line.get("type") == "event_msg" and payload.get("type") == "token_count" \
                and isinstance(payload.get("rate_limits"), dict):
            return payload["rate_limits"]
    return None


def plan_usage(folder, limit, read=None):
    """The plan usage the home's last session heard, shaped as the logins page shows
    Claude's: `{"read_at", "plan", "limits": [...]}`, or None. `limit` is `logins.limit`."""
    path = latest(folder)
    if path is None:
        return None
    heard = rate_limits((read or sessions_read)(path))
    if not heard:
        return None
    limits = []
    for key in ("primary", "secondary"):
        each = heard.get(key)
        if isinstance(each, dict):
            minutes = each.get("window_minutes")
            made = limit(WINDOWS.get(minutes, f"{minutes} min"), each.get("used_percent"), None)
            made["resets_at"] = each.get("resets_at")
            limits.append(made)
    return {"read_at": path.stat().st_mtime, "plan": heard.get("plan_type"), "limits": limits}


def sessions_read(path):
    from .. import sessions
    return sessions.read(path)


def logins(config, limit, run=subprocess.run, clock=time.monotonic, home=None):
    """One row per Codex home, shaped as a Claude login's row, each asked again at most
    every `FRESH_SECONDS`. Codex names no email and gives its login no end."""
    rows = []
    for folder, names in folders(config, home).items():
        at, said = _kept.get(folder, (None, None))
        if at is None or clock() - at >= FRESH_SECONDS:
            said = login_status(folder, run)
            _kept[folder] = (clock(), said)
        usage = plan_usage(folder, limit)
        plan = (usage or {}).get("plan")
        rows.append({"runtime": "codex", "folder": shown(folder), "roles": names,
                     "email": f"ChatGPT {plan}" if plan else "ChatGPT",
                     "logged_in": bool(said.get("logged_in")), "error": said.get("error"),
                     "expires_at": None, "plan": plan, "token": None, "usage": usage,
                     "usage_error": None})
    return rows


def shown(folder):
    home = pathlib.Path.home()
    return f"~/{folder.relative_to(home)}" if folder.is_relative_to(home) else str(folder)


def resume(run):
    """The command that continues the run's session in a terminal."""
    return (f"cd {shlex.quote(run['cwd'])} && CODEX_HOME="
            f"{shlex.quote(str(machine.expand(run['folder'])))} codex resume {run['session']}")


def item_text(item):
    return "\n".join(part.get("text") or "" for part in item.get("content") or []
                     if isinstance(part, dict)).strip()


def steps(lines, when, cut, limits):
    """The session in the order it happened, as `sessions.steps` gives Claude's: the prompt,
    what the agent wrote, and each command with its output. `limits` is the text, input and
    output lengths to cut at. Returns `(steps, tokens)`."""
    text_chars, input_chars, output_chars = limits
    found, tokens = [], {"output": 0, "context": 0}
    for line in lines:
        payload = line.get("payload") or {}
        if line.get("type") != "event_msg":
            continue
        at = when(line)
        if payload.get("type") == "token_count":
            info = payload.get("info") or {}
            tokens = {"output": (info.get("total_token_usage") or {}).get("output_tokens") or 0,
                      "context": (info.get("last_token_usage") or {}).get("input_tokens") or 0}
            continue
        item = payload.get("item")
        if payload.get("type") != "item_completed" or not isinstance(item, dict):
            continue
        kind = item.get("type")
        if kind in ("UserMessage", "AgentMessage", "Reasoning"):
            text, more = cut(item_text(item), text_chars)
            if text:
                found.append({"kind": ("prompt" if not found else "user") if kind == "UserMessage"
                              else "text" if kind == "AgentMessage" else "thinking",
                              "at": at, "text": text, "cut": more})
        elif kind == "CommandExecution":
            command = item.get("command")
            said = command[-1] if isinstance(command, list) and command else str(command or "")
            given, more = cut(said, input_chars)
            output, output_more = cut(item.get("aggregated_output") or "", output_chars)
            found.append({"kind": "tool", "at": at, "name": "exec", "shown": given,
                          "input": given, "input_cut": more, "output": output,
                          "output_cut": output_more, "done_at": at,
                          "error": item.get("exit_code") not in (0, None)})
        else:
            given, more = cut(json.dumps({key: value for key, value in item.items()
                                          if key not in ("type", "id")}, ensure_ascii=False,
                                         indent=1), input_chars)
            found.append({"kind": "tool", "at": at, "name": kind, "shown": given,
                          "input": given, "input_cut": more, "output": None})
    return found, tokens
