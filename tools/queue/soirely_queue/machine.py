"""What this machine runs: `agents.json`, read every minute, and checked before it is used.

Nothing here guesses. A role whose settings fail a check is refused with a reason, and the
roles beside it keep running."""

import functools
import json
import os
import pathlib
import re
import shutil
import socket
import subprocess
import sys

from . import roles, runtimes

HERE = pathlib.Path(__file__).resolve().parent
EXAMPLE = HERE.parent / "agents.example.json"
MODELS = HERE.parent / "models.json"
SETTINGS = ("model", "effort", "inboxEffort", "inboxBatch", "memoryMax", "maxRuntime",
            "maxBudgetUsd", "wakeEvery", "workers", "runtime", "compactTokens")
SIZE = re.compile(r"^\d+[KMG]$")
RUNTIME = re.compile(r"^(\d+)(m|h)$")
# Claude Code's own default folder, which keeps its account file beside it, not inside.
CLAUDE_DEFAULT = pathlib.Path("~/.claude").expanduser()
# Under everything in agents.json: a worker is never left without a time limit.
# Every Codex call sends the whole conversation again, so it is summarised at `compactTokens`.
# Replayed over the runs of 1 and 2 Jan 2027, 80k saves the demo reviewer a quarter and costs
# no other role; at 60k the design lead pays more in summaries than it saves.
BUILT_IN = {"maxRuntime": "90m", "wakeEvery": "3m", "workers": 1,
            "runtime": runtimes.CLAUDE, "compactTokens": 80_000}
# A run starts at about 23k, so a lower limit would have it summarise over and over.
LEAST_COMPACT_TOKENS = 40_000
# What every worker on the machine may use between them, the systemd slice's MemoryMax.
SLICE_MEMORY = "16G"


@functools.cache
def has_xcode():
    if not shutil.which("xcrun"):
        return False
    try:
        return subprocess.run(["xcrun", "simctl", "help"], capture_output=True,
                              timeout=20).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


class ConfigError(RuntimeError):
    pass


def machine_name(config):
    return config.get("machine") or socket.gethostname()


def config_dir():
    return pathlib.Path(os.environ.get("SOIRELY_CONFIG", "~/.config/soirely")).expanduser()


def path():
    return config_dir() / "agents.json"

TOKEN = "CLAUDE_CODE_OAUTH_TOKEN"
WEB_TOKEN = "SQ_WEB_TOKEN"


def env_file():
    return config_dir() / "env"


def load_env(path=None):
    """Sets each variable the env file holds and the environment lacks. systemd reads the
    file into the units; launchd has no such thing, so on a Mac sq reads it itself."""
    path = path or env_file()
    try:
        lines = path.read_text().splitlines()
    except OSError:
        return
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.removeprefix("export ").split("=", 1)
        value = value.strip()
        if len(value) > 1 and value[0] == value[-1] and value[0] in "'\"":
            value = value[1:-1]
        os.environ.setdefault(key.strip(), value)


def models():
    return json.loads(MODELS.read_text())


def load(at=None):
    at = at or path()
    if not at.exists():
        raise ConfigError(f"no {at}; run just agents setup")
    try:
        return json.loads(at.read_text())
    except json.JSONDecodeError as error:
        raise ConfigError(f"{at} is not valid JSON: {error}") from error


def save(config, at=None):
    at = at or path()
    at.parent.mkdir(parents=True, exist_ok=True)
    at.write_text(json.dumps(config, indent=2) + "\n")


def from_example():
    return json.loads(EXAMPLE.read_text())


def expand(value):
    return pathlib.Path(value).expanduser() if value else None


def nvm_node():
    """The bin folder of nvm's `default` node, or None. Read from nvm's files, since neither
    the manager nor launchd ever sources nvm, so its PATH holds no node to go by."""
    folder = pathlib.Path(os.environ.get("NVM_DIR") or "~/.nvm").expanduser()
    try:
        installed = [found.name for found in (folder / "versions" / "node").iterdir()
                     if (found / "bin" / "node").exists()]
    except OSError:
        return None
    wanted = "default"
    # An alias may name another (default -> lts/jod -> v22.x), as nvm's own lookup follows.
    for _ in range(5):
        alias = folder / "alias" / wanted
        if not alias.is_file():
            break
        wanted = alias.read_text().strip()
    if wanted == "default" or not wanted:
        return None
    wanted = "" if wanted in ("node", "stable") else wanted.lstrip("v")
    matching = [name for name in installed if not wanted or name.lstrip("v") == wanted
                or name.lstrip("v").startswith(wanted + ".")]
    if not matching:
        return None
    newest = max(matching, key=version_key)
    return folder / "versions" / "node" / newest / "bin"


