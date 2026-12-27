"""The unit text and the worker command, with systemd itself never called."""

import json
import pathlib
import subprocess
import tempfile
import unittest
from unittest import mock

from soirely_queue import systemd

VALUES = {"maxRuntimeMinutes": 90, "memoryMax": "3G"}


class Units(unittest.TestCase):
    def test_the_timer_fires_every_minute_and_runs_sq(self):
        made = systemd.units("/q/sq/sq", "/c/env", "/usr/bin/python3")
        self.assertIn("OnCalendar=minutely", made["soirely-routine.timer"])
        service = made["soirely-routine.service"]
        self.assertIn("Type=oneshot", service)
        self.assertIn("EnvironmentFile=-/c/env", service)
        self.assertIn("ExecStart=/usr/bin/python3 /q/sq/sq run", service)
        self.assertIn("Environment=PYTHONUNBUFFERED=1", service)
        self.assertIn("RuntimeMaxSec=330", service)
        self.assertIn("MemoryMax=16G", made["soirely.slice"])

    def test_workers_find_nvms_node_ahead_of_every_other(self):
        with mock.patch.object(systemd.machine, "tool_folders", return_value=["/nvm/v22/bin"]), \
                mock.patch("shutil.which", side_effect=lambda tool, **_: f"/usr/bin/{tool}"):
            self.assertEqual(systemd.search_path(), "/nvm/v22/bin:/usr/bin:/usr/local/bin:/bin")

    def test_the_slice_takes_the_machines_cap(self):
        made = systemd.units("/q/sq/sq", "/c/env", slice_memory="28G")
        self.assertIn("MemoryMax=28G", made["soirely.slice"])

    def test_the_token_is_read_from_the_file_never_written_into_a_unit(self):
        with mock.patch.dict("os.environ", {"SHORTCUT_API_TOKEN": "secret-value"}):
            made = systemd.units("/q/sq/sq", "/c/env")
        self.assertFalse(any("secret-value" in text for text in made.values()))


class Install(unittest.TestCase):
    def installed_slice(self, config=None):
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            if config is not None:
                (root / "agents.json").write_text(json.dumps(config))
            with mock.patch.dict("os.environ", {"SOIRELY_CONFIG": folder,
                                                "XDG_CONFIG_HOME": folder}), \
                    mock.patch.object(systemd, "systemctl"):
                systemd.Linux().install("/q/sq/sq", "/c/env", "python3")
            return (root / "systemd" / "user" / "soirely.slice").read_text()

    def test_the_slice_is_capped_by_sliceMemoryMax(self):
        self.assertIn("MemoryMax=28G", self.installed_slice({"sliceMemoryMax": "28G"}))

    def test_without_the_setting_or_the_file_the_cap_is_16G(self):
        self.assertIn("MemoryMax=16G", self.installed_slice({}))
        self.assertIn("MemoryMax=16G", self.installed_slice())


