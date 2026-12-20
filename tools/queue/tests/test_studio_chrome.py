import importlib.machinery
import importlib.util
import io
import pathlib
import subprocess
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest import mock

PATH = pathlib.Path(__file__).parents[1] / "studio-chrome"
loader = importlib.machinery.SourceFileLoader("studio_chrome", str(PATH))
spec = importlib.util.spec_from_loader("studio_chrome", loader)
studio_chrome = importlib.util.module_from_spec(spec)
loader.exec_module(studio_chrome)


TEMP = pathlib.Path("/private/var/folders/z6/x/T")


class Arguments(unittest.TestCase):
    def refused(self, argv):
        with redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as stopped:
            studio_chrome.main(argv)
        return stopped.exception.code

    def test_no_chrome_flag_reaches_the_command(self):
        self.assertEqual(self.refused(["start", "--renderer-cmd-prefix=/bin/sh"]), 2)
        self.assertEqual(self.refused(["start", "--", "--gpu-launcher=/bin/sh"]), 2)

    def test_a_port_outside_1024_to_65535_is_refused(self):
        self.assertEqual(self.refused(["start", "--port", "80"]), 2)
        self.assertEqual(self.refused(["start", "--port", "70000"]), 2)


class Binary(unittest.TestCase):
    def test_the_newest_headless_shell_comes_before_chrome(self):
        shells = ["/c/chromium_headless_shell-999/chrome-mac/headless_shell",
                  "/c/chromium_headless_shell-1194/chrome-mac/headless_shell"]
        with mock.patch("glob.glob", side_effect=[shells, ["/Applications/Chrome"]]):
            self.assertEqual(studio_chrome.binary(), shells[1])