def version_key(name):
    return tuple(int(part) if part.isdigit() else 0 for part in name.lstrip("v").split("."))


def wanted_node(config):
    """The node the main checkout's `.nvmrc` asks for, when it names a version number."""
    main = checkout(config, "dev")
    try:
        wanted = (main / ".nvmrc").read_text().strip().lstrip("v")
    except (OSError, TypeError):
        return None
    return wanted if re.fullmatch(r"\d+(\.\d+)*", wanted) else None


def node_version(node):
    try:
        stamp = pathlib.Path(node).resolve().stat().st_mtime
    except OSError:
        return None
    return _node_version(str(node), stamp)


@functools.lru_cache(maxsize=8)
def _node_version(node, stamp):
    try:
        said = subprocess.run([node, "--version"], capture_output=True, text=True,
                              timeout=10).stdout.strip().lstrip("v")
    except (OSError, subprocess.SubprocessError):
        return None
    return said if re.fullmatch(r"\d+(\.\d+)*", said) else None


def node_behind(config, node):
    """A warning when the node a worker runs is older than the main checkout's `.nvmrc`."""
    wanted = wanted_node(config)
    found = node_version(node) if wanted else None
    if not found or version_key(found) >= version_key(wanted):
        return None
    return (f"workers run node {found}, older than the {wanted} that .nvmrc asks for: "
            f"nvm install {wanted} && nvm alias default {wanted}")


def tool_folders():
    """What a worker's PATH carries ahead of the tools found by name: nvm's default node,
    first so that no other node shadows it, Maestro, which only a shell profile adds, and
    Docker.app's CLI, which only its installer's shell profile line adds."""
    found = [nvm_node(), pathlib.Path("~/.maestro/bin").expanduser(),
             pathlib.Path("~/.docker/bin").expanduser()]
    return [str(folder) for folder in found if folder and folder.is_dir()]


def workspace(config):
    return expand(config.get("workspace"))


def checkout(config, role, worker=None):
    """The role's checkout; a second worker and on works in one of its own beside it."""
    own = (config.get("roles", {}).get(role) or {}).get("checkout")
    root = workspace(config)
    if own:
        path = expand(own)
    elif not root:
        return None
    else:
        path = root / (config.get("mainCheckout") or "soirely") if role == "dev" \
            else root / f"soirely-{role}"
    if worker and worker != role:
        return path.with_name(f"{path.name}-{worker_number(worker)}")
    return path


def worker_names(role, count):
    """`pm`, then `pm-2`, `pm-3`: the first keeps the role's own name, unit and checkout."""
    return [role] + [f"{role}-{n}" for n in range(2, (count or 1) + 1)]


def worker_role(name):
    return name.split("-")[0]


def worker_number(name):
    return int(name.split("-")[1]) if "-" in name else 1


def claude_dir(config, role):
    """The Claude config folder a role's workers run under, and so the account: the role's
    own `claudeConfigDir`, then the machine's. `check` refuses a file with neither."""
    own = (config.get("roles", {}).get(role) or {}).get("claudeConfigDir")
    return expand(own or config.get("claudeConfigDir"))


def is_claude_default(folder):
    return folder.expanduser().resolve() == CLAUDE_DEFAULT.resolve()


def account_file(folder):
    return folder.parent / ".claude.json" if is_claude_default(folder) else folder / ".claude.json"


def token_name(folder):
    """The env file's variable for the folder's account: `~/.claude-soirely-3` reads
    `CLAUDE_CODE_OAUTH_TOKEN_CLAUDE_SOIRELY_3`."""
    return f"{TOKEN}_" + re.sub(r"[^A-Z0-9]+", "_", folder.name.upper()).strip("_")


def token_source(folder):
    """The variable holding the `claude setup-token` token the folder's workers sign in
    with, or None: the folder's own, then the plain one, which is every folder's."""
    return next((name for name in (token_name(folder), TOKEN) if os.environ.get(name)), None)


