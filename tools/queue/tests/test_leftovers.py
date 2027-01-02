import functools
import json
import os
import pathlib
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

from soirely_queue import dashboard, leftovers, logins, runner, sessions, store

from .test_runner import ON_ZERO, FakePlatform, config, work


UNREADABLE = "this session cannot read processes' environments, so a leftover cannot be seen from it"


def orphan(run_dir, seconds):
    """A process left behind as on 2 Nov: started through a shell that exits at once, so its
    parent is no longer anything the run owns, and only the mark ties it to the run. It is this
    Python rather than `sleep`, because the Mac shows no reader an Apple binary's environment."""
    env = dict(os.environ, **{leftovers.MARK: str(run_dir)})
    sleeper = shlex.join([sys.executable, "-c", f"import time; time.sleep({seconds})"])
    subprocess.run(["sh", "-c", f"{sleeper} >/dev/null 2>&1 &"], env=env,
                   start_new_session=True, check=True)
    for _ in range(50):
        found = [pid for pid, folder in leftovers.marked().items() if folder == str(run_dir)]
        if found:
            return found
        time.sleep(0.1)
    if not environments_readable():
        if os.environ.get("CI"):
            raise AssertionError(f"{UNREADABLE}, and in CI that is a failure, not a skip")
        raise unittest.SkipTest(UNREADABLE)
    raise AssertionError("the orphan never started")


@functools.cache
def environments_readable():
    """Whether this session can read a marked process's environment at all, asked of the
    system directly rather than through `leftovers.marked()`."""
    env = dict(os.environ, **{leftovers.MARK: "probe"})
    probe = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"], env=env,
                             start_new_session=True)
    try:
        for _ in range(20):
            if f"{leftovers.MARK}=probe" in environment(probe.pid):
                return True
            time.sleep(0.1)
        return False
    finally:
        probe.kill()
        probe.wait()


def environment(pid):
    if sys.platform == "darwin":
        return subprocess.run(["ps", "-E", "-ww", "-p", str(pid), "-o", "command="],
                              capture_output=True, text=True).stdout
    try:
        return pathlib.Path(f"/proc/{pid}/environ").read_bytes().decode(errors="replace")
    except OSError:
        return ""


ZSH = shutil.which("zsh") or "/bin/bash"


def owned(run_dir):
    """Every process sq counts as the run's, by its mark or by its shells' sessions."""
    found = {pid for pid, folder in leftovers.marked().items() if folder == str(run_dir)}
    record = leftovers.record(run_dir)
    return found | (set(leftovers.in_sessions([record])) if record.exists() else set())


def left_behind(env, command, shell=ZSH):
    """`command` started in the background as a session's Bash tool starts it, in a shell of
    its own session that exits at once, so the command outlives the shell that started it."""
    subprocess.run([shell, "-c", f"{command} >/dev/null 2>&1 &"], env=env,
                   start_new_session=True, check=True)


def apple_orphan(run_dir, command="/bin/sleep 600", env=None, expect=1):
    """A leftover that is an Apple program on the Mac: its environment is unreadable there, so
    only the run's shells tie it to the run."""
    left_behind(env or dict(os.environ, **leftovers.run_env(run_dir)), command)
    for _ in range(50):
        found = sorted(owned(run_dir))
        if len(found) >= expect:
            return found
        time.sleep(0.1)
    raise AssertionError(f"the run never owned {command!r}: {owned(run_dir)}")


def commands(pids):
    out = subprocess.run(["ps", "-o", "command=", "-p", ",".join(map(str, pids))],
                         capture_output=True, text=True).stdout
    return out.splitlines()


def unowned(command):
    """A process no run started, as the owner's Terminal starts one."""
    env = {k: v for k, v in os.environ.items() if k not in leftovers.RUN_KEYS}
    return subprocess.Popen(shlex.split(command), env=env, start_new_session=True,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def gradle_daemon(run_dir):
    """A stand-in for the Gradle daemon a QA run's build started and every later build shares."""
    env = dict(os.environ, **{leftovers.MARK: str(run_dir)})
    return subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)",
                             "org.gradle.launcher.daemon.bootstrap.GradleDaemon"], env=env,
                            start_new_session=True)


