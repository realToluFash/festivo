"""A live session's terminal, as `sq web` opens, reads, writes and closes it."""

import base64
import os
import pathlib
import tempfile
import time
import unittest
from unittest import mock

from soirely_queue import sessions, store, terminals

from tests.test_runner import FakePlatform

NOW = 1_000_000
READ_SECONDS = 60
SESSION = "ab12cd34-0000-4000-8000-000000000000"


def said(answer):
    return base64.b64decode(answer["data"]).decode()


class Pty(unittest.TestCase):
    def open(self, *argv):
        terminal = terminals.Terminal(list(argv), "/", dict(os.environ), 80, 24)
        self.addCleanup(terminal.close)
        return terminal

    def read_until(self, terminal, text, after=0):
        seen, ended, end = "", False, time.monotonic() + READ_SECONDS
        while text not in seen:
            if ended or time.monotonic() >= end:
                why = "the command ended" if ended else f"{READ_SECONDS} seconds passed"
                self.fail(f"{why} without {text!r}: read up to byte {after}, "
                          f"the last of it {seen[-80:]!r}")
            answer = terminal.read(after, hold=1)
            seen, after, ended = seen + said(answer), answer["next"], answer["ended"]
        return seen, after

    def test_what_is_typed_reaches_the_command_and_what_it_writes_is_read_once(self):
        terminal = self.open("sh", "-c", "read line; echo got:$line; sleep 30")
        terminal.write("hello\r")
        seen, after = self.read_until(terminal, "got:hello\r\n")
        self.assertIn("got:hello", seen)
        again = terminal.read(after, hold=0)
        self.assertEqual((said(again), again["ended"]), ("", False))

    def test_the_command_is_given_the_size_asked_for_and_a_new_one_on_a_resize(self):
        terminal = self.open("sh", "-c", "stty size; read line; stty size; sleep 30")
        _, after = self.read_until(terminal, "24 80")
        terminal.resize(132, 40)
        terminal.write("\r")
        self.assertIn("40 132", self.read_until(terminal, "40 132", after)[0])

    def test_a_command_that_ends_says_so_and_closing_hangs_up_one_that_has_not(self):
        done = self.open("sh", "-c", "echo bye")
        seen, after = self.read_until(done, "bye\r\n")
        self.assertTrue(done.read(after, hold=5)["ended"])
        waiting = self.open("sleep", "60")
        waiting.close()
        self.assertTrue(waiting.ended)
        self.assertLess(waiting.process.wait(READ_SECONDS), 0, "ended by a signal")

    def test_only_the_last_of_a_long_output_is_kept_and_a_late_read_starts_there(self):
        terminal = self.open("sh", "-c", "head -c 700000 /dev/zero | tr '\\0' x; echo; echo end")
        self.read_until(terminal, "end", after=699000)
        answer = terminal.read(0, hold=0)
        self.assertLessEqual(len(base64.b64decode(answer["data"])), terminals.KEPT_BYTES)
        self.assertGreater(answer["next"], 700000)


class FakeTerminal:
    def __init__(self, *made):
        self.made, self.closed, self.wrote, self.sized, self.quiet = made, False, [], None, 0

    def read(self, after):
        return {"data": "", "next": after, "ended": False}

    def write(self, text):
        text.encode()
        self.wrote.append(text)

    def resize(self, cols, rows):
        self.sized = (cols, rows)

    def close(self):
        self.closed = True

    def idle(self):
        return self.quiet


