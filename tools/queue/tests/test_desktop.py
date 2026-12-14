import pathlib
import socket
import subprocess
import tempfile
import threading
import unittest
from unittest import mock

from soirely_queue import desktop, local, store, work

DAY = 24 * 60 * 60
MINUTE = 60
FIVE = 5 * MINUTE
APP = mock.Mock(exists=lambda: True)


class Engine:
    """Docker Desktop as the tick sees it: its socket, and what `docker` answers."""

    def __init__(self, answers=True, probe=0, image=True, created=""):
        self.answers, self.probe, self.image, self.created = answers, probe, image, created
        self.commands = []

    def run(self, command, **kwargs):
        args = command[3:]
        self.commands.append(args)
        if args[0] == "run":
            if self.probe is None:
                raise subprocess.TimeoutExpired(command, kwargs["timeout"])
            return subprocess.CompletedProcess(command, self.probe, "", "no")
        if args[0] == "image":
            return subprocess.CompletedProcess(command, 0 if self.image else 1, "", "")
        return subprocess.CompletedProcess(command, 0, self.created, "")


class Watched(unittest.TestCase):
    def setUp(self):
        self.db = store.connect(":memory:")
        self.engine = Engine()
        self.building, self.cache_exited = False, False
        self.vm = True
        self.pressure, self.load = None, None
        self.started, self.restarted, self.mended, self.said = [], [], [], []

    def wake(self, now=DAY, system="linux", installed=True):
        app = mock.Mock(exists=lambda: installed)
        return desktop.wake_docker(self.db, now, self.said.append, system=system, app=app,
                                   answers=lambda: self.engine.answers,
                                   start=lambda: self.started.append(now),
                                   restart=lambda: self.restarted.append(now),
                                   mend=lambda: self.mended.append(now) or self.cache_exited,
                                   no_vm=lambda: not self.vm)

    def probe(self, now=DAY):
        desktop.probe_docker(self.db, now, self.said.append, system="linux", app=APP,
                             answers=lambda: self.engine.answers, run=self.engine.run,
                             restart=lambda: self.restarted.append(now),
                             building=lambda: self.building,
                             pressure=lambda: self.pressure, cores=lambda: self.load)

    def ticks(self, first, last):
        for now in range(first, last + 1, MINUTE):
            self.wake(now)
            self.probe(now)

    def items(self, now):
        found = local.checks(self.db, {"machine": "tolu-linux", "minFreeGb": 0}, now,
                             cache=lambda: 1.0, free=lambda _: 100.0, vm=lambda: None,
                             usage=lambda: None)
        return [item for item in work.machine_items({"machine": "tolu-linux", "found": found})
                if ":docker-desktop:" in item["fingerprint"]]

    def close(self, now):
        items = self.items(now)
        store.record(self.db, items, now)
        row = self.db.execute("select id from work where fingerprint = ?",
                              (items[0]["fingerprint"],)).fetchone()
        store.finish(self.db, row["id"], "mended", now)

    def runs(self):
        return [c for c in self.engine.commands if c[0] == "run"]


