"""A live background session opened in `sq web`: `claude attach` in a pseudo-terminal on the
machine the session runs on, its screen read and its keys written by the page. The attach is
only a window on the session, about 100 MB of one: closing it leaves the session running, so
the page closes it whenever nobody is looking, and one the page stops reading is closed here."""

import base64
import fcntl
import os
import pathlib
import pty
import signal
import struct
import subprocess
import sys
import termios
import threading
import time
import uuid

from . import background, runner, runtimes, sessions

KEPT_BYTES = 512 << 10
# A page reads again at once, so one that has not for this long has gone.
IDLE_SECONDS = 20
HOLD_SECONDS = 4
MOST = 4
WRITE_MOST = 16 << 10
COLS, ROWS = (20, 400), (5, 200)
# Run in the new process, which takes the pseudo-terminal as its own before it becomes the
# command: the page's server has threads, and a fork of it may not safely run Python.
TAKE = ("import fcntl, os, sys, termios; os.setsid(); fcntl.ioctl(0, termios.TIOCSCTTY, 0); "
        "os.execvp(sys.argv[1], sys.argv[1:])")
PATHS = ("/terminal/open", "/terminal/read", "/terminal/write", "/terminal/resize",
         "/terminal/close")


def clamp(value, least, most, otherwise):
    return min(max(value, least), most) if type(value) is int else otherwise


def attach(db, home, platform, session_id, listed=background.listed):
    """`(argv, cwd, env)` that opens a session sq started and that still runs here, or the
    reason it cannot be opened."""
    run = sessions.recorded(db, home, session_id) if sessions.ID.fullmatch(session_id or "") \
        else None
    if not run:
        return "error: no worker on this machine recorded that session"
    if run.get("runtime") == runtimes.CODEX or not run.get("bg") or not run.get("folder"):
        return "error: only a background session can be opened, and this run is not one"
    name = run.get("worker") or run.get("role")
    live = sessions.ended(home, run) is None and (
        sessions.drawing_now(db, session_id) or platform.worker_active(name)
        and (sessions.current(db, name) or {}).get("session") == session_id)
    if not live:
        return "error: the session has ended; continue it in a terminal with its command"
    env = dict(runner.account_env(run["folder"]), TERM="xterm-256color")
    seen = (listed(env) or {}).get(run["bg"])
    if not seen or seen.get("sessionId") != session_id:
        return f"error: Claude no longer lists session {run['bg']} under {run['folder']}"
    cwd = run.get("cwd") if run.get("cwd") and pathlib.Path(run["cwd"]).is_dir() else None
    return ["claude", "attach", run["bg"]], cwd or str(pathlib.Path.home()), env


