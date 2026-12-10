"""Docker Desktop on this machine, watched by the minute tick, which runs outside every
session: a Desktop a Claude run starts is quit when the run ends (sc-46912), so no run starts
or restarts it.

A socket that does not answer is started, then restarted if that start did not bring it back.
A socket that answers while no container starts is restarted once two probes in a row hang: a
busy engine can hold one start for minutes, and while a build runs, or more is waiting to run
than the machine has cores, they must hang for twenty (sc-139038). On Linux a restart can leave
the VM up with its dockerd exited on the build cache: that cache is set aside and Desktop
restarted once more. A restart that mends neither files one `machine` item, and nothing
restarts again while it is open (sc-119708).

A Linux Desktop that is running with no VM (its unit active, its socket silent, no qemu process)
is restarted, since a start does nothing to an active unit: up to three times while one item is
open (sc-139150). A host under pressure holds two hung probes as a build does."""

import os
import pathlib
import socket
import subprocess
import sys
import time
import typing

from . import store

PING_SECONDS = 5
WAKE_SECONDS = 5 * 60
PROBE_EVERY_SECONDS = 5 * 60
PROBE_SECONDS = 60
# A wedge can hold a build too, so a build only delays the restart.
BUILD_PATIENCE_SECONDS = 20 * 60
RESTART_SECONDS = 15 * 60
NO_VM_RESTARTS = 3
# `some avg60` of this or more, for cpu or io, means tasks were stalled a quarter of the minute.
LOADED = 25.0
# systemd gives a wedged unit 90 seconds to stop before it kills it.
COMMAND_SECONDS = 180
QUIT_SECONDS = 60
IMAGE = "busybox:1.36"
LABEL = "soirely.probe"
KEY = "docker-desktop"
CONSOLE = "~/.docker/desktop/console.sock"
CONSOLE_SECONDS = 30


def open_docker(command):
    subprocess.run(command, capture_output=True, timeout=COMMAND_SECONDS, check=True)


def vm_console(command, seconds=CONSOLE_SECONDS, path=CONSOLE):
    """One command on the Desktop VM's serial console, a root shell that stays up after its
    dockerd has exited. Its output, or None when the console did not answer in time. The
    markers are written split, so the console's echo of the command never matches them."""
    begin, end = "soirely-begin", "soirely-end"
    line = (f"stty -echo 2>/dev/null; echo {begin[:4]}''{begin[4:]}; {command}; "
            f"echo {end[:4]}''{end[4:]}\n")
    deadline = time.monotonic() + seconds
    reply = b""
    try:
        with socket.socket(socket.AF_UNIX) as conn:
            conn.settimeout(1)
            conn.connect(os.path.expanduser(path))
            conn.sendall(line.encode())
            while end.encode() not in reply and time.monotonic() < deadline:
                try:
                    chunk = conn.recv(65536)
                except socket.timeout:
                    continue
                if not chunk:
                    break
                reply += chunk
    except OSError:
        return None
    text = reply.decode(errors="replace")
    if begin not in text or end not in text:
        return None
    return text.split(begin, 1)[1].split(end, 1)[0].replace("\r", "").strip()


def set_cache_aside(console=vm_console, now=time.time):
    """Moves the VM's build cache aside when its dockerd has exited, and says whether it did.
    After an unclean stop dockerd starts, then exits on that cache, and Desktop never starts
    it again. Only the cache is lost. A rename not synced is undone by the restart that
    follows, which stops the VM within seconds."""
    if console("pgrep dockerd >/dev/null && echo running || echo exited") != "exited":
        return False
    aside = time.strftime("buildkit.aside-%Y%m%d-%H%M%S", time.localtime(now()))
    return console(f"mv /var/lib/docker/buildkit /var/lib/docker/{aside} && sync && sync "
                   "&& echo moved") == "moved"


def restart_linux():
    set_cache_aside()
    open_docker(["systemctl", "--user", "restart", "docker-desktop"])