class Probe(Watched):
    def test_a_probe_that_passes_does_nothing(self):
        self.ticks(DAY, DAY + 20 * MINUTE)
        self.assertEqual(len(self.runs()), 5)
        self.assertEqual(self.runs()[0],
                         ["run", "--rm", "--label", "soirely.probe", "busybox:1.36", "true"])
        self.assertEqual((self.started, self.restarted, self.said), ([], [], []))
        self.assertEqual(self.items(DAY + 20 * MINUTE), [])

    def test_a_build_holds_the_restart_for_twenty_minutes_and_no_longer(self):
        self.engine.probe, self.building = None, True
        self.ticks(DAY, DAY + 4 * FIVE - MINUTE)
        self.assertEqual(self.restarted, [])
        self.assertRegex(self.said[-1], r"nothing restarted while a build runs: .*; "
                                        r"timing out since \d\d:\d\d$")
        self.ticks(DAY + 4 * FIVE, DAY + 4 * FIVE)
        self.assertEqual(self.restarted, [DAY + 4 * FIVE])

    def test_a_build_that_ends_lets_the_next_hung_probe_restart(self):
        self.engine.probe, self.building = None, True
        self.probe(DAY)
        self.probe(DAY + FIVE)
        self.building = False
        self.probe(DAY + 2 * FIVE)
        self.assertEqual(self.restarted, [DAY + 2 * FIVE])

    def test_a_probe_that_passes_starts_the_twenty_minutes_again(self):
        self.building = True
        for at, hung in enumerate((None, None, 0, None, None)):
            self.engine.probe = hung
            self.probe(DAY + at * FIVE)
        self.engine.probe = None
        self.probe(DAY + 5 * FIVE)
        self.assertEqual(self.restarted, [])

    def test_a_build_holds_the_item_after_a_restart_too(self):
        self.engine.probe = None
        self.ticks(DAY, DAY + FIVE)
        self.building = True
        self.ticks(DAY + 6 * MINUTE, DAY + 5 * FIVE)
        self.assertEqual(self.items(DAY + 5 * FIVE), [])
        self.ticks(DAY + 5 * FIVE + MINUTE, DAY + 6 * FIVE)
        self.assertEqual((self.restarted, len(self.items(DAY + 6 * FIVE))), ([DAY + FIVE], 1))

    def test_a_busy_machine_holds_the_restart_for_twenty_minutes_and_no_longer(self):
        self.engine.probe, self.load = None, (20.0, 16)
        self.ticks(DAY, DAY + 4 * FIVE - MINUTE)
        self.assertEqual(self.restarted, [])
        self.assertRegex(self.said[-1], r"nothing restarted while the machine is busy: .*; "
                                        r"timing out since \d\d:\d\d$")
        self.ticks(DAY + 4 * FIVE, DAY + 4 * FIVE)
        self.assertEqual(self.restarted, [DAY + 4 * FIVE])

    def test_a_machine_is_busy_with_more_waiting_than_it_has_cores(self):
        self.assertTrue(desktop.machine_busy((16.5, 16)))
        self.assertFalse(desktop.machine_busy((16.0, 16)))
        self.assertFalse(desktop.machine_busy(None))

    def test_a_load_average_the_host_cannot_give_reads_as_no_reading(self):
        with mock.patch("os.getloadavg", side_effect=OSError):
            self.assertIsNone(desktop.load_and_cores())

    def test_the_busy_hold_and_its_figures_come_from_one_reading(self):
        readings = iter([(16.5, 16), (16.5, 16)])
        self.engine.probe = None
        for now in (DAY, DAY + 5 * MINUTE):
            desktop.probe_docker(self.db, now, self.said.append, system="linux", app=APP,
                                 answers=lambda: self.engine.answers, run=self.engine.run,
                                 restart=lambda: self.restarted.append(now),
                                 building=lambda: False, pressure=lambda: None,
                                 cores=lambda: next(readings))
        self.assertEqual(self.restarted, [])
        self.assertIn("nothing restarted while the machine is busy", self.said[-1])
        self.assertIn("one-minute load 16.50 on 16 cores", self.said[-1])

    def test_only_a_docker_build_counts_as_one(self):
        for command in ("docker compose up -d --build --remove-orphans",
                        "/usr/lib/docker/cli-plugins/docker-compose compose build api",
                        "docker build -t x .",
                        "/usr/libexec/docker/cli-plugins/docker-buildx buildx bake"):
            self.assertTrue(desktop.is_build(command), command)
        for command in ("docker compose exec -T web npm run build",
                        "docker run --rm node:22 npm run build",
                        "docker compose up -d --wait",
                        "bash -c docker compose build",
                        "docker-buildx buildx dial-stdio",
                        ""):
            self.assertFalse(desktop.is_build(command), command)

    def test_the_process_list_is_where_a_build_is_looked_for(self):
        def listing(out):
            return lambda command, **_: subprocess.CompletedProcess(command, 0, out, "")

        self.assertTrue(desktop.build_running(listing("sleep 1\ndocker build .\n")))
        self.assertFalse(desktop.build_running(listing("sleep 1\n")))
        self.assertFalse(desktop.build_running(mock.Mock(side_effect=OSError)))

    def test_one_timed_out_probe_on_its_own_never_restarts(self):
        self.engine.probe = None
        self.probe(DAY)
        self.engine.probe = 0
        self.ticks(DAY + MINUTE, DAY + 30 * MINUTE)
        self.assertEqual((self.restarted, len(self.said)), ([], 1))
        self.assertEqual(self.items(DAY + 30 * MINUTE), [])

    def test_a_timeout_a_pass_and_a_timeout_restart_nothing(self):
        for at, hung in enumerate((None, 0, None)):
            self.engine.probe = hung
            self.probe(DAY + at * FIVE)
        self.assertEqual(self.restarted, [])
        self.assertEqual(self.said, [
            "the Docker probe timed out, nothing restarted: `docker run --rm busybox:1.36 true` "
            "had not finished within 60 seconds"] * 2)

    def test_two_timeouts_in_a_row_restart_once_and_name_both(self):
        self.engine.probe = None
        self.ticks(DAY, DAY + 9 * MINUTE)
        self.assertEqual(self.restarted, [DAY + FIVE])
        self.assertEqual(len(self.said), 2)
        self.assertIn("nothing restarted", self.said[0])
        self.assertRegex(self.said[1], r"^restarted Docker Desktop: the probes at \d\d:\d\d and "
                                       r"\d\d:\d\d both timed out: .* while its socket answered$")

    def test_two_timeouts_after_the_restart_file_one_item_and_no_restart(self):
        self.engine = Engine(probe=None, created="qa-api-1\nqa-db-1\n")
        self.ticks(DAY, DAY + 14 * MINUTE)
        self.assertEqual(self.items(DAY + 14 * MINUTE), [])
        self.ticks(DAY + 15 * MINUTE, DAY + 40 * MINUTE)
        self.assertEqual(self.restarted, [DAY + FIVE])
        [item] = self.items(DAY + 40 * MINUTE)
        self.assertEqual(item["fingerprint"], f"ops@tolu-linux:docker-desktop:{DAY + 3 * FIVE}")
        self.assertEqual(item["priority"], work.PULL_REQUEST)
        self.assertIn("containers left in Created: qa-api-1, qa-db-1", item["reason"])

    def test_a_socket_silent_after_the_probes_restart_is_not_blamed_on_a_start(self):
        self.engine.probe = None
        self.ticks(DAY, DAY + FIVE)
        self.engine.answers = False
        self.ticks(DAY + 6 * MINUTE, DAY + 2 * FIVE)
        [item] = self.items(DAY + 2 * FIVE)
        self.assertIn("its socket did not come back after the restart", item["reason"])
        self.assertNotIn("start nor", item["reason"])

    def test_a_dockerd_that_exited_after_the_restart_is_restarted_once_more_without_its_cache(self):
        self.engine.probe = None
        self.ticks(DAY, DAY + FIVE)
        self.engine.answers, self.cache_exited = False, True
        self.ticks(DAY + 6 * MINUTE, DAY + 2 * FIVE)
        self.assertEqual((self.restarted, self.mended), ([DAY + FIVE, DAY + 2 * FIVE],
                                                          [DAY + 2 * FIVE]))
        self.assertIn("again with its build cache set aside", self.said[-1])
        self.assertEqual(self.items(DAY + 2 * FIVE), [])
        self.engine.answers, self.engine.probe = True, 0
        self.ticks(DAY + 11 * MINUTE, DAY + 30 * MINUTE)
        self.assertEqual(self.items(DAY + 30 * MINUTE), [])

    def test_a_socket_still_silent_without_its_cache_files_the_item_and_mends_no_more(self):
        self.engine.probe = None
        self.ticks(DAY, DAY + FIVE)
        self.engine.answers, self.cache_exited = False, True
        self.ticks(DAY + 6 * MINUTE, DAY + 40 * MINUTE)
        self.assertEqual((len(self.restarted), len(self.mended)), (2, 1))
        self.assertEqual(len(self.items(DAY + 40 * MINUTE)), 1)

    def test_the_cache_is_set_aside_only_once_dockerd_has_exited(self):
        asked = []

        def console(answers):
            return lambda command: asked.append(command) or answers.pop(0)

        self.assertFalse(desktop.set_cache_aside(console(["running"]), lambda: DAY))
        self.assertFalse(desktop.set_cache_aside(console([None]), lambda: DAY))
        self.assertEqual(len(asked), 2)
        self.assertTrue(desktop.set_cache_aside(console(["exited", "moved"]), lambda: DAY))
        self.assertRegex(asked[-1], r"^mv /var/lib/docker/buildkit /var/lib/docker/"
                                    r"buildkit\.aside-\d{8}-\d{6} && sync && sync && echo moved$")
        self.assertFalse(desktop.set_cache_aside(console(["exited", ""]), lambda: DAY))

    def test_once_the_item_is_done_the_tick_may_restart_again(self):
        self.engine.probe = None
        self.ticks(DAY, DAY + 20 * MINUTE)
        self.close(DAY + 20 * MINUTE)
        self.probe(DAY + 25 * MINUTE)
        self.assertEqual(self.restarted, [DAY + FIVE, DAY + 25 * MINUTE])
        self.assertEqual(self.items(DAY + 25 * MINUTE), [])

    def test_a_restart_that_worked_leaves_the_next_one_fifteen_minutes_off(self):
        self.engine.probe = None
        self.probe(DAY)
        self.probe(DAY + FIVE)
        self.engine.probe = 0
        self.probe(DAY + 2 * FIVE)
        self.engine.probe = None
        self.probe(DAY + 3 * FIVE)
        self.assertEqual(self.restarted, [DAY + FIVE])
        self.probe(DAY + 4 * FIVE)
        self.assertEqual(self.restarted, [DAY + FIVE, DAY + 4 * FIVE])
        self.assertEqual(self.items(DAY + 4 * FIVE), [])

    def test_a_probe_that_fails_quickly_ends_the_run_of_timeouts(self):
        for at, result in enumerate((None, 125, None)):
            self.engine.probe = result
            self.probe(DAY + at * FIVE)
        self.assertEqual(self.restarted, [])

    def test_a_start_ends_the_run_of_timeouts(self):
        self.engine.probe = None
        self.probe(DAY)
        self.engine.answers = False
        self.wake(DAY + MINUTE)
        self.engine.answers = True
        self.wake(DAY + 2 * MINUTE)
        self.probe(DAY + FIVE)
        self.assertEqual(self.restarted, [])

    def test_a_restart_for_a_silent_socket_ends_the_run_of_timeouts(self):
        self.engine.probe = None
        self.probe(DAY)
        self.engine.answers = False
        self.ticks(DAY + MINUTE, DAY + 6 * MINUTE)
        self.engine.answers = True
        self.ticks(DAY + 7 * MINUTE, DAY + 11 * MINUTE)
        self.assertEqual(self.restarted, [DAY + 6 * MINUTE])
        self.assertEqual(self.items(DAY + 11 * MINUTE), [])

    def test_a_pass_removes_the_containers_a_hung_probe_left(self):
        self.engine.created = "hung_probe\n"
        self.probe()
        self.assertIn(["ps", "-a", "--filter", "status=created", "--filter",
                       "label=soirely.probe", "--format", "{{.Names}}"], self.engine.commands)
        self.assertEqual(self.engine.commands[-1], ["rm", "hung_probe"])

    def test_a_quick_failure_or_a_slow_first_pull_is_no_hang(self):
        for engine in (Engine(probe=125), Engine(probe=None, image=False)):
            self.engine = engine
            self.db = store.connect(":memory:")
            self.probe()
            self.assertEqual(self.restarted, [])

    def test_a_socket_gone_by_the_timeout_is_left_to_the_start(self):
        replies = iter([True, False])
        self.engine.probe = None
        desktop.probe_docker(self.db, DAY, self.said.append, system="linux", app=APP,
                             answers=lambda: next(replies), run=self.engine.run,
                             restart=lambda: self.restarted.append(DAY))
        self.assertEqual(self.restarted, [])

    def test_the_probe_asks_desktops_own_socket(self):
        run = mock.Mock(return_value=subprocess.CompletedProcess([], 0, "", ""))
        desktop.probe_docker(self.db, DAY, system="linux", app=APP, answers=lambda: True,
                             run=run)
        command = run.call_args_list[0].args[0]
        self.assertEqual(command[:2], ["docker", "--host"])
        self.assertTrue(command[2].endswith("/.docker/desktop/docker.sock"), command[2])
        self.assertEqual(run.call_args_list[0].kwargs["timeout"], 60)


