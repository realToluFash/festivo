import copy
import io
import json
import pathlib
import subprocess
import unittest
from contextlib import redirect_stdout
from unittest import mock

from soirely_queue import cli, github, payloads, store

FIXTURES = pathlib.Path(__file__).parent / "fixtures"
RUN = 42475844512
JOBS = json.loads((FIXTURES / "run-jobs.json").read_text())["jobs"]
API_LOG = (FIXTURES / "api-job-log-failed.txt").read_text()
GATE_LOG = "All checks\tFail\t2026-12-03T10:21:49.1Z {\"api\":{\"result\":\"failure\"}}\n"


class Gh:
    """Answers gh as it answered for run 42475844512, with jobs and logs swappable."""

    def __init__(self, jobs=None, logs=None, broken=()):
        self.jobs = copy.deepcopy(JOBS) if jobs is None else jobs
        self.logs = {1002: API_LOG, 1004: GATE_LOG} if logs is None else logs
        self.broken = broken
        self.asked = []

    def __call__(self, cmd, **_):
        if cmd[:2] == ["git", "-C"]:
            return subprocess.CompletedProcess(cmd, 0, "git@github.com:o/r.git\n", "")
        if "--json" in cmd:
            return subprocess.CompletedProcess(cmd, 0, json.dumps({"jobs": self.jobs}), "")
        job = int(cmd[cmd.index("--job") + 1])
        self.asked.append(job)
        if job in self.broken:
            return subprocess.CompletedProcess(
                cmd, 1, "", "failed to get run log: log not found\nexit status 1\n")
        return subprocess.CompletedProcess(cmd, 0, self.logs.get(job, ""), "")


def api_lines():
    return [f"  api line {n}" for n in range(11, 51)]


def job(name, number, conclusion="failure", step="Run"):
    steps = [{"name": step, "conclusion": "failure"}] if step else []
    return {"name": name, "databaseId": number, "conclusion": conclusion, "status": "completed",
            "steps": steps, "url": f"https://github.com/o/r/actions/runs/{RUN}/job/{number}"}


def failures(gh, **kwargs):
    with mock.patch("subprocess.run", gh), mock.patch.object(github, "_repository", []):
        return payloads.run_failures(RUN, **kwargs)


class RunFailures(unittest.TestCase):
    def test_api_failed_at_its_step_with_its_last_40_lines_then_the_gate_by_name(self):
        gh = Gh()
        self.assertEqual(failures(gh), [
            f"API · failed at Tests · https://github.com/o/r/actions/runs/{RUN}/job/1002",
            *api_lines(),
            f"All checks · failed at Fail if any check that ran did not pass · "
            f"https://github.com/o/r/actions/runs/{RUN}/job/1004"])
        self.assertEqual(gh.asked, [1002])

    def test_a_gate_that_failed_alone_prints_its_own_log(self):
        lines = failures(Gh(jobs=[job("All checks", 1004)]))
        self.assertEqual(lines[1:], ['  {"api":{"result":"failure"}}'])

    def test_a_gate_that_failed_beside_only_a_cancelled_job_prints_its_own_log(self):
        gh = Gh(jobs=[job("Web tests 2/4", 1006, conclusion="cancelled", step=None),
                      job("All checks", 1004)])
        self.assertEqual(failures(gh), [
            f"Web tests 2/4 · cancelled · https://github.com/o/r/actions/runs/{RUN}/job/1006",
            f"All checks · failed at Run · https://github.com/o/r/actions/runs/{RUN}/job/1004",
            '  {"api":{"result":"failure"}}'])
        self.assertEqual(gh.asked, [1004])

    def test_two_failed_jobs_each_print_their_own_40_lines(self):
        web = "".join(f"Web\tBuild\t2026-12-03T10:00:00.1Z web line {n}\n" for n in range(1, 61))
        gh = Gh(jobs=[job("API", 1002, step="Tests"), job("Web", 1005, step="Build"),
                      job("All checks", 1004)],
                logs={1002: API_LOG, 1005: web, 1004: GATE_LOG})
        lines = failures(gh)
        self.assertEqual(lines[1:41], api_lines())
        self.assertEqual(lines[41], f"Web · failed at Build · "
                                    f"https://github.com/o/r/actions/runs/{RUN}/job/1005")
        self.assertEqual(lines[42:82], [f"  web line {n}" for n in range(21, 61)])
        self.assertTrue(lines[82].startswith("All checks · "))
        self.assertEqual(len(lines), 83)

    def test_a_whole_job_log_ends_at_its_first_error_not_at_the_cleanup(self):
        line = "API 4/4\tUNKNOWN STEP\t2026-12-17T18:13:48.9Z "
        log = "".join(f"{line}test line {n}\n" for n in range(1, 61)) \
            + f"{line}##[error]Process completed with exit code 2.\n" \
            + "".join(f"{line}cleanup line {n}\n" for n in range(1, 61)) \
            + f"{line}\x1b[36;1m  grep summary\x1b[0m\n" \
            + f"{line}##[error]Process completed with exit code 1.\n"
        lines = failures(Gh(jobs=[job("API 4/4", 1002, step="Tests")], logs={1002: log}))
        self.assertEqual(lines[1:], [*(f"  test line {n}" for n in range(22, 61)),
                                     "  ##[error]Process completed with exit code 2."])

    def test_the_escape_codes_gh_keeps_are_taken_out(self):
        log = "API\tTests\t2026-12-17T18:13:50.2Z \x1b[36;1mgrep summary\x1b[0m\n"
        lines = failures(Gh(jobs=[job("API", 1002, step="Tests")], logs={1002: log}))
        self.assertEqual(lines[1:], ["  grep summary"])

    def test_a_job_cancelled_before_any_step_failed_reads_cancelled(self):
        gh = Gh(jobs=[job("Web tests 2/4", 1006, conclusion="cancelled", step=None)])
        self.assertEqual(failures(gh), [
            f"Web tests 2/4 · cancelled · https://github.com/o/r/actions/runs/{RUN}/job/1006"])
        self.assertEqual(gh.asked, [])

    def test_a_log_gh_cannot_give_is_one_line_and_the_rest_still_print(self):
        gh = Gh(jobs=[job("API", 1002, step="Tests"), job("Web", 1005, step="Build"),
                      job("All checks", 1004)],
                logs={1005: "Web\tBuild\t2026-12-03T10:00:00.1Z it broke\n"}, broken=(1002,))
        lines = failures(gh)
        self.assertEqual(lines[1], "  (log unavailable: failed to get run log: log not found)")
        self.assertEqual(lines[2:4], [f"Web · failed at Build · "
                                      f"https://github.com/o/r/actions/runs/{RUN}/job/1005",
                                      "  it broke"])
        self.assertTrue(lines[4].startswith("All checks · "))

    def test_without_logs_only_the_job_lines(self):
        gh = Gh()
        self.assertEqual([line.split(" · ")[0] for line in failures(gh, logs=False)],
                         ["API", "All checks"])
        self.assertEqual(gh.asked, [])