def account_env(folder, spare=False):
    """The environment a folder's Claude runs in: its workers' token (`token_source`) when
    the env file holds one, never another account's, and never `sq web`'s, which works its
    controls. A `spare` folder, one no role uses, gets only its own token, never the plain
    one every role's folder shares."""
    env = {key: value for key, value in os.environ.items()
           if not key.startswith(TOKEN) and key != WEB_TOKEN}
    source = token_name(folder) if spare else token_source(folder)
    if source and os.environ.get(source):
        env[TOKEN] = os.environ[source]
    env.pop("CLAUDE_CONFIG_DIR", None)
    if not is_claude_default(folder):
        env["CLAUDE_CONFIG_DIR"] = str(folder)
    return env


def account(folder):
    """Who the folder's workers run as, or None: `token` and the name it is filed under when
    the env file holds one, which Claude uses ahead of any login and which names no email,
    else the email of the account logged in there. No token is read."""
    source = token_source(folder)
    if source:
        return ("token " + source.removeprefix(f"{TOKEN}_")) if source != TOKEN else "token"
    try:
        data = json.loads(account_file(folder).read_text())
    except (OSError, json.JSONDecodeError):
        return None
    email = (data.get("oauthAccount") or {}).get("emailAddress")
    # On Linux the login itself is a file beside it; a Mac keeps it in the Keychain.
    if not email or (sys.platform != "darwin" and not (folder / ".credentials.json").exists()):
        return None
    return email


def codex_home(config, role):
    """The Codex home a role's workers run under, and so the ChatGPT login: the role's own
    `codexHome`, then the machine's, or None. `check` refuses a Codex role with neither."""
    own = (config.get("roles", {}).get(role) or {}).get("codexHome")
    return expand(own or config.get("codexHome"))


def codex_env(folder):
    """The environment a home's Codex runs in: no Claude token, and never `sq web`'s."""
    env = {key: value for key, value in os.environ.items()
           if not key.startswith(TOKEN) and key not in (WEB_TOKEN, "CLAUDE_CONFIG_DIR")}
    env["CODEX_HOME"] = str(folder)
    return env


def codex_account(folder):
    """Whether a login is kept in the Codex home, as a label for the run log, or None. The
    login's file is looked for and never read, so it names no email."""
    return "ChatGPT login" if (folder / "auth.json").is_file() else None


def uses_codex(config):
    """Whether any role listed on this machine is set to run on Codex."""
    return any(settings(config, role).get("runtime") == runtimes.CODEX
               for role in config.get("roles") or {} if role in roles.ROLES)


def run_folder(config, role, runtime):
    """The folder holding the account a role's workers run under."""
    return codex_home(config, role) if runtime == runtimes.CODEX else claude_dir(config, role)


def settings(config, role):
    """The built-in floor, then `defaults`, then the role's own starting values in `ROLES`
    (the testers' larger memory), then the role's entry in the file. A null is not set,
    at every level, so it never removes the floor."""
    merged = {key: BUILT_IN.get(key) for key in SETTINGS}
    merged.update({key: value for key, value in (config.get("defaults") or {}).items()
                   if key in SETTINGS and value is not None})
    merged.update({key: value for key, value in (roles.ROLES.get(role) or {}).items()
                   if key in SETTINGS})
    merged.update({key: value for key, value in (config.get("roles", {}).get(role) or {}).items()
                   if key in SETTINGS and value is not None})
    return merged


def effort_for(values, kind):
    """A comment run takes `inboxEffort` where it is set, and the role's `effort` where it is
    not. Every other kind of work takes `effort`."""
    if kind != "inbox":
        return values["effort"]
    return values.get("inboxEffort") or values["effort"]


def inbox_batch(values):
    """How many `inbox` items one run claims: `inboxBatch`, or one where it is unset."""
    return values.get("inboxBatch") or 1


def slice_memory(config):
    """`sliceMemoryMax`, or 16G when it is unset or not a size, which `check` reports."""
    value = config.get("sliceMemoryMax")
    return str(value) if value is not None and SIZE.match(str(value)) else SLICE_MEMORY


def minutes(runtime):
    number, unit = RUNTIME.match(runtime).groups()
    return int(number) * (60 if unit == "h" else 1)


