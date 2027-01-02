import json
import pathlib
import shutil
import subprocess
import tempfile
import threading
import time
import unittest
from unittest import mock

from soirely_queue import machine, runner, sessions, store
from soirely_queue.runtimes import codex

from .test_runner import ON_ZERO, FakePlatform, config, work

FIXTURE = pathlib.Path(__file__).parent / "fixtures" / "codex-exec-events.jsonl"
VALUES = {"model": "gpt-6.2-sol", "effort": "medium", "compactTokens": 90_000}
PRICED = {"gpt-6.2-sol": {"usdPerMillion": {"input": 2, "output": 10}}}


class Command(unittest.TestCase):
    def test_the_prompt_is_read_from_stdin_and_the_run_never_asks(self):
        argv, env = codex.command(VALUES, "~/.codex-soirely", "/work/soirely-dev", "/scratch")
        self.assertEqual(argv[:4], ["codex", "exec", "--json", "--approve-for-me"])
        self.assertEqual(argv[-1], "-")
        self.assertEqual(argv[argv.index("--model") + 1], "gpt-6.2-sol")
        self.assertIn('model_reasoning_effort="medium"', argv)
        self.assertEqual(argv[argv.index("--cd") + 1], "/work/soirely-dev")
        self.assertEqual(argv[argv.index("--output-last-message") + 1], "/scratch/last.txt")
        self.assertTrue(env["CODEX_HOME"].endswith(".codex-soirely"))

    def test_a_long_conversation_is_summarised_at_the_roles_limit(self):
        argv, _ = codex.command(VALUES, "~/.codex", "/work", "/scratch")
        self.assertIn("model_auto_compact_token_limit=90000", argv)

    def test_the_run_may_write_to_its_scratch_and_each_folder_named_once(self):
        argv, _ = codex.command(VALUES, "~/.codex", "/work", "/scratch",
                                ["/repo/.git", "/repo/.git"])
        named = [argv[at + 1] for at, word in enumerate(argv) if word == "--add-dir"]
        self.assertEqual(named, ["/scratch", "/repo/.git"])

    def test_a_worktree_may_write_its_own_git_folder_as_well_as_the_repository(self):
        with tempfile.TemporaryDirectory() as root:
            root = pathlib.Path(root).resolve()
            git = lambda *words, cwd=root / "main": subprocess.run(
                ["git", *words], cwd=cwd, check=True, capture_output=True)
            (root / "main").mkdir()
            git("init", "-q")
            git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty",
                "-m", "i")
            git("worktree", "add", "-q", str(root / "soirely-dev3"))
            self.assertEqual(runner.git_folders(root / "soirely-dev3"),
                             [str(root / "main" / ".git"),
                              str(root / "main" / ".git" / "worktrees" / "soirely-dev3")])
            self.assertEqual(runner.git_folders(root / "main"), [str(root / "main" / ".git")])

    def test_no_claude_token_or_folder_reaches_codex(self):
        with mock.patch.dict("os.environ", {"CLAUDE_CODE_OAUTH_TOKEN": "t",
                                            "CLAUDE_CODE_OAUTH_TOKEN_CLAUDE_X": "u",
                                            "CLAUDE_CONFIG_DIR": "/c", "SQ_WEB_TOKEN": "w"}):
            _, env = codex.command(VALUES, "~/.codex", "/work", "/scratch")
        for name in ("CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN_CLAUDE_X",
                     "CLAUDE_CONFIG_DIR", "SQ_WEB_TOKEN"):
            self.assertNotIn(name, env)


