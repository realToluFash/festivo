"""ops@<machine>: the work only this machine can see. Every machine runs it, whichever
machine holds ops' shared duties, and it never touches another computer.

The checks run in the minute, with no model. Each finding becomes an ops work item of kind
`machine`, which this machine's ops takes even while another machine holds the ops lease."""

import collections
import fnmatch
import json
import os
import pathlib
import re
import shutil
import stat
import subprocess
import sys
import time
import urllib.error
import urllib.request

from . import checkout, desktop, machine, roles as R, store, sync

DOCKER_EVERY_SECONDS = 30 * 60
# About 8s on a healthy daemon; a hung one is asked again in half an hour, not waited on.
DOCKER_SECONDS = 20
BUILD_CACHE_GB = 20
DOCKER_FULL_SHARE = 0.1
SWEEP_SECONDS = 24 * 60 * 60
STACK_SECONDS = 30
SIZE = re.compile(r"([\d.]+)\s*([kMGT]?B)", re.I)
UNITS = {"b": 1e-9, "kb": 1e-6, "mb": 1e-3, "gb": 1, "tb": 1e3}
SCRATCH_DAYS = 3
BATCH_DAYS = 1
BATCH_FLOWS = ".batch"
SMALL_DAYS = 14
SMALL_BYTES = 1_000_000
RECENT_SECONDS = 60 * 60
NEVER_SWEPT = "untracked-before-main-"
MAESTRO_LOG = "maestro.log"
# Every log Maestro's --debug-output writes beside its screenshots (sc-64887).
MAESTRO_LOGS = (MAESTRO_LOG, "device-simulator.log", "device-logcat.txt", "device-xctest.log",
                "xctest_runner_*.log")
MAESTRO_RUNS = pathlib.Path(".maestro", "tests")
SIMULATOR_LOGS = pathlib.Path("data", "var", "db", "diagnostics")
SIMULATOR_LOG_BYTES = 500_000_000
SIMCTL_SECONDS = 20
HARNESS = ("bin", "state.json")
SWEPT_INSIDE = {"release": ("installed",), ".batch": ()}
STORY_NUMBER = re.compile(r"\d{4,}")
STORY_REF = re.compile(r"sc-?(\d+)", re.I)
# Evidence is attached on Shortcut by then, so `.qa/sc<N>*` has done its job.
EVIDENCE_DONE = ("Passsed QA", "Done")
# Merged, so the worktree that built it holds nothing a later step needs.
WORKTREE_DONE = ("Ready For QA", "In QA", "Passsed QA", "Done")
GENERATED = ("node_modules", "pnpm-workspace.yaml")
LARGEST = 5
MEASURE_SECONDS = 30 * 60
DEVICES = ("~/Library/Developer/CoreSimulator/Devices", "~/.android/avd")


def gigabytes(text):
    match = SIZE.search(text or "")
    return float(match.group(1)) * UNITS[match.group(2).lower()] if match else 0.0


def build_cache_gb():
    try:
        out = subprocess.run(["docker", "system", "df", "--format", "{{json .}}"],
                             capture_output=True, text=True, timeout=DOCKER_SECONDS).stdout
    except (OSError, subprocess.TimeoutExpired):
        return None
    for line in out.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if row.get("Type") == "Build Cache":
            return gigabytes(row.get("Size"))
    return None


def docker_df():
    """What takes the space in Docker, as `{"Images": ("114.3GB", "73.5GB"), ...}`, size then
    reclaimable, or None when Docker does not answer."""
    try:
        out = subprocess.run(["docker", "system", "df", "--format", "{{json .}}"],
                             capture_output=True, text=True, timeout=DOCKER_SECONDS).stdout
    except (OSError, subprocess.TimeoutExpired):
        return None
    rows = {}
    for line in out.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        rows[row.get("Type")] = (row.get("Size", "?"), (row.get("Reclaimable") or "?").split(" ")[0])
    return rows or None


