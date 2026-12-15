"""The run log: one line per run, parsed once while it is unchanged."""

import pathlib
import tempfile
import unittest
from unittest import mock

from soirely_queue import runlog


class Entries(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = pathlib.Path(folder.name)

    def test_a_role_that_never_ran_has_none(self):
        self.assertEqual(runlog.entries(self.home, "qa"), [])

    def test_an_unchanged_log_is_parsed_once_and_a_new_run_is_seen(self):
        runlog.append(self.home, "qa", {"at": 1, "cost_usd": 2})
        with mock.patch.object(runlog.json, "loads", wraps=runlog.json.loads) as loads:
            first = runlog.entries(self.home, "qa")
            self.assertEqual(runlog.entries(self.home, "qa"), [{"at": 1, "cost_usd": 2}])
            self.assertEqual(loads.call_count, 1)
        first.clear()
        runlog.append(self.home, "qa", {"at": 2})
        self.assertEqual([e["at"] for e in runlog.entries(self.home, "qa")], [1, 2])


class StoryRuns(unittest.TestCase):
    def test_a_days_runs_per_story_with_each_roles_share(self):
        with tempfile.TemporaryDirectory() as folder:
            home, now = pathlib.Path(folder), 100_000
            for at in range(12):
                runlog.append(home, "lead", {"at": now - at, "story": 5, "cost_usd": 0.5})
            runlog.append(home, "ux", {"at": now - 10, "story": 5, "cost_usd": 1.0})
            runlog.append(home, "ux", {"at": now - 2 * 86400, "story": 5, "cost_usd": 9.0})
            runlog.append(home, "ux", {"at": now, "story": 5, "cost_usd": 0.1, "exit": 1,
                                       "is_error": True})
            for _ in range(9):
                runlog.append(home, "dev", {"at": now, "story": 6, "cost_usd": 1.0})
            self.assertEqual(runlog.story_runs(home, now), {
                "5": {"runs": 13, "cost": 7.0, "roles": {"lead": 12, "ux": 1}, "recent": 13}})
            self.assertEqual(runlog.story_runs(home, now + 4 * 3600)["5"]["recent"], 0)