class NoVm(Watched):
    def setUp(self):
        super().setUp()
        self.engine.answers = False
        self.vm = False

    def journal(self):
        return [line for line in self.said if "no VM" in line]

    def test_running_with_no_vm_is_restarted_not_started(self):
        self.wake(DAY)
        self.assertEqual((self.started, self.restarted), ([], [DAY]))
        self.assertIn("unit active, socket silent, no VM process (1 of 3)", self.said[0])

    def test_an_item_open_does_not_stop_the_restart_or_file_a_second_item(self):
        self.wake(DAY)
        self.wake(DAY + FIVE + MINUTE)
        self.assertEqual(len(self.items(DAY + 6 * MINUTE)), 1)
        self.wake(DAY + 15 * MINUTE)
        self.assertEqual(self.restarted, [DAY, DAY + 15 * MINUTE])
        self.assertEqual(len(self.items(DAY + 16 * MINUTE)), 1)
        self.assertEqual(self.started, [])
        self.assertIn("(2 of 3)", self.said[-1])

    def test_never_sooner_than_fifteen_minutes_after_the_last_restart(self):
        self.wake(DAY)
        self.wake(DAY + 14 * MINUTE)
        self.assertEqual(self.restarted, [DAY])

    def test_after_three_restarts_nothing_more_and_one_line(self):
        for step in range(8):
            self.wake(DAY + step * 15 * MINUTE)
        self.assertEqual(len(self.restarted), 3)
        self.assertEqual(self.started, [])
        self.assertEqual(len([line for line in self.said if "3 of 3 restarts" in line]), 1)
        self.assertIn("(3 of 3)", self.journal()[2])

    def test_an_item_closed_by_ops_starts_the_count_again(self):
        for step in range(5):
            self.wake(DAY + step * 15 * MINUTE)
        self.close(DAY + 80 * MINUTE)
        self.wake(DAY + 90 * MINUTE)
        self.assertEqual(len(self.restarted), 4)
        self.assertIn("(1 of 3)", self.said[-1])

    def test_a_silent_socket_while_a_vm_runs_is_started_as_before(self):
        self.vm = True
        self.wake(DAY)
        self.assertEqual((self.started, self.restarted), ([DAY], []))

    def test_a_mac_never_counts_as_running_with_no_vm(self):
        desktop_mac = desktop.DOCKER_DESKTOP["darwin"]
        self.assertFalse(desktop_mac.no_vm())

    def test_the_unit_and_the_qemu_process_decide_it(self):
        def process(unit, comm):
            def run(command, **kwargs):
                out = unit if command[0] == "systemctl" else comm
                return subprocess.CompletedProcess(command, 0, out, "")
            return run
        self.assertTrue(desktop.no_vm_linux(process("active\n", "bash\nsshd\n"), uid=1))
        self.assertFalse(desktop.no_vm_linux(process("inactive\n", "bash\n"), uid=1))
        self.assertFalse(desktop.no_vm_linux(process("active\n", "bash\nqemu-system-x86\n"),
                                             uid=1))