GAUGE_IMAGE = re.compile(r"^\s*image:\s*(postgres:\S+)", re.M)
HERE = pathlib.Path(__file__).resolve().parent


def gauge_image(here=HERE):
    """An image the stacks already hold, taken from compose.yaml at the repository's HEAD, to run
    `df` in. Read through git because the installed copy of sq lives inside .git, where no
    compose.yaml sits beside it."""
    try:
        text = subprocess.run(["git", "-C", str(here), "show", "HEAD:compose.yaml"],
                              capture_output=True, text=True, timeout=DOCKER_SECONDS).stdout
        return GAUGE_IMAGE.search(text).group(1)
    except (OSError, subprocess.TimeoutExpired, AttributeError):
        return None


def vm_disk_gb():
    """`(free, total)` in GB of the disk the Docker daemon writes to, which on Docker Desktop is
    its VM's disk and not the host's; None when it cannot be read."""
    image = gauge_image()
    if not image:
        return None
    try:
        out = subprocess.run(["docker", "run", "--rm", "--pull=never", "--entrypoint", "df",
                              image, "-Pk", "/"],
                             capture_output=True, text=True, timeout=DOCKER_SECONDS).stdout
        fields = out.strip().splitlines()[-1].split()
        return int(fields[3]) / 1e6, int(fields[1]) / 1e6
    except (OSError, subprocess.TimeoutExpired, IndexError, ValueError):
        return None


def prune_build_cache():
    """Starts clearing Docker's build cache and nothing else: no image, container or volume.
    It is not waited on, so a slow daemon does not hold the tick; the space shows at the next
    measure."""
    try:
        subprocess.Popen(["docker", "builder", "prune", "-af"], stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError:
        pass


def docker_disk_finding(name, floor, disk, usage, prune):
    """The item for a nearly full Docker disk, after starting to clear the build cache; one
    saying so when Docker answers but the disk cannot be read; None while it has room or
    Docker does not answer."""
    measured = disk()
    if not measured:
        if usage():
            return (f"Docker's disk on {name} could not be read, so its space is not watched: "
                    "`docker run` of the postgres image from compose.yaml failed. Pull the "
                    "stack's images, or fix the daemon")
        return None
    free, total = measured
    if free >= max(floor or 0, total * DOCKER_FULL_SHARE):
        return None
    before = usage() or {}
    prune()
    taken = ", ".join(f"{kind.lower()} {size} ({back} reclaimable)"
                      for kind, (size, back) in before.items()) or "not read"
    cached = before.get("Build Cache", ("?",))[0]
    return (f"Docker's disk on {name} has {free:.0f} GB free of {total:.0f} GB; clearing the "
            f"build cache ({cached}) has started. It holds: {taken}. "
            "Images, containers and volumes are never removed without the owner")


def stack_problem(role):
    """Why the role's own stack cannot be tested against now, or None once its API answers.
    A role with no checkout on this machine is not checked."""
    try:
        place = machine.checkout(machine.load(), role)
    except machine.ConfigError:
        return None
    if not place or not place.exists():
        return None
    try:
        out = subprocess.run(["docker", "compose", "port", "api", "80"], cwd=place,
                             capture_output=True, text=True, timeout=STACK_SECONDS)
    except FileNotFoundError:
        return "docker is not on PATH"
    except (OSError, subprocess.TimeoutExpired):
        return f"Docker did not answer within {STACK_SECONDS} seconds"
    port = out.stdout.strip().rsplit(":", 1)[-1]
    if out.returncode or not port.isdigit():
        return f"the api service in {place} is not running"
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=10) as reply:
            if reply.status == 200:
                return None
            return f"the API on port {port} answers {reply.status}"
    except urllib.error.HTTPError as error:
        return f"the API on port {port} answers {error.code}"
    except OSError as error:
        return f"the API on port {port} does not answer ({error})"


