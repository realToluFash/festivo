import io
import pathlib
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest import mock

from soirely_queue import actions, checkpoints, cli, drawing, payloads, roles, runner, store
from soirely_queue.ledger import Printer

NOW = 1_000_000.0
STORY = {"id": 7, "name": "Seat a guest", "state": "Demo Review", "labels": [], "epic": None,
         "url": "u", "description": "", "tasks": [], "links": [], "comments": [], "done": False}


class Checkpoints(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = pathlib.Path(folder.name)
        self.db = store.connect(":memory:")

    def save(self, text="R1 held at abc1234", role="demo", at=NOW):
        return checkpoints.save(self.home, role, 7, text, at)

    def read(self, role="demo", now=NOW + 5):
        printer = Printer(self.db, role, now=now, home=self.home)
        with mock.patch("soirely_queue.machine.manual_testers", return_value={}):
            payloads.story_for(printer, self.db, STORY, role)
        printer.save()
        return printer.text()

    def write(self, text, role="demo"):
        context = actions.Context(self.db, role, self.home / "cache")
        return actions.checkpoint(context, mock.Mock(story="sc-7", text=text))

    def test_the_next_run_is_given_the_page_in_full_every_time(self):
        self.save()
        for hours in (0, 3):
            self.assertIn("  R1 held at abc1234", self.read(now=NOW + 5 + hours * 3600))

    def test_one_run_is_given_it_once(self):
        self.save()
        self.read()
        self.assertIn("Your checkpoint on sc-7 (shown above)", self.read(now=NOW + 6))

    def test_a_save_replaces_the_last(self):
        self.save()
        self.save("R2 passed", at=NOW + 1)
        text = self.read()
        self.assertIn("R2 passed", text)
        self.assertNotIn("R1 held", text)

    def test_only_the_notes_written_since_come_with_it(self):
        store.add_note(self.db, "demo", 7, "serving the build", NOW - 5)
        self.save()
        store.add_note(self.db, "demo", 7, "verdict posted", NOW + 2)
        text = self.read()
        self.assertIn("Your notes since it:\n  - verdict posted", text)
        self.assertNotIn("serving the build", text)

    def test_with_no_page_the_last_notes_are_given_as_before(self):
        store.add_note(self.db, "demo", 7, "serving the build", NOW - 5)
        self.assertIn("Your notes from earlier runs:\n  - serving the build", self.read())

    def test_each_role_has_its_own(self):
        self.save()
        self.assertNotIn("R1 held", self.read(role="uxr"))

    def test_every_role_may_save_one(self):
        for role in roles.ROLES:
            self.assertIn("checkpoint saved", self.write("where it stands", role))

    def test_an_empty_or_an_overlong_one_is_refused_and_keeps_the_last(self):
        self.save()
        for text in ("  \n", "x" * (checkpoints.LIMIT + 1)):
            with self.assertRaises(actions.Refused):
                self.write(text)
        self.assertEqual(checkpoints.read(self.home, "demo", 7)["text"], "R1 held at abc1234")

    def test_a_page_not_saved_for_sixty_days_goes(self):
        old = self.save(at=NOW - 61 * 86400)
        checkpoints.save(self.home, "demo", 8, "another", NOW)
        self.assertFalse(old.exists())


class Reminder(unittest.TestCase):
    setUp, save = Checkpoints.setUp, Checkpoints.save

    def done(self, kind="story"):
        store.record(self.db, [{"fingerprint": "f", "pool": "demo", "roles": ["demo"],
                                "kind": kind, "reason": "r", "priority": 1, "story_id": 7}], NOW)
        store.claim(self.db, "demo", NOW)
        session = mock.Mock(db=self.db, role="demo")
        out = io.StringIO()
        with redirect_stdout(out), mock.patch("soirely_queue.cli.home", return_value=self.home):
            cli.cmd_done(session, mock.Mock(id="1", note="held"))
        self.assertEqual(store.item(self.db, 1)["status"], "done")
        return out.getvalue()

    def test_a_run_that_leaves_no_page_is_told(self):
        self.assertIn("sc-7's checkpoint is missing", self.done())

    def test_a_run_that_leaves_the_last_ones_page_is_told(self):
        self.save(at=NOW - 60)
        self.assertIn("is from an earlier run", self.done("inbox"))

    def test_a_run_that_saved_one_is_not(self):
        self.save(at=NOW + 1)
        self.assertEqual(self.done(), "done\n")

    def test_a_short_errand_on_a_story_with_no_page_is_not(self):
        self.assertEqual(self.done("merge"), "done\n")


class Told(unittest.TestCase):
    def test_every_worker_is_told_to_start_from_it_and_to_leave_one(self):
        row = {"id": 4, "pool": "demo", "kind": "story", "reason": "r", "comments": None}
        text = runner.prompt([row], "demo", "a" * 40, None)
        self.assertIn("start from it", text)
        self.assertIn("`sq demo checkpoint sc-<n>`", text)

    def test_a_drawing_session_is_told_too(self):
        self.assertIn("`sq ux checkpoint sc-7`", drawing.UNATTENDED.format(story=7))