class Load(Watched):
    def hang(self, start, minutes):
        self.engine.probe = None
        self.probe(start)
        self.probe(start + minutes * MINUTE)

    def test_io_at_the_threshold_holds_two_timeouts(self):
        self.pressure = {"cpu": 1.0, "io": 25.0}
        self.hang(DAY, 5)
        self.assertEqual(self.restarted, [])
        self.assertEqual(self.items(DAY + 6 * MINUTE), [])
        self.assertIn("the host is loaded", self.said[-1])
        self.assertIn("timing out since", self.said[-1])
        self.assertIn("cpu some avg60 1.00, io some avg60 25.00", self.said[-1])

    def test_still_timing_out_twenty_minutes_on_restarts(self):
        self.pressure = {"cpu": 1.0, "io": 25.0}
        self.hang(DAY, 5)
        self.probe(DAY + 20 * MINUTE)
        self.assertEqual(self.restarted, [DAY + 20 * MINUTE])

    def test_cpu_at_the_threshold_holds_too(self):
        self.pressure = {"cpu": 25.0, "io": 0.0}
        self.hang(DAY, 5)
        self.assertEqual(self.restarted, [])
        self.probe(DAY + 20 * MINUTE)
        self.assertEqual(self.restarted, [DAY + 20 * MINUTE])

    def test_just_under_the_threshold_with_the_load_at_the_cores_restarts_as_before(self):
        self.pressure, self.load = {"cpu": 24.99, "io": 24.99}, (16.0, 16)
        self.hang(DAY, 5)
        self.assertEqual(self.restarted, [DAY + 5 * MINUTE])
        self.assertIn("cpu some avg60 24.99, io some avg60 24.99; one-minute load 16.00 on 16 "
                      "cores", self.said[-1])

    def test_just_under_the_threshold_with_the_load_over_the_cores_is_held_as_busy(self):
        self.pressure, self.load = {"cpu": 24.99, "io": 24.99}, (16.5, 16)
        self.hang(DAY, 5)
        self.assertEqual(self.restarted, [])
        self.assertIn("nothing restarted while the machine is busy", self.said[-1])
        self.assertIn("one-minute load 16.50 on 16 cores", self.said[-1])

    def test_loaded_and_busy_at_once_names_the_load(self):
        self.pressure, self.load = {"cpu": 1.0, "io": 25.0}, (16.5, 16)
        self.hang(DAY, 5)
        self.assertEqual(self.restarted, [])
        self.assertIn("nothing restarted while the host is loaded", self.said[-1])

    def test_a_build_is_named_before_the_load(self):
        self.pressure, self.building = {"cpu": 30.0, "io": 30.0}, True
        self.hang(DAY, 5)
        self.assertIn("nothing restarted while a build runs", self.said[-1])

    def test_the_first_timeout_gives_the_figures_too(self):
        self.pressure = {"cpu": 3.0, "io": 4.5}
        self.engine.probe = None
        self.probe(DAY)
        self.assertIn("cpu some avg60 3.00, io some avg60 4.50", self.said[-1])

    def test_no_pressure_file_acts_as_today(self):
        self.pressure, self.load = None, (2.0, 16)
        self.hang(DAY, 5)
        self.assertEqual(self.restarted, [DAY + 5 * MINUTE])
        self.assertNotIn("avg60", self.said[-1])
        self.assertIn("one-minute load 2.00 on 16 cores", self.said[-1])

    def test_no_pressure_file_still_holds_a_busy_machine(self):
        self.pressure, self.load = None, (20.0, 16)
        self.hang(DAY, 5)
        self.assertEqual(self.restarted, [])
        self.assertIn("nothing restarted while the machine is busy", self.said[-1])

    def test_pressure_is_read_from_the_some_line(self):
        with tempfile.TemporaryDirectory() as directory:
            for kind, line in (("cpu", "some avg10=1.00 avg60=26.50 avg300=3.00 total=9"),
                               ("io", "some avg10=0.00 avg60=2.25 avg300=0.00 total=1")):
                pathlib.Path(directory, kind).write_text(line + "\nfull avg10=0 avg60=9 avg300=0 "
                                                         "total=0\n")
            self.assertEqual(desktop.read_pressure(directory), {"cpu": 26.5, "io": 2.25})
            self.assertIsNone(desktop.read_pressure(directory + "/missing"))