def footprint(path):
    """The newest change anywhere in an entry, and its size in bytes. Links are not followed."""
    stat = path.lstat()
    newest, size = stat.st_mtime, stat.st_size
    if path.is_dir() and not path.is_symlink():
        for folder, _, files in os.walk(path):
            for name in files:
                try:
                    stat = os.lstat(os.path.join(folder, name))
                except OSError:
                    continue
                newest, size = max(newest, stat.st_mtime), size + stat.st_size
    return newest, size


def held_stories(stories, tester):
    return {str(story["id"]) for story in stories
            if not story.get("done") and story.get("state") == "In QA"
            and R.last_tester(story) == tester}


def scratch_folders(config):
    """Each tester checkout's `.qa/` on this machine, with the tester it belongs to."""
    for tester in R.TESTERS:
        count = machine.settings(config, tester).get("workers")
        for worker in machine.worker_names(tester, count):
            place = machine.checkout(config, tester, worker)
            if place and (place / ".qa").is_dir():
                yield tester, place / ".qa"


def sweepable(scratch):
    """The entries a sweep may clear: folders in `SWEPT_INSIDE` are swept entry by entry,
    keeping the names listed."""
    for entry in scratch.iterdir():
        if entry.name in HARNESS:
            continue
        if entry.name in SWEPT_INSIDE and entry.is_dir() and not entry.is_symlink():
            yield from (e for e in entry.iterdir() if e.name not in SWEPT_INSIDE[entry.name])
        else:
            yield entry


def finished(stories, numbers, states):
    """Whether every story named is known and in one of `states`; naming none is not."""
    by_id = {str(story["id"]): story for story in stories}
    known = [by_id.get(n) for n in numbers]
    return bool(known) and all(s and (s.get("state") in states or
                                      "Done" in states and s.get("done")) for s in known)


def maestro_log_kind(name):
    return next((kind for kind in MAESTRO_LOGS if fnmatch.fnmatchcase(name, kind)), None)


def sweep_maestro_logs(scratch, now, say=print):
    """Deletes every Maestro debug log a day old in a tester's `.qa/`: qa-env trims each run's,
    and these are from before that or from runs killed part way."""
    freed, gone = 0, collections.Counter()
    for entry in sweepable(scratch):
        if entry.name.startswith(NEVER_SWEPT) or entry.is_symlink():
            continue
        logs = [entry] if maestro_log_kind(entry.name) else \
            (p for p in entry.rglob("*") if maestro_log_kind(p.name)) if entry.is_dir() else []
        for log in logs:
            try:
                found = log.lstat()
                if not log.is_file() or now - found.st_mtime < SWEEP_SECONDS:
                    continue
                # The folder keeps its age, or the three-day sweep would wait three days more.
                parent = log.parent.lstat()
                log.unlink()
                os.utime(log.parent, ns=(parent.st_atime_ns, parent.st_mtime_ns))
            except OSError as error:
                say(f"warning: could not sweep {log}: {error}")
                continue
            freed = freed + found.st_size
            gone[maestro_log_kind(log.name)] += 1
    if gone:
        named = ", ".join(f"{gone[kind]} {kind}" for kind in MAESTRO_LOGS if gone[kind])
        say(f"swept {amount(freed)} of Maestro logs from {scratch}: {named}")


def sweep_maestro_runs(now, say=print):
    """Deletes the run folders a day old under `~/.maestro/tests`, where Maestro writes a run
    made without --debug-output, which no tester's sweep sees."""
    runs = pathlib.Path.home() / MAESTRO_RUNS
    if not runs.is_dir():
        return
    freed, gone = 0, 0
    for run in runs.iterdir():
        if not run.is_dir() or run.is_symlink():
            continue
        try:
            newest, size = footprint(run)
            if now - newest < SWEEP_SECONDS:
                continue
            shutil.rmtree(run)
        except OSError as error:
            say(f"warning: could not sweep {run}: {error}")
            continue
        freed, gone = freed + size, gone + 1
    if gone:
        say(f"swept {amount(freed)} of Maestro runs from {runs}: {gone} run folders")


