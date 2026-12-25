"""What a worker's run leaves running once it has ended (sc-28504). Every process a run's
session starts carries `SQ_RUN_DIR`, the run's scratch folder, in its environment, whatever
its parent is now: a `-p` session's background shell reparented to systemd, a `--bg`
session's under the account's daemon, a `bash -c` wrapper whose command line names nothing.
The scratch folder goes when the run ends, so a marked process whose folder is gone has
outlived its run.

The Mac shows no reader an Apple program's environment, so a leftover `sleep`, `zsh` or
`caffeinate` carries the mark unseen (sc-161330). There every zsh and bash a run starts writes
its pid to the run's record as it starts, and the processes in a session or process group one
of those shells led are the run's too."""

import glob
import os
import pathlib
import re
import signal
import subprocess
import sys
import tempfile
import time

MARK = "SQ_RUN_DIR"
SHELLS = "SQ_RUN_SHELLS"
# The run's shells read these at start: zsh from $ZDOTDIR, a non-interactive bash from
# $BASH_ENV. Each then reads the owner's own file, which SQ_ZDOTDIR and SQ_BASH_ENV name.
ZSH_FILES = (".zprofile", ".zshrc", ".zlogin", ".zlogout")
ZSHENV = f"""if [[ -f ${SHELLS} ]]; then print -r -- $$ >>${SHELLS}; fi 2>/dev/null
if [[ -r ${{SQ_ZDOTDIR:-$HOME}}/.zshenv ]]; then source ${{SQ_ZDOTDIR:-$HOME}}/.zshenv; fi
"""
BASH_ENV = f"""if [ -f "${SHELLS}" ]; then echo $$ >>"${SHELLS}"; fi 2>/dev/null
if [ -n "$SQ_BASH_ENV" ]; then . "$SQ_BASH_ENV"; fi
"""
RUN_KEYS = (MARK, SHELLS, "ZDOTDIR", "SQ_ZDOTDIR", "BASH_ENV", "SQ_BASH_ENV")
GRACE_SECONDS = 5
# A task's output past this is a loop writing errors, as on 2 Nov, not a build log.
TASK_OUTPUT_LIMIT = 1 << 30
MAC_MARK = re.compile(rf"(?:^|\s){MARK}=(\S+)")
# Servers a run starts on demand that every other run then shares: the adb server, the Gradle
# and Kotlin daemons, the account's Claude daemon. They carry the mark of whichever run started
# them, and are never that run's own.
SHARED = re.compile(r"fork-server|GradleDaemon|KotlinCompileDaemon|claude\s+daemon")


def marked(platform=sys.platform, proc="/proc", run=subprocess.run):
    """`{pid: run folder}` for every process of this user that carries the mark."""
    found = {}
    if platform == "darwin":
        # `ps -E` appends each process's environment to its command, for our own processes.
        out = run(["ps", "-E", "-ww", "-U", str(os.getuid()), "-o", "pid=,command="],
                  capture_output=True, text=True).stdout
        for line in out.splitlines():
            pid, _, rest = line.strip().partition(" ")
            hit = MAC_MARK.search(rest)
            if pid.isdigit() and hit and not SHARED.search(rest):
                found[int(pid)] = hit.group(1)
        return found
    prefix = f"{MARK}=".encode()
    for path in glob.glob(f"{proc}/[0-9]*/environ"):
        try:
            data = pathlib.Path(path).read_bytes()
        except OSError:
            continue
        for pair in data.split(b"\0"):
            if pair.startswith(prefix):
                if shared(path):
                    break
                found[int(path.split("/")[-2])] = pair[len(prefix):].decode(errors="replace")
                break
    return found