class Leftovers(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.folder.name)
        (self.root / "soirely-ops").mkdir()
        self.home = self.root / "home"
        self.db = store.connect(":memory:")
        store.record(self.db, [work("ops")], ON_ZERO)
        store.claim(self.db, "ops", ON_ZERO)
        self.platform = FakePlatform()
        self.left = []

    def tearDown(self):
        leftovers.stop(self.left, sleep=lambda _: None)
        self.folder.cleanup()

    def test_a_process_the_session_left_running_is_gone_when_the_run_ends(self):
        def claude(argv, input, cwd, env, finished):
            self.left += orphan(env["SQ_RUN_DIR"], 3071)
            store.finish(self.db, 1, "done")
            return 0, json.dumps({"type": "result", "result": "Done."}) + "\n", "", None

        runner.worker(self.db, self.home, self.platform, "ops", 1, run_claude=claude,
                      load=lambda: config(self.root), prepare=lambda *_: ("c" * 40, None),
                      now=ON_ZERO)
        self.assertTrue(self.left)
        time.sleep(0.2)
        self.assertFalse([pid for pid in self.left if leftovers.alive(pid)
                          and pid in leftovers.marked()])

    def test_a_process_that_outlived_its_run_is_named_and_stopped_by_the_tick(self):
        gone = runner.run_dir(self.home, "dev-2", 22221738)
        self.left += orphan(gone, 3072)
        found = leftovers.ended(self.home)
        self.assertEqual([(f["pid"], f["worker"], f["item"]) for f in found],
                         [(pid, "dev-2", "22221738") for pid in self.left])
        self.assertIsInstance(found[0]["age"], int)
        said = []
        runner.stop_leftovers(self.db, self.home, self.platform, said.append, big=lambda: [])
        self.assertIn(f"pid {self.left[0]} from dev-2 item 22221738", said[0])
        self.assertEqual(self.platform.notes[0][0], "Soirely: a worker left a process running")
        self.assertEqual(leftovers.ended(self.home), [])

    def test_a_shared_server_the_run_started_outlives_it(self):
        scratch = runner.run_dir(self.home, "qa", 5)
        daemon = gradle_daemon(scratch)
        self.addCleanup(daemon.wait)
        self.addCleanup(daemon.kill)
        self.left += orphan(scratch, 3074)
        self.assertEqual(sorted(runner.leftovers.stop_run(scratch, sleep=lambda _: None)),
                         sorted(self.left))
        self.assertEqual(leftovers.ended(self.home), [])
        self.assertIsNone(daemon.poll())

    def test_a_background_run_stopped_at_its_limit_ends_what_it_started(self):
        tasks = self.root / "tmp" / "-home-x-soirely-ops" / "s-bg" / "tasks"
        tasks.mkdir(parents=True)
        self.left += orphan(runner.run_dir(self.home, "ops", 1), 3075)
        sessions.begin(self.db, "ops", {"at": ON_ZERO, "item": 1, "role": "ops",
                                        "session": "s-bg", "bg": "b1",
                                        "folder": str(self.root / "claude")})
        with mock.patch.dict("os.environ", {"SERVICE_RESULT": "timeout"}), \
                mock.patch("soirely_queue.background.stop") as stopped, \
                mock.patch.object(leftovers, "temp_roots", return_value=[str(self.root / "tmp")]):
            runner.worker_ended(self.home, self.platform, "ops", 1, now=ON_ZERO, db=self.db)
        stopped.assert_called_once()
        self.assertFalse(tasks.exists())
        time.sleep(0.2)
        self.assertFalse([pid for pid in self.left if pid in leftovers.marked()])

    def test_the_tick_tells_ops_once_of_task_output_past_the_limit(self):
        big = lambda: [("/tmp/claude-1/p/s/tasks/b1.output", 3 << 30)]
        said = []
        for _ in range(2):
            runner.stop_leftovers(self.db, self.home, self.platform, said.append,
                                  find=lambda _: [], big=big)
        self.assertEqual(len(said), 2)
        self.assertEqual([n[0] for n in self.platform.notes],
                         ["Soirely: a task's output is past 1 GB"])

    def test_a_running_run_is_not_a_leftover(self):
        live = runner.run_dir(self.home, "ops", 1)
        live.mkdir(parents=True)
        self.left += orphan(live, 3073)
        self.assertEqual(leftovers.ended(self.home), [])

    def test_the_sessions_task_output_goes_with_the_run(self):
        tasks = self.root / "tmp" / "-home-x-soirely-dev2" / "s-1" / "tasks"
        tasks.mkdir(parents=True)
        (tasks / "b1.output").write_text("side.txt: No such file")
        scratch = runner.run_dir(self.home, "dev-2", 7)
        scratch.mkdir(parents=True)
        with mock.patch.object(leftovers, "temp_roots", return_value=[str(self.root / "tmp")]):
            runner.end_run(scratch, "s-1", stop=lambda _: [])
        self.assertFalse(tasks.exists())
        self.assertFalse(scratch.exists())

    def test_task_output_past_the_limit_is_flagged(self):
        tasks = self.root / "tmp" / "project" / "s-2" / "tasks"
        tasks.mkdir(parents=True)
        (tasks / "big.output").write_bytes(b"x" * 11)
        (tasks / "small.output").write_bytes(b"x" * 3)
        self.assertEqual(leftovers.oversized([str(self.root / "tmp")], limit=10),
                         [(str(tasks / "big.output"), 11)])

    def test_ages_read_every_shape_of_etime(self):
        out = "  1 05:07\n  2 01:00:00\n  3 2-00:00:01\n"
        run = lambda *a, **k: subprocess.CompletedProcess(a, 0, stdout=out)
        self.assertEqual(leftovers.ages(run), {1: 307, 2: 3600, 3: 172801})

    def test_the_mac_reads_the_mark_from_ps(self):
        out = f"  41 sleep 9 HOME=/u {leftovers.MARK}=/h/scratch/qa-5 PATH=/bin\n  42 zsh\n"
        run = lambda *a, **k: subprocess.CompletedProcess(a, 0, stdout=out)
        self.assertEqual(leftovers.marked("darwin", run=run), {41: "/h/scratch/qa-5"})