def simulator(udid):
    """The simulator as `simctl` lists it now, or None when that cannot be told."""
    try:
        out = subprocess.run(["xcrun", "simctl", "list", "devices", "-j"], check=True,
                             capture_output=True, text=True, timeout=SIMCTL_SECONDS).stdout
        return next((device for devices in json.loads(out)["devices"].values()
                     for device in devices if device["udid"] == udid), None)
    except (OSError, subprocess.SubprocessError, ValueError, KeyError):
        return None


TEMP_LOG = re.compile(r"device-simulator\d+\.log")


def user_temp_dir(run=subprocess.run):
    """The macOS per-user temporary folder, or None when it cannot be told."""
    try:
        out = run(["getconf", "DARWIN_USER_TEMP_DIR"], capture_output=True, text=True,
                  timeout=SIMCTL_SECONDS)
    except (OSError, subprocess.SubprocessError):
        return None
    folder = out.stdout.strip() if out.returncode == 0 else ""
    return pathlib.Path(folder) if folder else None


def held_open(path, run=subprocess.run):
    """Whether a process has the file open: True or False, None when that cannot be told."""
    try:
        out = run(["lsof", "-F", "p", "--", str(path)], capture_output=True, text=True,
                  timeout=SIMCTL_SECONDS)
    except (OSError, subprocess.SubprocessError):
        return None
    if out.returncode == 0 and out.stdout.strip():
        return True
    return False if out.returncode == 1 and not out.stdout.strip() and not out.stderr.strip() \
        else None


def sweep_temp_simulator_logs(now, say=print, system=sys.platform, temp=user_temp_dir,
                              held=held_open):
    """On a Mac, deletes the `device-simulator<number>.log` files over a day old at the top of
    the user's temporary folder that no process holds open, which killed Maestro runs leave.
    Anything else there stays, and a log whose status cannot be told stays too."""
    if system != "darwin":
        return
    folder = temp()
    if not folder:
        return
    try:
        entries = sorted(folder.iterdir())
    except OSError:
        return
    freed, gone = 0, 0
    for log in entries:
        if not TEMP_LOG.fullmatch(log.name):
            continue
        try:
            found = log.lstat()
            if not stat.S_ISREG(found.st_mode) or now - found.st_mtime <= SWEEP_SECONDS:
                continue
            open_now = held(log)
            if open_now is None:
                say(f"warning: kept {log}: whether a process holds it open cannot be told")
            if open_now is not False:
                continue
            log.unlink()
        except OSError as error:
            say(f"warning: could not sweep {log}: {error}")
            continue
        freed, gone = freed + found.st_size, gone + 1
        say(f"swept {log} ({amount(found.st_size)})")
    if gone:
        say(f"swept {amount(freed)} of Maestro simulator logs from {folder}: {gone} logs")


def sweep_simulator_logs(say=print, look=simulator, system=sys.platform):
    """Empties the system log store of each iOS simulator that holds over 500 MB of it and is
    shut down when asked just before. The folder stays, for the next boot to log into. What
    cannot be deleted is named and passed over, and only what is really gone is counted."""
    if system != "darwin":
        return
    devices = pathlib.Path(DEVICES[0]).expanduser()
    for logs in sorted(devices.glob(f"*/{SIMULATOR_LOGS}")):
        udid = logs.relative_to(devices).parts[0]
        named, freed, errors = udid, 0, []
        try:
            if logs.is_symlink():
                continue
            before = footprint(logs)[1]
            if before <= SIMULATOR_LOG_BYTES:
                continue
            device = look(udid) or {}
            if device.get("state") != "Shutdown":
                continue
            named = f"{device.get('name')} ({udid})"
            for entry in list(logs.iterdir()):
                try:
                    if entry.is_dir() and not entry.is_symlink():
                        shutil.rmtree(entry, onerror=lambda _, __, info: errors.append(info[1]))
                    else:
                        entry.unlink()
                except OSError as error:
                    errors.append(error)
            freed = before - footprint(logs)[1]
        except OSError as error:
            errors.append(error)
        if errors:
            say(f"warning: could not sweep the system logs of simulator {named}: {errors[0]}")
        if freed > 0:
            say(f"swept {amount(freed)} of system logs from simulator {named}")