def restart_mac(run=subprocess.run, sleep=time.sleep):
    """Quit, then open. A wedged app can ignore the request to quit, and `open` only brings a
    running one forward, so a backend still there after a minute is killed."""
    def quietly(*command):
        try:
            return run(list(command), capture_output=True, timeout=30).returncode
        except subprocess.TimeoutExpired:
            return None

    quietly("osascript", "-e", 'quit app "Docker"')
    for _ in range(QUIT_SECONDS // 2):
        if quietly("pgrep", "-x", "com.docker.backend") == 1:
            break
        sleep(2)
    else:
        quietly("pkill", "-9", "-x", "com.docker.backend")
        quietly("pkill", "-9", "-x", "Docker Desktop")
    open_docker(["open", "-a", "Docker"])


def no_vm_linux(run=subprocess.run, uid=None):
    """Whether Desktop's unit is active while no qemu process runs for this user."""
    try:
        unit = run(["systemctl", "--user", "is-active", "docker-desktop"], capture_output=True,
                   text=True, timeout=30)
        if unit.stdout.strip() != "active":
            return False
        names = run(["ps", "-u", str(os.getuid() if uid is None else uid), "-o", "comm="],
                    capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.SubprocessError):
        return False
    return not any(name.startswith("qemu-system-") for name in names.stdout.split())


def no_vm_mac():
    return False


def read_pressure(directory="/proc/pressure"):
    """The `some avg60` figures for cpu and io, None where the kernel does not give them."""
    figures = {}
    try:
        for kind in ("cpu", "io"):
            with open(os.path.join(directory, kind)) as handle:
                line = next(row for row in handle if row.startswith("some "))
            figures[kind] = float(dict(part.split("=") for part in line.split()[1:])["avg60"])
    except (OSError, StopIteration, KeyError, ValueError):
        return None
    return figures


def load_figures(pressure, load):
    figures = "" if not pressure else (
        f"; cpu some avg60 {pressure['cpu']:.2f}, io some avg60 {pressure['io']:.2f}")
    return figures if not load else f"{figures}; one-minute load {load[0]:.2f} on {load[1]} cores"


def load_and_cores():
    try:
        return os.getloadavg()[0], os.cpu_count() or 1
    except OSError:
        return None


class Desktop(typing.NamedTuple):
    app: pathlib.Path
    socket: str
    start: list
    restart: typing.Callable
    no_vm: typing.Callable
    mend: typing.Optional[typing.Callable] = None


DOCKER_DESKTOP = {
    "darwin": Desktop(pathlib.Path("/Applications/Docker.app"), "~/.docker/run/docker.sock",
                      ["open", "-a", "Docker"], restart_mac, no_vm_mac),
    "linux": Desktop(pathlib.Path("/opt/docker-desktop"), "~/.docker/desktop/docker.sock",
                     ["systemctl", "--user", "start", "docker-desktop"], restart_linux,
                     no_vm_linux, set_cache_aside),
}


def docker_answers(sock, seconds=PING_SECONDS):
    """Whether `GET /_ping` returns 200 in time. Desktop's backend holds the socket open after
    the engine behind it has stopped, so a connection that opens says nothing."""
    deadline = time.monotonic() + seconds
    reply = b""
    try:
        with socket.socket(socket.AF_UNIX) as conn:
            conn.settimeout(seconds)
            conn.connect(os.path.expanduser(sock))
            conn.sendall(b"GET /_ping HTTP/1.1\r\nHost: docker\r\nConnection: close\r\n\r\n")
            while b"\r\n" not in reply:
                conn.settimeout(max(deadline - time.monotonic(), 0.001))
                chunk = conn.recv(1024)
                if not chunk:
                    return False
                reply += chunk
    except OSError:
        return False
    status = reply.split(b"\r\n", 1)[0].split()
    return len(status) > 1 and status[1] == b"200"


def installed(system, app):
    desktop = DOCKER_DESKTOP.get(system or sys.platform)
    return desktop if desktop and (app or desktop.app).exists() else None


def load(db):
    """What the watch remembers. An item ops has closed is forgotten, so the tick may restart
    again."""
    state = store.get_meta(db, KEY) or {}
    item = state.get("item")
    if item and db.execute("select 1 from work where status = 'done' and kind = 'machine' "
                           "and fingerprint like ?",
                           (f"%:{KEY}:{item['period']}",)).fetchone():
        del state["item"]
        state.pop("no_vm_restarts", None)
        state.pop("no_vm_said", None)
    return state


def save(db, state):
    store.set_meta(db, KEY, state)


def finding(db):
    """The machine item a failed restart asks for, while it is open."""
    item = load(db).get("item")
    if not item:
        return None
    return {"key": KEY, "urgent": True, "period": item["period"], "failed": item["failed"]}


def file_item(state, now, failed, say):
    state["unproven"] = False
    if "item" not in state:
        state["item"] = {"period": int(now), "failed": failed}
        say(f"Docker Desktop is still failing after its restart: {failed}")


def may_restart(state, now):
    return "item" not in state and now - state.get("restarted", 0) >= RESTART_SECONDS


def restart_desktop(db, state, now, restart, why, say):
    """Remembered before it runs, so a tick killed part way never restarts twice."""
    state["after_start"] = state.pop("started", None) is not None
    state.pop("mended", None)
    state.pop("hung", None)
    state.pop("hung_since", None)
    state.update(restarted=now, tried=now, probed=now, unproven=True, back=False)
    save(db, state)
    try:
        restart()
    except (OSError, subprocess.SubprocessError) as error:
        say(f"Docker Desktop would not restart: {why}: {error}")
        return
    say(f"restarted Docker Desktop: {why}")


def machine_busy(load=os.getloadavg, cores=os.cpu_count):
    """Whether more is waiting to run than the machine has cores. A start then takes minutes
    on an engine a restart would not make faster."""
    try:
        return load()[0] > (cores() or 1)
    except OSError:
        return False


def restart_without_vm(db, state, now, restart, say):
    """The one restart a held item does not stop: three, at least fifteen minutes apart."""
    done = state.get("no_vm_restarts", 0)
    if done >= NO_VM_RESTARTS:
        if not state.get("no_vm_said"):
            state["no_vm_said"] = True
            save(db, state)
            say(f"Docker Desktop is running with no VM after {NO_VM_RESTARTS} of "
                f"{NO_VM_RESTARTS} restarts: nothing restarts it again until ops closes the item")
        return False
    if now - state.get("restarted", 0) < RESTART_SECONDS:
        return False
    state["no_vm_restarts"] = done + 1
    restart_desktop(db, state, now, restart,
                    f"unit active, socket silent, no VM process ({done + 1} of {NO_VM_RESTARTS})",
                    say)
    return True


def wake_docker(db, now, say=print, system=None, app=None, answers=None, start=None,
                restart=None, mend=None, no_vm=None):
    """Docker Desktop, started from this tick when its socket does not answer, and restarted
    at the next try when that start did not bring it back. True when it did either."""
    desktop = installed(system, app)
    if not desktop:
        return False
    state = load(db)
    if (answers or (lambda: docker_answers(desktop.socket)))():
        state.pop("started", None)
        state["back"] = True
        if "item" not in state:
            state.pop("no_vm_restarts", None)
            state.pop("no_vm_said", None)
        save(db, state)
        return False
    if state.get("unproven") and not state.get("back"):
        if now - state["restarted"] < WAKE_SECONDS:
            return False
        mend = mend or desktop.mend
        if mend and not state.get("mended"):
            state["mended"] = True
            save(db, state)
            try:
                if mend():
                    state.update(restarted=now, tried=now)
                    save(db, state)
                    (restart or desktop.restart)()
                    say("restarted Docker Desktop again with its build cache set aside: its "
                        "dockerd had exited after the restart")
                    return True
            except (OSError, subprocess.SubprocessError) as error:
                say(f"Docker Desktop would not restart with its build cache set aside: {error}")
        failed = "its socket did not come back after the restart"
        if state.get("after_start"):
            failed = "its socket came back after neither the start nor the restart"
        file_item(state, now, failed, say)
        save(db, state)
    if now - state.get("tried", 0) < WAKE_SECONDS:
        return False
    if (no_vm or desktop.no_vm)():
        return restart_without_vm(db, state, now, restart or desktop.restart, say)
    started = state.get("started")
    if started and may_restart(state, now):
        at = time.strftime("%H:%M", time.localtime(started))
        restart_desktop(db, state, now, restart or desktop.restart,
                        f"the start at {at} did not bring its socket back", say)
        return True
    state.pop("hung", None)
    state.pop("hung_since", None)
    state.update(started=started or now, tried=now)
    save(db, state)
    try:
        (start or (lambda: open_docker(desktop.start)))()
    except (OSError, subprocess.SubprocessError) as error:
        say(f"Docker is down on this machine and would not start: {error}")
        return False
    say("Docker was down on this machine: started Docker Desktop")
    return True


def docker(sock, *args, seconds=10, run=subprocess.run):
    return run(["docker", "--host", f"unix://{os.path.expanduser(sock)}", *args],
               capture_output=True, text=True, timeout=seconds)


def created(sock, run, *filters):
    """The names of the containers left in Created, none when Docker will not say."""
    try:
        out = docker(sock, "ps", "-a", "--filter", "status=created", *filters,
                     "--format", "{{.Names}}", run=run)
    except (OSError, subprocess.TimeoutExpired):
        return []
    return out.stdout.split() if not out.returncode else []


def image_missing(sock, run):
    try:
        return docker(sock, "image", "inspect", IMAGE, run=run).returncode != 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def is_build(command):
    """Whether a command line is a Docker build. A `build` after `run` or `exec` belongs to
    the program inside the container."""
    words = command.split()
    if not words or os.path.basename(words[0]) not in ("docker", "docker-compose",
                                                       "docker-buildx"):
        return False
    for word in words[1:]:
        if word in ("build", "bake", "--build"):
            return True
        if word in ("run", "exec"):
            return False
    return False


def build_running(run=subprocess.run):
    try:
        out = run(["ps", "axww", "-o", "args="], capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.TimeoutExpired):
        return False
    return any(is_build(line) for line in out.stdout.splitlines())


def probe_docker(db, now, say=print, system=None, app=None, answers=None, run=subprocess.run,
                 restart=None, building=build_running, busy=machine_busy, pressure=None,
                 cores=load_and_cores):
    """Starts a tiny container at most every five minutes, and restarts Desktop when two in a
    row have not finished in a minute while the socket still answers. `ps` and `info` answer
    through such a wedge, so only a start shows it."""
    desktop = installed(system, app)
    if not desktop:
        return
    answers = answers or (lambda: docker_answers(desktop.socket))
    state = load(db)
    if now - state.get("probed", 0) < PROBE_EVERY_SECONDS or not answers():
        return
    state["probed"] = now
    save(db, state)
    sock = desktop.socket
    try:
        done = docker(sock, "run", "--rm", "--label", LABEL, IMAGE, "true",
                      seconds=PROBE_SECONDS, run=run)
    except OSError as error:
        say(f"warning: could not probe Docker: {error}")
        return
    except subprocess.TimeoutExpired:
        done = None
    if done and state.pop("hung", None):
        state.pop("hung_since", None)
        save(db, state)
    if done and done.returncode:
        say(f"warning: the Docker probe failed without hanging: {done.stderr.strip()}")
        return
    if done:
        state["unproven"] = False
        save(db, state)
        # A probe that hung leaves its container in Created, which --rm never removes.
        left = created(sock, run, "--filter", f"label={LABEL}")
        if left:
            try:
                docker(sock, "rm", *left, run=run)
            except (OSError, subprocess.TimeoutExpired):
                pass
        return
    # A first pull on a slow line is not a hung start, and a dead socket is wake_docker's.
    if image_missing(sock, run) or not answers():
        return
    linux = (system or sys.platform) == "linux"
    figures = (pressure or read_pressure)() if linux else None
    loaded = bool(figures) and max(figures.values()) >= LOADED
    hung = (f"`docker run --rm {IMAGE} true` had not finished within {PROBE_SECONDS} seconds"
            f"{load_figures(figures, cores() if linux else None)}")
    before, state["hung"] = state.get("hung"), now
    since = state["hung_since"] = state.get("hung_since", before) if before else now
    save(db, state)
    held = None
    if before and now - since < BUILD_PATIENCE_SECONDS:
        held = ("a build runs" if building() else "the host is loaded" if loaded
                else "the machine is busy" if busy() else None)
    if held:
        at = time.strftime("%H:%M", time.localtime(since))
        say(f"the Docker probe timed out, nothing restarted while {held}: {hung}; "
            f"timing out since {at}")
    elif before and state.get("unproven"):
        left = ", ".join(created(sock, run)) or "none"
        file_item(state, now, f"two probes in a row: {hung}; containers left in Created: {left}",
                  say)
        save(db, state)
    elif before and may_restart(state, now):
        first, second = (time.strftime("%H:%M", time.localtime(at)) for at in (before, now))
        restart_desktop(db, state, now, restart or desktop.restart,
                        f"the probes at {first} and {second} both timed out: {hung} while its "
                        "socket answered", say)
    else:
        say(f"the Docker probe timed out, nothing restarted: {hung}")