class Rules(unittest.TestCase):
    def test_the_owners_commands_are_forbidden_however_sq_is_called(self):
        text = codex.rules("/home/sq/sq")
        for line in ('prefix_rule(pattern=["sq", "stop"], decision="forbidden")',
                     'prefix_rule(pattern=["python3", "/home/sq/sq", "agents"], '
                     'decision="forbidden")',
                     'prefix_rule(pattern=["/home/sq/sq", "web"], decision="forbidden")',
                     'prefix_rule(pattern=["systemctl", "--user"], decision="forbidden")',
                     'prefix_rule(pattern=["just", "agents"], decision="forbidden")'):
            self.assertIn(line + "\n", text)
        self.assertNotIn('"allow"', text)

    def test_what_the_owner_granted_codex_is_allowed_after_what_is_forbidden(self):
        text = codex.rules("/home/sq/sq", [["xcrun", "simctl", "install"]])
        self.assertTrue(text.endswith(
            'prefix_rule(pattern=["xcrun", "simctl", "install"], decision="allow")\n'))
        self.assertIn('prefix_rule(pattern=["sq", "stop"], decision="forbidden")\n', text)

    def test_a_new_grant_rewrites_the_file(self):
        with tempfile.TemporaryDirectory() as home:
            path = codex.install_rules(home, "/home/sq/sq")
            codex.install_rules(home, "/home/sq/sq", [["xcrun", "simctl", "install"]])
            self.assertIn('decision="allow"', path.read_text())

    def test_the_file_is_written_once_and_put_back_when_changed(self):
        with tempfile.TemporaryDirectory() as home:
            path = codex.install_rules(home, "/home/sq/sq")
            self.assertEqual(path, pathlib.Path(home) / "rules" / "soirely.rules")
            written = path.stat().st_mtime_ns
            codex.install_rules(home, "/home/sq/sq")
            self.assertEqual(path.stat().st_mtime_ns, written)
            path.write_text("")
            codex.install_rules(home, "/home/sq/sq")
            self.assertEqual(path.read_text(), codex.rules("/home/sq/sq"))


class Summary(unittest.TestCase):
    def test_a_real_run_reads_as_a_result(self):
        result = codex.summary(FIXTURE.read_text(), "", None, "gpt-6.2-sol", PRICED)
        self.assertEqual(result["session"], "01a23304-3faa-7f91-9bb2-9cd17ba91136")
        self.assertEqual(result["num_turns"], 1)
        self.assertFalse(result["is_error"])
        self.assertTrue(result["result"].startswith("1. `echo hi`"))
        self.assertEqual(result["usage"], {
            "input_tokens": 72483 - 63488, "cache_read_input_tokens": 63488,
            "cache_creation_input_tokens": 0, "output_tokens": 435})
        self.assertEqual(result["total_cost_usd"],
                         round((8995 * 2 + 63488 * 0.2 + 435 * 10) / 1e6, 6))

    def test_the_last_message_file_is_the_report_when_it_was_written(self):
        result = codex.summary(FIXTURE.read_text(), "", "done, in two lines\n", "gpt-6.2-sol", {})
        self.assertEqual(result["result"], "done, in two lines")

    def test_a_model_with_no_price_has_no_cost(self):
        known = {"gpt-6.2-sol": {"usdPerMillion": None}}
        self.assertIsNone(codex.summary(FIXTURE.read_text(), "", None, "gpt-6.2-sol",
                                        known)["total_cost_usd"])

    def test_a_run_whose_turn_never_ended_is_an_error_and_says_what_it_can(self):
        stream = json.dumps({"type": "thread.started", "thread_id": "t"}) + "\n"
        result = codex.summary(stream, "not logged in", None, "gpt-6.2-sol", {})
        self.assertTrue(result["is_error"])
        self.assertEqual(result["num_turns"], 0)
        self.assertIn("thread.started", result["result"])

    def test_a_failed_turn_is_an_error_with_its_message(self):
        stream = "".join(json.dumps(event) + "\n" for event in (
            {"type": "thread.started", "thread_id": "t"},
            {"type": "turn.failed", "error": {"message": "usage limit reached"}}))
        result = codex.summary(stream, "", None, "gpt-6.2-sol", {})
        self.assertTrue(result["is_error"])
        self.assertEqual(result["result"], "usage limit reached")

    def test_the_turns_end_is_the_answer_the_runner_waits_for(self):
        lines = FIXTURE.read_text().splitlines(keepends=True)
        self.assertFalse(codex.answered(lines[:-1]))
        self.assertTrue(codex.answered(lines[-1:]))