def stored_runs(*conclusions):
    return [{"databaseId": RUN - n, "headSha": f"{n}98d498c0", "workflowName": "Pull request",
             "conclusion": conclusion, "status": "completed", "displayTitle": f"commit {n}",
             "url": f"https://github.com/o/r/actions/runs/{RUN - n}"}
            for n, conclusion in enumerate(conclusions)]


class Payload:
    role = "ops"

    def __init__(self):
        self.lines = []

    def add(self, *lines):
        self.lines.extend(lines)


class MainItem(unittest.TestCase):
    def test_the_main_item_lists_five_runs_then_the_failed_jobs_then_next(self):
        db = store.connect(":memory:")
        self.addCleanup(db.close)
        store.set_meta(db, "main_runs", stored_runs("failure", "failure", "success",
                                                    "success", "success"))
        p = Payload()
        with mock.patch("subprocess.run", Gh()), mock.patch.object(github, "_repository", []):
            payloads.main_red(p, db, {"id": 7})
        text = "\n".join(p.lines)
        self.assertEqual(p.lines[0], "main, newest first:")
        self.assertEqual([line[:10] for line in p.lines[1:6]],
                         [f"  {n}98d498 " for n in range(5)])
        self.assertIn(f"Failed jobs of {RUN}, each with the 40 lines up to its first error:", text)
        self.assertIn("API · failed at Tests · ", text)
        self.assertIn("  api line 50", text)
        self.assertNotIn("api line 10\n", text + "\n")
        self.assertNotIn('"result"', text)
        self.assertIn(f"ops rerun --run {RUN}", text)
        self.assertIn("ops done 7", text)


class Runs(unittest.TestCase):
    def runs(self, gh, run=None, conclusions=("failure", "success", None)):
        db = store.connect(":memory:")
        self.addCleanup(db.close)
        runs = stored_runs(*conclusions)
        if conclusions[-1] is None:
            runs[-1]["status"] = "in_progress"
        store.set_meta(db, "main_runs", runs)
        out = io.StringIO()
        with redirect_stdout(out), mock.patch("subprocess.run", gh), \
                mock.patch.object(github, "_repository", []):
            cli.cmd_runs(mock.Mock(db=db), mock.Mock(run=run))
        return out.getvalue().splitlines()

    def test_a_failed_run_gets_its_job_lines_and_a_passed_or_running_one_none(self):
        gh = Gh()
        lines = self.runs(gh)
        self.assertEqual(lines[1:3], [
            f"  API · failed at Tests · https://github.com/o/r/actions/runs/{RUN}/job/1002",
            f"  All checks · failed at Fail if any check that ran did not pass · "
            f"https://github.com/o/r/actions/runs/{RUN}/job/1004"])
        self.assertTrue(lines[3].startswith(f"{RUN - 1} 198d498 Pull request success"))
        self.assertTrue(lines[4].startswith(f"{RUN - 2} 298d498 Pull request in_progress"))
        self.assertEqual(len(lines), 5)
        self.assertEqual(gh.asked, [])

    def test_a_run_id_prints_its_failed_jobs_with_their_logs(self):
        lines = self.runs(Gh(), run=str(RUN))
        self.assertTrue(lines[0].startswith(f"{RUN} 098d498 "))
        self.assertEqual(lines[2:42], api_lines())
        self.assertTrue(lines[42].startswith("All checks · "))

    def test_an_unknown_run_id_says_so(self):
        self.assertEqual(self.runs(Gh(), run="123"), ["run 123: not a run on main"])

    def test_a_run_with_no_failed_job_says_so(self):
        gh = Gh(jobs=[job("API", 1002, conclusion="success", step=None)])
        self.assertEqual(self.runs(gh, run=str(RUN - 1)), [f"run {RUN - 1}: no failed job"])


if __name__ == "__main__":
    unittest.main()