class Socket(Watched):
    def setUp(self):
        super().setUp()
        self.engine.answers = False

    def test_a_mac_whose_docker_is_down_starts_it_once_in_five_minutes(self):
        self.assertTrue(self.wake(system="darwin"))
        self.assertFalse(self.wake(DAY + MINUTE, system="darwin"))
        self.assertEqual((self.started, self.restarted), ([DAY], []))
        self.assertIn("started Docker Desktop", self.said[0])

    def test_a_socket_still_silent_after_the_start_is_restarted_once(self):
        self.ticks(DAY, DAY + 9 * MINUTE)
        self.assertEqual((self.started, self.restarted), ([DAY], [DAY + FIVE]))
        self.assertEqual(len(self.said), 2)
        self.assertRegex(self.said[1], r"^restarted Docker Desktop: the start at \d\d:\d\d "
                                       r"did not bring its socket back$")

    def test_a_socket_still_silent_after_the_restart_files_one_item_and_no_restart(self):
        self.ticks(DAY, DAY + 40 * MINUTE)
        self.assertEqual(self.restarted, [DAY + FIVE])
        [item] = self.items(DAY + 40 * MINUTE)
        self.assertEqual(item["fingerprint"], f"ops@tolu-linux:docker-desktop:{DAY + 2 * FIVE}")
        self.assertIn("neither the start nor the restart", item["reason"])
        self.assertEqual(self.started[:3], [DAY, DAY + 2 * FIVE, DAY + 3 * FIVE])

    def test_a_socket_that_comes_back_after_a_start_is_never_restarted(self):
        self.wake(DAY)
        self.engine.answers = True
        self.wake(DAY + MINUTE)
        self.engine.answers = False
        self.wake(DAY + FIVE)
        self.assertEqual((self.started, self.restarted), ([DAY, DAY + FIVE], []))

    def test_a_socket_lost_again_soon_after_a_restart_waits_out_the_fifteen_minutes(self):
        self.ticks(DAY, DAY + FIVE)
        self.engine.answers = True
        self.wake(DAY + 6 * MINUTE)
        self.engine.answers = False
        self.ticks(DAY + 10 * MINUTE, DAY + 19 * MINUTE)
        self.assertEqual(self.restarted, [DAY + FIVE])
        self.wake(DAY + 20 * MINUTE)
        self.assertEqual(self.restarted, [DAY + FIVE, DAY + 20 * MINUTE])
        self.assertEqual(self.items(DAY + 20 * MINUTE), [])

    def test_a_socket_that_does_not_answer_is_never_probed(self):
        self.probe()
        self.assertEqual(self.engine.commands, [])

    def test_nothing_is_started_where_desktop_cannot_be(self):
        self.assertFalse(self.wake(system="win32"))
        self.assertFalse(self.wake(installed=False))
        self.assertEqual(self.started, [])

    def test_a_start_that_fails_is_said_and_not_retried_at_once(self):
        def refuse():
            raise subprocess.CalledProcessError(1, ["open"])
        self.assertFalse(desktop.wake_docker(self.db, DAY, self.said.append, system="darwin",
                                             app=APP, answers=lambda: False, start=refuse))
        self.assertIn("would not start", self.said[0])
        self.assertFalse(self.wake(DAY + MINUTE))

    def test_a_restart_that_fails_is_said_and_counts(self):
        def refuse():
            raise subprocess.TimeoutExpired(["systemctl"], 180)
        self.wake(DAY)
        desktop.wake_docker(self.db, DAY + FIVE, self.said.append, system="linux", app=APP,
                            answers=lambda: False, restart=refuse)
        self.assertIn("would not restart", self.said[-1])
        self.wake(DAY + 2 * FIVE)
        self.assertEqual(self.restarted, [])
        self.assertEqual(len(self.items(DAY + 2 * FIVE)), 1)

    def test_each_platform_asks_its_own_socket_and_starts_and_restarts_its_own_way(self):
        for system, sock, start, restart in (
                ("darwin", "~/.docker/run/docker.sock", ["open", "-a", "Docker"],
                 ["open", "-a", "Docker"]),
                ("linux", "~/.docker/desktop/docker.sock",
                 ["systemctl", "--user", "start", "docker-desktop"],
                 ["systemctl", "--user", "restart", "docker-desktop"])):
            gone = subprocess.CompletedProcess([], 1)
            with self.subTest(system), \
                    mock.patch("soirely_queue.desktop.docker_answers",
                               return_value=False) as answers, \
                    mock.patch("soirely_queue.desktop.subprocess.run",
                               return_value=gone) as run:
                db = store.connect(":memory:")
                desktop.wake_docker(db, DAY, self.said.append, system=system, app=APP)
                answers.assert_called_once_with(sock)
                self.assertEqual(run.call_args.args[0], start)
                desktop.wake_docker(db, DAY + FIVE, self.said.append, system=system, app=APP)
                self.assertEqual(run.call_args.args[0], restart)


