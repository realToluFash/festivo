"""The self-update: the installed `sq` moves to `main` only on a commit CI passed."""

import pathlib
import subprocess
import tempfile
import unittest
from unittest import mock

from soirely_queue import store, update

SHA, TREE = "a" * 40, "t" * 40


class Green(unittest.TestCase):
    def setUp(self):
        self.db = store.connect(":memory:")

    def test_ci_word_on_a_commit(self):
        store.set_meta(self.db, "main_history", [{"headSha": SHA, "conclusion": "success"},
                                              {"headSha": SHA, "conclusion": "skipped"}])
        self.assertTrue(update.green(self.db, SHA))
        store.set_meta(self.db, "main_history", [{"headSha": SHA, "conclusion": "failure"}])
        self.assertFalse(update.green(self.db, SHA))
        self.assertIsNone(update.green(self.db, "b" * 40))


class Check(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.home = pathlib.Path(self.folder.name) / "soirely-roles"
        self.db = store.connect(":memory:")
        self.said = []

    def tearDown(self):
        self.folder.cleanup()

    def check(self, runs, installed=None, now=1000.0, force=True, trees=None):
        if installed:
            (self.home / "sq").mkdir(parents=True, exist_ok=True)
            update.tree_file(self.home).write_text(installed)
        store.set_meta(self.db, "main_history", runs)
        answers = {"rev-parse origin/main": SHA, "rev-parse origin/main:tools/queue": TREE,
                   **{f"rev-parse {sha}:tools/queue": tree
                      for sha, tree in (trees or {}).items()}}

        def git(_, *asked):
            if " ".join(asked) not in answers:
                raise subprocess.CalledProcessError(128, asked, stderr="unknown revision")
            return answers[" ".join(asked)]

        with mock.patch.object(update, "git", side_effect=git), \
                mock.patch.object(update, "install_from_main") as install:
            done = update.check(self.db, self.home, now, self.said.append, force=force,
                                fetch=False)
        return done, install

    def test_a_green_main_with_a_new_sq_is_installed(self):
        done, install = self.check([{"headSha": SHA, "conclusion": "success"}], "old")
        self.assertTrue(done)
        install.assert_called_once_with(self.home, SHA, TREE)

    def test_a_red_main_keeps_the_installed_sq(self):
        done, install = self.check([{"headSha": SHA, "conclusion": "failure"}], "old")
        self.assertFalse(done)
        install.assert_not_called()
        self.assertIn("CI has not passed it", self.said[0])

    def test_a_cancelled_tip_is_installed_when_ci_passed_the_same_sq_before_it(self):
        runs = [{"headSha": SHA, "conclusion": "cancelled"},
                {"headSha": "c" * 40, "conclusion": "cancelled"},
                {"headSha": "b" * 40, "conclusion": "success"}]
        done, install = self.check(runs, "old", trees={"c" * 40: TREE, "b" * 40: TREE})
        self.assertTrue(done)
        install.assert_called_once_with(self.home, SHA, TREE)

    def test_a_pass_on_another_sq_or_an_unknown_commit_installs_nothing(self):
        runs = [{"headSha": SHA, "conclusion": "cancelled"},
                {"headSha": "b" * 40, "conclusion": "success"},
                {"headSha": "d" * 40, "conclusion": "success"}]
        done, install = self.check(runs, "old", trees={"b" * 40: "older"})
        self.assertFalse(done)
        install.assert_not_called()
        self.assertIn("CI has not passed it", self.said[0])

    def test_the_same_tree_is_not_installed_again(self):
        done, install = self.check([{"headSha": SHA, "conclusion": "success"}], TREE)
        self.assertFalse(done)
        install.assert_not_called()

    def test_it_checks_at_most_every_ten_minutes(self):
        store.set_meta(self.db, "update_checked_at", 1000.0)
        done, install = self.check([{"headSha": SHA, "conclusion": "success"}], "old",
                                   now=1300.0, force=False)
        self.assertFalse(done)
        install.assert_not_called()

    def test_copy_leaves_the_tests_and_records_the_tree(self):
        source = pathlib.Path(self.folder.name) / "queue"
        (source / "tests").mkdir(parents=True)
        (source / "sq").write_text("run")
        (source / "README.md").write_text("docs")
        update.copy(source, self.home, TREE)
        self.assertEqual(sorted(p.name for p in (self.home / "sq").iterdir()), [".tree", "sq"])
        self.assertEqual(update.installed(self.home), TREE)