class AppleLeftovers(unittest.TestCase):
    """sc-161330: on the Mac the leftover is `/bin/sleep` or `/bin/zsh`, whose environment no
    reader is shown, so these hold there only through the run's shells."""

    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.folder.name)
        (self.root / "soirely-ops").mkdir()
        self.home = self.root / "home"
        self.db = store.connect(":memory:")
        store.record(self.db, [work("ops")], ON_ZERO)
        store.claim(self.db, "ops", ON_ZERO)
        self.platform = FakePlatform()
        self.platform.timer_active = lambda: True
        self.left = []
        self.seen = []

    def tearDown(self):
        leftovers.stop(self.left, sleep=lambda _: None)
        self.folder.cleanup()

    def unowned(self, command):
        process = unowned(command)
        self.addCleanup(process.wait)
        self.addCleanup(process.kill)
        return process

    def run_worker(self, command, expect=1):
        def claude(argv, input, cwd, env, finished):
            self.left += apple_orphan(env["SQ_RUN_DIR"], command, env, expect)
            self.seen += commands(self.left)
            store.finish(self.db, 1, "done")
            return 0, json.dumps({"type": "result", "result": "Done."}) + "\n", "", None

        runner.worker(self.db, self.home, self.platform, "ops", 1, run_claude=claude,
                      load=lambda: config(self.root), prepare=lambda *_: ("c" * 40, None),
                      now=ON_ZERO)

    def status(self):
        settings = config(self.root, roles={"ops": {}})
        with mock.patch("soirely_queue.machine.free_gb", return_value=40), \
                mock.patch("soirely_queue.permissions.pending", return_value=[]), \
                mock.patch("soirely_queue.dashboard.peer_views", return_value={}), \
                mock.patch("soirely_queue.logins.status", return_value={"logged_in": True}), \
                mock.patch("soirely_queue.logins.found", return_value=[]), \
                mock.patch("soirely_queue.runtimes.codex.found", return_value=[]):
            logins.forget()
            return dashboard.snapshot(self.db, self.platform, ON_ZERO, self.home,
                                      load=lambda: settings)["warnings"]

    def test_a_sleep_the_session_left_running_is_gone_when_the_run_ends(self):
        self.run_worker("/bin/sleep 600")
        self.assertIn("/bin/sleep 600", self.seen)
        time.sleep(0.2)
        self.assertFalse([pid for pid in self.left if leftovers.alive(pid)])

    def test_a_shell_loop_the_session_left_running_is_gone_with_its_sleep(self):
        self.run_worker(f"{ZSH} -c 'while true; do sleep 1; done'", expect=2)
        self.assertTrue(any(c.startswith(f"{ZSH} -c while true") for c in self.seen))
        self.assertIn("sleep 1", self.seen)
        time.sleep(0.2)
        self.assertFalse([pid for pid in self.left if leftovers.alive(pid)])

    def test_a_sleep_that_outlived_its_run_is_named_told_and_stopped_by_the_tick(self):
        scratch = runner.run_dir(self.home, "dev-2", 22221738)
        scratch.mkdir(parents=True)
        self.left += apple_orphan(scratch)
        runner.end_run(scratch, None, stop=lambda _: [])
        warning = f"a run that ended left pid {self.left[0]} from dev-2 item 22221738"
        self.assertTrue([w for w in self.status() if w.startswith(warning)])
        said = []
        for _ in range(2):
            runner.stop_leftovers(self.db, self.home, self.platform, said.append, big=lambda: [])
        self.assertRegex(said[0], rf"^warning: stopped a leftover process: pid {self.left[0]} "
                                  r"from dev-2 item 22221738, running \d+h\d\dm$")
        self.assertEqual([n[0] for n in self.platform.notes],
                         ["Soirely: a worker left a process running"])
        time.sleep(0.2)
        self.assertFalse([pid for pid in self.left if leftovers.alive(pid)])
        self.assertFalse([w for w in self.status() if w.startswith("a run that ended left")])
        self.assertFalse(leftovers.record(scratch).exists())

    def test_ending_one_run_stops_none_of_another_runs_processes(self):
        ours = runner.run_dir(self.home, "dev5", 1)
        theirs = runner.run_dir(self.home, "qa", 2)
        for scratch in (ours, theirs):
            scratch.mkdir(parents=True)
        mine = apple_orphan(ours)
        other = apple_orphan(theirs)
        self.left += mine + other
        self.assertFalse(set(mine) & set(other))
        runner.end_run(ours, None)
        time.sleep(0.2)
        self.assertFalse([pid for pid in mine if leftovers.alive(pid)])
        self.assertTrue(all(leftovers.alive(pid) for pid in other))
        self.assertEqual(leftovers.ended(self.home), [])

    def test_a_running_runs_sleep_is_neither_named_nor_stopped_by_the_tick(self):
        live = runner.run_dir(self.home, "ops", 1)
        live.mkdir(parents=True)
        self.left += apple_orphan(live)
        said = []
        runner.stop_leftovers(self.db, self.home, self.platform, said.append, big=lambda: [])
        self.assertEqual(said, [])
        self.assertEqual(self.platform.notes, [])
        self.assertTrue(all(leftovers.alive(pid) for pid in self.left))

    def test_a_process_no_run_started_is_left_running(self):
        scratch = runner.run_dir(self.home, "ops", 1)
        scratch.mkdir(parents=True)
        self.left += apple_orphan(scratch)
        theirs = [self.unowned(f"{ZSH} -c 'sleep 600'"), self.unowned("/bin/sleep 601")]
        if sys.platform == "darwin":
            theirs.append(self.unowned("/usr/bin/caffeinate -i -t 600"))
        stray = runner.run_dir(self.home, "ops", 9)
        stray.parent.mkdir(parents=True, exist_ok=True)
        unmarked = dict(os.environ, **{leftovers.MARK: str(stray)})
        if sys.platform == "darwin":
            # A shell the run's record never heard of: its mark is unreadable and it wrote no pid.
            theirs.append(self.unowned_with(unmarked, "/bin/sleep 602"))
        runner.end_run(scratch, None)
        said = []
        runner.stop_leftovers(self.db, self.home, self.platform, said.append, big=lambda: [])
        self.assertEqual(said, [])
        self.assertTrue(all(process.poll() is None for process in theirs))

    def unowned_with(self, env, command):
        process = subprocess.Popen(shlex.split(command), env=env, start_new_session=True)
        self.addCleanup(process.wait)
        self.addCleanup(process.kill)
        return process

    def test_shared_servers_the_run_started_outlive_it(self):
        scratch = runner.run_dir(self.home, "qa", 5)
        scratch.mkdir(parents=True)
        env = dict(os.environ, **leftovers.run_env(scratch))
        for name in ("adb -L tcp:5037 fork-server server --reply-fd 4",
                     "java org.gradle.launcher.daemon.bootstrap.GradleDaemon 8.10",
                     "java org.jetbrains.kotlin.daemon.KotlinCompileDaemon",
                     "claude daemon"):
            left_behind(env, f"exec -a {shlex.quote(name)} /bin/sleep 60", shell=ZSH)
        self.left += apple_orphan(scratch, env=env)
        time.sleep(0.3)
        servers = [int(line.split()[0]) for line in subprocess.run(
            ["ps", "-U", str(os.getuid()), "-o", "pid=,command="],
            capture_output=True, text=True).stdout.splitlines()
            if leftovers.SHARED.search(line) and line.split(None, 1)[1].endswith(" 60")]
        self.addCleanup(leftovers.stop, servers, lambda _: None)
        self.assertEqual(len(servers), 4)
        runner.end_run(scratch, None)
        time.sleep(0.2)
        self.assertFalse([pid for pid in self.left if leftovers.alive(pid)])
        self.assertTrue(all(leftovers.alive(pid) for pid in servers))


