"""ops@<machine>: what each machine checks for itself, and the work it becomes."""

import os
import pathlib
import subprocess
import tempfile
import time
import unittest
import urllib.error
from unittest import mock

from soirely_queue import cli, local, store, work

DAY = 24 * 60 * 60


class Checks(unittest.TestCase):
    def setUp(self):
        self.db = store.connect(":memory:")
        self.config = {"machine": "tolu-linux", "minFreeGb": 15}

    def found(self, now=DAY * 10, free=100.0, cache=1.0):
        return local.checks(self.db, self.config, now, cache=lambda: cache, free=lambda c: free,
                            vm=lambda: None, usage=lambda: None,
                            largest=lambda c, start: "soirely-qa3 16.0 GB")

    def items(self):
        return work.machine_items(store.get_meta(self.db, "machine_checks"))

    def test_a_quiet_machine_gets_only_its_daily_sweep(self):
        self.found()
        self.assertEqual([(i["kind"], i["pool"], i["roles"]) for i in self.items()],
                         [("machine", "ops@tolu-linux", ["ops"])])
        self.assertIn("daily sweep of tolu-linux", self.items()[0]["reason"])

    def test_a_low_disk_and_a_large_build_cache_each_wake_ops_here(self):
        self.found(free=4.0, cache=40.0)
        reasons = [i["reason"] for i in self.items()]
        self.assertIn("only 4 GB free on tolu-linux", reasons[0])
        self.assertIn("build cache is 40 GB", reasons[1])
        self.assertEqual([i["priority"] for i in self.items()][:2], [work.PULL_REQUEST] * 2)

    def docker_found(self, now=DAY * 10, vm=(5.0, 136.0), pruned=None):
        pruned = [] if pruned is None else pruned
        local.checks(self.db, self.config, now, cache=lambda: 1.0, free=lambda c: 100.0,
                     vm=lambda: vm, prune=lambda: pruned.append(1),
                     usage=lambda: {"Images": ("114GB", "73GB"), "Build Cache": ("2.4GB", "2.4GB")})
        return [i["reason"] for i in self.items() if ":docker-disk:" in i["fingerprint"]], pruned

    def test_a_nearly_full_docker_vm_disk_wakes_ops_naming_space_and_what_holds_it(self):
        reasons, pruned = self.docker_found()
        self.assertEqual(len(reasons), 1)
        self.assertIn("5 GB free of 136 GB", reasons[0])
        self.assertIn("images 114GB (73GB reclaimable)", reasons[0])
        self.assertIn("build cache 2.4GB", reasons[0])
        self.assertEqual(pruned, [1])

    def test_a_docker_vm_disk_with_room_wakes_no_one_and_clears_nothing(self):
        reasons, pruned = self.docker_found(vm=(60.0, 136.0))
        self.assertEqual((reasons, pruned), ([], []))

    def test_only_the_build_cache_is_cleared_and_not_waited_on(self):
        with mock.patch("soirely_queue.local.subprocess.Popen") as run:
            local.prune_build_cache()
        self.assertEqual(run.call_args.args[0], ["docker", "builder", "prune", "-af"])

    def test_the_disk_is_read_from_a_df_line_in_an_image_the_stack_holds(self):
        df = ("Filesystem 1024-blocks Used Available Capacity Mounted on\n"
              "overlay 142606336 100000000 5000000 96% /\n")
        image = local.gauge_image()
        self.assertTrue(image.startswith("postgres:17"))
        with mock.patch("soirely_queue.local.subprocess.run") as run, \
                mock.patch("soirely_queue.local.gauge_image", return_value=image):
            run.return_value = mock.Mock(stdout=df)
            self.assertEqual(local.vm_disk_gb(), (5.0, 142.606336))
        argv = run.call_args.args[0]
        self.assertIn("--pull=never", argv)
        self.assertIn(image, argv)

    def test_the_gauge_image_is_found_from_the_installed_copy_inside_dot_git(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = pathlib.Path(tmp)
            installed = repo / ".git" / "soirely-roles" / "sq" / "soirely_queue"
            git = ["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t"]
            subprocess.run(git + ["init", "-q"], check=True)
            (repo / "compose.yaml").write_text("services:\n  db:\n    image: postgres:17.99-alpine\n")
            subprocess.run(git + ["add", "compose.yaml"], check=True)
            subprocess.run(git + ["commit", "-qm", "x"], check=True)
            installed.mkdir(parents=True)
            self.assertEqual(local.gauge_image(installed), "postgres:17.99-alpine")

    def test_a_disk_docker_cannot_read_while_it_answers_says_so(self):
        text = local.docker_disk_finding("m", 15, lambda: None, lambda: {"Images": ("1GB", "0B")},
                                         lambda: None)
        self.assertIn("could not be read", text)
        self.assertIsNone(local.docker_disk_finding("m", 15, lambda: None, lambda: None,
                                                    lambda: None))

    def test_docker_is_asked_at_most_every_half_hour(self):
        asked = []
        local.checks(self.db, self.config, DAY, cache=lambda: asked.append(1) or 1.0,
                     free=lambda c: 100.0, vm=lambda: None, usage=lambda: None)
        local.checks(self.db, self.config, DAY + 600, cache=lambda: asked.append(1) or 1.0,
                     free=lambda c: 100.0, vm=lambda: None, usage=lambda: None)
        self.assertEqual(len(asked), 1)

    def test_one_finding_wakes_ops_once_a_day(self):
        self.found(cache=40.0)
        today = {i["fingerprint"] for i in self.items()}
        self.found(now=DAY * 10 + 3600, cache=40.0)
        self.assertEqual({i["fingerprint"] for i in self.items()}, today)
        self.found(now=DAY * 11, cache=40.0)
        self.assertFalse(today & {i["fingerprint"] for i in self.items()})

    def stalled_items(self, now):
        self.found(now=now)
        return [i for i in self.items() if ":sync-stalled:" in i["fingerprint"]]

    def test_a_stalled_sync_wakes_ops_once_and_a_whole_sync_ends_the_stall(self):
        store.set_meta(self.db, "synced_ok_at", DAY)
        self.assertEqual(self.stalled_items(DAY + 600), [])
        first = self.stalled_items(DAY + 1000)
        self.assertEqual(len(first), 1)
        self.assertEqual([i["fingerprint"] for i in self.stalled_items(DAY + 5000)],
                         [first[0]["fingerprint"]])
        store.set_meta(self.db, "synced_ok_at", DAY + 6000)
        self.assertEqual(self.stalled_items(DAY + 6060), [])
        again = self.stalled_items(DAY + 6000 + 1000)
        self.assertNotEqual(again[0]["fingerprint"], first[0]["fingerprint"])

    def disk_item(self, now):
        self.found(now=now, free=4.0)
        cli.refresh_work(self.db, now)
        return next(i["fingerprint"] for i in self.items() if "GB free" in i["reason"])

    def test_a_disk_item_stays_one_item_while_it_is_open_or_claimed(self):
        first = self.disk_item(DAY * 10)
        self.assertEqual(self.disk_item(DAY * 10 + 600), first)
        self.assertTrue(store.claim(self.db, "ops", DAY * 10 + 700))
        self.assertEqual(self.disk_item(DAY * 11 + 600), first)

    def test_a_fall_under_the_floor_after_the_disk_item_is_done_wakes_ops_again(self):
        first = self.disk_item(DAY * 10)
        row = self.db.execute("select id from work where fingerprint = ?", (first,)).fetchone()
        store.finish(self.db, row["id"], "cleared", DAY * 10 + 600)
        self.found(now=DAY * 10 + 1200)
        cli.refresh_work(self.db, DAY * 10 + 1200)
        again = self.disk_item(DAY * 10 + 3600)
        self.assertNotEqual(again, first)
        status = self.db.execute("select status from work where fingerprint = ?",
                                 (again,)).fetchone()["status"]
        self.assertEqual(status, "open")

    def test_a_dry_run_keeps_no_new_disk_period(self):
        local.checks(self.db, self.config, DAY * 10, cache=lambda: 1.0, free=lambda c: 4.0,
                     dry_run=True)
        self.assertIsNone(store.get_meta(self.db, "disk_period"))

    def test_urgent_findings_come_before_the_sweep_and_go_once_cleared(self):
        self.found(free=4.0, cache=40.0)
        self.assertIn("just prune-build-cache", self.items()[1]["reason"])
        self.assertIn("daily sweep", self.items()[-1]["reason"])
        self.assertLess(self.items()[0]["priority"], self.items()[-1]["priority"])
        self.found(now=DAY * 10 + 60, free=100.0)
        self.assertFalse([i for i in self.items() if "GB free" in i["reason"]])

    def test_a_falling_disk_names_the_largest_folders_before_the_floor(self):
        self.found(free=25.0, cache=1.0)
        falling = [i for i in self.items() if "twice minFreeGb" in i["reason"]]
        self.assertEqual(len(falling), 1)
        self.assertNotEqual(falling[0]["priority"], work.PULL_REQUEST)

    def test_the_largest_folders_are_measured_once_a_day(self):
        asked = []
        for now in (DAY * 10, DAY * 10 + 60):
            local.checks(self.db, self.config, now, cache=lambda: 1.0, free=lambda c: 25.0, vm=lambda: None, usage=lambda: None,
                         largest=lambda c, start: asked.append(start) or "soirely-qa3 16.0 GB")
        self.assertEqual(asked, [True])
        self.assertIn("soirely-qa3 16.0 GB", self.items()[0]["reason"])

    def stored_falling(self):
        return [row["reason"] for row in self.db.execute("select reason from work")
                if "twice minFreeGb" in row["reason"]]

    def test_ops_is_woken_with_the_folders_once_the_measure_has_finished(self):
        answers, asked = [None, None, "soirely-qa3 16.0 GB"], []
        for minute in range(4):
            now = DAY * 10 + 60 * minute
            local.checks(self.db, self.config, now, cache=lambda: 1.0, free=lambda c: 25.0, vm=lambda: None, usage=lambda: None,
                         largest=lambda c, start: asked.append(start) or answers.pop(0))
            cli.refresh_work(self.db, now)
            if minute < 2:
                self.assertEqual(self.stored_falling(), [])
        self.assertEqual(asked, [True, False, False])
        self.assertEqual(len(self.stored_falling()), 1)
        self.assertIn("soirely-qa3 16.0 GB", self.stored_falling()[0])

    def test_a_measure_that_never_finishes_wakes_ops_saying_so(self):
        for now in (DAY * 10, DAY * 10 + local.MEASURE_SECONDS):
            local.checks(self.db, self.config, now, cache=lambda: 1.0, free=lambda c: 25.0, vm=lambda: None, usage=lambda: None,
                         largest=lambda c, start: None)
            cli.refresh_work(self.db, now)
        self.assertEqual(len(self.stored_falling()), 1)
        self.assertIn("du still running after 30 minutes", self.stored_falling()[0])

    def test_a_dry_run_measures_nothing(self):
        local.checks(self.db, self.config, DAY * 10, cache=lambda: 1.0, free=lambda c: 25.0, vm=lambda: None, usage=lambda: None,
                     largest=lambda c, start: self.fail("measured"), dry_run=True)
        self.assertFalse([i for i in self.items() if "twice minFreeGb" in i["reason"]])

    def test_a_disk_under_the_floor_is_urgent_and_not_also_falling(self):
        self.found(free=4.0)
        self.assertFalse([i for i in self.items() if "twice minFreeGb" in i["reason"]])

    def test_sizes_read_as_docker_prints_them(self):
        self.assertEqual(local.gigabytes("12.5GB"), 12.5)
        self.assertEqual(local.gigabytes("800MB"), 0.8)
        self.assertEqual(local.gigabytes("0B"), 0.0)


class Stack(unittest.TestCase):
    def setUp(self):
        self.place = tempfile.TemporaryDirectory()
        self.addCleanup(self.place.cleanup)
        for name, value in (("load", {}), ("checkout", pathlib.Path(self.place.name))):
            patcher = mock.patch(f"soirely_queue.machine.{name}", return_value=value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def compose(self, **result):
        return mock.patch("soirely_queue.local.subprocess.run", **result)

    def test_docker_that_hangs_is_a_stack_that_cannot_be_tested(self):
        with self.compose(side_effect=subprocess.TimeoutExpired("docker", 30)):
            self.assertIn("Docker did not answer", local.stack_problem("qa2"))

    def test_an_api_not_running_is_named(self):
        with self.compose(return_value=subprocess.CompletedProcess([], 1, "", "no such service")):
            self.assertIn("api service", local.stack_problem("qa2"))

    def test_an_api_that_refuses_its_port_is_named(self):
        running = subprocess.CompletedProcess([], 0, "0.0.0.0:28080\n", "")
        with self.compose(return_value=running), \
                mock.patch("soirely_queue.local.urllib.request.urlopen",
                           side_effect=ConnectionRefusedError("refused")):
            self.assertIn("port 28080 does not answer", local.stack_problem("qa2"))

    def test_a_stack_whose_api_answers_is_fine(self):
        running = subprocess.CompletedProcess([], 0, "0.0.0.0:28080\n", "")
        reply = mock.MagicMock()
        reply.__enter__.return_value.status = 200
        with self.compose(return_value=running), \
                mock.patch("soirely_queue.local.urllib.request.urlopen", return_value=reply):
            self.assertIsNone(local.stack_problem("qa2"))

    def test_an_api_that_answers_unhealthy_is_named(self):
        running = subprocess.CompletedProcess([], 0, "0.0.0.0:28080\n", "")
        unhealthy = urllib.error.HTTPError("http://x", 503, "Service Unavailable", {}, None)
        with self.compose(return_value=running), \
                mock.patch("soirely_queue.local.urllib.request.urlopen", side_effect=unhealthy):
            self.assertIn("port 28080 answers 503", local.stack_problem("qa2"))

    def test_docker_missing_from_path_is_named(self):
        with self.compose(side_effect=FileNotFoundError("docker")):
            self.assertIn("not on PATH", local.stack_problem("qa2"))

    def test_a_role_with_no_checkout_here_is_not_checked(self):
        with mock.patch("soirely_queue.machine.checkout", return_value=None):
            self.assertIsNone(local.stack_problem("qa2"))


class Scratch(unittest.TestCase):
    NOW = DAY * 100

    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = pathlib.Path(self.folder.name)
        self.config = {"machine": "tolu-linux", "workspace": str(self.root)}
        self.db = store.connect(":memory:")
        self.said = []
        self.home = self.root / "home"
        home = mock.patch.dict(os.environ, {"HOME": str(self.home)})
        home.start()
        self.addCleanup(home.stop)

    def entry(self, name, days, size=2_000_000, tester="qa3"):
        path = self.root / f"soirely-{tester}" / ".qa" / name
        path.mkdir(parents=True, exist_ok=True)
        inside = path / "shot.png"
        inside.write_bytes(b"x" * size)
        at = self.NOW - days * DAY
        os.utime(inside, (at, at))
        os.utime(path, (at, at))
        return path

    def sweep(self, now=None):
        local.sweep_scratch(self.db, self.config, now or self.NOW, self.said.append)

    def test_a_large_entry_untouched_for_three_days_goes(self):
        old, recent = self.entry("s10118", 4), self.entry("s10200", 1)
        self.sweep()
        self.assertFalse(old.exists())
        self.assertTrue(recent.exists())

    def test_one_recent_file_keeps_its_whole_entry(self):
        old = self.entry("s10118", 10)
        fresh = old / "new.png"
        fresh.write_bytes(b"x")
        os.utime(fresh, (self.NOW - DAY, self.NOW - DAY))
        self.sweep()
        self.assertTrue(old.exists())

    def test_a_small_entry_is_kept_for_fourteen_days(self):
        week, month = self.entry("report-1", 7, size=10), self.entry("report-2", 15, size=10)
        self.sweep()
        self.assertTrue(week.exists())
        self.assertFalse(month.exists())

    def test_a_story_still_in_qa_under_that_tester_keeps_its_entries(self):
        store.put_story(self.db, {"id": 10118, "state": "In QA", "done": False,
                                  "comments": [{"text": "QA claim: qa3"}]})
        mine, theirs = self.entry("sc10118", 30), self.entry("sc10118", 30, tester="qa2")
        self.sweep()
        self.assertTrue(mine.exists())
        self.assertFalse(theirs.exists())

    def test_untracked_before_main_is_never_swept(self):
        kept = self.entry("untracked-before-main-20261001", 60)
        self.sweep()
        self.assertTrue(kept.exists())

    def test_the_harness_and_its_state_are_never_swept(self):
        kept = [self.entry(name, 60) for name in ("bin", "state.json", ".batch")]
        self.sweep()
        self.assertTrue(all(path.exists() for path in kept))

    def test_a_live_batch_composed_over_a_day_ago_keeps_its_flows(self):
        flows, evidence = self.entry(".batch/sc10118", 2, size=10), self.entry("sc10118", 0)
        self.sweep()
        self.assertTrue(flows.exists())
        self.assertTrue(evidence.exists())

    def test_a_live_batch_keeps_its_flows_the_next_day_after_its_evidence_went(self):
        store.put_story(self.db, {"id": 10118, "state": "Passsed QA", "done": False})
        flows, evidence = self.entry(".batch/sc10118", 2, size=10), self.entry("sc10118", -0.5)
        self.sweep(self.NOW + 0.99 * DAY)
        self.assertFalse(evidence.exists())
        self.assertTrue(flows.exists())
        self.sweep(self.NOW + 1.01 * DAY)
        self.assertTrue(flows.exists())

    def test_the_evidence_going_first_in_a_sweep_does_not_take_a_live_batch_with_it(self):
        store.put_story(self.db, {"id": 10118, "state": "Passsed QA", "done": False})
        flows, evidence = self.entry(".batch/sc10118", 2, size=10), self.entry("sc10118", 0)
        original = local.sweepable
        first = lambda scratch: sorted(original(scratch), key=lambda e: e.parent.name == ".batch")
        with mock.patch.object(local, "sweepable", first):
            self.sweep()
        self.assertTrue(flows.exists())

    def test_a_batch_whose_last_sign_of_life_is_stale_loses_its_flows(self):
        flows, evidence = self.entry(".batch/sc10118", 2, size=10), self.entry("sc10118", 1.5)
        self.sweep()
        self.assertFalse(flows.exists())

    def test_flows_of_a_run_that_ended_under_a_day_ago_stay(self):
        flows = self.entry(".batch/sc10118", 2, size=10)
        ended = flows / "_ended"
        ended.write_text("x")
        os.utime(ended, (self.NOW - 0.6 * DAY, self.NOW - 0.6 * DAY))
        self.sweep()
        self.assertTrue(flows.exists())

    def test_batch_flows_go_after_a_day_even_for_a_story_still_in_qa(self):
        store.put_story(self.db, {"id": 10118, "state": "In QA", "done": False,
                                  "comments": [{"text": "QA claim: qa3"}]})
        old, recent = self.entry(".batch/sc10118", 2, size=10), self.entry(".batch/sc10200", 0.5)
        self.sweep()
        self.assertFalse(old.exists())
        self.assertTrue(recent.exists())

    def test_old_batch_flows_go_and_recent_ones_and_the_folder_stay(self):
        old, recent = self.entry(".batch/sc10118-ipad", 4), self.entry(".batch/sc10200", 0.5)
        self.sweep()
        self.assertFalse(old.exists())
        self.assertTrue(recent.exists())
        self.assertTrue(old.parent.is_dir())

    def test_an_old_release_folder_keeps_the_record_of_what_is_installed(self):
        release = self.entry("release", 30)
        record = release / "installed"
        record.write_text("com.soirely.app")
        os.utime(record, (self.NOW - 30 * DAY, self.NOW - 30 * DAY))
        self.sweep()
        self.assertTrue(record.exists())
        self.assertFalse((release / "shot.png").exists())

    def test_a_sweep_that_frees_space_says_how_much_and_where(self):
        self.entry("s10118", 4, size=3_000_000)
        self.entry("s10119", 1, tester="qa")
        self.sweep()
        self.assertEqual(len(self.said), 1)
        self.assertIn("swept 3 MB", self.said[0])
        self.assertIn("soirely-qa3/.qa", self.said[0])

    def test_it_sweeps_once_a_day(self):
        self.sweep()
        old = self.entry("s10118", 4)
        self.sweep(self.NOW + 3600)
        self.assertTrue(old.exists())
        self.sweep(self.NOW + DAY)
        self.assertFalse(old.exists())

    def test_the_largest_folders_come_largest_first_then_the_devices(self):
        for name, size in (("soirely-qa2", 3), ("soirely-qa3", 9), ("soirely-ops", 1),
                           ("soirely-dev2", 4), ("soirely-dev3", 5), ("soirely-l10n", 2)):
            self.entry("s1", 0, size=size * 100_000, tester=name.split("-")[1])
        elsewhere = tempfile.TemporaryDirectory()
        self.addCleanup(elsewhere.cleanup)
        home = pathlib.Path(elsewhere.name)
        for device in local.DEVICES:
            folder = pathlib.Path(device.replace("~", str(home)))
            folder.mkdir(parents=True)
            (folder / "disk.img").write_bytes(b"x" * 900_000)
        out = self.root / "largest-folders"
        with mock.patch.dict(os.environ, {"HOME": str(home)}):
            self.assertIsNone(local.largest_folders(self.config, True, out))
            for _ in range(200):
                if out.exists():
                    break
                time.sleep(0.05)
            named = local.largest_folders(self.config, False, out).split(", ")
        self.assertEqual([n.split()[0].rsplit("/", 1)[-1] for n in named],
                         ["soirely-qa3", "soirely-dev3", "soirely-dev2", "soirely-qa2",
                          "soirely-l10n", "Devices", "avd"])

    def log(self, entry, days, size=3_000_000, under=".maestro/tests/2026-11-16_160137",
            name="maestro.log"):
        folder = entry / under if under else entry
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / name
        path.write_bytes(b"x" * size)
        at = self.NOW - days * DAY
        os.utime(path, (at, at))
        return path

    def test_a_maestro_log_a_day_old_goes_and_the_evidence_stays(self):
        entry = self.entry("sc10200-phone", 0)
        old, fresh = self.log(entry, 2), self.log(entry, 0.5, under="_batch/logs")
        self.sweep()
        self.assertFalse(old.exists())
        self.assertTrue(fresh.exists())
        self.assertTrue((entry / "shot.png").exists())

    def test_a_held_storys_old_logs_go_but_its_entry_stays(self):
        store.put_story(self.db, {"id": 10118, "state": "In QA", "done": False,
                                  "comments": [{"text": "QA claim: qa3"}]})
        entry = self.entry("sc10118", 30)
        old = self.log(entry, 30)
        self.sweep()
        self.assertFalse(old.exists())
        self.assertTrue((entry / "shot.png").exists())

    def test_deleting_a_log_does_not_make_its_entry_look_recent(self):
        entry = self.entry("s10118", 4)
        self.log(entry, 4, under=None)
        os.utime(entry, (self.NOW - 4 * DAY, self.NOW - 4 * DAY))
        local.sweep_maestro_logs(entry.parent, self.NOW, self.said.append)
        self.sweep()
        self.assertFalse(entry.exists())

    def test_untracked_before_main_keeps_its_logs(self):
        kept = self.log(self.entry("untracked-before-main-20261001", 60), 60)
        self.sweep()
        self.assertTrue(kept.exists())

    def test_a_log_sweep_says_how_much_it_freed_and_where(self):
        self.log(self.entry("sc10200", 0), 2, size=3_000_000)
        self.log(self.entry("sc10201", 0), 2, size=2_000_000)
        self.sweep()
        self.assertEqual(len(self.said), 1)
        self.assertIn("swept 5 MB of Maestro logs", self.said[0])
        self.assertIn("soirely-qa3/.qa", self.said[0])
        self.assertIn("2 maestro.log", self.said[0])

    def test_the_device_logs_a_day_old_go_too_and_the_evidence_stays(self):
        entry = self.entry("sc5519-ipad", 0)
        names = ("device-simulator.log", "device-logcat.txt", "device-xctest.log",
                 "xctest_runner_2026-11-16_160137.log")
        old = [self.log(entry, 2, name=name) for name in names]
        fresh = self.log(entry, 0.5, under="_batch/logs", name="device-simulator.log")
        kept = [entry / ".maestro/tests/2026-11-16_160137" / name
                for name in ("commands-(sign-in.yaml).json", "screenshot-1.png")]
        for path in kept:
            path.write_text("kept")
            os.utime(path, (self.NOW - 2 * DAY, self.NOW - 2 * DAY))
        self.sweep()
        self.assertEqual([p.exists() for p in old], [False] * 4)
        self.assertTrue(fresh.exists())
        self.assertEqual([p.exists() for p in kept], [True, True])
        self.assertIn("1 device-simulator.log, 1 device-logcat.txt", self.said[0])
        self.assertIn("1 xctest_runner_*.log", self.said[0])

    def runs(self, name, days, size=1_000_000):
        run = self.home / ".maestro/tests" / name
        run.mkdir(parents=True)
        shot = run / "screenshot-1.png"
        shot.write_bytes(b"x" * size)
        at = self.NOW - days * DAY
        os.utime(shot, (at, at))
        os.utime(run, (at, at))
        return run

    def test_a_maestro_run_folder_a_day_old_goes_from_home(self):
        old, fresh = self.runs("2026-11-15_101010", 2, 4_000_000), \
            self.runs("2026-11-16_101010", 0.5)
        self.sweep()
        self.assertEqual([old.exists(), fresh.exists()], [False, True])
        self.assertEqual(len(self.said), 1)
        self.assertIn("swept 4 MB of Maestro runs", self.said[0])
        self.assertIn(".maestro/tests", self.said[0])

    def test_a_machine_without_maestro_runs_says_nothing_of_them(self):
        (self.root / "soirely-ops").mkdir()
        self.sweep()
        self.assertEqual([s for s in self.said if "Maestro runs" in s], [])
        self.assertFalse((self.home / ".maestro").exists())

    def test_the_daily_sweep_covers_the_simulators_logs(self):
        with mock.patch("soirely_queue.local.sweep_simulator_logs") as swept:
            self.sweep()
            self.sweep()
        swept.assert_called_once_with(self.said.append)

    def test_the_daily_sweep_covers_the_temp_folders_simulator_logs(self):
        with mock.patch("soirely_queue.local.sweep_temp_simulator_logs") as swept:
            self.sweep()
            self.sweep()
        swept.assert_called_once_with(self.NOW, self.said.append)

    def test_a_machine_without_testers_sweeps_nothing(self):
        (self.root / "soirely-ops").mkdir()
        self.sweep()
        self.assertEqual(self.said, [])


class TempSimulatorLogs(unittest.TestCase):
    NOW = 2_000_000_000

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.temp = pathlib.Path(folder.name)
        self.said, self.open = [], {}

    def make(self, name, hours, size=10):
        path = self.temp / name
        path.write_bytes(b"x" * size)
        at = self.NOW - hours * 3600
        os.utime(path, (at, at))
        return path

    def sweep(self, system="darwin", temp=None):
        local.sweep_temp_simulator_logs(
            self.NOW, self.said.append, system, temp or (lambda: self.temp),
            lambda path: self.open.get(path.name, False))

    def test_an_old_closed_log_goes_and_is_journalled_with_the_bytes_freed(self):
        old = self.make("device-simulator123.log", 25, size=2_000_000)
        self.sweep()
        self.assertFalse(old.exists())
        self.assertIn(f"swept {old} (2 MB)", self.said)
        self.assertIn(f"swept 2 MB of Maestro simulator logs from {self.temp}: 1 logs", self.said)

    def test_the_age_boundary_an_open_log_and_unknown_status_stay(self):
        kept = [self.make("device-simulator1.log", 24), self.make("device-simulator2.log", 1),
                self.make("device-simulator3.log", 48), self.make("device-simulator4.log", 48)]
        self.open = {"device-simulator3.log": True, "device-simulator4.log": None}
        self.sweep()
        self.assertTrue(all(path.exists() for path in kept))
        self.assertEqual(len(self.said), 1)
        self.assertIn("warning: kept", self.said[0])
        self.assertIn(str(kept[3]), self.said[0])

    def test_other_names_links_folders_and_subfolders_stay(self):
        other = [self.make("device-simulator.log", 48), self.make("device-simulator1.log.old", 48),
                 self.make("maestro_xctestrunner_xcodebuild_output1", 48)]
        target = self.make("target", 48)
        link = self.temp / "device-simulator7.log"
        link.symlink_to(target)
        folder = self.temp / "device-simulator8.log"
        folder.mkdir()
        nested = self.temp / "sub" / "device-simulator9.log"
        nested.parent.mkdir()
        nested.write_bytes(b"x")
        os.utime(nested, (self.NOW - 172800,) * 2)
        self.sweep()
        self.assertTrue(all(path.exists() for path in [*other, target, nested, folder]))
        self.assertTrue(link.is_symlink())

    def test_linux_and_a_missing_temp_folder_do_nothing(self):
        old = self.make("device-simulator1.log", 48)
        self.sweep(system="linux")
        self.assertTrue(old.exists())
        self.sweep(temp=lambda: None)
        self.sweep(temp=lambda: self.temp / "gone")
        self.assertEqual(self.said, [])

    def test_a_failed_removal_is_named_and_the_next_log_is_still_swept(self):
        first, second = self.make("device-simulator1.log", 48), self.make("device-simulator2.log", 48)
        real = pathlib.Path.unlink

        def unlink(path, *args, **kwargs):
            if path == first:
                raise PermissionError("denied")
            return real(path, *args, **kwargs)
        with mock.patch.object(pathlib.Path, "unlink", unlink):
            self.sweep()
        self.assertTrue(first.exists())
        self.assertFalse(second.exists())
        self.assertTrue(any(str(first) in line and "denied" in line for line in self.said))

    def test_open_status_comes_from_lsof(self):
        def run(code, out="", err=""):
            return lambda *a, **k: subprocess.CompletedProcess(a, code, out, err)
        path = pathlib.Path("/tmp/x")
        self.assertTrue(local.held_open(path, run(0, "p12\n")))
        self.assertFalse(local.held_open(path, run(1)))
        self.assertIsNone(local.held_open(path, run(1, "", "lsof: WARNING")))
        self.assertIsNone(local.held_open(path, run(2)))
        self.assertIsNone(local.held_open(path, mock.Mock(side_effect=FileNotFoundError)))


class SimulatorLogs(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.devices = pathlib.Path(self.folder.name) / "Devices"
        patcher = mock.patch.object(local, "DEVICES", (str(self.devices),))
        patcher.start()
        self.addCleanup(patcher.stop)
        self.said, self.asked = [], []

    def logs(self, udid, size=500_000_001):
        path = self.devices / udid / local.SIMULATOR_LOGS
        (path / "Persist").mkdir(parents=True)
        log = path / "Persist" / "1.tracev3"
        log.touch()
        # Sparse, and less the folder's own size, which differs by file system.
        os.truncate(log, size - local.footprint(path)[1])
        return path

    def sweep(self, states, system="darwin"):
        def look(udid):
            self.asked.append(udid)
            state = states.get(udid)
            return state and {"udid": udid, "name": f"iPhone {udid}", "state": state}
        local.sweep_simulator_logs(self.said.append, look, system)

    def test_an_oversized_shut_down_simulator_is_emptied_and_named(self):
        logs = self.logs("A")
        app = self.devices / "A" / "data" / "Containers" / "app.db"
        app.parent.mkdir()
        app.write_text("kept")
        self.sweep({"A": "Shutdown"})
        self.assertEqual(list(logs.iterdir()), [])
        self.assertEqual(app.read_text(), "kept")
        self.assertEqual(len(self.said), 1)
        self.assertRegex(self.said[0], r"^swept 500 MB of system logs from simulator iPhone A \(A\)$")

    def test_a_store_at_the_limit_is_kept(self):
        at, over = self.logs("A", 500_000_000), self.logs("B")
        self.sweep({"A": "Shutdown", "B": "Shutdown"})
        self.assertTrue(any(at.iterdir()))
        self.assertFalse(any(over.iterdir()))
        self.assertEqual(self.asked, ["B"])

    def test_a_simulator_not_known_to_be_shut_down_is_kept(self):
        for state in ("Booted", "Booting", "Shutting Down", None):
            with self.subTest(state=state):
                logs = self.logs(f"S{state}")
                self.sweep({f"S{state}": state})
                self.assertTrue(any(logs.iterdir()))
        self.assertEqual(self.said, [])

    def test_no_store_no_simulators_and_linux_complete_quietly(self):
        self.sweep({})
        (self.devices / "A" / "data").mkdir(parents=True)
        self.sweep({"A": "Shutdown"})
        logs = self.logs("B")
        self.sweep({"B": "Shutdown"}, system="linux")
        self.assertTrue(any(logs.iterdir()))
        self.assertEqual((self.said, self.asked), ([], []))

    def refuse(self, name):
        """Refuses to delete any file of this name, as the system would."""
        unlink = os.unlink

        def refusing(path, *args, **kwargs):
            if pathlib.Path(path).name == name:
                raise PermissionError("not permitted")
            unlink(path, *args, **kwargs)
        patcher = mock.patch("os.unlink", side_effect=refusing)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_a_failed_cleanup_is_named_and_the_next_simulator_is_still_swept(self):
        kept = self.logs("A") / "Persist" / "1.tracev3"
        kept = kept.rename(kept.with_name("refused"))
        after = self.logs("B")
        self.refuse("refused")
        self.sweep({"A": "Shutdown", "B": "Shutdown"})
        self.assertTrue(kept.exists())
        self.assertEqual(len(self.said), 2)
        self.assertIn("simulator iPhone A (A): not permitted", self.said[0])
        self.assertIn("from simulator iPhone B (B)", self.said[1])
        self.assertFalse(any(after.iterdir()))

    def test_a_refused_file_leaves_only_itself_and_the_rest_is_counted(self):
        logs = self.logs("A")
        for name in ("Special/a", "Special/refused", "Special/z", "Persist/refused", "Persist/z"):
            path = logs / name
            path.parent.mkdir(exist_ok=True)
            path.touch()
            os.truncate(path, 400_000_000)
        self.refuse("refused")
        self.sweep({"A": "Shutdown"})
        self.assertEqual(sorted(str(p.relative_to(logs)) for p in logs.rglob("*") if p.is_file()),
                         ["Persist/refused", "Special/refused"])
        self.assertEqual(len(self.said), 2)
        self.assertIn("simulator iPhone A (A): not permitted", self.said[0])
        self.assertRegex(self.said[1], r"^swept 1\.7 GB of system logs from simulator iPhone A")

    def test_the_state_is_unknown_when_simctl_fails_or_does_not_list_it(self):
        listed = mock.Mock(stdout='{"devices": {"iOS": [{"udid": "A", "state": "Shutdown"}]}}')
        with mock.patch("soirely_queue.local.subprocess.run", return_value=listed):
            self.assertEqual(local.simulator("A")["state"], "Shutdown")
            self.assertIsNone(local.simulator("B"))
        for error in (FileNotFoundError(), subprocess.TimeoutExpired("xcrun", 20),
                      subprocess.CalledProcessError(1, "xcrun")):
            with mock.patch("soirely_queue.local.subprocess.run", side_effect=error):
                self.assertIsNone(local.simulator("A"))


class FinishedEvidence(Scratch):
    def test_a_passed_storys_evidence_goes_the_same_day_and_an_open_storys_stays(self):
        store.put_story(self.db, {"id": 10118, "state": "Passsed QA", "done": False})
        store.put_story(self.db, {"id": 10119, "state": "Done", "done": True})
        store.put_story(self.db, {"id": 10200, "state": "Ready For QA", "done": False})
        passed, done = self.entry("sc10118-shake", 0), self.entry("sc10119", 0)
        open_ = self.entry("sc10200", 0)
        self.sweep()
        self.assertFalse(passed.exists())
        self.assertFalse(done.exists())
        self.assertTrue(open_.exists())

    def test_an_entry_naming_an_unknown_story_waits_for_its_age(self):
        unknown = self.entry("sc10300", 0)
        self.sweep()
        self.assertTrue(unknown.exists())


class Worktrees(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = pathlib.Path(self.folder.name)
        self.git("init", "-q", "--bare", "-b", "main", str(self.root / "origin.git"))
        self.place = self.root / "festivo"
        self.git("clone", "-q", str(self.root / "origin.git"), str(self.place))
        self.git("-C", str(self.place), "commit", "-q", "--allow-empty", "-m", "start")
        self.git("-C", str(self.place), "push", "-q", "origin", "main")
        self.config = {"machine": "tolu-linux", "workspace": str(self.root),
                       "mainCheckout": "festivo", "roles": {"dev": {}}}
        self.db = store.connect(":memory:")
        self.said = []

    def git(self, *args):
        subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *args], check=True,
                       capture_output=True)

    def tree(self, name, story, state, push=True):
        store.put_story(self.db, {"id": story, "state": state, "done": state == "Done"})
        path = self.place / ".claude" / "worktrees" / name
        branch = f"feature/sc-{story}/{name}"
        self.git("-C", str(self.place), "worktree", "add", "-q", "-b", branch, str(path))
        self.git("-C", str(path), "commit", "-q", "--allow-empty", "-m", "work")
        if push:
            self.git("-C", str(path), "push", "-q", "origin", branch)
        (path / "node_modules").mkdir()
        (path / "node_modules" / "x.js").write_text("x")
        (path / "pnpm-workspace.yaml").write_text("x")
        return path, branch

    def sweep(self, cwds=(), later=2 * 60 * 60):
        local.sweep_worktrees(self.db, self.config, store.stories(self.db), self.said.append,
                              {pathlib.Path(c) for c in cwds}, time.time() + later)

    def branches(self):
        return subprocess.run(["git", "-C", str(self.place), "branch", "--format=%(refname:short)"],
                              capture_output=True, text=True).stdout.split()

    def test_a_clean_pushed_worktree_on_a_passed_story_goes_and_its_branch_stays(self):
        path, branch = self.tree("box", 10118, "Passsed QA")
        self.sweep()
        self.assertFalse(path.exists())
        self.assertIn(branch, self.branches())
        self.assertIn("removed 1 worktrees", self.said[0])
        self.assertEqual(store.get_meta(self.db, "worktrees_left"), [])

    def test_uncommitted_changes_keep_it_and_ops_is_told(self):
        path, _ = self.tree("box", 10118, "Done")
        (path / "notes.txt").write_text("half done")
        self.sweep()
        self.assertTrue(path.exists())
        self.assertEqual(store.get_meta(self.db, "worktrees_left"), [str(path)])
        found = local.checks(self.db, self.config, DAY * 10, cache=lambda: 1.0,
                             free=lambda c: 100.0, largest=lambda c, start: "")
        self.assertIn("worktrees-left", [f["key"] for f in found])

    def test_an_unpushed_commit_keeps_it(self):
        path, _ = self.tree("box", 10118, "Done", push=False)
        self.sweep()
        self.assertTrue(path.exists())
        self.assertEqual(store.get_meta(self.db, "worktrees_left"), [str(path)])

    def test_a_live_session_in_it_keeps_it(self):
        path, _ = self.tree("box", 10118, "Done")
        self.sweep(cwds=[path / "apps"])
        self.assertTrue(path.exists())

    def test_a_session_that_reached_it_by_another_path_keeps_it(self):
        path, _ = self.tree("box", 10118, "Done")
        other = self.root / "same-disk"
        other.symlink_to(self.root)
        self.sweep(cwds=[other / path.relative_to(self.root) / "apps"])
        self.assertTrue(path.exists())

    def test_a_folder_with_the_worktrees_inode_under_another_path_holds_it(self):
        path, _ = self.tree("box", 10118, "Done")

        class Elsewhere:
            parents = ()

            def stat(self):
                return path.stat()

        held = local.held_folders([Elsewhere()])
        self.assertEqual(local.worktree_keeps(path, [], held, time.time() + DAY), "in use")

    def test_a_worktree_used_in_the_last_hour_keeps_it(self):
        path, _ = self.tree("box", 10118, "Done")
        self.sweep(later=10 * 60)
        self.assertTrue(path.exists())

    def test_a_worktree_whose_story_the_store_does_not_know_is_kept_and_named(self):
        path, _ = self.tree("box", 10118, "Done")
        self.db.execute("DELETE FROM stories")
        self.sweep()
        self.assertTrue(path.exists())
        self.assertEqual(store.get_meta(self.db, "worktrees_unknown"), [str(path)])
        found = local.checks(self.db, self.config, DAY * 10, cache=lambda: 1.0,
                             free=lambda c: 100.0, largest=lambda c, start: "")
        reason = next(f["reason"] for f in found if f["key"] == "worktrees-left")
        self.assertIn("does not know", reason)

    def test_a_plain_folder_beside_the_worktrees_is_left_alone_and_not_named(self):
        scratch = self.place / ".claude" / "worktrees" / "board"
        scratch.mkdir(parents=True)
        (scratch / "canvas.json").write_text("{}")
        store.put_story(self.db, {"id": 10118, "state": "Done", "done": True})
        self.git("-C", str(self.place), "checkout", "-q", "-b", "feature/sc-10118/gone")
        (self.place / "notes.txt").write_text("the checkout's own")
        self.sweep()
        self.assertTrue(scratch.exists())
        self.assertEqual(store.get_meta(self.db, "worktrees_left"), [])
        self.assertEqual(store.get_meta(self.db, "worktrees_unknown"), [])

    def test_a_folder_with_its_own_git_directory_is_left_alone_and_not_named(self):
        clone = self.place / ".claude" / "worktrees" / "clone"
        (clone / ".git").mkdir(parents=True)
        (clone / "notes.txt").write_text("its own")
        store.put_story(self.db, {"id": 10118, "state": "Done", "done": True})
        self.git("-C", str(self.place), "checkout", "-q", "-b", "feature/sc-10118/gone")
        self.sweep()
        self.assertTrue(clone.exists())
        self.assertEqual(store.get_meta(self.db, "worktrees_left"), [])
        self.assertEqual(store.get_meta(self.db, "worktrees_unknown"), [])

    def test_a_story_in_review_keeps_it(self):
        path, _ = self.tree("box", 10118, "In Review")
        self.sweep()
        self.assertTrue(path.exists())
        self.assertEqual(store.get_meta(self.db, "worktrees_left"), [])

    def test_the_cwds_of_this_users_processes_are_read(self):
        here = pathlib.Path.cwd().resolve()
        self.assertIn(here, local.live_cwds())

    def test_the_sizes_status_shows_split_worktrees_from_qa(self):
        out = self.root / "litter-sizes"
        out.write_text(f"2000000\t{self.place}/.claude/worktrees\n"
                       f"500000\t{self.root}/soirely-qa2/.qa\n")
        self.assertEqual(local.measure_litter(self.config, False, out),
                         {"worktrees": 2.0, "qa": 0.5})
        self.assertIsNone(local.measure_litter(self.config, False, self.root / "none"))