def run_env(run_dir, platform=sys.platform, environ=None, now=time.time):
    """The variables a run's session is started with. On the Mac they also make each shell
    the run starts write its pid to the run's record, which this begins."""
    env = {MARK: str(run_dir)}
    if platform != "darwin":
        return env
    environ = os.environ if environ is None else environ
    shell = pathlib.Path(run_dir).parent.parent / "shell"
    shell.mkdir(parents=True, exist_ok=True)
    files = {".zshenv": ZSHENV, "bash_env": BASH_ENV}
    files.update({name: f"if [[ -r ${{SQ_ZDOTDIR:-$HOME}}/{name} ]]; then "
                        f"source ${{SQ_ZDOTDIR:-$HOME}}/{name}; fi\n" for name in ZSH_FILES})
    for name, text in files.items():
        if not (shell / name).exists() or (shell / name).read_text() != text:
            # Runs starting together on the Mac read these while another writes them.
            fd, temp = tempfile.mkstemp(dir=shell, prefix=f".{name}.")
            with os.fdopen(fd, "w") as out:
                out.write(text)
            os.replace(temp, shell / name)
    path = record(run_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"start {int(now())}\n")
    env.update({"ZDOTDIR": str(shell), "SQ_ZDOTDIR": environ.get("ZDOTDIR", ""),
                "BASH_ENV": str(shell / "bash_env"), "SQ_BASH_ENV": environ.get("BASH_ENV", ""),
                SHELLS: str(path)})
    return env


def record(run_dir):
    """Where a run's shells write their pids: beside its scratch folder, so it outlasts it."""
    run_dir = pathlib.Path(run_dir)
    return run_dir.with_name(f"{run_dir.name}.shells")


def read_record(path):
    """`(start, end or None, the shells' pids)`."""
    start, end, shells = 0, None, set()
    try:
        lines = pathlib.Path(path).read_text().splitlines()
    except OSError:
        return start, end, shells
    for line in lines:
        word, _, value = line.strip().partition(" ")
        if word.isdigit():
            shells.add(int(word))
        elif word in ("start", "end") and value.isdigit():
            start, end = (int(value), end) if word == "start" else (start, int(value))
    return start, end, shells


def processes(run=subprocess.run, sid=os.getsid):
    """`{pid: (process group, session, seconds running, command)}` for this user's processes."""
    out = run(["ps", "-ww", "-U", str(os.getuid()), "-o", "pid=,pgid=,etime=,command="],
              capture_output=True, text=True).stdout
    found = {}
    for line in out.splitlines():
        parts = line.split(None, 3)
        if len(parts) < 3 or not (parts[0].isdigit() and parts[1].isdigit()):
            continue
        try:
            session = sid(int(parts[0]))
        except OSError:
            session = None
        found[int(parts[0])] = (int(parts[1]), session, elapsed(parts[2]),
                                parts[3] if len(parts) > 3 else "")
    return found


def in_sessions(records, platform=sys.platform, table=processes, now=time.time):
    """`{pid: run folder}` for every process one of a run's shells is, or led as its session or
    process group, started between the run's start and its end. A pid a shell had is taken
    again by another process only once that shell is gone, so a process started outside the
    run's time is never counted, whatever pid it was given."""
    if platform != "darwin":
        return {}
    found, rows, moment = {}, None, now()
    for path in records:
        start, end, shells = read_record(path)
        if not shells:
            continue
        rows = table() if rows is None else rows
        folder = str(pathlib.Path(path).with_name(pathlib.Path(path).name[:-len(".shells")]))
        for pid, (group, session, age, command) in rows.items():
            began = moment - age
            if ({pid, group, session} & shells and start - 2 <= began <= (end or moment) + 2
                    and not SHARED.search(command)):
                found[pid] = folder
    return found


def close(run_dir, sessions=in_sessions, now=time.time):
    """At a run's end: its record goes once nothing in it is running, and otherwise keeps the
    end, for the tick to find what is left."""
    path = record(run_dir)
    if not path.exists():
        return
    if sessions([path]):
        with path.open("a") as out:
            out.write(f"end {int(now())}\n")
    else:
        path.unlink(missing_ok=True)