class Desk(unittest.TestCase):
    def setUp(self):
        self.made = []

        def make(*given):
            self.made.append(FakeTerminal(*given))
            return self.made[-1]

        self.desk = terminals.Desk(make, lambda seconds: None)

    def open(self, key="s1"):
        return self.desk.open(key, ["claude", "attach", "ab12cd34"], "/", {}, 100, 30)

    def test_a_session_has_one_terminal_and_opening_it_again_closes_the_first(self):
        first = self.open()[1]["id"]
        status, second = self.open()
        self.assertEqual(status, 200)
        self.assertTrue(self.made[0].closed)
        self.assertEqual(self.desk.act("/terminal/read", {"id": first})[0], 404)
        self.assertEqual(self.desk.act("/terminal/read", {"id": second["id"], "after": 7}),
                         (200, {"data": "", "next": 7, "ended": False}))

    def test_no_more_than_a_few_are_open_at_once(self):
        for n in range(terminals.MOST):
            self.assertEqual(self.open(f"s{n}")[0], 200)
        status, answer = self.open("one-more")
        self.assertEqual(status, 409)
        self.assertIn("detach one first", answer["error"])

    def test_keys_a_resize_and_a_close_reach_the_terminal_and_nothing_else_does(self):
        name = self.open()[1]["id"]
        self.assertEqual(self.desk.act("/terminal/write", {"id": name, "data": "hi\r"})[0], 200)
        self.assertEqual(self.desk.act("/terminal/write", {"id": name, "data": 7})[0], 400)
        self.assertEqual(self.desk.act("/terminal/write", {
            "id": name, "data": "x" * (terminals.WRITE_MOST + 1)})[0], 400)
        status, answer = self.desk.act("/terminal/write", {"id": name, "data": "\ud83d"})
        self.assertEqual((status, answer["error"]),
                         (400, "error: half a character cannot be written"))
        self.desk.act("/terminal/resize", {"id": name, "cols": 120, "rows": 40})
        self.assertEqual((self.made[0].wrote, self.made[0].sized), (["hi\r"], (120, 40)))
        self.assertEqual(self.desk.act("/terminal/close", {"id": name})[0], 200)
        self.assertTrue(self.made[0].closed)
        self.assertEqual(self.desk.act("/terminal/write", {"id": name, "data": "x"})[0], 404)

    def test_a_terminal_the_page_stopped_reading_is_closed(self):
        desk = terminals.Desk(lambda *given: self.made.append(FakeTerminal(*given))
                              or self.made[-1], self.left)
        desk.sweeping = True
        desk.open("read", ["claude"], "/", {})
        desk.open("left", ["claude"], "/", {})
        self.made[1].quiet = terminals.IDLE_SECONDS + 1
        desk.sweep()
        self.assertEqual([t.closed for t in self.made], [True, True])
        self.assertFalse(desk.sweeping)

    def left(self, seconds):
        """Between the sweep's rounds, the page stops reading the other one too."""
        if self.made[1].closed:
            self.made[0].quiet = terminals.IDLE_SECONDS + 1

    def test_a_command_that_cannot_start_is_a_bad_gateway(self):
        def make(*given):
            raise OSError("no pty")

        status, answer = terminals.Desk(make).open("s", ["claude"], "/", {})
        self.assertEqual(status, 502)
        self.assertIn("no pty", answer["error"])

    def test_a_terminal_whose_replacement_cannot_start_stays_open(self):
        first = self.open()[1]["id"]
        started, self.desk.make = self.desk.make, mock.Mock(side_effect=OSError("no pty"))
        self.assertEqual(self.open()[0], 502)
        self.assertFalse(self.made[0].closed)
        self.assertEqual(self.desk.act("/terminal/read", {"id": first})[0], 200)
        self.desk.make = started
        self.assertEqual(self.open()[0], 200)
        self.assertTrue(self.made[0].closed)


class Attach(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = pathlib.Path(self.folder.name)
        self.home = self.root / "home"
        self.db = store.connect(":memory:")
        self.platform = FakePlatform()
        self.platform.active.add("dev2")
        self.run = {"at": NOW, "item": 1, "role": "dev2", "session": SESSION, "bg": "ab12cd34",
                    "folder": str(self.root / "claude"), "cwd": str(self.root)}
        self.listing = {"ab12cd34": {"sessionId": SESSION}}

    def attach(self, session=SESSION):
        return terminals.attach(self.db, self.home, self.platform, session,
                                listed=lambda env: self.listing)

    def test_a_live_background_session_is_opened_with_claude_attach_under_its_account(self):
        sessions.begin(self.db, "dev2", self.run)
        argv, cwd, env = self.attach()
        self.assertEqual((argv, cwd), (["claude", "attach", "ab12cd34"], str(self.root)))
        self.assertEqual((env["CLAUDE_CONFIG_DIR"], env["TERM"]),
                         (str(self.root / "claude"), "xterm-256color"))

    def test_a_session_that_is_not_a_live_background_one_here_is_refused_with_why(self):
        self.assertIn("no worker on this machine", self.attach())
        self.assertIn("no worker on this machine", self.attach("ab12cd34"))
        sessions.begin(self.db, "dev2", dict(self.run, bg=None))
        self.assertIn("only a background session", self.attach())
        sessions.begin(self.db, "dev2", self.run)
        self.listing = {}
        self.assertIn("Claude no longer lists session ab12cd34", self.attach())
        self.platform.active.clear()
        self.assertIn("the session has ended", self.attach())