class ShellRecord(unittest.TestCase):
    def test_off_the_mac_a_run_is_given_only_its_mark(self):
        self.assertEqual(leftovers.run_env("/h/scratch/qa-5", "linux"),
                         {leftovers.MARK: "/h/scratch/qa-5"})

    def test_a_shell_file_changed_by_an_update_is_swapped_in_whole(self):
        with tempfile.TemporaryDirectory() as folder:
            shell = pathlib.Path(folder) / "shell"
            shell.mkdir()
            (shell / ".zshenv").write_text("old\n")
            replaced = []
            real = os.replace
            with mock.patch.object(leftovers.os, "replace",
                                   lambda src, dst: (replaced.append(pathlib.Path(dst).name),
                                                     real(src, dst))):
                leftovers.run_env(pathlib.Path(folder) / "scratch" / "qa-5", "darwin", {})
            self.assertIn(".zshenv", replaced)
            self.assertEqual((shell / ".zshenv").read_text(), leftovers.ZSHENV)
            self.assertEqual(sorted(path.name for path in shell.iterdir()),
                             sorted([".zshenv", "bash_env", *leftovers.ZSH_FILES]))

    def test_a_process_started_outside_the_runs_time_is_not_the_runs(self):
        with tempfile.TemporaryDirectory() as folder:
            record = pathlib.Path(folder) / "qa-5.shells"
            record.write_text("start 1000\n41\nend 2000\n")
            table = lambda: {41: (41, 41, 500, "/bin/zsh"), 42: (41, 41, 50, "sleep 9"),
                             43: (43, 41, 1600, "sleep 9"), 44: (44, 44, 100, "sleep 9")}
            self.assertEqual(leftovers.in_sessions([record], "darwin", table, lambda: 2100),
                             {41: str(record.with_name("qa-5"))})


if __name__ == "__main__":
    unittest.main()