class Worker(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.folder.name)
        (self.root / "soirely-ops").mkdir()
        (self.root / "codex").mkdir()
        (self.root / "codex" / "auth.json").write_text("{}")
        self.home = self.root / "home"
        self.db = store.connect(":memory:")
        store.record(self.db, [work("ops")], ON_ZERO)
        store.claim(self.db, "ops", ON_ZERO)
        self.calls = []

    def tearDown(self):
        self.folder.cleanup()

    def work(self, stdout, code=0, last="built it"):
        def run(argv, input, cwd, env, finished, begun):
            self.calls.append((argv, input, env))
            self.before = sessions.current(self.db, "ops")
            session = codex.thread(codex.events(stdout))
            if session:
                begun(session)
            self.running = sessions.current(self.db, "ops")
            if last is not None:
                codex.last_message(env["SQ_RUN_DIR"]).write_text(last)
            store.finish(self.db, 1, "done")
            return code, stdout, "", None

        roles = {"ops": {"runtime": "codex", "model": "gpt-6.2-sol",
                         "codexHome": str(self.root / "codex")}}
        return runner.worker(self.db, self.home, FakePlatform(), "ops", 1,
                             load=lambda: config(self.root, roles=roles),
                             prepare=lambda *_: ("c" * 40, None), now=ON_ZERO, run_codex=run,
                             run_claude=lambda *_: self.fail("claude was run"))

    def test_a_codex_role_runs_codex_under_its_home_and_logs_the_run(self):
        entry = self.work(FIXTURE.read_text())
        argv, text, env = self.calls[0]
        self.assertEqual(argv[:2], ["codex", "exec"])
        self.assertEqual(env["CODEX_HOME"], str(self.root / "codex"))
        self.assertIn(str(self.home), argv)
        self.assertIn("Read .claude/skills/soirely-ops/SKILL.md", text)
        self.assertNotIn("Run `/soirely-ops`", text)
        self.assertEqual(self.running["runtime"], "codex")
        self.assertEqual((entry["exit"], entry["report"], entry["turns"]), (0, "built it", 1))
        self.assertEqual(entry["session"], "01a23304-3faa-7f91-9bb2-9cd17ba91136")
        self.assertEqual(entry["account"], "ChatGPT login")
        self.assertEqual(entry["usage"]["output_tokens"], 435)
        self.assertEqual((self.root / "codex" / "rules" / "soirely.rules").read_text(),
                         codex.rules(self.home / "sq" / "sq"))
        self.assertNotIn("claude", entry)

    def test_a_running_session_is_shown_by_its_id_once_codex_writes_it(self):
        self.work(FIXTURE.read_text())
        self.assertIsNone(self.before["session"])
        self.assertEqual(self.running["session"], "01a23304-3faa-7f91-9bb2-9cd17ba91136")

    def test_the_runner_tells_the_id_as_the_stream_brings_it(self):
        told = []
        stream = [json.dumps({"type": "thread.started", "thread_id": "t"}) + "\n",
                  json.dumps({"type": "turn.completed", "usage": {}}) + "\n"]

        def run_until_done(argv, input, cwd, env, finished, wrote_answer):
            return 0, "", "", [wrote_answer(stream[:1]), told[:], wrote_answer(stream[1:])]

        with mock.patch.object(runner, "run_until_done", run_until_done):
            *_, seen = runner.run_codex_until_done([], "", None, {}, None, told.append)
        self.assertEqual(seen, [False, ["t"], True])

    def test_a_run_that_ended_without_a_turn_is_logged_as_failed(self):
        entry = self.work("", last=None)
        self.assertEqual(entry["exit"], 1)
        self.assertTrue(entry["is_error"])