def setting_problems(values, known, where):
    problems = []
    model, effort = values.get("model"), values.get("effort")
    engine = values.get("runtime") or runtimes.CLAUDE
    if engine not in runtimes.NAMES:
        problems.append(f"{where}: runtime {engine!r} is not one of "
                        f"{', '.join(runtimes.NAMES)}")
    elif model in known and model_runtime(known, model) != engine:
        problems.append(f"{where}: model {model} runs on {model_runtime(known, model)}, but "
                        f"runtime is {engine}; set the role's model to one of "
                        f"{', '.join(m for m in known if model_runtime(known, m) == engine)}")
    if not model:
        problems.append(f"{where}: no model; the default belongs in defaults.model")
    elif model not in known:
        problems.append(f"{where}: model {model!r} is not one sq accepts: "
                        f"{', '.join(known)} (tools/queue/models.json)")
    if not effort:
        problems.append(f"{where}: no effort; the default belongs in defaults.effort")
    elif model in known and effort not in known[model]["efforts"]:
        problems.append(f"{where}: effort {effort!r} is not one {model} takes: "
                        f"{', '.join(known[model]['efforts'])}")
    inbox = values.get("inboxEffort")
    if inbox is not None and model in known and inbox not in known[model]["efforts"]:
        problems.append(f"{where}: inboxEffort {inbox!r} is not one {model} takes: "
                        f"{', '.join(known[model]['efforts'])}")
    memory = values.get("memoryMax")
    if memory is not None and not SIZE.match(str(memory)):
        problems.append(f"{where}: memoryMax {memory!r} is not a size such as 3G")
    runtime = values.get("maxRuntime")
    if runtime is not None and not RUNTIME.match(str(runtime)):
        problems.append(f"{where}: maxRuntime {runtime!r} is not a time such as 90m")
    every = values.get("wakeEvery")
    if every is not None and (not RUNTIME.match(str(every)) or not minutes(str(every))):
        problems.append(f"{where}: wakeEvery {every!r} is not a time such as 3m or 1h")
    workers = values.get("workers")
    if workers is not None and (isinstance(workers, bool) or not isinstance(workers, int)
                                or workers < 1):
        problems.append(f"{where}: workers {workers!r} is not a whole number from 1")
    batch = values.get("inboxBatch")
    if batch is not None and (isinstance(batch, bool) or not isinstance(batch, int) or batch < 1):
        problems.append(f"{where}: inboxBatch {batch!r} is not a whole number from 1")
    compact = values.get("compactTokens")
    if compact is not None and (isinstance(compact, bool) or not isinstance(compact, int)
                                or compact < LEAST_COMPACT_TOKENS):
        problems.append(f"{where}: compactTokens {compact!r} is not a whole number from "
                        f"{LEAST_COMPACT_TOKENS}")
    budget = values.get("maxBudgetUsd")
    if budget is not None and (isinstance(budget, bool) or not isinstance(budget, (int, float))
                               or budget <= 0):
        problems.append(f"{where}: maxBudgetUsd {budget!r} is not a positive number")
    elif budget is not None and engine == runtimes.CODEX:
        problems.append(f"{where}: maxBudgetUsd is set, but Codex reports a run's tokens only "
                        "as it ends, so no run can be stopped on its spend; set it to null")
    return problems


def model_runtime(known, model):
    return known[model].get("runtime", runtimes.CLAUDE)


def manual_testers(config=None):
    """`manualTesters`: each person who tests, by Shortcut mention name, with the machine
    their stack runs on and their Shortcut member id. Empty when the file has none; an entry
    that is not an object is left out, and `tester_problems` names it."""
    if config is None:
        try:
            config = load()
        except ConfigError:
            return {}
    testers = config.get("manualTesters")
    if not isinstance(testers, dict):
        return {}
    return {name: entry for name, entry in testers.items() if isinstance(entry, dict)}


def tester_problems(config):
    """What is wrong with each `manualTesters` entry, one line each."""
    testers = config.get("manualTesters")
    if testers is None:
        return []
    where = f"manualTesters in {path()}"
    if not isinstance(testers, dict):
        return [f"{where} is not an object of \"@name\": {{\"machine\", \"member\"}}"]
    problems = []
    for name, entry in testers.items():
        if not roles.PERSON.fullmatch(name):
            problems.append(f"{where}: {name!r} is not a Shortcut mention name such as @name")
        if not isinstance(entry, dict):
            problems.append(f"{where}: {name} is not an object with machine and member")
            continue
        for key in ("machine", "member"):
            if not isinstance(entry.get(key), str) or not entry[key].strip():
                problems.append(f"{where}: {name} has no {key}")
    return problems


