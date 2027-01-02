"""The unattended drawing: a background session per story, settled by the manager."""

import json
import pathlib
import subprocess
import tempfile
import unittest
from unittest import mock

from soirely_queue import drawing, runlog, store

from tests.test_runner import FakePlatform, config

NOW = 1_000_000.0
VALUES = {"model": "claude-opus-5-6", "effort": "medium", "maxRuntime": "90m"}


class FakeClaude:
    def __init__(self):
        self.calls = []
        self.states = {}
        self.full = {}
        self.refuse = None

    def __call__(self, argv, **kwargs):
        self.calls.append((argv, kwargs))
        out = ""
        if argv[1] == "--bg":
            out = self.refuse or "backgrounded · ab12cd34 · draw\n"
        elif argv[1] == "agents":
            out = json.dumps([{"id": i, "kind": "background", "state": s,
                               "sessionId": self.full.get(i)}
                              for i, s in self.states.items()])
        return subprocess.CompletedProcess(argv, 0, out, "")

    def commands(self):
        return [argv[1] for argv, _ in self.calls]


class Tick(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.folder.name)
        self.home = self.root / "home"
        self.db = store.connect(":memory:")
        self.config = config(self.root)
        self.platform = FakePlatform()
        self.claude = FakeClaude()
        self.said = []
        for patch in (mock.patch("soirely_queue.permissions.applied", return_value=[]),
                      mock.patch("soirely_queue.permissions.denied", return_value=[])):
            patch.start()
            self.addCleanup(patch.stop)

    def tearDown(self):
        self.folder.cleanup()

    def tick(self, now=NOW):
        drawing.tick(self.db, self.home, self.config, VALUES, self.platform, now,
                     self.said.append, self.claude)

    def test_the_oldest_story_on_the_list_starts_a_background_session(self):
        store.add_drawing(self.db, 7, "Calendar", "/soirely-designer Draw sc-7.", NOW - 60)
        store.add_drawing(self.db, 9, "Seats", "/soirely-designer Draw sc-9.", NOW)
        self.tick()
        argv, kwargs = self.claude.calls[0]
        self.assertEqual(argv[:5], ["claude", "--bg", "--name", "draw sc-7", "--model"])
        self.assertTrue(argv[-1].startswith("/soirely-designer Draw sc-7."))
        self.assertIn("`sq ux drawn sc-7`", argv[-1])
        self.assertIn("`sq ux not-drawn sc-7 --text", argv[-1])
        self.assertEqual(kwargs["cwd"], self.root / "soirely-ux")
        self.assertEqual(kwargs["env"]["SOIRELY_WORKER"], "ux-draw")
        self.assertEqual(store.get_meta(self.db, "drawing")["session"], "ab12cd34")

    def test_a_story_the_owner_s_session_draws_is_never_started(self):
        store.put_story(self.db, {"id": 7, "epic_id": drawing.roles.OWNER_DRAWS[0]})
        store.add_drawing(self.db, 7, "Cover", "p", NOW - 60)
        self.tick()
        self.assertEqual(self.claude.calls, [])
        store.add_drawing(self.db, 9, "Seats", "p", NOW)
        self.tick()
        self.assertEqual(self.claude.calls[0][0][3], "draw sc-9")

    def test_the_session_s_settings_name_it_ux_draw_whatever_the_tick_s_environment(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        with mock.patch.dict("os.environ", {"SOIRELY_WORKER": "manager"}):
            self.tick()
        argv, _ = self.claude.calls[0]
        given = json.loads(argv[argv.index("--settings") + 1])
        self.assertEqual(given["env"]["SOIRELY_WORKER"], "ux-draw")

    def test_the_account_s_daemon_is_started_before_the_drawing(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        order = []
        self.platform.claude_daemon = lambda env: order.append(("daemon",
                                                                env["CLAUDE_CONFIG_DIR"]))
        claude = self.claude
        self.claude = lambda argv, **kw: order.append(("claude", argv[1])) or claude(argv, **kw)
        self.tick()
        self.assertEqual([o[0] for o in order[:2]], ["daemon", "claude"])

    def test_the_prompt_follows_the_tool_lists_after_a_double_dash(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        with mock.patch("soirely_queue.permissions.denied", return_value=["Bash(sq ux down)"]):
            self.tick()
        argv = self.claude.calls[0][0]
        self.assertEqual(argv[-2:-1], ["--"])
        self.assertLess(argv.index("--disallowedTools"), argv.index("--"))

    def test_a_running_session_is_left_alone(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        self.tick()
        self.claude.states = {"ab12cd34": "working"}
        self.tick(NOW + 60)
        self.assertEqual(self.claude.commands(), ["--bg", "agents"])
        self.assertIn("ux-draw: drawing sc-7", self.said)

    def test_the_session_s_state_is_kept_for_sq_web(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        self.tick()
        self.claude.states = {"ab12cd34": "blocked"}
        self.tick(NOW + 60)
        self.assertEqual(store.get_meta(self.db, "drawing")["state"], "blocked")

    def test_the_session_is_recorded_as_a_workers_is_once_claude_gives_its_full_id(self):
        from soirely_queue import sessions
        full = "ab12cd34-0000-4000-8000-000000000000"
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        self.tick()
        self.claude.states, self.claude.full = {"ab12cd34": "working"}, {"ab12cd34": full}
        self.tick(NOW + 60)
        self.assertEqual(store.get_meta(self.db, "drawing")["session_id"], full)
        begun = sessions.current(self.db, "ux-draw")
        self.assertEqual((begun["session"], begun["bg"], begun["role"], begun["story"],
                          begun["cwd"], begun["at"]),
                         (full, "ab12cd34", "ux", 7, str(self.root / "soirely-ux"), NOW))
        store.drop_drawing(self.db, 7)
        self.claude.states = {"ab12cd34": "idle"}
        self.tick(NOW + 120)
        ended = runlog.last(self.home, "ux")
        self.assertEqual((ended["session"], ended["bg"], ended["report"], ended["folder"]),
                         (full, "ab12cd34", "drew sc-7", begun["folder"]))

    def test_a_drawn_story_stops_and_removes_its_session_and_the_next_starts(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        store.add_drawing(self.db, 9, "Seats", "p", NOW + 1)
        self.tick()
        store.drop_drawing(self.db, 7)
        self.claude.states = {"ab12cd34": "idle"}
        self.tick(NOW + 600)
        self.assertEqual(self.claude.commands(), ["--bg", "agents", "stop", "rm"])
        self.assertEqual(runlog.last(self.home, "ux")["report"], "drew sc-7")
        self.tick(NOW + 660)
        self.assertEqual(self.claude.calls[-1][0][3], "draw sc-9")

    def test_a_session_that_ends_without_drawing_is_kept_and_tried_twice_at_most(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        for attempt in range(2):
            self.tick(NOW + attempt * 120)
            self.claude.states = {"ab12cd34": "idle"}
            self.tick(NOW + attempt * 120 + 60)
        self.assertNotIn("rm", self.claude.commands())
        self.assertEqual(self.platform.notes[-1][0], "Soirely: a drawing failed twice")
        self.claude.calls.clear()
        self.tick(NOW + 600)
        self.assertEqual(self.claude.calls, [])

    def fail(self, now):
        self.tick(now)
        self.claude.states = {"ab12cd34": "idle"}
        self.tick(now + 60)

    def test_a_new_prompt_gets_its_own_tries(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        self.fail(NOW)
        self.fail(NOW + 120)
        self.claude.calls.clear()
        store.add_drawing(self.db, 7, "Calendar", "p, on the new canvas", NOW + 300)
        self.tick(NOW + 360)
        self.assertTrue(self.claude.calls[0][0][-1].startswith("p, on the new canvas"))

    def test_a_prompt_the_drawing_session_wrote_itself_keeps_the_count(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        for attempt in range(2):
            self.tick(NOW + attempt * 120)
            store.add_drawing(self.db, 7, "Calendar", f"the rest, {attempt}", NOW + 30)
            self.claude.states = {"ab12cd34": "idle"}
            self.tick(NOW + attempt * 120 + 60)
        self.claude.calls.clear()
        self.tick(NOW + 600)
        self.assertEqual(self.claude.calls, [])

    def test_a_drawn_story_listed_again_later_starts_from_no_tries(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        self.fail(NOW)
        store.drop_drawing(self.db, 7)
        self.assertEqual(store.get_meta(self.db, "draw_tries"), {})

    def test_a_session_past_its_time_limit_is_stopped(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        self.tick()
        self.claude.states = {"ab12cd34": "working"}
        self.tick(NOW + 91 * 60)
        self.assertIn("ux-draw: sc-7: stopped at its time limit", self.said)

    def test_a_story_the_design_lead_sent_back_is_drawn_before_an_older_one(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW - 60)
        store.add_drawing(self.db, 9, "Seats", "round 2", NOW)
        store.add_drawing(self.db, 8, "Pass", "p", NOW + 1)
        for story, state, at in ((9, "Design Review", "2027-01-01T19:00:00Z"),
                                 (9, "Design Failed", "2027-01-01T20:00:00Z"),
                                 (8, "Design Failed", "2027-01-01T18:00:00Z"),
                                 (8, "Design Passed", "2027-01-01T19:00:00Z")):
            self.db.execute("insert into moves values (?, ?, ?, 'uxr')", (story, state, at))
        self.assertEqual([d["story_id"] for d in store.drawings(self.db)], [9, 7, 8])
        self.tick()
        self.assertEqual(self.claude.calls[0][0][3], "draw sc-9")

    def test_a_session_that_said_it_drew_may_finish_its_last_message(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        self.tick()
        store.drop_drawing(self.db, 7)
        self.claude.states = {"ab12cd34": "working"}
        self.tick(NOW + 60)
        self.assertNotIn("stop", self.claude.commands())
        self.assertIn("ux-draw: sc-7 is finishing", self.said)
        store.add_drawing(self.db, 7, "Calendar", "round 2", NOW + 70)
        self.tick(NOW + 60 + drawing.FINISH_SECONDS)
        self.assertEqual(self.claude.commands()[-2:], ["stop", "rm"])
        self.assertEqual(runlog.last(self.home, "ux")["report"], "drew sc-7")
        self.assertEqual([d["prompt"] for d in store.drawings(self.db)], ["round 2"])

    def test_a_session_that_cannot_draw_ends_at_once_and_waits_for_a_new_prompt(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        store.add_drawing(self.db, 9, "Seats", "p", NOW + 1)
        self.tick()
        store.hold_drawing(self.db, 7, "the canvas is full")
        self.claude.states = {"ab12cd34": "blocked"}
        self.tick(NOW + 60)
        self.assertEqual(self.claude.commands()[-1], "stop")
        ended = runlog.last(self.home, "ux")
        self.assertEqual((ended["report"], ended["exit"]),
                         ("sc-7 not drawn: the canvas is full", 0))
        self.assertEqual([n[0] for n in self.platform.notes],
                         ["Soirely: a drawing could not be made"])
        self.assertIsNone(store.get_meta(self.db, "draw_tries"))
        self.tick(NOW + 120)
        self.assertEqual(self.claude.calls[-1][0][3], "draw sc-9")
        store.set_meta(self.db, "drawing", None)
        store.drop_drawing(self.db, 9)
        self.claude.calls.clear()
        self.tick(NOW + 180)
        self.assertEqual(self.claude.calls, [])
        store.add_drawing(self.db, 7, "Calendar", "on the new canvas", NOW + 200)
        self.tick(NOW + 240)
        self.assertEqual(self.claude.calls[0][0][3], "draw sc-7")

    def test_a_new_prompt_listed_while_the_session_closes_is_not_held(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        self.tick()
        store.hold_drawing(self.db, 7, "the canvas is full")
        self.claude.states = {"ab12cd34": "working"}
        self.tick(NOW + 60)
        store.add_drawing(self.db, 7, "Calendar", "on the new canvas", NOW + 70)
        self.claude.states = {"ab12cd34": "idle"}
        self.tick(NOW + 120)
        self.assertNotIn("rm", self.claude.commands())
        self.tick(NOW + 180)
        self.assertTrue(self.claude.calls[-1][0][-1].startswith("on the new canvas"))

    def test_a_question_nobody_answers_stops_holding_up_the_list(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        self.tick()
        self.claude.states = {"ab12cd34": "blocked"}
        self.tick(NOW + 60)
        self.claude.states = {"ab12cd34": "working"}
        self.tick(NOW + 120)
        self.claude.states = {"ab12cd34": "blocked"}
        self.tick(NOW + 180)
        self.tick(NOW + 179 + drawing.ANSWER_SECONDS)
        self.assertNotIn("stop", self.claude.commands())
        self.tick(NOW + 180 + drawing.ANSWER_SECONDS)
        self.assertEqual(self.claude.commands()[-1], "stop")
        self.assertIn("ux-draw: sc-7: it asked something and nobody answered", self.said)
        self.assertEqual(store.get_meta(self.db, "draw_tries"), {"7": 1})

    def test_a_blocked_session_tells_the_owner_once(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        self.tick()
        self.claude.states = {"ab12cd34": "blocked"}
        self.tick(NOW + 60)
        self.tick(NOW + 120)
        self.assertEqual([n[0] for n in self.platform.notes], ["Soirely: a drawing waits for you"])
        self.assertIn("ux-draw: sc-7 waits for you, claude attach ab12cd34", self.said)

    def test_an_untrusted_checkout_says_how_to_trust_it(self):
        store.add_drawing(self.db, 7, "Calendar", "p", NOW)
        self.claude.refuse = "Workspace not trusted. Run `claude` once."
        self.tick()
        self.assertIn("accept the trust prompt", self.said[-1])
        self.assertIsNone(store.get_meta(self.db, "drawing"))