class Check(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.folder.name)
        (self.root / "soirely-ops").mkdir()

    def tearDown(self):
        self.folder.cleanup()

    def refused(self, role, **top):
        _, refused, ready = machine.check(config(self.root, roles={"ops": role}, **top))
        return refused.get("ops"), ready.get("ops")

    def test_a_codex_role_needs_a_codex_model(self):
        why, _ = self.refused({"runtime": "codex"})
        self.assertIn("model claude-opus-5-6 runs on claude, but runtime is codex", why)

    def test_a_claude_role_cannot_take_a_codex_model(self):
        why, _ = self.refused({"model": "gpt-6.2-sol"})
        self.assertIn("runs on codex, but runtime is claude", why)

    def test_a_codex_role_needs_a_home_and_a_login_in_it(self):
        role = {"runtime": "codex", "model": "gpt-6.2-sol"}
        self.assertIn("no codexHome", self.refused(role)[0])
        home = self.root / "codex"
        home.mkdir()
        self.assertIn("no Codex login", self.refused(role, codexHome=str(home))[0])
        (home / "auth.json").write_text("{}")
        why, ready = self.refused(role, codexHome=str(home))
        self.assertIsNone(why)
        self.assertEqual(ready["runtime"], "codex")

    def test_the_designer_never_runs_on_codex_and_a_board_reader_may(self):
        role = {"runtime": "codex", "model": "gpt-6.2-sol"}
        _, refused, _ = machine.check(config(self.root, roles={"ops": {}, "ux": role}))
        self.assertEqual(refused["ux"], "runtime is codex, but ux draws on the design board, "
                                        "which Codex cannot")
        home = self.root / "codex"
        home.mkdir()
        (home / "auth.json").write_text("{}")
        for name in ("dev3", "qa3", "lead", "cd"):
            (self.root / f"soirely-{name}").mkdir()
            _, refused, ready = machine.check(config(self.root, codexHome=str(home),
                                                     roles={"ops": {}, name: role}))
            self.assertNotIn(name, refused)
            self.assertEqual(ready[name]["runtime"], "codex")

    def test_a_board_reader_on_codex_is_told_it_cannot_read_the_board(self):
        from soirely_queue import cli
        row = dict(work("dev3"), id=1)
        told = "which has no Artifact tool, so it cannot read the design board"
        self.assertIn(told, cli.brief([row], "dev3", "codex"))
        self.assertIn("the demo is in this repository, so run it and read its code",
                      cli.brief([row], "dev3", "codex"))
        self.assertNotIn("--to pm", cli.brief([row], "dev3", "codex"))
        for role in ("qa3", "lead"):
            said = cli.brief([dict(work(role), id=1)], role, "codex")
            self.assertIn(told, said)
            self.assertIn(f"`sq {role} comment sc-<n> --to pm`", said)
            self.assertNotIn("the demo is in this repository", said)
        self.assertNotIn(told, cli.brief([row], "dev3"))
        self.assertNotIn(told, cli.brief([dict(work("ops"), id=1)], "ops", "codex"))

    def test_a_codex_role_takes_no_budget_and_no_unknown_runtime_runs(self):
        role = {"runtime": "codex", "model": "gpt-6.2-sol", "maxBudgetUsd": 5}
        self.assertIn("no run can be stopped on its spend", self.refused(role)[0])
        self.assertIn("runtime 'gemini' is not one of claude, codex",
                      self.refused({"runtime": "gemini"})[0])

    def test_a_role_with_no_runtime_runs_on_claude(self):
        self.assertEqual(self.refused({})[1]["runtime"], "claude")


def rollout(*payloads):
    """Lines of a Codex session file, as Codex 0.172 writes them."""
    return [{"timestamp": "2026-12-01T20:51:11.000Z", "type": kind, "payload": payload}
            for kind, payload in payloads]


def done(item):
    return ("event_msg", {"type": "item_completed", "item": item})


SESSION = rollout(
    ("session_meta", {"id": "01a23360-18c4-7511-afaa-3f5fef8574fd"}),
    done({"type": "UserMessage", "content": [{"type": "text", "text": "Translate it."}]}),
    done({"type": "AgentMessage", "phase": "commentary",
          "content": [{"type": "Text", "text": "Reading the ticket."}]}),
    done({"type": "CommandExecution", "command": ["/bin/bash", "-lc", "sq l10n next"],
          "aggregated_output": "sc-9: ready\n", "exit_code": 0, "status": "completed"}),
    done({"type": "CommandExecution", "command": ["/bin/bash", "-lc", "false"],
          "aggregated_output": "", "exit_code": 1, "status": "failed"}),
    ("event_msg", {"type": "token_count", "info": {
        "total_token_usage": {"input_tokens": 900, "output_tokens": 57},
        "last_token_usage": {"input_tokens": 400, "output_tokens": 20}},
        "rate_limits": {"plan_type": "plus",
                        "primary": {"used_percent": 91.0, "window_minutes": 300,
                                    "resets_at": 1796170256},
                        "secondary": {"used_percent": 6.0, "window_minutes": 10080,
                                      "resets_at": 1796388244}}}),
    done({"type": "AgentMessage", "phase": "final_answer",
          "content": [{"type": "Text", "text": "Done."}]}))