def emulator_host_problem(config, role):
    """`emulatorHost` puts a tester's emulator on another computer: an ssh destination, or an
    object with `ssh` and, optionally, `name`, `sdk` and `gpu`. scripts/qa-env.mjs reads it."""
    value = (config.get("roles", {}).get(role) or {}).get("emulatorHost")
    if value is None:
        return None
    if role not in roles.TESTERS:
        return f"emulatorHost is set on {role}, which runs no emulator; only a tester's is read"
    entry = {"ssh": value} if isinstance(value, str) else value
    if not isinstance(entry, dict) or not isinstance(entry.get("ssh"), str) \
            or not entry["ssh"].strip():
        return (f"emulatorHost of {role} is {value!r}: an ssh destination such as "
                '"me@laptop", or {"ssh": "me@laptop", "name": "laptop"}')
    unknown = sorted(set(entry) - {"ssh", "name", "sdk", "gpu"})
    if unknown:
        return f"emulatorHost of {role} has {', '.join(unknown)}: only ssh, name, sdk and gpu"
    return None


def left_alone(config):
    """The Claude config folders `ignoredClaudeDirs` names: an account sq must never touch,
    so no role runs under one and `sq web` neither lists it nor reads its login or usage."""
    named = config.get("ignoredClaudeDirs")
    return {expand(value).resolve() for value in (named if isinstance(named, list) else [])
            if isinstance(value, str) and value.strip()}


def no_login(folder):
    """Why a role cannot run under a Claude config folder no account is logged in to."""
    login = "claude" if is_claude_default(folder) else f"CLAUDE_CONFIG_DIR={folder} claude"
    return (f"no Claude login in {folder}: run {login}, then /login with the account this "
            f"role should use, or set {token_name(folder)} in the env file")


def no_codex_login(folder):
    return (f"no Codex login in {folder}: run CODEX_HOME={folder} codex login with the "
            "ChatGPT account this role should use")


def check(config, known=None, logged_in=account, codex_logged_in=codex_account):
    """`(errors, refused, ready)`: errors stop every role, refused names each role that
    cannot run and why, ready holds each runnable role's merged settings."""
    known = known or models()
    errors, refused, ready = [], {}, {}
    if not workspace(config):
        errors.append(f"no workspace in {path()}; run just agents setup")
    listed = config.get("roles") or {}
    unknown = [role for role in listed if role not in roles.ROLES]
    if unknown:
        errors.append(f"unknown role {', '.join(unknown)} in {path()}: "
                      f"one of {', '.join(roles.ROLES)}")
    if "ops" not in listed:
        # A refusal, not an error: an older file must not stop the self-update that fixes it.
        refused["ops"] = (f"not listed in {path()}: every machine runs ops, for its own disk, "
                          f"Docker, stacks and manager (ops@{machine_name(config)})")
    defaults = config.get("defaults") or {}
    if not config.get("claudeConfigDir"):
        errors.append(f"no claudeConfigDir in {path()}: the Claude config folder the workers "
                      "use, ~/.claude (Claude's own) unless this machine keeps them apart")
    missing = [key for key in ("model", "effort") if not defaults.get(key)]
    if missing:
        errors.append(f"no default {' or '.join(missing)} in {path()}: defaults.model and "
                      "defaults.effort, claude-opus-5-6 and medium unless the owner chose "
                      "otherwise")
    if config.get("onVersionDrift") not in (None, "warn", "stop"):
        errors.append(f"onVersionDrift is {config['onVersionDrift']!r} in {path()}: "
                      "warn or stop")
    for name in ("dailyBudgetUsd", "minFreeGb"):
        value = config.get(name)
        if value is not None and (isinstance(value, bool) or not isinstance(value, (int, float))
                                  or value < 0):
            errors.append(f"{name} is {value!r} in {path()}: a number, or null")
    limit = config.get("sliceMemoryMax")
    if limit is not None and not SIZE.match(str(limit)):
        errors.append(f"sliceMemoryMax is {limit!r} in {path()}: a size such as 28G, or null")
    profiles = config.get("chromeProfiles")
    if profiles is not None and not (isinstance(profiles, dict) and all(
            isinstance(key, str) and isinstance(value, str) for key, value in profiles.items())):
        errors.append(f"chromeProfiles is {profiles!r} in {path()}: an account's email to "
                      "its Chrome profile folder, such as {\"qa@example.com\": \"Profile 3\"}")
    ignored = config.get("ignoredClaudeDirs")
    if ignored is not None and not (isinstance(ignored, list) and all(
            isinstance(value, str) and value.strip() for value in ignored)):
        errors.append(f"ignoredClaudeDirs is {ignored!r} in {path()}: a list of the Claude "
                      "config folders sq leaves alone, such as [\"~/.claude-work\"]")
    alone = left_alone(config)
    for role in listed:
        if role in unknown:
            continue
        values = settings(config, role)
        problems = setting_problems(values, known, role)
        if problems:
            refused[role] = "; ".join(problems)
            continue
        if values["runtime"] != runtimes.CODEX and \
                (listed[role] or {}).get("compactTokens") is not None:
            refused[role] = ("compactTokens is set on it, but it runs on claude, which has no "
                             "such limit; set it to null")
            continue
        if values["runtime"] == runtimes.CODEX and role == "ux":
            refused[role] = ("runtime is codex, but ux draws on the design board, which "
                             "Codex cannot")
            continue
        if (values.get("workers") or 1) > 1 and role not in roles.PARALLEL:
            refused[role] = (f"workers is {values['workers']}, but {role} keeps one stack, so "
                             f"runs one worker; only {', '.join(roles.PARALLEL)} run more")
            continue
        host = emulator_host_problem(config, role)
        if host:
            refused[role] = host
            continue
        place = checkout(config, role)
        if place and not place.exists():
            refused[role] = f"no checkout at {place}"
            continue
        if values["runtime"] == runtimes.CODEX:
            folder = codex_home(config, role)
            if not folder:
                refused[role] = (f"runtime is codex, but {path()} has no codexHome for it: "
                                 "the Codex home its workers sign in under, the role's own "
                                 "or the machine's")
                continue
            if not codex_logged_in(folder):
                refused[role] = no_codex_login(folder)
                continue
            ready[role] = values
            continue
        folder = claude_dir(config, role)
        if folder and folder.resolve() in alone:
            refused[role] = (f"{folder} is in ignoredClaudeDirs, which sq leaves alone: "
                             "give the role another claudeConfigDir")
            continue
        if folder and not logged_in(folder):
            refused[role] = no_login(folder)
            continue
        ready[role] = values
    return errors, refused, ready