class Terminal:
    """One command in a pseudo-terminal. What it wrote is kept from `start`, the last
    `KEPT_BYTES` of it, so a page that reads late misses only what scrolled away."""

    def __init__(self, argv, cwd, env, cols, rows, clock=time.monotonic):
        self.clock, self.data, self.start, self.ended = clock, bytearray(), 0, False
        self.changed, self.read_at = threading.Condition(), clock()
        self.fd, slave = pty.openpty()
        self.resize(cols, rows)
        try:
            self.process = subprocess.Popen([sys.executable, "-c", TAKE, *argv], cwd=cwd,
                                            env=env, stdin=slave, stdout=slave, stderr=slave,
                                            close_fds=True)
        except OSError:
            os.close(self.fd)
            raise
        finally:
            os.close(slave)
        self.pid = self.process.pid
        threading.Thread(target=self.pump, daemon=True).start()

    def pump(self):
        while True:
            try:
                chunk = os.read(self.fd, 65536)
            except OSError:
                chunk = b""
            with self.changed:
                if not chunk:
                    self.ended = True
                    self.changed.notify_all()
                    break
                self.data += chunk
                over = len(self.data) - KEPT_BYTES
                if over > 0:
                    del self.data[:over]
                    self.start += over
                self.changed.notify_all()
        self.process.wait()

    def read(self, after, hold=HOLD_SECONDS):
        """What was written from `after` on, waited for up to `hold` seconds: its bytes,
        where the next read starts, and whether the command has ended."""
        with self.changed:
            self.read_at = self.clock()
            end = lambda: self.start + len(self.data)  # noqa: E731
            if not self.ended and end() <= after:
                self.changed.wait(hold)
            begin = min(max(after, self.start), end())
            self.read_at = self.clock()
            return {"data": base64.b64encode(bytes(self.data[begin - self.start:])).decode(),
                    "next": end(), "ended": self.ended}

    def write(self, text):
        if not self.ended:
            os.write(self.fd, text.encode())

    def resize(self, cols, rows):
        size = struct.pack("HHHH", clamp(rows, *ROWS, 30), clamp(cols, *COLS, 100), 0, 0)
        try:
            fcntl.ioctl(self.fd, termios.TIOCSWINSZ, size)
        except OSError:
            pass

    def close(self):
        """Hangs up, as closing a terminal window does: the command ends, and what it was
        attached to goes on."""
        for sign in (signal.SIGHUP, signal.SIGKILL):
            if self.ended:
                break
            try:
                os.kill(self.pid, sign)
            except OSError:
                break
            with self.changed:
                self.changed.wait_for(lambda: self.ended, 2)
        try:
            os.close(self.fd)
        except OSError:
            pass

    def idle(self):
        return self.clock() - self.read_at


class Desk:
    """The terminals this machine's page has open, one for each session at most."""

    def __init__(self, make=Terminal, sleep=time.sleep):
        self.make, self.sleep = make, sleep
        self.open_now, self.lock, self.sweeping = {}, threading.Lock(), False

    def open(self, key, argv, cwd, env, cols=None, rows=None):
        with self.lock:
            again = [each for each, (held, _) in self.open_now.items() if held == key]
            if len(self.open_now) - len(again) >= MOST:
                return 409, {"error": f"error: {MOST} terminals are open on this machine "
                                      "already; detach one first"}
            try:
                terminal = self.make(argv, cwd, env, cols, rows)
            except OSError as error:
                return 502, {"error": f"error: {argv[0]} did not start ({error})"}
            closing = [self.open_now.pop(each)[1] for each in again]
            name = uuid.uuid4().hex
            self.open_now[name] = (key, terminal)
            if not self.sweeping:
                self.sweeping = True
                threading.Thread(target=self.sweep, daemon=True).start()
        for old in closing:
            old.close()
        return 200, {"id": name}

    def sweep(self):
        while True:
            self.sleep(5)
            with self.lock:
                gone = [name for name, (_, terminal) in self.open_now.items()
                        if terminal.idle() > IDLE_SECONDS]
                closing = [self.open_now.pop(name)[1] for name in gone]
                if not self.open_now:
                    self.sweeping = False
            for terminal in closing:
                terminal.close()
            if not self.sweeping:
                return

    def act(self, path, asked):
        with self.lock:
            found = self.open_now.get(str(asked.get("id") or ""))
            if found and path == "/terminal/close":
                del self.open_now[str(asked["id"])]
        if not found:
            return 404, {"error": "error: that terminal is closed"}
        terminal = found[1]
        if path == "/terminal/read":
            return 200, terminal.read(clamp(asked.get("after"), 0, 1 << 62, 0))
        if path == "/terminal/write":
            text = asked.get("data")
            if not isinstance(text, str) or len(text) > WRITE_MOST:
                return 400, {"error": "error: nothing to write, or too much at once"}
            try:
                terminal.write(text)
            except UnicodeEncodeError:
                return 400, {"error": "error: half a character cannot be written"}
        elif path == "/terminal/resize":
            terminal.resize(asked.get("cols"), asked.get("rows"))
        elif path == "/terminal/close":
            terminal.close()
        else:
            return 404, {"error": "no such control"}
        return 200, {}
