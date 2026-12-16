"""Pause, resume, start and stop, as `sq web` asks for them."""

import json
import pathlib
import tempfile
import unittest
from unittest import mock

from soirely_queue import controls, github, runner, settings, shared, store

from tests.fakes import FakeRefs
from tests.test_runner import FakePlatform, config

NOW = 1_000_000


class Act(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = pathlib.Path(self.folder.name)
        for name in ("festivo", "soirely-ops", "soirely-dev2"):
            (self.root / name).mkdir()
        self.home = self.root / "home"
        self.db = store.connect(":memory:")
        self.platform = FakePlatform()
        self.platform.timer_active = lambda: True
        self.platform.enable = mock.Mock()
        self.settings = config(self.root, machine="tolu-linux",
                               roles={"ops": {}, "dev2": {}, "lead": {}})
        self.refs = FakeRefs()
        for patch in (mock.patch("soirely_queue.machine.load", return_value=self.settings),
                      mock.patch("soirely_queue.agents.start_stacks")):
            patch.start()
            self.addCleanup(patch.stop)

    def act(self, action, role=None, refs=None):
        return controls.act(self.db, self.home, self.platform, action, role, by="192.168.1.20",
                            refs=lambda: refs or self.refs, load=lambda: self.settings, now=NOW)

    def logged(self):
        path = self.home / "runs" / f"{controls.LOG}.jsonl"
        return [json.loads(line) for line in path.read_text().splitlines()]

    def test_a_pause_and_a_resume_say_what_sq_pause_and_sq_resume_say(self):
        self.assertEqual(self.act("pause"),
                         (200, {"said": "paused: no role ticks, running workers finish their "
                                        "item"}))
        self.assertTrue(runner.paused(self.db))
        self.assertEqual(self.act("resume"), (200, {"said": "resumed"}))
        self.assertIsNone(runner.paused(self.db))

    def test_resuming_one_machine_says_every_machine_is_still_paused(self):
        store.set_meta(self.db, "shared_view", {"paused": {"machine": "tolu-mac"}})
        self.assertEqual(self.act("resume")[1]["said"],
                         "resumed; every machine is still paused by tolu-mac: "
                         "sq resume --everywhere")

    def test_a_pause_everywhere_is_shared_and_shown_here_at_once(self):
        status, said = self.act("pause-everywhere")
        self.assertEqual(status, 200)
        self.assertIn("paused every machine", said["said"])
        self.assertEqual(self.refs.data(shared.PAUSE)["machine"], "tolu-linux")
        self.assertEqual(store.get_meta(self.db, "shared_view")["paused"],
                         {"machine": "tolu-linux", "at": NOW})
        self.assertEqual(self.act("pause-everywhere")[1],
                         {"said": "every machine was already paused"})
        self.assertEqual(self.act("resume-everywhere")[0], 200)
        self.assertIsNone(self.refs.data(shared.PAUSE))
        self.assertIsNone(store.get_meta(self.db, "shared_view")["paused"])

    def test_github_out_of_reach_is_a_bad_gateway_and_changes_nothing_here(self):
        refs = mock.Mock()
        refs.create.side_effect = github.GitHubError("gh api: could not resolve host")
        status, said = self.act("pause-everywhere", refs=refs)
        self.assertEqual(status, 502)
        self.assertIn("could not resolve host", said["error"])
        self.assertIsNone(store.get_meta(self.db, "shared_view"))

    def test_a_role_is_started_and_stopped_as_sq_start_and_sq_stop_do(self):
        status, said = self.act("start", "dev2")
        self.assertEqual((status, said["said"]),
                         (200, "started dev2; the first tick is within a minute"))
        self.assertEqual(runner.started(self.db), {"dev2"})
        self.assertEqual(self.act("stop", "dev2"),
                         (200, {"said": "stopped dev2; a running worker finishes its item"}))
        self.assertEqual(runner.started(self.db), set())

    def test_a_start_from_the_page_leaves_the_manager_and_a_pause_as_they_are(self):
        store.set_meta(self.db, "paused", "24 Nov 10:00")
        with mock.patch("soirely_queue.update.check") as update:
            said = self.act("start", "ops")[1]["said"]
        self.assertEqual(said, "started ops; it ticks once this machine is resumed")
        self.assertEqual(self.platform.installed, 0)
        self.platform.enable.assert_not_called()
        update.assert_not_called()
        self.assertTrue(runner.paused(self.db))

    def test_a_start_while_every_machine_is_paused_says_so_after_this_machines_own_pause(self):
        store.set_meta(self.db, "shared_view", {"paused": {"machine": "tolu-mac"}})
        self.assertEqual(self.act("start", "ops")[1]["said"],
                         "started ops; it ticks once every machine is resumed")
        store.set_meta(self.db, "paused", "24 Nov 10:00")
        self.assertEqual(self.act("start", "dev2")[1]["said"],
                         "started dev2; it ticks once this machine is resumed")

    def test_a_start_says_so_when_the_manager_is_not_running(self):
        self.platform.timer_active = lambda: False
        self.assertEqual(self.act("start", "ops")[1]["said"],
                         "started ops; the manager is not running here: just agents up")

    def test_a_role_not_listed_or_not_ready_is_refused_with_sqs_own_error(self):
        status, said = self.act("start", "qa")
        self.assertEqual(status, 409)
        self.assertTrue(said["error"].startswith("error: qa not in "))
        status, said = self.act("start", "lead")
        self.assertEqual(status, 409)
        self.assertTrue(said["error"].startswith("error: lead is refused here: "))
        self.assertEqual(self.act("stop", "qa")[0], 409)
        self.assertEqual(runner.started(self.db), set())

    def test_an_unknown_control_or_a_missing_or_stray_role_is_refused(self):
        self.assertEqual(self.act("down")[0], 404)
        self.assertEqual(self.act("start"), (400, {"error": "start needs a role"}))
        self.assertEqual(self.act("pause", "ops"), (400, {"error": "pause takes no role"}))
        self.assertFalse((self.home / "runs" / f"{controls.LOG}.jsonl").exists())

    def test_each_control_is_logged_with_the_address_it_came_from(self):
        self.act("stop", "ops")
        self.act("start", "qa")
        self.assertEqual(
            [(e["action"], e["role"], e["from"], e["failed"]) for e in self.logged()],
            [("stop", "ops", "192.168.1.20", False), ("start", "qa", "192.168.1.20", True)])
        self.assertEqual(self.logged()[0]["at"], NOW)


class Settings(unittest.TestCase):
    """A save and an undo from the page's Settings, against agents.json in a temporary folder."""

    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = pathlib.Path(self.folder.name)
        for name in ("festivo", "soirely-ops", "soirely-dev2"):
            (self.root / name).mkdir()
        self.home = self.root / "home"
        self.file = self.root / "agents.json"
        self.file.write_text(json.dumps(config(self.root, roles={"ops": {}, "dev2": {}}),
                                        indent=2) + "\n")

    def revision(self):
        return settings.read(self.file)["revision"]

    def change(self, asked):
        return controls.change(self.home, asked, "192.168.1.20", self.file, now=NOW)

    def logged(self):
        path = self.home / "runs" / f"{controls.LOG}.jsonl"
        return [json.loads(line) for line in path.read_text().splitlines()]

    def test_a_save_says_what_changed_logs_old_and_new_and_answers_with_the_file(self):
        status, answer = self.change({"changes": {"dev2": {"effort": "high"},
                                                  "machine": {"dailyBudgetUsd": 40}},
                                      "revision": self.revision()})
        said = "dev2: effort None → high; machine: dailyBudgetUsd None → 40"
        self.assertEqual((status, answer["said"]), (200, said))
        self.assertEqual(answer["settings"]["roles"]["dev2"]["effort"]["value"], "high")
        self.assertEqual(self.logged(), [{
            "at": NOW, "action": "settings", "from": "192.168.1.20",
            "changes": {"dev2": {"effort": {"old": None, "new": "high"}},
                        "machine": {"dailyBudgetUsd": {"old": None, "new": 40}}},
            "said": said, "failed": False}])

    def test_a_refused_save_is_logged_and_answers_with_the_file_as_it_now_is(self):
        stale = self.revision()
        self.change({"changes": {"dev2": {"effort": "high"}}, "revision": stale})
        status, answer = self.change({"changes": {"dev2": {"effort": "low"}},
                                      "revision": stale})
        self.assertEqual(status, 409)
        self.assertIn("changed since the page read it", answer["error"])
        self.assertEqual(answer["settings"]["roles"]["dev2"]["effort"]["value"], "high")
        self.assertTrue(self.logged()[-1]["failed"])

    def test_a_save_that_names_no_fields_is_refused(self):
        self.assertEqual(self.change({"changes": {}})[0], 400)
        self.assertEqual(self.change({"changes": "effort=high"})[0], 400)

    def test_an_undo_puts_the_file_back_once_and_is_logged(self):
        before = self.file.read_text()
        self.change({"changes": {"dev2": {"effort": "high"}}, "revision": self.revision()})
        status, answer = controls.undo(self.home, {"revision": self.revision()},
                                       "192.168.1.20", self.file, now=NOW)
        said = ("put back agents.json as it was before the last change: "
                "dev2: effort high → None")
        self.assertEqual((status, answer["said"]), (200, said))
        self.assertEqual(self.file.read_text(), before)
        self.assertFalse(answer["settings"]["undo"])
        self.assertEqual(self.logged()[-1], {
            "at": NOW, "action": "undo", "from": "192.168.1.20",
            "changes": {"dev2": {"effort": {"old": "high", "new": None}}},
            "said": said, "failed": False})
        status, answer = controls.undo(self.home, {"revision": self.revision()}, "x",
                                       self.file)
        self.assertEqual((status, answer["error"]), (409, "error: there is no change to undo"))


class Queue(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.home = pathlib.Path(self.folder.name)
        self.db = store.connect(":memory:")
        store.put_story(self.db, {"id": 7, "name": "Seat a guest", "state": "Ready For Dev",
                                  "url": "https://app.shortcut.com/s/7"})
        store.record(self.db, [
            {"fingerprint": f, "pool": "dev", "roles": ["dev", "dev2"], "kind": "story",
             "reason": f, "priority": 40, "story_id": story, "pr": None}
            for f, story in (("a", 7), ("b", 8), ("c", 9))], NOW)
        self.ids = {row["reason"]: row["id"] for row in store.waiting(self.db, "dev")}

    def act(self, path, **asked):
        return controls.queue_act(self.db, self.home, path, dict(asked, role="dev"),
                                  "192.168.1.20", NOW)

    def waiting(self, answer):
        return [(row["reason"], row["placed"]) for row in answer["queue"]["waiting"]]

    def test_the_queue_is_what_is_held_then_all_that_waits_each_with_its_story(self):
        store.claim(self.db, "dev", NOW, worker="dev")
        status, view = controls.queue(self.db, "dev", NOW)
        self.assertEqual(status, 200)
        self.assertEqual([(row["reason"], row["worker"], row["story"], row["url"])
                          for row in view["held"]],
                         [("a", "dev", "Seat a guest", "https://app.shortcut.com/s/7")])
        self.assertEqual([(row["reason"], row["placed"], row["owned"], row["shared"])
                          for row in view["waiting"]],
                         [("b", False, False, ["dev2"]), ("c", False, False, ["dev2"])])
        self.assertEqual(controls.queue(self.db, "nobody", NOW)[0], 404)

    def test_an_order_places_those_items_first_and_an_empty_one_puts_sqs_back(self):
        status, answer = self.act("/queue/order", order=[self.ids["c"], self.ids["a"]])
        self.assertEqual((status, answer["said"]),
                         (200, "dev: 2 items placed first, in your order; the rest follow in "
                               "sq's"))
        self.assertEqual(self.waiting(answer), [("c", True), ("a", True), ("b", False)])
        status, answer = self.act("/queue/order", order=[])
        self.assertEqual((status, answer["said"]), (200, "dev: back to sq's order"))
        self.assertEqual(self.waiting(answer), [("a", False), ("b", False), ("c", False)])
        self.assertEqual(self.act("/queue/order", order=["1"])[0], 400)

    def test_an_item_is_added_in_the_owners_words_about_a_story_sq_knows_or_none(self):
        status, answer = self.act("/queue/add", text="  rebase it\n on main ", story="sc-7")
        self.assertEqual(status, 200)
        first = answer["queue"]["waiting"][0]
        self.assertEqual((first["reason"], first["story_id"], first["owned"], first["shared"]),
                         ("rebase it on main", 7, True, []))
        self.assertEqual(self.act("/queue/add", text="tidy up")[0], 200)
        for asked, status in (({"text": " "}, 400), ({"text": "x" * 2001}, 400),
                              ({"text": "x", "story": "seven"}, 400),
                              ({"text": "x", "story": "\u00b2"}, 400),
                              ({"text": "x", "story": "sc-" + "9" * 20}, 400),
                              ({"text": "x", "story": "sc-404"}, 409)):
            answer = self.act("/queue/add", **asked)
            self.assertEqual(answer[0], status)
            self.assertTrue(answer[1]["error"].startswith("error: "))
        self.assertEqual(len(answer[1]["queue"]["waiting"]), 5)

    def test_only_an_added_item_is_taken_back(self):
        added = self.act("/queue/add", text="tidy up")[1]["queue"]["waiting"][0]["id"]
        self.assertEqual(self.act("/queue/drop", id=self.ids["a"])[0], 409)
        status, answer = self.act("/queue/drop", id=added)
        self.assertEqual((status, len(answer["queue"]["waiting"])), (200, 3))

    def test_each_change_is_logged_and_an_unknown_role_or_path_is_not_found(self):
        self.act("/queue/add", text="tidy up")
        path = self.home / "runs" / f"{controls.LOG}.jsonl"
        logged = json.loads(path.read_text().splitlines()[-1])
        self.assertEqual((logged["action"], logged["role"], logged["asked"], logged["from"],
                          logged["failed"]),
                         ("queue/add", "dev", {"text": "tidy up"}, "192.168.1.20", False))
        self.assertEqual(self.act("/queue/empty")[0], 404)
        self.assertEqual(controls.queue_act(self.db, self.home, "/queue/add",
                                            {"role": "nobody", "text": "x"}, "x", NOW)[0], 404)