def sweep_scratch(db, config, now=None, say=print, cwds=None):
    """Once a day, clears what testers left in `.qa/`: an entry whose stories have all passed
    QA or are Done, or one nothing has touched for three days, or fourteen for one under a
    megabyte, unless its story is In QA under that tester. A composed batch in `.batch` goes
    a day after its run last showed signs of life: the end stamp of a failed run, or the
    newest file of the evidence folder beside it. Then the worktrees (sweep_worktrees).
    True when it swept."""
    now = now or time.time()
    period = int(now // SWEEP_SECONDS)
    if (store.get_meta(db, "scratch_swept") or {}).get("period") == period:
        return False
    store.set_meta(db, "scratch_swept", {"period": period})
    stories = store.stories(db)
    sweep_maestro_runs(now, say)
    sweep_simulator_logs(say)
    sweep_temp_simulator_logs(now, say)
    for tester, scratch in scratch_folders(config):
        sweep_maestro_logs(scratch, now, say)
        held, freed, gone = held_stories(stories, tester), 0, 0
        entries = list(sweepable(scratch))
        alive = {}
        for entry in entries:
            if entry.parent.name == BATCH_FLOWS:
                try:
                    alive[entry.name] = footprint(scratch / entry.name)[0]
                except OSError:
                    pass
        for entry in entries:
            numbers = set(STORY_NUMBER.findall(entry.name))
            composed = entry.parent.name == BATCH_FLOWS
            if entry.name.startswith((NEVER_SWEPT, ".")) or (numbers & held and not composed):
                continue
            try:
                newest, size = footprint(entry)
            except OSError:
                continue
            if composed:
                seen = alive.get(entry.name, 0)
                if now - max(newest, seen) < BATCH_DAYS * SWEEP_SECONDS:
                    if seen > newest:
                        try:
                            os.utime(entry, (seen, seen))
                        except OSError:
                            pass
                    continue
            else:
                days = SMALL_DAYS if size < SMALL_BYTES else SCRATCH_DAYS
                if now - newest < days * SWEEP_SECONDS and \
                        not finished(stories, numbers, EVIDENCE_DONE):
                    continue
            try:
                if entry.is_dir() and not entry.is_symlink():
                    shutil.rmtree(entry)
                else:
                    entry.unlink()
            except OSError as error:
                say(f"warning: could not sweep {entry}: {error}")
                continue
            freed, gone = freed + size, gone + 1
        if gone:
            say(f"swept {amount(freed)} from {scratch}: {gone} entries")
    sweep_worktrees(db, config, stories, say, cwds, now)
    return True


def worktree_folders(config):
    """Every `.claude/worktrees/<name>` in a checkout of a role this machine runs."""
    seen = set()
    for role in config.get("roles") or {}:
        count = machine.settings(config, role).get("workers")
        for worker in machine.worker_names(role, count):
            place = machine.checkout(config, role, worker)
            folder = place / ".claude" / "worktrees" if place else None
            if folder and folder.is_dir() and folder.resolve() not in seen:
                seen.add(folder.resolve())
                yield place, folder


def live_cwds(platform=sys.platform, proc="/proc", run=subprocess.run):
    """The working folder of every process of this user: a session in a worktree, or a shell
    it left there, keeps it."""
    if platform == "darwin":
        out = run(["lsof", "-a", "-d", "cwd", "-u", str(os.getuid()), "-Fn"],
                  capture_output=True, text=True).stdout
        return {pathlib.Path(line[1:]) for line in out.splitlines() if line.startswith("n/")}
    found = set()
    for link in pathlib.Path(proc).glob("[0-9]*/cwd"):
        try:
            found.add(pathlib.Path(os.readlink(link)))
        except OSError:
            continue
    return found


def held_folders(cwds):
    """Each working folder and its parents, by device and inode: a folder reached through a
    bind mount or a second mount of the same disk is still the same folder."""
    held, seen = set(), set()
    for cwd in cwds:
        for path in (cwd, *cwd.parents):
            if path in seen:
                break
            seen.add(path)
            try:
                found = path.stat()
            except OSError:
                continue
            held.add((found.st_dev, found.st_ino))
    return held


def last_used(tree):
    """When the worktree last saw a commit, a checkout, a staged change or a file added at its
    top; a session whose shell has exited between commands still leaves these."""
    gitdir = checkout.git(tree, "rev-parse", "--absolute-git-dir", check=False,
                          timeout=120).stdout.strip()
    paths = [tree] + [pathlib.Path(gitdir) / name for name in ("HEAD", "index", "logs/HEAD")
                      if gitdir]
    times = []
    for path in paths:
        try:
            times.append(path.stat().st_mtime)
        except OSError:
            continue
    return max(times, default=0)


def worktree_keeps(tree, stories, held, now):
    """Why a worktree stays, or None when it may go. `changes` and `story unknown` mark the
    ones ops is told about."""
    found = tree.stat()
    if (found.st_dev, found.st_ino) in held:
        return "in use"
    if now - last_used(tree) < RECENT_SECONDS:
        return "used in the last hour"
    branch = checkout.git(tree, "branch", "--show-current", check=False,
                          timeout=120).stdout.strip()
    numbers = set(STORY_REF.findall(f"{tree.name} {branch}"))
    known = {str(story["id"]) for story in stories}
    if numbers and not numbers <= known:
        return "story unknown"
    if not finished(stories, numbers, WORKTREE_DONE):
        return "story not merged"
    status = checkout.git(tree, "--no-optional-locks", "status", "--porcelain", check=False,
                          timeout=120)
    if status.returncode:
        return "git status failed"
    for line in status.stdout.splitlines():
        path = line[3:].rstrip("/")
        if not (line.startswith("??") and path.rsplit("/", 1)[-1] in GENERATED):
            return "changes"
    unpushed = checkout.git(tree, "log", "HEAD", "--not", "--remotes", "--oneline",
                            check=False, timeout=120)
    if unpushed.returncode or unpushed.stdout.strip():
        return "changes"
    return None


def du_bytes(path):
    try:
        out = subprocess.run(["du", "-sk", str(path)], capture_output=True, text=True,
                             timeout=300).stdout
        return int(out.split()[0]) * 1000
    except (OSError, subprocess.TimeoutExpired, ValueError, IndexError):
        return 0


def sweep_worktrees(db, config, stories, say=print, cwds=None, now=None):
    """Removes a worktree whose story has merged, with nothing uncommitted or unpushed, no
    process working in it and nothing done in it for an hour. Its branch stays. One with work
    left on a merged story, or whose story the store does not know, is kept and named for
    ops."""
    held = held_folders(live_cwds() if cwds is None else cwds)
    now = now or time.time()
    left, unknown = [], []
    for place, folder in worktree_folders(config):
        freed, gone = 0, 0
        for tree in sorted(p for p in folder.iterdir()
                           if p.is_dir() and not p.is_symlink() and (p / ".git").is_file()):
            try:
                why = worktree_keeps(tree, stories, held, now)
            except (OSError, subprocess.TimeoutExpired) as error:
                why = f"could not read it ({error})"
            if why == "changes":
                left.append(str(tree))
            if why == "story unknown":
                unknown.append(str(tree))
            if why:
                continue
            size = du_bytes(tree)
            removed = checkout.git(place, "worktree", "remove", "--force", str(tree),
                                   check=False, timeout=120)
            if removed.returncode:
                say(f"warning: could not remove {tree}: {removed.stderr.strip()}")
                continue
            freed, gone = freed + size, gone + 1
        if gone:
            say(f"removed {gone} worktrees from {folder}, {amount(freed)} freed")
    store.set_meta(db, "worktrees_left", left)
    store.set_meta(db, "worktrees_unknown", unknown)


def amount(size):
    return f"{size / 1e9:.1f} GB" if size >= 1e9 else f"{size / 1e6:.0f} MB"


def measured(config):
    """The workspace's folders and the simulators and emulators, which a falling disk names."""
    root = machine.workspace(config)
    inside = sorted(p for p in root.iterdir() if p.is_dir() and not p.is_symlink()) \
        if root and root.is_dir() else []
    devices = [pathlib.Path(d).expanduser() for d in DEVICES]
    return inside, [p for p in devices if p.exists()]


def largest_folders(config, start, out=None):
    """The workspace's five largest folders, then the simulators and the emulators, as
    `name size`. `du` can take minutes, so it runs on its own: `start` begins it and gives
    None, and a later call gives what it found, or None while it is still going."""
    out = out or machine.config_dir() / "largest-folders"
    inside, devices = measured(config)
    if start:
        out.unlink(missing_ok=True)
        try:
            subprocess.Popen(["sh", "-c", 'du -sk "$@" > "$0.part" 2>/dev/null; mv "$0.part" "$0"',
                              str(out), *map(str, inside + devices)],
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, start_new_session=True)
        except OSError:
            pass
        return None
    try:
        lines = out.read_text().splitlines()
    except OSError:
        return None
    sizes = {}
    for line in lines:
        kb, _, path = line.partition("\t")
        if kb.isdigit():
            sizes[pathlib.Path(path)] = int(kb) / 1e6
    named = sorted((p for p in inside if p in sizes), key=lambda p: -sizes[p])[:LARGEST]
    return ", ".join(f"{p} {sizes[p]:.1f} GB" for p in named + [d for d in devices
                                                                  if d in sizes])


def measure_litter(config, start, out=None):
    """What the worktrees and the testers' `.qa/` hold together, as `{"worktrees": GB,
    "qa": GB}`, for `sq status` beside free space. Like largest_folders, `start` runs `du` on
    its own and gives None; a later call reads what it found, or None before it has."""
    out = out or machine.config_dir() / "litter-sizes"
    if start:
        folders = [str(f) for _, f in worktree_folders(config)] + \
            [str(f) for _, f in scratch_folders(config)]
        if not folders:
            return None
        try:
            subprocess.Popen(["sh", "-c", 'du -sk "$@" > "$0.part" 2>/dev/null; mv "$0.part" "$0"',
                              str(out), *folders],
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, start_new_session=True)
        except OSError:
            pass
        return None
    try:
        lines = out.read_text().splitlines()
    except OSError:
        return None
    sizes = {"worktrees": 0.0, "qa": 0.0}
    for line in lines:
        kb, _, path = line.partition("\t")
        if kb.isdigit():
            sizes["qa" if path.endswith("/.qa") else "worktrees"] += int(kb) / 1e6
    return sizes


def disk_period(db, name, now, dry_run=False):
    """The disk item's period: kept while its item is open or claimed, and a new one once it
    is done, so every fall under the floor wakes ops, not only the first of the day."""
    period = (store.get_meta(db, "disk_period") or {}).get(name)
    if period is not None:
        row = db.execute("select status from work where fingerprint = ?",
                         (f"ops@{name}:disk:{period}",)).fetchone()
        if not row or row["status"] != "done":
            return period
    period = int(now)
    if not dry_run:
        store.set_meta(db, "disk_period", {name: period})
    return period


def checks(db, config, now=None, cache=None, free=None, largest=None, dry_run=False,
           vm=None, usage=None, prune=None):
    """What needs this machine's ops now, kept for the work it becomes."""
    now = now or time.time()
    cache, free = cache or build_cache_gb, free or machine.free_gb
    largest = largest or largest_folders
    name = config.get("machine") or "machine"
    found = []
    floor = config.get("minFreeGb", 15)
    left = free(config)
    if floor and left < floor:
        found.append({"key": "disk", "urgent": True, "period": disk_period(db, name, now, dry_run),
                      "reason": f"only {left:.0f} GB free on {name}, under minFreeGb {floor}: "
                                "free space before workers can start again"})
    elif floor and left < 2 * floor:
        period = int(now // SWEEP_SECONDS)
        seen = store.get_meta(db, "largest_folders") or {}
        if not dry_run and (seen.get("period") != period or not seen.get("text")):
            start = seen.get("period") != period
            seen = {"period": period, "started": now if start else seen.get("started", now),
                    "text": largest(config, start)}
            store.set_meta(db, "largest_folders", seen)
        text = seen.get("text")
        if not text and seen.get("period") == period \
                and now - seen.get("started", now) >= MEASURE_SECONDS:
            text = f"not measured, du still running after {MEASURE_SECONDS // 60} minutes"
        if text:
            found.append({"key": "disk-falling", "urgent": False, "period": period,
                          "reason": f"{left:.0f} GB free on {name}, under twice minFreeGb "
                                    f"{floor}; the largest: {text}"})
    stall = sync.stalled(db, now)
    kept = store.get_meta(db, "stall_period")
    if stall:
        period = kept or int(now)
        if not dry_run and not kept:
            store.set_meta(db, "stall_period", period)
        found.append({"key": "sync-stalled", "urgent": True, "period": period,
                      "reason": f"sq on {name} is working from a stale board: {stall}"})
    elif kept and not dry_run:
        store.set_meta(db, "stall_period", None)
    seen = store.get_meta(db, "build_cache") or {}
    if now - seen.get("at", 0) >= DOCKER_EVERY_SECONDS:
        seen = {"at": now, "gb": cache()}
        store.set_meta(db, "build_cache", seen)
    if seen.get("gb") and seen["gb"] > BUILD_CACHE_GB:
        found.append({"key": "build-cache", "urgent": True, "period": int(now // SWEEP_SECONDS),
                      "reason": f"Docker's build cache is {seen['gb']:.0f} GB on {name}: "
                                "`just prune-build-cache`"})
    vm_seen = store.get_meta(db, "docker_vm") or {}
    if not dry_run and now - vm_seen.get("at", 0) >= DOCKER_EVERY_SECONDS:
        text = docker_disk_finding(name, floor, vm or vm_disk_gb, usage or docker_df,
                                   prune or prune_build_cache)
        period = int(now // SWEEP_SECONDS)
        if text:
            vm_seen = {"at": now, "period": period, "text": text}
        else:
            vm_seen = {"at": now}
        store.set_meta(db, "docker_vm", vm_seen)
    if vm_seen.get("text"):
        found.append({"key": "docker-disk", "urgent": True, "period": vm_seen["period"],
                      "reason": vm_seen["text"]})
    wedged = desktop.finding(db)
    if wedged:
        found.append({"key": wedged["key"], "urgent": True, "period": wedged["period"],
                      "reason": f"Docker Desktop on {name} is still failing after the tick "
                                f"restarted it: {wedged['failed']}. The tick restarts it again "
                                "only once this item is done; no run restarts it"})
    left = store.get_meta(db, "worktrees_left") or []
    unknown = store.get_meta(db, "worktrees_unknown") or []
    reasons = []
    if left:
        reasons.append(f"{len(left)} worktrees on {name} hold uncommitted or unpushed work on "
                       "a story already merged, so the sweep kept them: " + ", ".join(left))
    if unknown:
        reasons.append(f"{len(unknown)} worktrees on {name} name a story the store does not "
                       "know (not updated in the last 14 days), so the sweep kept them: "
                       + ", ".join(unknown))
    if reasons:
        found.append({"key": "worktrees-left", "urgent": False,
                      "period": int(now // SWEEP_SECONDS), "reason": "; ".join(reasons)})
    found.append({"key": "sweep", "urgent": False, "period": int(now // SWEEP_SECONDS),
                  "reason": f"the daily sweep of {name}: disk, Docker, the role stacks and "
                            "the manager"})
    store.set_meta(db, "machine_checks", {"machine": name, "found": found})
    return found