def reads_board(role):
    """A `background` role reads the design board, with the Artifact tool only Claude has."""
    return bool(roles.ROLES[role].get("background"))


def price_note(role, model, config, known=None):
    """A line when a role runs dearer than the default, so the choice is always deliberate."""
    known = known or models()
    default = (config.get("defaults") or {}).get("model")
    if model == default or model not in known or default not in known:
        return None
    if not (known[model].get("usdPerMillion") and known[default].get("usdPerMillion")):
        return None
    ratio = known[model]["usdPerMillion"]["output"] / known[default]["usdPerMillion"]["output"]
    if ratio <= 1:
        return None
    return f"{role} runs {model}, {ratio:g}× the default per token"


def free_gb(config):
    root = workspace(config)
    while root and not root.exists():
        root = root.parent
    return shutil.disk_usage(root or pathlib.Path.home()).free / 1e9


def suggested_workspace():
    projects = pathlib.Path("~/Projects").expanduser()
    return "~/Projects" if projects.exists() else "~/soirely"


def ask_workspace(config, ask=input, say=print):
    """Asks once, checks the answer, and saves it. Only for a command the owner runs."""
    count = max(len(config.get("roles") or {}), 1)
    while True:
        default = suggested_workspace()
        answer = ask(f"Where should the agents' checkouts live? [{default}]: ").strip() or default
        place = expand(answer)
        if not place.exists():
            if ask(f"  {place} does not exist. Create it? [Y/n] ").strip().lower() in ("n", "no"):
                continue
            place.mkdir(parents=True)
        if not os.access(place, os.W_OK):
            say(f"  {place} cannot be written to; choose another.")
            continue
        free = shutil.disk_usage(place).free / 1e9
        say(f"  Role checkouts will be created here as soirely-<role>, for the {count} roles "
            f"in this file (about 1 GB each, {free:.0f} GB free).")
        if free < count:
            say(f"  That is not enough room for {count} checkouts; choose another.")
            continue
        if ask(f'  Save "workspace": "{answer}" and continue? [Y/n] ').strip().lower() \
                in ("n", "no"):
            continue
        config["workspace"] = answer
        save(config)
        return config