class MacRestart(unittest.TestCase):
    def restart(self, quits):
        commands = []

        def run(command, **_):
            commands.append(command[0])
            return subprocess.CompletedProcess(command, 1 if quits else 0)
        with mock.patch("soirely_queue.desktop.open_docker") as opened:
            desktop.restart_mac(run=run, sleep=lambda _: None)
        opened.assert_called_once_with(["open", "-a", "Docker"])
        return commands

    def test_an_app_that_quits_is_only_opened_again(self):
        self.assertEqual(self.restart(quits=True), ["osascript", "pgrep"])

    def test_an_app_that_will_not_quit_is_killed_first(self):
        self.assertEqual(self.restart(quits=False)[-2:], ["pkill", "pkill"])


class Ping(unittest.TestCase):
    def serve(self, reply):
        """A socket that accepts, then sends `reply`, or nothing at all."""
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        path = str(pathlib.Path(folder.name) / "docker.sock")
        server = socket.socket(socket.AF_UNIX)
        server.bind(path)
        server.listen()
        done = threading.Event()

        def answer():
            conn, _ = server.accept()
            with conn:
                if reply:
                    conn.recv(1024)
                    conn.sendall(reply)
                else:
                    done.wait(5)
        thread = threading.Thread(target=answer, daemon=True)
        thread.start()
        self.addCleanup(server.close)
        self.addCleanup(thread.join, 5)
        self.addCleanup(done.set)
        return path

    def test_only_a_200_answers(self):
        self.assertTrue(desktop.docker_answers(self.serve(b"HTTP/1.1 200 OK\r\n\r\nOK")))
        self.assertFalse(desktop.docker_answers(
            self.serve(b"HTTP/1.1 500 Internal Server Error\r\n\r\n")))
        self.assertFalse(desktop.docker_answers("/nonexistent/docker.sock"))

    def test_a_socket_that_accepts_and_never_replies_is_started_then_restarted(self):
        path = self.serve(None)
        self.assertEqual(desktop.PING_SECONDS, 5)
        db, did = store.connect(":memory:"), []
        for now in (DAY, DAY + FIVE):
            desktop.wake_docker(db, now, lambda _: None, system="linux", app=APP,
                                answers=lambda: desktop.docker_answers(path, seconds=0.2),
                                start=lambda: did.append("start"),
                                restart=lambda: did.append("restart"))
        self.assertEqual(did, ["start", "restart"])


if __name__ == "__main__":
    unittest.main()