def prune(home, sessions=in_sessions):
    """Drops the record of every ended run that has nothing left running."""
    for path in (pathlib.Path(home) / "scratch").glob("*.shells"):
        if not path.with_name(path.name[:-len(".shells")]).exists() and not sessions([path]):
            path.unlink(missing_ok=True)


def shared(environ_path):
    try:
        command = pathlib.Path(environ_path).with_name("cmdline").read_bytes()
    except OSError:
        return False
    return bool(SHARED.search(command.replace(b"\0", b" ").decode(errors="replace")))


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def signal_all(pids, sig):
    for pid in pids:
        try:
            os.kill(pid, sig)
        except (ProcessLookupError, PermissionError):
            pass


def stop(pids, sleep=time.sleep):
    """TERM, then KILL whatever is still up after the grace. Never this process."""
    pids = [pid for pid in pids if pid != os.getpid()]
    signal_all(pids, signal.SIGTERM)
    for _ in range(GRACE_SECONDS * 10):
        if not any(alive(pid) for pid in pids):
            return pids
        sleep(0.1)
    signal_all([pid for pid in pids if alive(pid)], signal.SIGKILL)
    return pids


def stop_run(run_dir, find=marked, sleep=time.sleep, sessions=in_sessions):
    """Ends every process the run started. Returns their pids."""
    pids = {pid for pid, folder in find().items() if folder == str(run_dir)}
    if record(run_dir).exists():
        pids |= set(sessions([record(run_dir)]))
    return stop(sorted(pids), sleep)


def ages(run=subprocess.run):
    """`{pid: seconds running}`, from `ps` on both Linux and the Mac."""
    out = run(["ps", "-A", "-o", "pid=,etime="], capture_output=True, text=True).stdout
    return {int(parts[0]): elapsed(parts[1]) for parts in map(str.split, out.splitlines())
            if len(parts) == 2 and parts[0].isdigit()}


def elapsed(etime):
    """Seconds from `ps`'s `[[dd-]hh:]mm:ss`."""
    days, _, clock = etime.rpartition("-")
    seconds = 0
    for part in clock.split(":"):
        seconds = seconds * 60 + int(part)
    return seconds + int(days or 0) * 86400


def ended(home, find=marked, age=ages, sessions=in_sessions):
    """Every process still running from a run that has ended: `{pid, worker, item, age}`."""
    scratch = pathlib.Path(home) / "scratch"
    every = dict(find())
    every.update(sessions([path for path in scratch.glob("*.shells")
                           if not path.with_name(path.name[:-len(".shells")]).exists()]))
    left = {pid: pathlib.Path(folder) for pid, folder in every.items()
            if pathlib.Path(folder).parent == scratch and not pathlib.Path(folder).exists()}
    seconds = age() if left else {}
    found = []
    for pid, folder in sorted(left.items()):
        worker, _, item = folder.name.rpartition("-")
        found.append({"pid": pid, "worker": worker, "item": item, "age": seconds.get(pid)})
    return found


def temp_roots():
    """Claude's own temporary folders: `/tmp` on Linux, `$TMPDIR` on the Mac."""
    return sorted({f"/tmp/claude-{os.getuid()}",
                   os.path.join(tempfile.gettempdir(), f"claude-{os.getuid()}")})


def task_folders(session, roots=None):
    return [path for root in roots or temp_roots()
            for path in glob.glob(os.path.join(root, "*", glob.escape(session), "tasks"))]


def oversized(roots=None, limit=TASK_OUTPUT_LIMIT):
    """Every task-output file past the limit: `(path, bytes)`."""
    found = []
    for root in roots or temp_roots():
        for path in glob.glob(os.path.join(root, "*", "*", "tasks", "*")):
            try:
                size = os.path.getsize(path)
            except OSError:
                continue
            if size > limit:
                found.append((path, size))
    return found


def describe(left):
    age = left["age"]
    told = f"{age // 3600}h{age % 3600 // 60:02d}m" if age is not None else "unknown age"
    return f"pid {left['pid']} from {left['worker']} item {left['item']}, running {told}"