class Start(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        patcher = mock.patch.object(studio_chrome, "PROFILES", pathlib.Path(folder.name))
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_a_chrome_already_listening_is_used_and_none_is_started(self):
        with redirect_stdout(io.StringIO()) as out, \
                mock.patch.object(studio_chrome, "endpoint", return_value={
                    "webSocketDebuggerUrl": "ws://127.0.0.1:18790/devtools/browser/1"}), \
                mock.patch("subprocess.Popen") as popen:
            self.assertEqual(studio_chrome.main(["start"]), 0)
        popen.assert_not_called()
        self.assertIn("already listening", out.getvalue())

    def test_without_sandbox_exec_no_chrome_is_started(self):
        with redirect_stdout(io.StringIO()) as out, \
                mock.patch.object(studio_chrome, "endpoint", return_value=None), \
                mock.patch.object(studio_chrome, "SANDBOX_EXEC", "/nowhere/sandbox-exec"), \
                mock.patch("subprocess.Popen") as popen:
            self.assertEqual(studio_chrome.main(["start"]), 1)
        popen.assert_not_called()
        self.assertIn("never runs Chrome unconfined", out.getvalue())

    def test_chrome_starts_on_loopback_with_its_own_profile_and_nothing_else(self):
        answers = iter([None, None, {"webSocketDebuggerUrl": "ws://x"}])
        with redirect_stdout(io.StringIO()), \
                mock.patch.object(studio_chrome, "endpoint", side_effect=lambda port: next(answers)), \
                mock.patch.object(studio_chrome, "binary", return_value="/c/headless_shell"), \
                mock.patch.object(studio_chrome, "user_temp", return_value=TEMP), \
                mock.patch("os.access", return_value=True), \
                mock.patch("subprocess.Popen") as popen, mock.patch("time.sleep"):
            popen.return_value.pid = 4321
            popen.return_value.poll.return_value = None
            self.assertEqual(studio_chrome.main(["start", "--port", "18791"]), 0)
        argv = popen.call_args.args[0]
        data = (studio_chrome.PROFILES / "18791" / "data").resolve()
        self.assertEqual(argv[:2], ["/usr/bin/sandbox-exec", "-p"])
        self.assertEqual(argv[2], studio_chrome.confinement(data, TEMP))
        self.assertEqual(argv[3], "/c/headless_shell")
        self.assertIn("--remote-debugging-address=127.0.0.1", argv)
        self.assertIn("--remote-debugging-port=18791", argv)
        self.assertIn(f"--user-data-dir={data}", argv)
        self.assertEqual(argv[-1], "about:blank")
        self.assertTrue(popen.call_args.kwargs["start_new_session"])
        self.assertEqual(popen.call_args.kwargs["env"], studio_chrome.chrome_environment(TEMP))
        self.assertEqual((studio_chrome.PROFILES / "18791" / "pid").read_text(), "4321\n")


class Environment(unittest.TestCase):
    def test_chrome_inherits_no_variable_but_the_few_it_needs(self):
        with mock.patch.dict("os.environ", {"HOME": "/Users/me", "DYLD_INSERT_LIBRARIES": "x",
                                            "PATH": "/tmp/planted:/usr/bin",
                                            "TMPDIR": "/Users/me"}, clear=True):
            self.assertEqual(studio_chrome.chrome_environment(TEMP),
                             {"HOME": "/Users/me", "TMPDIR": f"{TEMP}/",
                              "PATH": "/usr/bin:/bin:/usr/sbin:/sbin"})

    def test_the_temporary_folder_is_the_system_s_and_never_the_caller_s_tmpdir(self):
        named = subprocess.CompletedProcess([], 0, stdout="/private/var/folders/z6/x/T/\n")
        with mock.patch.dict("os.environ", {"TMPDIR": "/Users/me"}), \
                mock.patch("subprocess.run", return_value=named) as run:
            self.assertEqual(studio_chrome.user_temp(), pathlib.Path("/private/var/folders/z6/x/T"))
        self.assertEqual(run.call_args.args[0], ["/usr/bin/getconf", "DARWIN_USER_TEMP_DIR"])

    def test_the_launcher_runs_the_system_python_isolated_from_the_caller_s_variables(self):
        self.assertEqual(PATH.read_text().splitlines()[0], "#!/usr/bin/python3 -I")


class Confinement(unittest.TestCase):
    def test_chrome_may_write_only_its_profile_the_user_s_temporary_folder_and_devices(self):
        profile = studio_chrome.confinement(pathlib.Path("/Users/me/Library/Caches/s/18790/data"),
                                            TEMP)
        self.assertIn("(deny file-write*)", profile)
        self.assertIn('(allow file-write* (subpath "/Users/me/Library/Caches/s/18790/data") '
                      f'(subpath "{TEMP}") (regex #"^/dev/"))', profile)

    def test_a_path_that_could_end_the_profile_s_string_is_refused(self):
        for path in ('/Users/a"b/data', "/Users/a\\b/data"):
            with self.assertRaises(SystemExit):
                studio_chrome.confinement(pathlib.Path(path), TEMP)
            with self.assertRaises(SystemExit):
                studio_chrome.confinement(TEMP, pathlib.Path(path))


class Stop(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        patcher = mock.patch.object(studio_chrome, "PROFILES", pathlib.Path(folder.name))
        patcher.start()
        self.addCleanup(patcher.stop)
        (studio_chrome.PROFILES / "18790").mkdir()
        (studio_chrome.PROFILES / "18790" / "pid").write_text("4321\n")

    def stop_with(self, command):
        with redirect_stdout(io.StringIO()), mock.patch("os.kill") as kill, \
                mock.patch("subprocess.run", return_value=subprocess.CompletedProcess(
                    [], 0, stdout=command)):
            studio_chrome.main(["stop"])
        return kill

    def test_only_the_process_running_this_profile_is_signalled(self):
        data = (studio_chrome.PROFILES / "18790" / "data").resolve()
        self.stop_with(f"/c/headless_shell --user-data-dir={data} about:blank\n") \
            .assert_called_once_with(4321, studio_chrome.signal.SIGTERM)

    def test_a_pid_reused_by_another_process_is_left_alone(self):
        self.stop_with("/usr/bin/some-other-program\n").assert_not_called()
        self.assertFalse((studio_chrome.PROFILES / "18790" / "pid").exists())