class Web(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = pathlib.Path(self.folder.name)
        environ = mock.patch.dict("os.environ", {"SOIRELY_CONFIG": str(self.root),
                                                 "XDG_CONFIG_HOME": str(self.root)})
        environ.start()
        self.addCleanup(environ.stop)
        self.unit = self.root / "systemd" / "user" / "soirely-web.service"

    def install(self, active="active", **settings):
        (self.root / "agents.json").write_text(json.dumps(settings))
        with mock.patch.object(systemd, "systemctl") as systemctl:
            systemctl.return_value.stdout = active
            systemd.Linux().install("/q/sq/sq", "/c/env", "python3")
        return [c.args[0] for c in systemctl.call_args_list]

    def test_the_page_is_restarted_only_if_it_runs(self):
        with mock.patch.object(systemd, "systemctl") as systemctl:
            systemd.Linux().restart_web()
        self.assertEqual([c.args for c in systemctl.call_args_list],
                         [("try-restart", "soirely-web.service")])

    def test_with_web_set_its_page_is_a_service_that_restarts(self):
        calls = self.install(web={"listen": "0.0.0.0"})
        text = self.unit.read_text()
        self.assertIn("ExecStart=python3 /q/sq/sq web --no-open --listen 0.0.0.0 --port 8765",
                      text)
        self.assertIn("Restart=always", text)
        self.assertIn("EnvironmentFile=-/c/env", text)
        self.assertEqual(calls[-2:], ["enable", "restart"])

    def test_an_unchanged_service_is_left_running_and_started_when_it_stopped(self):
        self.install(web={})
        self.assertEqual(self.install(web={}), ["is-active"])
        self.assertEqual(self.install("inactive", web={}), ["is-active", "start"])

    def test_without_web_the_service_is_taken_away(self):
        self.install(web={})
        self.assertEqual(self.install(), ["disable", "daemon-reload"])
        self.assertFalse(self.unit.exists())
        self.assertEqual(self.install(), [])


class Launch(unittest.TestCase):
    def launched(self, values=VALUES):
        with mock.patch("subprocess.run") as run:
            systemd.Linux().launch("dev2", 41, values, "/q/sq/sq", "python3", "/w/dev2",
                                   "/c/env")
        return run.call_args.args[0]

    def test_a_worker_is_its_own_capped_unit_in_the_slice(self):
        argv = self.launched()
        self.assertEqual(argv[:2], ["systemd-run", "--user"])
        for part in ("--unit=soirely-worker-dev2", "--slice=soirely.slice",
                     "--working-directory=/w/dev2", "--property=RuntimeMaxSec=90min",
                     "--property=MemoryMax=3G", "--setenv=SOIRELY_WORKER=dev2",
                     "--property=ExecStopPost=python3 /q/sq/sq worker-ended dev2 41"):
            self.assertIn(part, argv)
        self.assertEqual(argv[argv.index("--"):], ["--", "python3", "/q/sq/sq", "worker",
                                                   "dev2", "41"])

    def test_no_memory_cap_when_none_is_set(self):
        argv = self.launched({"maxRuntimeMinutes": 30, "memoryMax": None})
        self.assertFalse([a for a in argv if a.startswith("--property=MemoryMax")])

    def test_a_failed_start_raises_so_the_item_goes_back(self):
        with mock.patch("subprocess.run",
                        side_effect=subprocess.CalledProcessError(1, "systemd-run")):
            with self.assertRaises(subprocess.CalledProcessError):
                systemd.Linux().launch("ops", 1, VALUES, "sq", "python3", "/w", "/c/env")


class ClaudeDaemon(unittest.TestCase):
    def daemon(self, statuses, **env):
        calls, said, self.envs = [], iter(statuses), []

        def run(argv, **kwargs):
            calls.append(argv)
            self.envs.append(kwargs.get("env"))
            out = next(said) if argv[:3] == ["claude", "daemon", "status"] else ""
            return subprocess.CompletedProcess(argv, 0, out, "")

        systemd.Linux().claude_daemon(dict({"CLAUDE_CONFIG_DIR": "/home/x/.claude-2"}, **env),
                                      run, sleep=lambda _: None)
        return [argv for argv in calls if argv[0] == "systemd-run"]

    def test_the_daemon_is_given_the_accounts_token_by_name_never_on_the_command_line(self):
        started = self.daemon(["Daemon not running", "Daemon running"],
                              CLAUDE_CODE_OAUTH_TOKEN="secret")
        self.assertIn("--setenv=CLAUDE_CODE_OAUTH_TOKEN", started[0])
        self.assertFalse(any("secret" in arg for arg in started[0]))
        self.assertEqual(self.envs[-1]["CLAUDE_CODE_OAUTH_TOKEN"], "secret")

    def test_a_running_daemon_is_left_alone(self):
        self.assertEqual(self.daemon(["Daemon running, pid 42"]), [])

    def test_a_missing_daemon_starts_in_a_unit_of_its_own_in_the_slice(self):
        started = self.daemon(["Daemon not running", "Daemon not running", "Daemon running"])
        self.assertEqual(len(started), 1)
        self.assertIn(f"--slice={systemd.SLICE}", started[0])
        self.assertIn("--setenv=CLAUDE_CONFIG_DIR=/home/x/.claude-2", started[0])
        self.assertTrue(any(arg.startswith("--unit=soirely-claude-") for arg in started[0]))
        self.assertEqual(started[0][-3:], ["claude", "daemon", "run"])