class Session(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.home = pathlib.Path(self.folder.name) / ".codex-soirely"
        day = self.home / "sessions" / "2026" / "12" / "01"
        day.mkdir(parents=True)
        self.id = "01a23360-18c4-7511-afaa-3f5fef8574fd"
        self.file = day / f"rollout-2026-12-01T21-51-05-{self.id}.jsonl"
        self.file.write_text("".join(json.dumps(line) + "\n" for line in SESSION))
        (self.home / "auth.json").write_text("{}")

    def test_the_sessions_file_is_found_by_its_id_whatever_day_it_began(self):
        self.assertEqual(codex.transcript(self.home, self.id), self.file)
        self.assertIsNone(codex.transcript(self.home, "0" * 8 + self.id[8:]))

    def test_the_steps_are_the_prompt_what_was_said_and_each_command(self):
        steps, tokens = codex.steps(sessions.read(self.file), sessions.when, sessions.cut,
                                    (20000, 2000, 4000))
        self.assertEqual([(s["kind"], s.get("text") or s["shown"]) for s in steps], [
            ("prompt", "Translate it."), ("text", "Reading the ticket."),
            ("tool", "sq l10n next"), ("tool", "false"), ("text", "Done.")])
        self.assertEqual((steps[2]["output"], steps[2]["error"]), ("sc-9: ready\n", False))
        self.assertTrue(steps[3]["error"])
        self.assertEqual(tokens, {"output": 57, "context": 400})

    def test_a_codex_runs_session_opens_with_its_steps_tokens_and_resume_line(self):
        root = pathlib.Path(self.folder.name)
        (root / "soirely-l10n").mkdir()
        db = store.connect(":memory:")
        store.record(db, [work("l10n")], ON_ZERO)
        run = {"at": ON_ZERO, "item": 1, "role": "l10n", "runtime": "codex",
               "session": self.id, "folder": str(self.home), "cwd": str(root / "soirely-l10n"),
               "model": "gpt-6.2-sol", "effort": "medium", "account": "ChatGPT login"}
        sessions.begin(db, "l10n", run)

        def see(entry):
            sessions.begin(db, "l10n", entry)
            return sessions.view(db, root / "home", FakePlatform(), self.id,
                                 load=lambda: config(root, roles={"ops": {}, "l10n": {}}))

        shown = see(run)
        self.assertEqual(shown["transcript"], str(self.file))
        self.assertEqual([step["kind"] for step in shown["steps"]],
                         ["prompt", "text", "tool", "tool", "text"])
        self.assertEqual(shown["tokens"], {"output": 57, "context": 400})
        self.assertEqual(shown["resume"], codex.resume(run))
        self.assertIn("codex resume", shown["resume"])
        self.assertNotIn("missing", shown)
        self.file.unlink()
        self.assertEqual(see(run)["missing"],
                         "Codex's transcript of this session is not on this machine.")
        # The same run logged as Claude's is looked for where Claude keeps its transcripts.
        claude = see({key: value for key, value in run.items() if key != "runtime"})
        self.assertIn("claude --resume", claude["resume"])
        self.assertEqual(claude["missing"],
                         "Claude's transcript of this session is not on this machine.")

    def test_the_resume_line_names_the_home_and_the_checkout(self):
        run = {"cwd": "/work/soirely l10n", "folder": str(self.home), "session": self.id}
        self.assertEqual(codex.resume(run), f"cd '/work/soirely l10n' && CODEX_HOME="
                                            f"{self.home} codex resume {self.id}")

    def test_a_homes_row_carries_the_plan_and_limits_its_last_session_heard(self):
        from soirely_queue import logins

        def run(argv, **given):
            self.assertEqual(argv, ["codex", "login", "status"])
            self.assertEqual(given["env"]["CODEX_HOME"], str(self.home))
            return mock.Mock(returncode=0, stdout="Logged in using ChatGPT\n", stderr="")

        config_ = {"codexHome": str(self.home),
                   "defaults": {"model": "claude-opus-5-6", "effort": "medium"},
                   "roles": {"l10n": {"runtime": "codex", "model": "gpt-6.2-sol"}, "ops": {}}}
        rows = codex.logins(config_, logins.limit, run, clock=lambda: 0,
                            home=pathlib.Path(self.folder.name))
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual((row["runtime"], row["roles"], row["email"], row["logged_in"]),
                         ("codex", ["l10n"], "ChatGPT plus", True))
        self.assertEqual([(each["name"], each["percent"], each["tone"], each["resets_at"])
                          for each in row["usage"]["limits"]],
                         [("Session", 91.0, "critical", 1796170256),
                          ("Week", 6.0, "good", 1796388244)])
        said = logins.warnings(rows, 1796170000)
        self.assertEqual(len(said), 1)
        self.assertIn("the Codex account", said[0])
        self.assertIn("has used 91% of its session limit", said[0])

    def test_a_home_with_roles_and_no_login_is_a_warning_naming_the_command(self):
        from soirely_queue import logins
        row = {"runtime": "codex", "folder": "~/.codex-soirely", "roles": ["l10n"],
               "logged_in": False, "usage": None}
        self.assertEqual(logins.warnings([row], 0), [
            "~/.codex-soirely has no Codex login for l10n: log in from Logins on sq web"])

    def test_a_codex_role_is_not_listed_under_its_claude_folder(self):
        from soirely_queue import logins
        root = pathlib.Path(self.folder.name)
        config_ = config(root, codexHome=str(self.home), roles={
            "ops": {}, "l10n": {"runtime": "codex", "model": "gpt-6.2-sol"}})
        self.assertEqual(logins.folders(config_, root), {root / "claude": ["ops"]})


class Version(unittest.TestCase):
    def test_the_installed_version_is_the_last_word_codex_prints(self):
        said = mock.Mock(stdout="codex-cli 0.172.0\n")
        self.assertEqual(codex.installed(lambda *_, **__: said), "0.172.0")

    def test_a_pin_that_differs_is_said_and_no_pin_says_nothing(self):
        self.assertIsNone(runner.codex_drift({}, "0.172.0"))
        self.assertIsNone(runner.codex_drift({"codexVersion": "0.172.0"}, "0.172.0"))
        self.assertIn("codex is 0.173.0, but agents.json pins 0.172.0",
                      runner.codex_drift({"codexVersion": "0.172.0"}, "0.173.0"))


DEVICE = """WARNING: proceeding, even though we could not create PATH aliases

Welcome to Codex [v0.172.0]
OpenAI's command-line coding agent

Follow these steps to sign in with ChatGPT using device code authorization:

1. Open this link in your browser and sign in to your account
   https://auth.openai.com/codex/device

2. Enter this one-time code (expires in 15 minutes)
   \x1b[1mAB12-CD345\x1b[0m

Continue only if you started this login in Codex. If a website or another person gave you this code, cancel.
"""


class SignIn(unittest.TestCase):
    def setUp(self):
        from tests.test_logins import FakeProcess
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = pathlib.Path(self.folder.name)
        self.home = self.root / ".codex-soirely"
        self.home.mkdir()
        (self.home / "auth.json").write_text("{}")
        self.process = FakeProcess(DEVICE)
        self.started, self.clock = [], [0.0]

    def desk(self):
        from soirely_queue import logins

        def popen(argv, env, **kwargs):
            self.started.append((argv, env, kwargs))
            return self.process

        def wait(seconds):
            time.sleep(0.001)
            self.clock[0] += seconds

        settings = {"codexHome": str(self.home),
                    "defaults": {"model": "claude-opus-5-6", "effort": "medium"},
                    "roles": {"l10n": {"runtime": "codex", "model": "gpt-6.2-sol"}}}
        return logins.Desk(lambda: settings, popen=popen,
                           run=lambda *_, **__: self.fail("claude was asked"),
                           clock=lambda: self.clock[0], wait=wait,
                           timer=lambda *_: mock.Mock(), home=self.root)

    def test_a_codex_home_is_one_the_page_may_sign_in_and_no_other_folder_is(self):
        desk = self.desk()
        self.assertEqual(desk.folder(str(self.home)), self.home)
        self.assertIsNone(desk.folder(str(self.root / ".codex-other")))

    def test_the_sign_in_runs_codexs_device_login_under_the_home_and_shows_its_code(self):
        login = self.desk().start(self.home)
        argv, env, kwargs = self.started[0]
        self.assertEqual(argv, ["codex", "login", "--device-auth"])
        self.assertEqual(env["CODEX_HOME"], str(login.workdir / "home"))
        self.assertNotEqual(env["CODEX_HOME"], str(self.home))
        self.assertTrue(kwargs["start_new_session"])
        said = login.answer()
        self.assertEqual((said["runtime"], said["link"], said["code"], said["direct"]),
                         ("codex", "https://auth.openai.com/codex/device", "AB12-CD345", None))
        self.assertIsNone(said["ended"])
        self.assertEqual(said["said"], "")

    def test_it_ends_done_when_codex_exits_clean_and_asks_the_home_again(self):
        desk = self.desk()
        login = desk.start(self.home)
        codex._kept[self.home] = (0, {"logged_in": False})
        self.addCleanup(codex._kept.clear)
        (login.workdir / "home" / "auth.json").write_text('{"new": 1}')
        self.process.returncode = 0
        self.assertEqual(desk.get(login.id).ended,
                         {"state": "done", "email": None, "expires_at": None})
        self.assertNotIn(self.home, codex._kept)
        kept = self.home / "auth.json"
        self.assertEqual(kept.read_text(), '{"new": 1}')
        self.assertEqual(kept.stat().st_mode & 0o777, 0o600)
        self.assertFalse(login.workdir.exists())

    def test_a_sign_in_finished_as_its_time_ran_out_is_kept_not_expired(self):
        desk = self.desk()
        login = desk.start(self.home)
        (login.workdir / "home" / "auth.json").write_text('{"new": 1}')
        self.process.returncode = 0
        desk.expire(login)
        self.assertEqual(login.ended["state"], "done")
        self.assertEqual((self.home / "auth.json").read_text(), '{"new": 1}')

    def test_a_sign_in_still_open_when_its_time_runs_out_is_expired(self):
        desk = self.desk()
        login = desk.start(self.home)
        desk.expire(login)
        self.assertEqual(login.ended,
                         {"state": "failed", "message": "nobody signed in in time"})
        self.assertEqual((self.home / "auth.json").read_text(), "{}")

    def test_a_sign_in_is_checked_by_one_thread_at_a_time(self):
        desk = self.desk()
        login = desk.start(self.home)
        (login.workdir / "home" / "auth.json").write_text('{"new": 1}')
        self.process.returncode = 0
        inside, free = threading.Event(), threading.Event()
        copy = shutil.copyfile

        def slow(*args):
            inside.set()
            free.wait(5)
            return copy(*args)

        with mock.patch("soirely_queue.logins.shutil.copyfile", side_effect=slow) as copied:
            first = threading.Thread(target=desk.check, args=[login])
            first.start()
            self.assertTrue(inside.wait(5))
            others = [threading.Thread(target=act, args=[login])
                      for act in (desk.check, desk.expire, desk.cancel)]
            for thread in others:
                thread.start()
            free.set()
            for thread in [first, *others]:
                thread.join(5)
        self.assertEqual(copied.call_count, 1)
        self.assertEqual(login.ended["state"], "done")
        self.assertEqual((self.home / "auth.json").read_text(), '{"new": 1}')

    def test_a_sign_in_nobody_finishes_leaves_the_homes_login_as_it_was(self):
        desk = self.desk()
        login = desk.start(self.home)
        desk.cancel(login)
        self.assertEqual((self.home / "auth.json").read_text(), "{}")

    def test_a_codex_that_ends_clean_with_no_login_saved_is_a_failed_sign_in(self):
        desk = self.desk()
        login = desk.start(self.home)
        self.process.returncode = 0
        self.assertEqual(desk.get(login.id).ended,
                         {"state": "failed", "message": "codex ended without saving a login"})
        self.assertEqual((self.home / "auth.json").read_text(), "{}")

    def test_it_ends_failed_with_what_codex_said_and_takes_no_pasted_code(self):
        self.process = __import__("tests.test_logins", fromlist=["FakeProcess"]).FakeProcess(
            DEVICE + "Error: device code expired\n")
        desk = self.desk()
        login = desk.start(self.home)
        self.assertFalse(desk.paste(login, "AB12-CD345"))
        self.process.returncode = 1
        self.assertEqual(desk.get(login.id).ended,
                         {"state": "failed", "message": "Error: device code expired"})

    def test_a_codex_that_prints_no_code_is_a_failed_sign_in(self):
        self.process = __import__("tests.test_logins", fromlist=["FakeProcess"]).FakeProcess(
            "error: unknown flag\n", code=2)
        login = self.desk().start(self.home)
        self.assertEqual(login.ended, {"state": "failed", "message": "error: unknown flag"})

    def test_the_door_opens_no_browser_for_a_codex_sign_in(self):
        from soirely_queue import dashboard
        opener = mock.Mock()
        door = dashboard.LoginDoor(self.desk(), dict, dict, None, opener=opener)
        status, said = door.act("/login/start", {"folder": str(self.home)}, here=True)
        self.assertEqual((status, said["code"], said["opened"]), (200, "AB12-CD345", None))
        opener.assert_not_called()


class Setup(unittest.TestCase):
    def test_codex_is_a_prerequisite_only_where_a_role_runs_on_it(self):
        from soirely_queue import agents
        with tempfile.TemporaryDirectory() as folder:
            env = pathlib.Path(folder) / "env"
            env.write_text("SHORTCUT_API_TOKEN=x\n")
            env.chmod(0o600)
            on_codex = {"defaults": {"model": "claude-opus-5-6", "effort": "medium"},
                        "roles": {"cd": {"runtime": "codex", "model": "gpt-6.2-sol"}}}
            on_claude = dict(on_codex, roles={"cd": {}})
            with mock.patch("shutil.which", side_effect=lambda tool: None if tool == "codex"
                            else f"/usr/bin/{tool}"), \
                    mock.patch("subprocess.run", return_value=mock.Mock(returncode=0)):
                self.assertEqual(agents.prerequisites(env, on_codex), [
                    "codex is not installed, and a role's runtime is codex: "
                    "npm install -g @openai/codex"])
                self.assertEqual(agents.prerequisites(env, on_claude), [])
                self.assertEqual(agents.prerequisites(env), [])

    def test_setup_pins_codex_once_a_role_runs_on_it(self):
        from soirely_queue import agents
        from tests.test_agents import SetupPermissions
        case = SetupPermissions("test_setup_at_a_terminal_ends_with_the_apply")
        case.setUp()
        self.addCleanup(case.doCleanups)
        settings = machine.load()
        settings["roles"]["cd"] = {"runtime": "codex", "model": "gpt-6.2-sol"}
        (case.root / "soirely-cd").mkdir(exist_ok=True)
        with mock.patch("soirely_queue.runtimes.codex.installed", return_value="0.172.0"), \
                mock.patch("soirely_queue.machine.save") as save:
            case.setup(False)
        self.assertEqual(settings["codexVersion"], "0.172.0")
        self.assertIn("Pinned codex 0.172.0; a different version is reported.", case.said)
        save.assert_called_with(settings)
        settings["roles"].pop("cd")
        settings.pop("codexVersion")
        with mock.patch("soirely_queue.runtimes.codex.installed",
                        side_effect=lambda: self.fail("codex was asked its version")):
            case.setup(False)
        self.assertNotIn("codexVersion", settings)
