"""The guarded writes, against fakes: nothing here reaches Shortcut or GitHub."""

import argparse
import datetime
import io
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest import mock

from soirely_queue import actions, cli, github, roles, store, sync, text, work

STATES = {"1": "To Do", "2": "In Progress", "3": "In Review", "4": "Ready For QA",
          "5": "In QA", "6": "Passsed QA", "7": "Failed QA", "8": "Backlog", "9": "Done",
          "10": "Ready For Dev", "11": "Needs Design", "12": "Passed Code Review",
          "13": "Failed Code Review", "14": "Waiting On Owner",
          **{str(n): name for n, name in enumerate(roles.IN_DESIGN, 15)}}
IDS = {name: int(i) for i, name in STATES.items()}
HEAD = "a" * 40
OLD = "b" * 40
PEOPLE = {"@tester-one": {"machine": "stack-mac", "member": "member-1"}}


class FakeShortcut:
    def __init__(self):
        self.raw = {}
        self.comments = []
        self.uploads = []

    def add(self, story_id, state, labels=()):
        self.raw[story_id] = {"id": story_id, "name": f"story {story_id}",
                              "workflow_state_id": IDS[state], "moved_at": "t0",
                              "labels": [{"name": n} for n in labels], "comments": [],
                              "description": "# AC\n- works"}

    def story(self, story_id):
        return self.raw[story_id]

    def update(self, story_id, **fields):
        if "workflow_state_id" in fields:
            self.raw[story_id]["workflow_state_id"] = fields["workflow_state_id"]
            self.moves = getattr(self, "moves", 0) + 1
            self.raw[story_id]["moved_at"] = f"t{self.moves}"
        if "labels" in fields:
            self.raw[story_id]["labels"] = fields["labels"]
        if "owner_ids" in fields:
            self.raw[story_id]["owner_ids"] = fields["owner_ids"]
        if "description" in fields:
            self.raw[story_id]["description"] = fields["description"]
        self.raw[story_id]["updated_at"] = self.raw[story_id].get("updated_at", 0) + 1
        return self.raw[story_id]

    def relate(self, subject_id, object_id, verb="relates to"):
        links = self.raw[subject_id].setdefault("story_links", [])
        if any({k: x[k] for k in ("subject_id", "object_id", "verb")}
               == {"subject_id": subject_id, "object_id": object_id, "verb": verb}
               for x in links):
            raise RuntimeError("Shortcut 422 on POST /api/v3/story-links")
        if any({k: x[k] for k in ("subject_id", "object_id", "verb")}
               == {"subject_id": object_id, "object_id": subject_id, "verb": verb}
               for x in self.raw.get(object_id, {}).get("story_links", [])):
            raise RuntimeError("Shortcut 422: Cannot have an inverse duplicated story link.")
        self.links = getattr(self, "links", 0) + 1
        links.append({"id": self.links, "subject_id": subject_id, "object_id": object_id,
                      "verb": verb})
        self.raw.setdefault(object_id, {}).setdefault("story_links", []).append(links[-1])

    def unrelate(self, link_id):
        for raw in self.raw.values():
            raw["story_links"] = [x for x in raw.get("story_links", []) if x["id"] != link_id]

    def comment(self, story_id, text, parent_id=None):
        self.comments.append((story_id, text))
        made = {"id": len(self.comments), "parent_id": parent_id, "text": text,
                "created_at": f"2026-10-18T10:{len(self.comments):02d}:00Z"}
        self.raw[story_id]["comments"].append(made)
        return made

    def complete_task(self, story_id, task_id, complete=True):
        for task in self.raw[story_id].get("tasks", []):
            if task["id"] == int(task_id):
                task["complete"] = complete

    def upload(self, story_id, paths):
        self.uploads.append((story_id, list(paths)))


def slim(raw):
    return {"id": raw["id"], "name": raw["name"], "url": "", "epic": None,
            "epic_id": raw.get("epic_id"),
            "state": STATES[str(raw["workflow_state_id"])], "moved_at": raw["moved_at"],
            "labels": sorted(label["name"] for label in raw["labels"]),
            "owners": raw.get("owner_ids") or [],
            "comments": [{"id": c["id"], "parent": c["parent_id"], "at": c["created_at"],
                          "author": c.get("author_id"), "text": c["text"]}
                         for c in raw["comments"]],
            "description": raw["description"],
            "tasks": [{"id": t["id"], "text": t["description"], "done": t["complete"]}
                      for t in raw.get("tasks", [])],
            "links": [{"verb": x["verb"], "subject": x["subject_id"], "object": x["object_id"]}
                      for x in raw.get("story_links", [])],
            "done": STATES[str(raw["workflow_state_id"])] == "Done" or bool(raw.get("archived")),
            "archived": bool(raw.get("archived")),
            "position": 1, "updated_at": raw["moved_at"], "type": "feature"}


class FakeContext(actions.Context):
    def __init__(self, db, role, fake):
        super().__init__(db, role, None)
        self._shortcut = fake

    def story(self, ref, fresh=True):
        story = slim(self._shortcut.story(actions.story_number(ref)))
        store.put_story(self.db, story)
        return story

    def refresh(self, story_id):
        return self.story(story_id)

    def repository(self):
        return ["owner", "repo"]

    def pr(self, number):
        return store.pr(self.db, number)

    def state_id(self, name):
        for state_id, state in STATES.items():
            if state.lower() == name.lower():
                return int(state_id), state
        raise actions.Refused(name)


def args(**kw):
    return argparse.Namespace(**kw)


class Base(unittest.TestCase):
    def setUp(self):
        self.db = store.connect(":memory:")
        self.fake = FakeShortcut()
        # No test reads a pull request's files from GitHub; one that needs them patches this.
        files = mock.patch("soirely_queue.github.files", return_value=[])
        files.start()
        self.addCleanup(files.stop)
        # Nor does any reach a tester's Docker stack; one that needs it down patches this.
        stack = mock.patch("soirely_queue.local.stack_problem", return_value=None)
        stack.start()
        self.addCleanup(stack.stop)

    def as_(self, role):
        return FakeContext(self.db, role, self.fake)

    def state(self, story_id):
        return STATES[str(self.fake.raw[story_id]["workflow_state_id"])]

    def labels(self, story_id):
        return {label["name"] for label in self.fake.raw[story_id]["labels"]}

    def queue_wakes(self, role):
        cli.refresh_work(self.db, 10_000_000)
        return [w["reason"] for w in store.waiting(self.db, role) if w["kind"] == "story"]


class Writes(Base):
    def test_a_developer_claim_adds_its_label_and_starts_the_story(self):
        self.fake.add(1, "Ready For Dev", ["backend"])
        actions.claim(self.as_("dev2"), args(story="sc-1"))
        self.assertEqual(self.labels(1), {"backend", "dev2"})
        self.assertEqual(self.state(1), "In Progress")

    def test_a_story_in_an_epic_awaiting_the_owner_is_refused(self):
        self.fake.add(1, "Ready For Dev")
        self.fake.raw[1]["epic_id"] = 2
        store.set_meta(self.db, "epics", {"2": {"name": "Events", "state": "to do",
                                                "state_name": "Waiting for Owner Approval"}})
        with self.assertRaisesRegex(actions.Refused, "Events, which is Waiting for Owner"):
            actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_the_second_developer_to_claim_is_refused(self):
        self.fake.add(1, "Ready For Dev")
        story = slim(self.fake.raw[1])
        store.take_story(self.db, story, "dev")
        with self.assertRaisesRegex(actions.Refused, "dev claimed sc-1 first"):
            actions.claim(self.as_("dev2"), args(story="sc-1"))
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_a_developer_never_claims_a_story_still_in_to_do(self):
        self.fake.add(1, "To Do")
        with self.assertRaisesRegex(actions.Refused, "not in your queue"):
            actions.claim(self.as_("dev"), args(story="sc-1"))

    def test_a_tester_claim_moves_it_to_in_qa_and_says_who(self):
        self.fake.add(1, "Ready For QA")
        actions.claim(self.as_("qa2"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In QA")
        self.assertEqual(self.fake.comments, [(1, "QA claim: qa2")])
        self.assertIn("qa2", self.labels(1))

    @mock.patch.object(actions.R, "MANUAL_TESTING", True)
    def test_a_tester_never_claims_a_story_a_person_owns(self):
        self.fake.add(1, "Ready For QA")
        self.fake.raw[1]["owner_ids"] = ["member-1"]
        with mock.patch.object(actions.machine, "manual_testers", return_value=PEOPLE), \
                self.assertRaisesRegex(actions.Refused, "kept for a person who tests"):
            actions.claim(self.as_("qa2"), args(story="sc-1"))
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertEqual(self.fake.comments, [])

    @mock.patch.object(actions.R, "MANUAL_TESTING", False)
    def test_a_tester_claims_a_manual_qa_story_while_manual_testing_is_off(self):
        self.fake.add(1, "Ready For QA", ["manual qa"])
        self.fake.raw[1]["owner_ids"] = ["member-1"]
        with mock.patch.object(actions.machine, "manual_testers", return_value=PEOPLE):
            actions.claim(self.as_("qa2"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In QA")

    @mock.patch.object(actions.R, "MANUAL_TESTING", False)
    def test_no_role_adds_manual_qa_while_manual_testing_is_off(self):
        self.fake.add(1, "In QA")
        for role in ("qa2", "pm"):
            with self.assertRaisesRegex(actions.Refused, "no manual tester"):
                actions.label(self.as_(role), args(story="sc-1", add=["manual qa"], remove=None))
        self.assertNotIn("manual qa", self.labels(1))

    def test_a_tester_adds_device_owed(self):
        self.fake.add(1, "In QA")
        actions.label(self.as_("qa2"), args(story="sc-1", add=["device owed"], remove=None))
        self.assertIn("device owed", self.labels(1))

    def test_a_tester_without_xcode_never_claims_a_story_that_needs_ios(self):
        self.fake.add(1, "Ready For QA", ["needs ios"])
        with mock.patch("soirely_queue.machine.has_xcode", return_value=False), \
                self.assertRaisesRegex(actions.Refused, "needs iOS"):
            actions.claim(self.as_("qa2"), args(story="sc-1"))
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertEqual(self.fake.comments, [])
        with mock.patch("soirely_queue.machine.has_xcode", return_value=True):
            actions.claim(self.as_("qa"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In QA")

    def test_a_developer_without_xcode_never_claims_a_story_that_needs_xcode(self):
        self.fake.add(1, "Ready For Dev", ["needs xcode"])
        with mock.patch("soirely_queue.machine.has_xcode", return_value=False), \
                self.assertRaisesRegex(actions.Refused, "needs xcode"):
            actions.claim(self.as_("dev2"), args(story="sc-1"))
        self.assertEqual(self.state(1), "Ready For Dev")
        self.assertEqual(self.fake.comments, [])

    def test_the_developer_on_the_mac_claims_a_story_without_the_xcode_label(self):
        self.fake.add(1, "Ready For Dev", [])
        with mock.patch("soirely_queue.machine.has_xcode", return_value=True):
            actions.claim(self.as_("dev5"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_tester_without_xcode_never_takes_over_a_stale_claim_that_needs_ios(self):
        self.fake.add(1, "In QA", ["needs ios"])
        self.fake.comment(1, "QA claim: qa")
        before = list(self.fake.comments)
        with mock.patch("soirely_queue.machine.has_xcode", return_value=False), \
                self.assertRaisesRegex(actions.Refused, "needs iOS"):
            actions.claim(self.as_("qa2"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In QA")
        self.assertEqual(self.fake.comments, before)
        with mock.patch("soirely_queue.machine.has_xcode", return_value=True):
            actions.claim(self.as_("qa3"), args(story="sc-1"))
        self.assertEqual(self.fake.comments[-1][1][:31], "QA claim: qa3, taking over from")

    def test_a_failed_story_back_for_qa_is_its_first_tester_s_to_retest(self):
        import datetime
        self.fake.add(1, "Ready For QA", ["qa failed"])
        self.fake.raw[1]["moved_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        self.fake.comment(1, "QA claim: qa2")
        with self.assertRaisesRegex(actions.Refused, "qa2's to retest"):
            actions.claim(self.as_("qa"), args(story="sc-1"))
        actions.claim(self.as_("qa2"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In QA")

    def test_a_tester_whose_stack_is_down_claims_nothing(self):
        self.fake.add(1, "Ready For QA")
        with mock.patch("soirely_queue.local.stack_problem",
                        return_value="Docker did not answer within 30 seconds"), \
                self.assertRaisesRegex(actions.Refused, "Docker did not answer"):
            actions.claim(self.as_("qa2"), args(story="sc-1"))
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertEqual(self.fake.comments, [])

    def test_a_tester_gives_back_a_story_it_cannot_test_to_any_tester(self):
        self.fake.add(1, "Ready For QA", ["qa failed"])
        actions.claim(self.as_("qa2"), args(story="sc-1"))
        actions.unclaim(self.as_("qa2"), args(story="sc-1", text="Docker is down"))
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertNotIn("qa2", self.labels(1))
        self.assertEqual(self.fake.comments[-1], (1, "QA claim released: qa2, Docker is down"))
        self.fake.raw[1]["moved_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        actions.claim(self.as_("qa3"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In QA")

    def test_a_developer_gives_back_a_story_it_cannot_build_without_its_label(self):
        self.fake.add(1, "In Progress", ["dev3", "needs ios", "qa failed"])
        said = actions.unclaim(self.as_("dev3"), args(story="sc-1", text="no simulator here",
                                                      mac=True))
        self.assertEqual(self.state(1), "Ready For Dev")
        self.assertEqual(self.labels(1), {"needs ios", "qa failed", "needs xcode"})
        self.assertEqual(self.fake.comments[-1], (1, "Given back unbuilt by dev3: no simulator here"))
        self.assertIn("for a developer on the Mac", said)

    def test_developer_1_gives_back_an_unlabelled_story_it_was_woken_for(self):
        self.fake.add(1, "In Progress", ["needs ios"])
        actions.unclaim(self.as_("dev"), args(story="sc-1", text="no simulator", mac=True))
        self.assertEqual(self.state(1), "Ready For Dev")
        self.assertEqual(self.labels(1), {"needs ios", "needs xcode"})

    def test_developer_1_cannot_give_back_an_ops_story(self):
        self.fake.add(1, "In Progress", ["ops"])
        with self.assertRaisesRegex(actions.Refused, "not under your claim"):
            actions.unclaim(self.as_("dev"), args(story="sc-1", text="why", mac=False))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_give_back_whose_move_fails_keeps_the_developer_s_label(self):
        self.fake.add(1, "In Progress", ["dev3"])
        with mock.patch.object(actions, "set_state", side_effect=actions.Refused("Shortcut")), \
                self.assertRaises(actions.Refused):
            actions.unclaim(self.as_("dev3"), args(story="sc-1", text="why", mac=False))
        self.assertEqual(self.labels(1), {"dev3"})

    def test_a_developer_gives_back_only_a_story_it_holds_with_no_open_pull_request(self):
        self.fake.add(1, "In Progress", ["dev2"])
        with self.assertRaisesRegex(actions.Refused, "not under your claim"):
            actions.unclaim(self.as_("dev3"), args(story="sc-1", text="why", mac=False))
        store.put_pr(self.db, {"number": 40, "story_id": 1, "state": "open", "head_sha": "a",
                               "branch": "feature/sc-1/x"})
        with self.assertRaisesRegex(actions.Refused, "open pull requests \\(#40\\)"):
            actions.unclaim(self.as_("dev2"), args(story="sc-1", text="why", mac=False))
        self.assertEqual(self.state(1), "In Progress")

    def held_story(self, state="Ready For QA", labels=(), owners=("member-1",)):
        self.fake.add(1, state, labels)
        self.fake.raw[1]["owner_ids"] = list(owners)

    def unhold(self, role="pm", text="no person tests it"):
        with mock.patch.object(actions.machine, "manual_testers", return_value=PEOPLE):
            return actions.unhold(self.as_(role), args(story="sc-1", text=text))

    def test_unhold_hands_a_person_s_story_to_the_agent_testers(self):
        self.held_story("In QA", ["manual qa"], owners=("member-1", "other"))
        self.fake.comment(1, "QA claim: @tester-one")
        said = self.unhold()
        self.assertEqual(said, "sc-1 is back in Ready For QA for the agent testers")
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertEqual(self.fake.raw[1]["owner_ids"], ["other"])
        self.assertNotIn("manual qa", self.labels(1))
        self.assertEqual(self.fake.comments[-1],
                         (1, "QA claim released: pm, no person tests it\n@tester-one"))
        with mock.patch.object(actions.machine, "manual_testers", return_value=PEOPLE):
            actions.claim(self.as_("qa2"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In QA")

    def test_unhold_leaves_no_plan_for_any_tester(self):
        self.held_story(labels=["manual qa"])
        self.unhold()
        released = store.story(self.db, 1)
        self.assertEqual(work.plan_items([released], PEOPLE, "stack-mac"), [])

    def test_unhold_on_a_label_alone_posts_the_first_line_only(self):
        self.held_story(labels=["manual qa"], owners=())
        self.unhold()
        self.assertEqual(self.fake.comments[-1], (1, "QA claim released: pm, no person tests it"))

    def test_unhold_refuses_other_states_unkept_stories_and_no_reason_in_that_order(self):
        self.held_story("In Progress")
        with self.assertRaisesRegex(actions.Refused, "sc-1 is In Progress: unhold takes a story "
                                    "in Ready For QA or In QA"):
            self.unhold(text="")
        self.held_story(owners=())
        with self.assertRaisesRegex(actions.Refused, "sc-1 is not kept for a person: nothing "
                                    "changed"):
            self.unhold(text="  ")
        self.held_story()
        with self.assertRaisesRegex(actions.Refused, "say why, with --text"):
            self.unhold(text="  ")
        self.assertEqual(self.fake.raw[1]["owner_ids"], ["member-1"])
        self.assertEqual(self.fake.comments, [])

    def test_unhold_a_second_time_is_refused(self):
        self.held_story()
        self.unhold()
        with self.assertRaisesRegex(actions.Refused, "not kept for a person"):
            self.unhold()

    def test_only_pm_unholds(self):
        self.held_story()
        for role in ("qa", "dev", "lead"):
            with self.assertRaisesRegex(actions.Refused,
                                        f"{role} may not unhold: see `sq {role} help`"):
                self.unhold(role)
        self.assertEqual(self.fake.raw[1]["owner_ids"], ["member-1"])

    def test_only_the_claiming_tester_gives_a_story_back(self):
        self.fake.add(1, "Ready For QA")
        actions.claim(self.as_("qa3"), args(story="sc-1"))
        with self.assertRaisesRegex(actions.Refused, "not under your QA claim"):
            actions.unclaim(self.as_("qa2"), args(story="sc-1", text="no stack"))
        self.assertEqual(self.state(1), "In QA")

    def test_a_story_already_reported_is_not_given_back(self):
        self.fake.add(1, "Ready For QA")
        actions.claim(self.as_("qa2"), args(story="sc-1"))
        actions.report(self.as_("qa2"), args(story="sc-1", result="failed", files=None,
                                             text="Tested on main\nBroken."))
        with self.assertRaisesRegex(actions.Refused, "not under your QA claim"):
            actions.unclaim(self.as_("qa2"), args(story="sc-1", text="no stack"))
        self.assertEqual(self.state(1), "Failed QA")

    def test_the_reason_for_giving_back_can_be_piped_in(self):
        self.fake.add(1, "Ready For QA")
        actions.claim(self.as_("qa2"), args(story="sc-1"))
        session = mock.Mock(db=self.db, role="qa2")
        with mock.patch("soirely_queue.actions.Context",
                        lambda db, role, cache: self.as_(role)), \
                mock.patch("sys.stdin", io.StringIO("Docker is down\n")), \
                redirect_stdout(io.StringIO()):
            cli.write(actions.unclaim)(session, args(story="sc-1", text=None))
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertEqual(self.fake.comments[-1], (1, "QA claim released: qa2, Docker is down"))

    def test_a_tester_whose_stack_is_down_is_told_to_give_back_its_held_story(self):
        self.fake.add(1, "Ready For QA")
        actions.claim(self.as_("qa2"), args(story="sc-1"))
        with mock.patch("soirely_queue.local.stack_problem", return_value="no api"), \
                self.assertRaisesRegex(actions.Refused, "qa2 unclaim sc-1"):
            actions.claim(self.as_("qa2"), args(story="sc-1"))

    def test_a_tester_takes_up_its_own_held_story_again(self):
        self.fake.add(1, "Ready For QA")
        actions.claim(self.as_("qa2"), args(story="sc-1"))
        actions.claim(self.as_("qa2"), args(story="sc-1"))
        self.assertEqual(self.fake.comments, [(1, "QA claim: qa2")])
        self.assertEqual(self.state(1), "In QA")

    def test_the_lead_never_hands_a_story_to_qa(self):
        self.fake.add(1, "Ready For QA")
        with self.assertRaisesRegex(actions.Refused, "never moves a story to Ready For QA"):
            actions.move(self.as_("lead"), args(story="sc-1", state="Ready For QA"))

    def test_a_role_without_the_command_is_refused(self):
        self.fake.add(1, "To Do")
        with self.assertRaisesRegex(actions.Refused, "bm may not move"):
            actions.move(self.as_("bm"), args(story="sc-1", state="In Progress"))

    def test_the_designer_hands_on_only_a_story_the_design_lead_passed(self):
        self.fake.add(1, "Design Passed")
        actions.move(self.as_("ux"), args(story="sc-1", state="Ready For Dev"))
        self.assertEqual(self.state(1), "Ready For Dev")
        for n, state in enumerate(("Needs Design", "In Design", "Design Review", "In Demo",
                                   "Demo Review", "Demo Failed"), 2):
            self.fake.add(n, state)
            with self.assertRaisesRegex(actions.Refused, "only from Design Passed or Demo Passed"):
                actions.move(self.as_("ux"), args(story=f"sc-{n}", state="Ready For Dev"))

    def test_a_label_change_keeps_the_other_labels(self):
        self.fake.add(1, "To Do", ["dev2", "backend"])
        actions.label(self.as_("pm"), args(story="sc-1", add=["idea"], remove=["backend"]))
        self.assertEqual(self.labels(1), {"dev2", "idea"})

    def test_a_role_touches_only_its_own_labels(self):
        self.fake.add(1, "To Do", ["dev2"])
        with self.assertRaisesRegex(actions.Refused, "only touch"):
            actions.label(self.as_("dev"), args(story="sc-1", add=None, remove=["dev2"]))

    def test_a_passed_report_moves_and_relabels(self):
        self.fake.add(1, "In QA", ["needs qa", "qa failed", "dev1"])
        actions.report(self.as_("qa"), args(story="sc-1", result="passed", files=None,
                                            text="Tested on main\nAll good."))
        self.assertEqual(self.state(1), "Passsed QA")
        self.assertEqual(self.labels(1), {"qa passed", "dev1"})

    def test_a_role_s_own_move_wakes_only_the_others(self):
        self.fake.add(1, "To Do")
        actions.move(self.as_("pm"), args(story="sc-1", state="Needs Design"))
        self.assertEqual(self.queue_wakes("pm"), [])
        self.assertEqual(self.queue_wakes("ux"), ["sc-1 moved to Needs Design"])

    def test_the_same_move_wakes_the_role_when_another_makes_it(self):
        self.fake.add(1, "In Review", ["dev2"])
        actions.move(self.as_("dev2"), args(story="sc-1", state="In Progress"))
        self.assertEqual(self.queue_wakes("dev2"), [])

        self.fake.add(2, "In Review", ["dev2"])
        actions.move(self.as_("lead"), args(story="sc-2", state="Failed Code Review"))
        self.assertEqual(self.queue_wakes("dev2"), ["sc-2 moved to Failed Code Review"])

    def test_a_developer_s_claim_does_not_wake_it_again(self):
        self.fake.add(1, "Ready For Dev")
        actions.claim(self.as_("dev2"), args(story="sc-1"))
        self.assertEqual(self.queue_wakes("dev2"), [])

    def test_the_designer_writes_only_the_design_section(self):
        with self.assertRaisesRegex(actions.Refused, "only the Design"):
            actions.edit(self.as_("ux"), args(targets=["sc-1"], section="AC", dated=None,
                                              replace=None, with_=None, dry=False, text="x"))
        with self.assertRaisesRegex(actions.Refused, "only the Design"):
            actions.edit(self.as_("ux"), line_edit(["sc-1"], "a", "b"))


class LanguageTags(Base):
    def test_a_language_tag_heads_the_comment_and_reaches_the_linguist(self):
        self.fake.add(1, "To Do", ["translation"])
        actions.comment(self.as_("pm"), args(story="sc-1", to="en", reply_to=None,
                                             untagged=False, files=None, text="Word this, please."))
        posted = self.fake.raw[1]["comments"][-1]
        self.assertTrue(posted["text"].startswith("[en] (from pm)\n"))
        cli.refresh_work(self.db, 10_000_000)
        self.assertEqual([w["reason"] for w in store.waiting(self.db, "l10n")
                          if w["kind"] == "inbox"], [f"comments for you on sc-1: #{posted['id']}"])

    def test_an_unknown_tag_is_still_refused(self):
        self.fake.add(1, "To Do")
        with self.assertRaisesRegex(actions.Refused, "no role de"):
            actions.comment(self.as_("pm"), args(story="sc-1", to="de", reply_to=None,
                                                 untagged=False, files=None, text="x"))


class DemoFirst(Base):
    DRAWN = "# AC\n- shows it\n\n# Design\n**Artboard:** `It.dc.html`\n\n"

    def drawn(self, demo_line):
        self.fake.add(1, "Ready For Dev")
        self.fake.raw[1]["description"] = self.DRAWN + demo_line

    def refused(self, pattern, live=None):
        live = live or mock.patch("soirely_queue.github.live", side_effect=AssertionError)
        with live, self.assertRaisesRegex(actions.Refused, pattern):
            actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertEqual(self.state(1), "Ready For Dev")
        self.assertEqual(self.labels(1), set())

    def refused_with_the_way_back(self, pattern, live=None):
        self.refused(rf"(?s){pattern}.*Nothing claimed\. Send it back for one:.*"
                     r"move sc-1 \"Needs Design\".*comment sc-1 --to ux", live)

    def test_a_drawn_story_with_no_demo_line_is_refused_with_the_way_back(self):
        self.drawn("**Status:** drawn, not by the designer.")
        self.refused(r"(?s)no Demo: line\. Nothing claimed.*move sc-1 \"Needs Design\".*"
                     r"comment sc-1 --to ux")

    def test_a_demo_still_being_built_is_refused(self):
        self.drawn("**Demo:** being built.")
        self.refused_with_the_way_back("says the demo is not built")

    def test_a_demo_whose_pull_request_is_open_is_refused(self):
        self.drawn("**Demo:** `It` in the app's demo (`/demo/it`) · PR #1386")
        self.refused("#1386 is not merged yet",
                     mock.patch("soirely_queue.github.live", return_value={"state": "OPEN"}))

    def test_an_open_demo_is_waited_for_not_sent_back(self):
        self.drawn("**Demo:** `It` in the app's demo · PR #1386")
        with mock.patch("soirely_queue.github.live", return_value={"state": "OPEN"}), \
                self.assertRaises(actions.Refused) as refused:
            actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertIn("wait for the merge", str(refused.exception))
        self.assertNotIn("move sc-1", str(refused.exception))
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_a_demo_github_cannot_read_is_waited_for_not_sent_back(self):
        self.drawn("**Demo:** `It` in the app's demo · PR #1386")
        with mock.patch("soirely_queue.github.live",
                        side_effect=github.GitHubError("gh api: 502")), \
                self.assertRaises(actions.Refused) as refused:
            actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertIn("GitHub did not answer for #1386", str(refused.exception))
        self.assertNotIn("move sc-1", str(refused.exception))
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_a_comment_cited_on_the_demo_line_is_skipped(self):
        self.drawn("**Demo:** `It` in the app's demo · PR #1386 (pm, #55333)")

        def live(number):
            if number == 55333:
                raise github.GitHubError("gh api repos/o/r/pulls/55333: Not Found (HTTP 404)")
            return {"state": "MERGED"}
        with mock.patch("soirely_queue.github.live", side_effect=live):
            actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_demo_line_citing_only_comments_names_no_pull_request(self):
        self.drawn("**Demo:** `It` in the app's demo (pm, #55333)")
        self.refused_with_the_way_back(
            "names no pull request",
            mock.patch("soirely_queue.github.live",
                       side_effect=github.GitHubError("gh api: Not Found (HTTP 404)")))

    def test_a_merged_demo_is_claimed(self):
        self.drawn("**Demo:** `It` in the app's demo · PR #1386, superseding #1300")
        states = {1386: {"state": "MERGED"}, 1300: {"state": "CLOSED"}}
        with mock.patch("soirely_queue.github.live", side_effect=states.get):
            actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_demo_half_merged_across_the_clients_is_refused(self):
        self.drawn("**Demo:** the app's `It` · PR #1387. The web's `It` · PR #1385")
        states = {1387: {"state": "MERGED"}, 1385: {"state": "OPEN"}}
        self.refused(r"its demo #1385 is not merged yet",
                     mock.patch("soirely_queue.github.live", side_effect=states.get))

    def test_a_demo_merged_across_both_clients_is_claimed(self):
        self.drawn("**Demo:** the app's `It` · PR #1387. The web's `It` · PR #1385")
        states = {1387: {"state": "MERGED"}, 1385: {"state": "MERGED"}}
        with mock.patch("soirely_queue.github.live", side_effect=states.get):
            actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_demo_only_ever_closed_is_refused(self):
        self.drawn("**Demo:** `It` in the app's demo · PR #1386")
        self.refused_with_the_way_back(
            "#1386 was closed without merging",
            mock.patch("soirely_queue.github.live", return_value={"state": "CLOSED"}))

    def test_a_demo_closed_without_merging_beside_a_comment_is_sent_back(self):
        self.drawn("**Demo:** `It` in the app's demo · PR #1386 (pm, #55333)")

        def live(number):
            if number == 55333:
                raise github.GitHubError("gh api repos/o/r/pulls/55333: Not Found (HTTP 404)")
            return {"state": "CLOSED"}
        self.refused_with_the_way_back("#1386 was closed without merging",
                                       mock.patch("soirely_queue.github.live", side_effect=live))

    def test_a_story_with_no_design_section_is_claimed_without_asking_github(self):
        self.fake.add(1, "Ready For Dev")
        with mock.patch("soirely_queue.github.live", side_effect=AssertionError):
            actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_story_whose_demo_line_reads_none_is_claimed_without_asking_github(self):
        self.drawn("**Demo:** none: nothing a person sees.")
        with mock.patch("soirely_queue.github.live", side_effect=AssertionError):
            actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_demo_line_reading_a_bare_none_is_claimed(self):
        self.drawn("**Demo:** none.")
        with mock.patch("soirely_queue.github.live", side_effect=AssertionError):
            actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_demo_line_reading_none_that_cites_numbers_is_claimed_without_asking_github(self):
        self.drawn("**Demo:** none: nothing new to draw (ux's comments #37514 and #37515 on sc-29071).")
        with mock.patch("soirely_queue.github.live", side_effect=AssertionError):
            actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_demo_line_reading_none_yet_with_no_pull_request_is_refused(self):
        self.drawn("**Demo:** none yet, being drawn")
        self.refused("names no pull request")

    def test_a_demo_line_that_reads_none_yet_names_a_pull_request_is_read_for_it(self):
        self.drawn("**Demo:** none merged yet · PR #1386")
        self.refused("#1386 is not merged yet",
                     mock.patch("soirely_queue.github.live", return_value={"state": "OPEN"}))

    def test_the_designer_moves_no_story_on_while_its_demo_is_half_merged(self):
        self.drawn("**Demo:** the app's `It` · PR #1387. The web's `It` · PR #1385")
        self.fake.update(1, workflow_state_id=IDS["Demo Passed"])
        states = {1387: {"state": "MERGED"}, 1385: {"state": "OPEN"}}
        with mock.patch("soirely_queue.github.live", side_effect=states.get), \
                self.assertRaisesRegex(actions.Refused, "its demo #1385 is not merged yet"):
            actions.move(self.as_("ux"), args(story="sc-1", state="Ready For Dev"))
        self.assertEqual(self.state(1), "Demo Passed")

    def test_the_designer_moves_a_story_on_once_its_demo_has_merged(self):
        self.drawn("**Demo:** the app's `It` · PR #1387. The web's `It` · PR #1385")
        self.fake.update(1, workflow_state_id=IDS["Demo Passed"])
        states = {1387: {"state": "MERGED"}, 1385: {"state": "MERGED"}}
        with mock.patch("soirely_queue.github.live", side_effect=states.get):
            actions.move(self.as_("ux"), args(story="sc-1", state="Ready For Dev"))
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_the_designer_hears_the_from_state_before_the_demo(self):
        self.drawn("**Demo:** being built.")
        self.fake.update(1, workflow_state_id=IDS["Backlog"])
        with mock.patch("soirely_queue.github.live", side_effect=AssertionError), \
                self.assertRaisesRegex(actions.Refused, "only from Design Passed or Demo Passed"):
            actions.move(self.as_("ux"), args(story="sc-1", state="Ready For Dev"))
        self.assertEqual(self.state(1), "Backlog")

    def test_the_designer_leaves_a_story_already_ready_without_asking_github(self):
        self.drawn("**Demo:** the app's `It` · PR #1387")
        self.fake.update(1, workflow_state_id=IDS["Ready For Dev"])
        with mock.patch("soirely_queue.github.live", side_effect=AssertionError):
            actions.move(self.as_("ux"), args(story="sc-1", state="Ready For Dev"))
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_the_product_manager_still_moves_a_story_on_without_its_demo(self):
        self.drawn("**Demo:** being built.")
        self.fake.update(1, workflow_state_id=IDS["Needs Design"])
        with mock.patch("soirely_queue.github.live", side_effect=AssertionError):
            actions.move(self.as_("pm"), args(story="sc-1", state="Ready For Dev"))
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_rework_is_claimed_whatever_its_demo_line_says(self):
        self.drawn("**Demo:** being built.")
        self.fake.update(1, workflow_state_id=IDS["Failed QA"], labels=[{"name": "dev"}])
        actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_developer_sends_a_story_back_to_needs_design(self):
        self.fake.add(1, "Ready For Dev")
        self.fake.add(2, "In Progress", ["dev2"])
        actions.move(self.as_("dev"), args(story="sc-1", state="Needs Design"))
        actions.move(self.as_("dev2"), args(story="sc-2", state="Needs Design"))
        self.assertEqual((self.state(1), self.state(2)), ("Needs Design", "Needs Design"))


class HeldByBlockers(Base):
    def setUp(self):
        super().setUp()
        self.fake.add(1, "Ready For Dev", ["backend"])
        self.fake.add(7, "Ready For Dev")
        self.fake.add(8, "In Review")
        self.fake.relate(7, 1, "blocks")
        self.fake.relate(8, 1, "blocks")

    def test_a_developer_s_claim_names_each_blocker_and_its_state(self):
        with self.assertRaisesRegex(actions.Refused,
                                    r"held by sc-7 \(Ready For Dev\), sc-8 \(In Review\)"):
            actions.claim(self.as_("dev3"), args(story="sc-1"))
        self.assertEqual(self.state(1), "Ready For Dev")
        self.assertEqual(self.labels(1), {"backend"})
        self.assertEqual(self.fake.comments, [])

    def test_the_claim_goes_through_once_every_blocker_has_merged(self):
        self.fake.update(7, workflow_state_id=IDS["Done"])
        self.fake.update(8, workflow_state_id=IDS["Failed QA"])
        actions.claim(self.as_("dev"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_rework_claim_fetches_no_blocker(self):
        self.fake.update(1, workflow_state_id=IDS["Failed QA"],
                         labels=[{"name": "backend"}, {"name": "dev2"}])
        del self.fake.raw[7]
        actions.claim(self.as_("dev2"), args(story="sc-1"))
        self.assertEqual(self.state(1), "In Progress")

    def test_the_product_manager_s_move_still_moves_and_says_what_holds_it(self):
        self.fake.update(1, workflow_state_id=IDS["To Do"])
        said = actions.move(self.as_("pm"), args(story="sc-1", state="Ready For Dev"))
        self.assertEqual(self.state(1), "Ready For Dev")
        self.assertIn("held by sc-7 (Ready For Dev), sc-8 (In Review)", said)

    def wakes_for_1(self):
        return [w for w in self.queue_wakes("dev") if w.startswith("sc-1 ")]

    def test_a_held_story_wakes_no_developer_until_its_last_blocker_merges(self):
        for story_id in (1, 7, 8):
            self.as_("pm").story(story_id)
        self.assertEqual(self.wakes_for_1(), [])
        self.fake.update(7, workflow_state_id=IDS["Ready For QA"])
        self.as_("pm").story(7)
        self.assertEqual(self.wakes_for_1(), [])
        self.fake.update(8, workflow_state_id=IDS["Ready For QA"])
        self.as_("pm").story(8)
        self.assertEqual(self.wakes_for_1(), ["sc-1 moved to Ready For Dev"])


class PmMoves(Base):
    def test_pm_moves_any_story_from_any_state_to_any_other(self):
        self.fake.add(1, "In Progress", ["dev2"])
        actions.move(self.as_("pm"), args(story="sc-1", state="Ready For QA"))
        self.assertEqual(self.state(1), "Ready For QA")
        actions.move(self.as_("pm"), args(story="sc-1", state="Backlog"))
        self.assertEqual(self.state(1), "Backlog")

    def test_other_roles_are_still_held_to_their_moves(self):
        self.fake.add(1, "In Progress")
        with self.assertRaisesRegex(actions.Refused, "dev never moves a story to Backlog"):
            actions.move(self.as_("dev"), args(story="sc-1", state="Backlog"))


class LinguistMoves(Base):
    def test_the_linguist_starts_a_ticket_from_ready_for_dev(self):
        self.fake.add(1, "Ready For Dev", ["translation"])
        actions.move(self.as_("l10n"), args(story="sc-1", state="In Progress"))
        self.assertEqual(self.state(1), "In Progress")

    def test_the_linguist_moves_its_ticket_on_out_of_review(self):
        for number, state in enumerate(("In Review", "Passed Code Review"), start=1):
            self.fake.add(number, state, ["translation"])
            actions.move(self.as_("l10n"), args(story=f"sc-{number}", state="Ready For QA"))
            self.assertEqual(self.state(number), "Ready For QA")
            self.fake.add(number + 2, state, ["translation"])
            actions.move(self.as_("l10n"), args(story=f"sc-{number + 2}", state="In Progress"))
            self.assertEqual(self.state(number + 2), "In Progress")

    def test_no_developer_moves_a_translation_ticket_into_review_or_on_to_qa(self):
        states = ("In Progress", "Failed Code Review", "In Review", "Passed Code Review")
        for developer in roles.DEVS:
            for number, state in enumerate(states, start=1):
                self.fake.add(number, state, ["translation", "frontend"])
                for target in ("In Review", "Ready For QA"):
                    with self.assertRaisesRegex(actions.Refused, "the linguist's to move.*"
                                                "merged with the ticket left where it stands"):
                        actions.move(self.as_(developer), args(story=f"sc-{number}",
                                                               state=target))
                    self.assertEqual(self.state(number), state)
                store.put_pr(self.db, {**pr("pass"), "story_id": number, "state": "merged",
                                       "merge_sha": "m" * 40,
                                       "branch": f"fix/sc-{number}/test-wording"})
                with self.assertRaisesRegex(actions.Refused, "the linguist's to move"):
                    actions.to_qa(self.as_(developer), args(story=f"sc-{number}", text=None))
                self.assertEqual(self.state(number), state)
                self.assertEqual(self.fake.raw[number]["labels"],
                                 [{"name": "translation"}, {"name": "frontend"}])

    def test_a_developer_still_moves_any_story_that_is_not_the_linguist_s(self):
        self.fake.add(1, "In Progress", ["dev2"])
        actions.move(self.as_("dev2"), args(story="sc-1", state="In Review"))
        self.assertEqual(self.state(1), "In Review")
        self.fake.add(2, "In Progress", ["translation", "ops", "dev3"])
        actions.move(self.as_("dev3"), args(story="sc-2", state="In Review"))
        self.assertEqual(self.state(2), "In Review")
        actions.move(self.as_("dev3"), args(story="sc-2", state="Ready For QA"))
        self.assertEqual(self.state(2), "Ready For QA")

    def test_the_linguist_may_rerun_its_checks(self):
        self.assertTrue(roles.may("l10n", "rerun"))


def line_edit(targets, old, new, dry=False):
    return args(targets=targets, replace=old, with_=new, dry=dry, section=None, dated=None,
                text=None)


class LineEdits(Base):
    def setUp(self):
        super().setUp()
        for story_id in (1, 2):
            self.fake.add(story_id, "To Do")
            self.fake.raw[story_id]["description"] = "# AC\n- works\n- shows a total"

    def body(self, story_id):
        return self.fake.raw[story_id]["description"]

    def test_one_occurrence_changes_on_every_story(self):
        said = actions.edit(self.as_("pm"), line_edit(["sc-1", "sc-2"], "- works",
                                                      "- works offline"))
        self.assertEqual(said, "changed sc-1, sc-2")
        self.assertEqual(self.body(2), "# AC\n- works offline\n- shows a total")

    def test_a_missing_or_repeated_text_changes_nothing_anywhere(self):
        self.fake.raw[2]["description"] = "- works\n- works"
        with self.assertRaisesRegex(actions.Refused, "sc-2 has it 2 times; nothing changed"):
            actions.edit(self.as_("pm"), line_edit(["sc-1", "sc-2"], "- works", "- x"))
        with self.assertRaisesRegex(actions.Refused, "sc-1 does not have it"):
            actions.edit(self.as_("pm"), line_edit(["sc-1"], "- absent", "- x"))
        self.assertEqual(self.body(1), "# AC\n- works\n- shows a total")

    def test_dry_says_what_would_change_and_changes_nothing(self):
        said = actions.edit(self.as_("pm"), line_edit(["sc-1", "sc-2"], "a total", "the sum",
                                                      dry=True))
        self.assertEqual(said, "would change sc-1, sc-2")
        self.assertEqual(self.body(1), "# AC\n- works\n- shows a total")

    def test_a_failed_save_says_what_changed_and_what_did_not(self):
        self.fake.add(3, "To Do")
        self.fake.raw[3]["description"] = "- works"
        real = self.fake.update

        def update(story_id, **fields):
            if story_id == 2:
                raise actions.ShortcutError("Shortcut 500 on PUT /api/v3/stories/2")
            return real(story_id, **fields)
        self.fake.update = update
        with self.assertRaisesRegex(actions.Refused,
                                    "changed sc-1; sc-2 failed: Shortcut 500.*not tried: sc-3"):
            actions.edit(self.as_("pm"), line_edit(["sc-1", "sc-2", "sc-3"], "- works", "- x"))
        self.assertEqual(self.body(3), "- works")

    def test_a_section_edit_still_names_one_story(self):
        with self.assertRaisesRegex(actions.Refused, "edit one story"):
            actions.edit(self.as_("pm"), args(targets=["sc-1", "sc-2"], replace=None,
                                              with_=None, dry=False, section="AC", dated=None,
                                              text="- x"))
        actions.edit(self.as_("pm"), args(targets=["sc-1"], replace=None, with_=None,
                                          dry=False, section="AC", dated=None, text="- x"))
        self.assertEqual(self.body(1), "# AC\n\n- x\n")

    def test_a_body_with_its_own_heading_is_refused_and_nothing_changes(self):
        for section, dated in (("AC", None), (None, "Notes")):
            with self.assertRaisesRegex(actions.Refused, 'heading \\(Mobile\\).*--section "Mobile"'):
                actions.edit(self.as_("pm"), args(targets=["sc-1"], replace=None, with_=None,
                                                  dry=False, section=section, dated=dated,
                                                  text="- x\n\n## Mobile\n\n- y"))
        self.assertEqual(self.body(1), "# AC\n- works\n- shows a total")
        actions.edit(self.as_("pm"), args(targets=["sc-1"], replace=None, with_=None,
                                          dry=False, section="AC", dated=None,
                                          text="- x\n```\n# not a heading\n```"))
        self.assertIn("# not a heading", self.body(1))

    def test_a_save_made_meanwhile_is_kept_and_the_edit_redone_over_it(self):
        real = self.fake.story
        reads = []

        def story(story_id):
            reads.append(story_id)
            if len(reads) == 2:
                self.fake.update(story_id, description=self.body(1) + "\n\n## Copy\n\nhi")
            return real(story_id)
        self.fake.story = story
        actions.edit(self.as_("pm"), args(targets=["sc-1"], replace=None, with_=None,
                                          dry=False, section="AC", dated=None, text="- x"))
        self.assertEqual(self.body(1), "# AC\n\n- x\n\n## Copy\n\nhi\n")

    def test_a_story_that_keeps_changing_is_left_as_it_is(self):
        real = self.fake.story

        def story(story_id):
            self.fake.update(story_id, description=self.body(1) + "!")
            return real(story_id)
        self.fake.story = story
        with self.assertRaisesRegex(actions.Refused, "kept changing.*nothing saved"):
            actions.edit(self.as_("pm"), args(targets=["sc-1"], replace=None, with_=None,
                                              dry=False, section="AC", dated=None, text="- x"))
        self.assertNotIn("- x", self.body(1))
        with self.assertRaisesRegex(actions.Refused, "changed nothing; sc-1 failed: .*kept"):
            actions.edit(self.as_("pm"), line_edit(["sc-1"], "- works", "- y"))

class NewStories(Base):
    def file(self, epic):
        return actions.new_story(self.as_("dev"), args(name="x", text="y", type=None,
                                                        state=None, label=None, epic=epic,
                                                        estimate=None))

    def test_a_story_with_no_epic_is_refused(self):
        with self.assertRaisesRegex(actions.Refused, "belongs to an epic.*new-epic"):
            self.file(None)

    def idea(self):
        self.fake.create_story = lambda **f: self.fake.raw.setdefault(
            50, {"id": 50, "name": f["name"], "workflow_state_id": f["workflow_state_id"],
                 "moved_at": "t0", "labels": f["labels"], "comments": [], "description": ""})
        store.set_meta(self.db, "epics", {"22091": {"name": "Ideas", "state": "in progress"}})
        return actions.new_story(self.as_("cd"), args(name="x", text="y", type=None,
                                                       state=None, label=None, epic=22091,
                                                       estimate=None))

    def ideas(self, *states, accepted=()):
        for number, state in enumerate(states, start=1):
            self.fake.add(number, state, ["idea", "idea accepted"] if number in accepted
                          else ["idea"])
            self.as_("cd").story(number)

    def test_three_ideas_in_backlog_refuse_a_fourth_and_are_named(self):
        self.ideas("Backlog", "Backlog", "Backlog")
        with self.assertRaisesRegex(actions.Refused, r"^3 ideas are open already "
                                                     r"\(sc-1, sc-2, sc-3\); at most 3$"):
            self.idea()
        self.assertNotIn(50, self.fake.raw)

    def test_ideas_the_product_manager_decided_leave_the_count(self):
        self.ideas("To Do", "Waiting On Owner", "Ready For Dev", "Done")
        self.assertIn("created sc-50 in Backlog", self.idea())
        self.assertEqual(self.state(50), "Backlog")
        self.assertEqual(self.labels(50), {"idea"})
        self.assertEqual(self.labels(1), {"idea"})

    def test_accepted_ideas_waiting_in_backlog_leave_the_count(self):
        self.ideas("Backlog", "Backlog", "Backlog", accepted=(1, 2))
        self.assertIn("created sc-50 in Backlog", self.idea())
        self.assertEqual(self.labels(50), {"idea"})
        self.assertEqual(self.labels(1), {"idea", "idea accepted"})

    def test_a_parked_idea_still_counts(self):
        self.ideas("Backlog", "Backlog", "Backlog", "Backlog", accepted=(4,))
        self.fake.comment(3, "[cd] (from pm) Parked: not now, when Enquiries starts.")
        self.as_("cd").story(3)
        with self.assertRaisesRegex(actions.Refused, r"^3 ideas are open already "
                                                     r"\(sc-1, sc-2, sc-3\); at most 3$"):
            self.idea()

    def test_an_accepted_idea_in_any_other_state_still_does_not_count(self):
        self.ideas("To Do", "Done", "Backlog", "Backlog", accepted=(1, 2))
        self.assertIn("created sc-50 in Backlog", self.idea())

    def test_only_the_product_manager_marks_an_idea_accepted(self):
        self.fake.add(1, "Backlog", ["idea"])
        with self.assertRaisesRegex(actions.Refused, "only touch"):
            actions.label(self.as_("cd"), args(story="sc-1", add=["idea accepted"],
                                               remove=None))
        actions.label(self.as_("pm"), args(story="sc-1", add=["idea accepted"], remove=None))
        self.assertEqual(self.labels(1), {"idea", "idea accepted"})

    def test_an_idea_still_needs_an_epic(self):
        with self.assertRaisesRegex(actions.Refused, "belongs to an epic"):
            actions.new_story(self.as_("cd"), args(name="x", text="y", type=None, state=None,
                                                    label=None, epic=None, estimate=None))

    def test_a_story_in_a_done_or_unknown_epic_is_refused(self):
        store.set_meta(self.db, "epics", {"26": {"name": "Foundation", "state": "done"}})
        with self.assertRaisesRegex(actions.Refused, "epic 26 is done"):
            self.file(26)
        with self.assertRaisesRegex(actions.Refused, "epic 99 is not an open epic"):
            self.file(99)

    def test_every_role_that_files_a_story_may_make_its_epic(self):
        for role in roles.ROLES:
            if roles.may(role, "new-story"):
                self.assertTrue(roles.may(role, "new-epic"), role)


class NewEpics(Base):
    def setUp(self):
        super().setUp()
        self.fake.epic_states = lambda: [{"id": 1, "name": "to do"},
                                         {"id": 9, "name": "Waiting for Owner Approval"}]
        self.made = []
        self.fake.create_epic = lambda **fields: self.made.append(fields) or {"id": 77}
        refresh = mock.patch("soirely_queue.sync.refresh_lookups")
        refresh.start()
        self.addCleanup(refresh.stop)

    def test_an_epic_a_role_creates_waits_for_the_owner(self):
        said = actions.new_epic(self.as_("pm"), args(name="Gifts", text="Why."))
        self.assertEqual(self.made[0]["epic_state_id"], 9)
        self.assertIn("Waiting for Owner Approval", said)

    def test_with_no_approval_state_no_epic_is_created(self):
        self.fake.epic_states = lambda: [{"id": 1, "name": "to do"}]
        with self.assertRaisesRegex(actions.Refused, "no Waiting for Owner Approval"):
            actions.new_epic(self.as_("pm"), args(name="Gifts", text="Why."))
        self.assertEqual(self.made, [])


class Relating(Base):
    def test_relating_twice_says_already_linked(self):
        self.fake.add(1, "To Do")
        self.fake.add(2, "To Do")
        a = args(story="sc-1", other="sc-2", verb="blocks", remove=False)
        self.assertEqual(actions.relate(self.as_("pm"), a), "sc-1 blocks sc-2")
        self.assertEqual(actions.relate(self.as_("pm"), a), "already linked: sc-1 blocks sc-2")

    def test_relates_to_stored_the_other_way_round_is_already_linked(self):
        self.fake.add(1, "To Do")
        self.fake.add(2, "To Do")
        self.fake.relate(2, 1, "relates to")
        a = args(story="sc-1", other="sc-2", verb="relates to", remove=False)
        self.assertEqual(actions.relate(self.as_("pm"), a),
                         "already linked: sc-1 relates to sc-2")


class Unrelating(Base):
    def setUp(self):
        super().setUp()
        self.fake.add(1, "Ready For Dev")
        self.fake.add(2, "Ready For Dev")

    def remove(self, story, other, verb="blocks", role="pm"):
        return actions.relate(self.as_(role), args(story=story, other=other, verb=verb,
                                                   remove=True))

    def links(self, story_id):
        return slim(self.fake.story(story_id))["links"]

    def test_a_link_is_removed_from_both_stories(self):
        self.fake.relate(1, 2, "blocks")
        self.assertEqual(self.remove("sc-1", "sc-2"), "removed: sc-1 blocks sc-2")
        self.assertEqual(self.links(1), [])
        self.assertEqual(self.links(2), [])

    def wakes_for_2(self):
        return [w for w in self.queue_wakes("dev") if w.startswith("sc-2 ")]

    def test_removing_the_last_blocker_offers_the_story_to_developers(self):
        self.fake.add(7, "Ready For Dev")
        self.fake.relate(1, 2, "blocks")
        self.fake.relate(7, 2, "blocks")
        self.remove("sc-1", "sc-2")
        self.assertEqual(self.wakes_for_2(), [])
        self.remove("sc-7", "sc-2")
        self.assertEqual(self.wakes_for_2(), ["sc-2 moved to Ready For Dev"])

    def test_a_story_offered_before_it_was_held_is_offered_again_once_released(self):
        self.as_("pm").story(2)
        self.assertEqual(self.wakes_for_2(), ["sc-2 moved to Ready For Dev"])
        for item in store.waiting(self.db, "dev"):
            if item["story_id"] == 2:
                store.finish(self.db, item["id"])
        self.assertEqual(self.wakes_for_2(), [])
        actions.relate(self.as_("pm"), args(story="sc-1", other="sc-2", verb="blocks",
                                            remove=False))
        self.assertEqual(self.wakes_for_2(), [])
        self.remove("sc-1", "sc-2")
        self.assertEqual(self.wakes_for_2(), ["sc-2 moved to Ready For Dev"])

    def offer_and_handle_2(self):
        for story_id in (7, 2):
            self.as_("pm").story(story_id)
        self.assertEqual(self.wakes_for_2(), ["sc-2 moved to Ready For Dev"])
        for item in store.waiting(self.db, "dev"):
            if item["story_id"] == 2:
                store.finish(self.db, item["id"])
        self.assertEqual(self.wakes_for_2(), [])

    def test_removing_a_link_to_a_merged_blocker_does_not_offer_the_story_again(self):
        self.fake.add(7, "Done")
        self.fake.relate(7, 2, "blocks")
        self.offer_and_handle_2()
        self.remove("sc-7", "sc-2")
        self.assertEqual(self.wakes_for_2(), [])

    def test_removing_the_last_holding_link_offers_the_story_though_a_merged_blocker_stays(self):
        self.fake.add(7, "Done")
        self.fake.add(9, "Ready For Dev")
        self.fake.relate(7, 2, "blocks")
        self.offer_and_handle_2()
        actions.relate(self.as_("pm"), args(story="sc-9", other="sc-2", verb="blocks",
                                            remove=False))
        self.assertEqual(self.wakes_for_2(), [])
        self.remove("sc-9", "sc-2")
        self.assertEqual(self.wakes_for_2(), ["sc-2 moved to Ready For Dev"])

    def test_no_such_link_changes_nothing(self):
        self.assertEqual(self.remove("sc-1", "sc-2"), "not linked: sc-1 blocks sc-2")

    def test_the_link_the_other_way_round_is_named_and_kept(self):
        self.fake.relate(2, 1, "blocks")
        self.assertEqual(self.remove("sc-1", "sc-2"),
                         "not linked: sc-1 blocks sc-2; sc-2 blocks sc-1 is")
        self.assertEqual(len(self.links(1)), 1)

    def test_relates_to_is_removed_from_either_end(self):
        self.fake.relate(2, 1, "relates to")
        self.assertEqual(self.remove("sc-1", "sc-2", "relates to"),
                         "removed: sc-1 relates to sc-2")
        self.assertEqual(self.links(2), [])

    def test_only_the_roles_that_relate_may_remove(self):
        self.fake.relate(1, 2, "blocks")
        for role in ("cd", "l10n"):
            self.remove("sc-1", "sc-2", role=role)
            self.fake.relate(1, 2, "blocks")
        for role in ("dev", "ops", "lead", "qa"):
            with self.assertRaises(actions.Refused):
                self.remove("sc-1", "sc-2", role=role)
        self.assertEqual(len(self.links(1)), 1)

    def test_adding_the_inverse_of_a_link_is_refused_with_the_way_out(self):
        self.fake.relate(1, 2, "blocks")
        with self.assertRaisesRegex(actions.Refused,
                                    r"^sc-1 blocks sc-2 exists: remove it first with --remove$"):
            actions.relate(self.as_("pm"), args(story="sc-2", other="sc-1", verb="blocks",
                                                remove=False))
        self.assertEqual(len(self.links(1)), 1)


class Drawing(Base):
    def test_a_story_listed_to_draw_carries_a_prompt_for_the_designer(self):
        self.fake.add(1, "Needs Design")
        said = actions.to_draw(self.as_("ux"), args(story="sc-1", text="Draw the empty state."))
        self.assertIn("list to draw", said)
        [drawing] = store.drawings(self.db)
        self.assertEqual(drawing["prompt"],
                         "/soirely-designer Draw sc-1 (story 1). Draw the empty state.")

    def test_listing_a_story_again_replaces_its_prompt(self):
        self.fake.add(1, "Needs Design")
        actions.to_draw(self.as_("ux"), args(story="sc-1", text="first"))
        actions.to_draw(self.as_("ux"), args(story="sc-1", text="/soirely-designer second"))
        self.assertEqual([d["prompt"] for d in store.drawings(self.db)],
                         ["/soirely-designer second"])

    def test_a_story_the_owner_s_session_draws_is_refused(self):
        self.fake.add(1, "Needs Design")
        self.fake.raw[1]["epic_id"] = actions.R.OWNER_DRAWS[0]
        with self.assertRaisesRegex(actions.Refused, "the owner's design session draws"):
            actions.to_draw(self.as_("ux"), args(story="sc-1", text="x"))
        self.assertEqual(store.drawings(self.db), [])

    def test_drawn_takes_it_off_the_list(self):
        self.fake.add(1, "Needs Design")
        actions.to_draw(self.as_("ux"), args(story="sc-1", text="x"))
        self.assertIn("off the list", actions.drawn(self.as_("ux"), args(story="sc-1")))
        self.assertEqual(store.drawings(self.db), [])
        self.assertIn("was not on", actions.drawn(self.as_("ux"), args(story="sc-1")))

    def test_not_drawn_keeps_it_on_the_list_with_why_for_the_next_run(self):
        self.fake.add(1, "Needs Design")
        ux = self.as_("ux")
        self.assertIn("was not on", actions.not_drawn(ux, args(story="sc-1", text="full")))
        actions.to_draw(ux, args(story="sc-1", text="x"))
        with self.assertRaisesRegex(actions.Refused, "say what stopped it"):
            actions.not_drawn(ux, args(story="sc-1", text=" \n"))
        self.assertIn("stays on the list",
                      actions.not_drawn(ux, args(story="sc-1", text="The canvas\nis full.")))
        self.assertEqual(store.notes(self.db, "ux", 1)[0]["note"],
                         "Not drawn: The canvas is full.")
        with mock.patch("builtins.print") as said:
            cli.cmd_drawings(mock.Mock(db=self.db), args())
        self.assertIn("The canvas is full.", said.call_args_list[1].args[0])
        with self.assertRaises(actions.Refused):
            actions.not_drawn(self.as_("pm"), args(story="sc-1", text="x"))

    def test_the_list_prints_oldest_first_with_each_prompt(self):
        store.add_drawing(self.db, 2, "Later", "/soirely-designer two", 20)
        store.add_drawing(self.db, 1, "Sooner", "/soirely-designer one\nStates: empty", 10)
        session = mock.Mock(db=self.db)
        with mock.patch("builtins.print") as said:
            cli.cmd_drawings(session, args())
        self.assertEqual([c.args[0] for c in said.call_args_list],
                         ["sc-1  Sooner", "    /soirely-designer one\n    States: empty",
                          "sc-2  Later", "    /soirely-designer two"])

    def test_only_the_designer_lists_drawings(self):
        self.fake.add(1, "Needs Design")
        with self.assertRaises(actions.Refused):
            actions.to_draw(self.as_("pm"), args(story="sc-1", text="x"))


class Replies(Base):
    def setUp(self):
        super().setUp()
        self.fake.add(1, "In Progress", ["dev2"])
        self.asked = self.fake.comment(1, "[dev2] (from pm)\nFor your awareness: AC 3 moved.")

    def reply(self, untagged, text, to=None):
        actions.comment(self.as_("dev2"), args(story="sc-1", to=to, reply_to=self.asked["id"],
                                               untagged=untagged, files=None, text=text))
        return self.fake.raw[1]["comments"][-1]

    def inbox(self):
        cli.refresh_work(self.db, 10_000_000)
        return [(role, w["reason"]) for role in roles.ROLES
                for w in store.waiting(self.db, role) if w["kind"] == "inbox"]

    def test_a_reply_that_only_confirms_opens_nothing_for_anyone(self):
        posted = self.reply(True, "Read, no questions.")
        self.assertEqual(posted["text"], "(from dev2)\nRead, no questions.")
        self.assertEqual(posted["parent_id"], self.asked["id"])
        self.assertEqual(self.inbox(), [])

    def test_a_reply_that_answers_reaches_the_asker_it_names(self):
        posted = self.reply(False, "Built to the new AC 3.", to="pm")
        self.assertTrue(posted["text"].startswith("[pm] (from dev2)\n"))
        self.assertEqual(self.inbox(), [("pm", f"comments for you on sc-1: #{posted['id']}")])

    def test_a_reply_that_chooses_neither_is_refused_and_posts_nothing(self):
        with self.assertRaisesRegex(actions.Refused, "is from pm: add --to pm .* or --untagged"):
            actions.comment(self.as_("dev2"), args(story="sc-1", to=None, untagged=False,
                                                   reply_to=self.asked["id"],
                                                   files=["a.png"], text="Thanks."))
        self.assertEqual(len(self.fake.raw[1]["comments"]), 1)
        self.assertEqual(self.fake.uploads, [])

    def test_a_reply_signed_as_its_own_is_untagged_and_signed_once(self):
        posted = self.reply(False, "(from dev2) Thanks, I will retest it.")
        self.assertEqual(posted["text"], "(from dev2)\nThanks, I will retest it.")
        self.assertEqual(self.inbox(), [])

    def test_another_role_s_signature_is_not_taken_as_untagged(self):
        with self.assertRaisesRegex(actions.Refused, "add --to pm"):
            self.reply(False, "(from qa8) Thanks.")

    def test_a_confirmation_with_an_addressee_is_refused(self):
        with self.assertRaisesRegex(actions.Refused, "--untagged posts no tag"):
            self.reply(True, "Read.", to="pm")
        self.assertEqual(len(self.fake.raw[1]["comments"]), 1)

    def test_a_reply_carries_its_screenshots_onto_a_passed_story(self):
        self.fake.update(1, workflow_state_id=IDS["Passsed QA"])
        said = actions.comment(self.as_("dev2"), args(story="sc-1", to="pm", untagged=False,
                                                      reply_to=self.asked["id"],
                                                      files=["a.png", "b.png"], text="Rerun."))
        self.assertEqual(self.fake.uploads, [(1, ["a.png", "b.png"])])
        self.assertTrue(said.endswith("with 2 files"))
        self.assertEqual(self.fake.raw[1]["comments"][-1]["parent_id"], self.asked["id"])

    def test_a_comment_reaches_a_person_who_tests_by_mention_name(self):
        with mock.patch.object(actions.machine, "manual_testers", return_value=PEOPLE):
            actions.comment(self.as_("qa2"), args(story="sc-1", to="@tester-one",
                                                  untagged=False, reply_to=None, files=None,
                                                  text="Your plan."))
        self.assertTrue(self.fake.raw[1]["comments"][-1]["text"]
                        .startswith("[@tester-one] (from qa2)\n"))

    def test_a_reply_to_a_person_s_plain_comment_names_them_as_the_asker(self):
        asked = self.fake.comment(1, "Step 3 shows no guest list.")
        asked["author_id"] = "member-1"
        with mock.patch.object(actions.machine, "manual_testers", return_value=PEOPLE):
            with self.assertRaisesRegex(actions.Refused, "is from @tester-one: add --to "
                                                         "@tester-one"):
                actions.comment(self.as_("qa2"), args(story="sc-1", to=None, untagged=False,
                                                      reply_to=asked["id"], files=None,
                                                      text="Pull to refresh first."))
            actions.comment(self.as_("qa2"), args(story="sc-1", to="@tester-one",
                                                  untagged=False, reply_to=asked["id"],
                                                  files=None, text="Pull to refresh first."))
        self.assertTrue(self.fake.raw[1]["comments"][-1]["text"]
                        .startswith("[@tester-one] (from qa2)\n"))

    def test_a_plain_comment_uploads_nothing(self):
        said = actions.comment(self.as_("dev2"), args(story="sc-1", to="pm", untagged=False,
                                                      reply_to=None, files=None, text="Done."))
        self.assertEqual(self.fake.uploads, [])
        self.assertRegex(said, r"^posted #\d+ on sc-1$")

    def test_one_screenshot_is_one_file(self):
        said = actions.comment(self.as_("dev2"), args(story="sc-1", to="pm", untagged=False,
                                                      reply_to=None, files=["a.png"], text="See."))
        self.assertTrue(said.endswith("with 1 file"))


class Unblocked(Base):
    MERGED_AT = 1_790_000_000

    def setUp(self):
        super().setUp()
        self.fake.add(4, "Done")
        self.fake.add(9, "To Do", ["translation"])
        store.put_story(self.db, slim(self.fake.raw[4]))
        store.put_story(self.db, dict(slim(self.fake.raw[9]),
                                      links=[{"verb": "relates to", "subject": 9, "object": 4}]))
        merged = dict(pr(), number=40, story_id=4, state="merged", branch="dev/sc-4/build",
                      merged_at="2026-09-21T14:13:20Z")
        store.put_prs(self.db, [merged])

    def wakes(self):
        return [(w["story_id"], w["pr"], w["status"]) for w in self.db.execute(
            "select * from work where kind = 'unblocked'")]

    def test_a_raised_wake_stays_open_after_its_pr_leaves_the_synced_merges(self):
        cli.refresh_work(self.db, self.MERGED_AT + 30)
        self.assertEqual(self.wakes(), [(9, 40, "open")])
        store.put_prs(self.db, [])
        cli.refresh_work(self.db, self.MERGED_AT + 60)
        self.assertEqual(self.wakes(), [(9, 40, "open")])

    def test_baseline_closes_a_wake_already_waiting(self):
        cli.baseline(self.db)
        self.assertEqual(self.wakes(), [(9, 40, "done")])

    def test_install_baselines_only_after_a_whole_first_sync(self):
        def cut_sync(db, **kwargs):
            self.assertIsNone(kwargs["budget"])
            store.set_meta(db, "sync_report", {"at": 0, "took": {}, "cut": ["shortcut"]})
            return []

        with mock.patch.object(cli.sync, "sync", side_effect=cut_sync):
            self.assertIn("shortcut", cli.first_sync(self.db)[0])
        self.assertEqual(self.wakes(), [])
        self.assertIsNone(store.get_meta(self.db, "baselined_at"))

        def whole_sync(db, **kwargs):
            store.set_meta(db, "sync_report", {"at": 0, "took": {}, "cut": []})
            return []

        with mock.patch.object(cli.sync, "sync", side_effect=whole_sync):
            self.assertEqual(cli.first_sync(self.db), [])
        self.assertEqual(self.wakes(), [(9, 40, "done")])


def pr(verdict=None, mergeable="mergeable", threads=(), at=HEAD, carried=None):
    lead = [{"verdict": verdict, "sha": at, "at": "t"}] if verdict else []
    return {"number": 9, "story_id": 1, "state": "open", "head_sha": HEAD, "checks": "green",
            "mergeable": mergeable, "lead": lead, "threads": list(threads), "url": "u",
            "draft": False, "body": "", "title": "t", "merge_sha": None, "carried": carried}


class Merging(Base):
    def live(self, mergeable="MERGEABLE", head=HEAD, state="CLEAN"):
        return {"headRefOid": head, "mergeable": mergeable, "mergeStateStatus": state,
                "mergeCommit": "m" * 40}

    def test_no_merge_without_a_pass_at_the_head(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr("back"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge:
            with self.assertRaisesRegex(actions.Refused, "no lead pass"):
                actions.merge(self.as_("dev2"), args(pr=9, text=None))
            merge.assert_not_called()

    def test_a_conflict_says_to_bring_main_in(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live("CONFLICTING")), \
                mock.patch("soirely_queue.github.merge") as merge:
            with self.assertRaisesRegex(actions.Refused, "Merge origin/main"):
                actions.merge(self.as_("dev2"), args(pr=9, text=None))
            merge.assert_not_called()

    def test_a_branch_behind_main_still_merges(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live(state="BEHIND")), \
                mock.patch("soirely_queue.github.merge") as merge, \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.merge(self.as_("dev2"), args(pr=9, text=None))
        merge.assert_called_once_with(9, HEAD)

    def test_a_pass_carried_over_a_merge_of_main_merges(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr("pass", at=OLD[:7], carried=OLD[:7]))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge, \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.merge(self.as_("dev2"), args(pr=9, text=None))
        merge.assert_called_once_with(9, HEAD)

    def test_a_carried_pass_is_for_the_synced_head_only(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr("pass", at=OLD[:7], carried=OLD[:7]))
        with mock.patch("soirely_queue.github.live", return_value=self.live(head="d" * 40)), \
                mock.patch("soirely_queue.github.merge") as merge:
            with self.assertRaisesRegex(actions.Refused, "no lead pass"):
                actions.merge(self.as_("dev2"), args(pr=9, text=None))
            merge.assert_not_called()

    def test_to_qa_refuses_a_merge_at_a_head_the_pass_never_saw(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, {**pr("pass", at=OLD[:7]), "state": "merged", "merge_sha": "m"})
        with self.assertRaisesRegex(actions.Refused, "no lead pass covers"):
            actions.to_qa(self.as_("dev2"), args(story="sc-1", text=None))

    def test_to_qa_takes_a_merge_at_the_head_a_pass_carried_to(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.set_meta(self.db, "repository", ["o", "n"])
        store.put_pr(self.db, pr("pass", at=OLD[:7], carried=OLD[:7]))
        merged = {**pr("pass", at=OLD[:7]), "state": "merged", "merge_sha": "m" * 40}
        del merged["carried"]
        with mock.patch("soirely_queue.github.pull_requests", return_value=[merged]), \
                mock.patch("soirely_queue.github.main_runs", return_value=[]), \
                mock.patch("soirely_queue.github.same_change") as same:
            sync.sync_github(self.db)
        same.assert_not_called()
        actions.to_qa(self.as_("dev2"), args(story="sc-1", text=None))
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertIn("m" * 40, self.fake.comments[-1][1])

    def test_to_qa_finds_a_merge_the_sync_window_has_passed(self):
        self.fake.add(1, "In Review", ["dev2"])
        merged = {**pr("pass"), "state": "merged", "merge_sha": "m" * 40}
        with mock.patch("soirely_queue.github.merged_for_story",
                        return_value=[merged]) as found:
            actions.to_qa(self.as_("dev2"), args(story="sc-1", text=None))
        found.assert_called_once_with(1)
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertIn("m" * 40, self.fake.comments[-1][1])

    def test_to_qa_still_refuses_a_story_github_has_no_merge_for(self):
        self.fake.add(1, "In Review", ["dev2"])
        with mock.patch("soirely_queue.github.merged_for_story", return_value=[]), \
                self.assertRaisesRegex(actions.Refused, "sc-1 has no merged pull request"):
            actions.to_qa(self.as_("dev2"), args(story="sc-1", text=None))

    def test_to_qa_refuses_cleanly_when_githubs_search_fails(self):
        self.fake.add(1, "In Review", ["dev2"])
        with mock.patch("soirely_queue.github.merged_for_story",
                        side_effect=github.RateLimited("search limit")), \
                self.assertRaisesRegex(actions.Refused, "sc-1 has no merged pull request in the "
                                       "last sync, and GitHub's search failed: search limit"):
            actions.to_qa(self.as_("dev2"), args(story="sc-1", text=None))
        self.assertEqual(self.state(1), "In Review")

    def test_a_passed_merge_lands_at_the_head_and_tells_qa(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge, \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.merge(self.as_("dev2"), args(pr=9, text=None))
        merge.assert_called_once_with(9, HEAD)
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertIn("[qa] (from dev2)", self.fake.comments[-1][1])
        self.assertIn("m" * 40, self.fake.comments[-1][1])

    def test_a_story_in_passed_code_review_merges_and_goes_to_qa(self):
        self.fake.add(1, "Passed Code Review", ["dev2"])
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge, \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.merge(self.as_("dev2"), args(pr=9, text=None))
        merge.assert_called_once_with(9, HEAD)
        self.assertEqual(self.state(1), "Ready For QA")

    def test_a_pass_moves_the_story_to_passed_code_review(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr())
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.post_review", return_value={}) as post, \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.review(self.as_("lead"), args(pr=9, verdict="pass", findings=None,
                                                  qa=None, text="summary"))
        self.assertEqual(self.state(1), "Passed Code Review")
        body = post.call_args.args[4]
        self.assertEqual(github.verdict({"body": body}), {"verdict": "pass", "sha": HEAD})

    def test_the_summary_is_read_from_its_file(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr())
        with tempfile.NamedTemporaryFile("w", suffix=".md") as summary, \
                mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.post_review", return_value={}) as post, \
                mock.patch("soirely_queue.sync.sync_github"), \
                mock.patch("soirely_queue.actions.Context",
                           lambda db, role, cache: self.as_(role)), \
                mock.patch("sys.stdin", io.StringIO("")), redirect_stdout(io.StringIO()):
            summary.write("| AC bullet | Code | Test | |\n")
            summary.flush()
            cli.write(actions.review)(
                mock.Mock(db=self.db, role="lead"),
                args(pr=9, verdict="pass", findings=None, qa=None, text=None,
                     summary=summary.name))
            self.assertIn("## Review (from lead)\n\n| AC bullet | Code | Test | |",
                          post.call_args.args[4])
            open(summary.name, "w").close()
            with self.assertRaisesRegex(actions.Refused, "is empty"):
                actions.review(self.as_("lead"), args(pr=9, verdict="pass", findings=None,
                                                      qa=None, text=None, summary=summary.name))

    def test_a_pass_on_a_follow_up_leaves_the_story_and_wakes_no_tester(self):
        for state in ("Ready For QA", "In QA", "Failed QA", "Passsed QA", "Done"):
            self.fake.add(1, state, ["dev2"])
            store.put_pr(self.db, pr())
            told = len(self.fake.comments)
            with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                    mock.patch("soirely_queue.github.post_review", return_value={}), \
                    mock.patch("soirely_queue.sync.sync_github"):
                actions.review(self.as_("lead"), args(pr=9, verdict="pass", findings=None,
                                                      qa=None, text="summary"))
            self.assertEqual(self.state(1), state)
            self.assertEqual(len(self.fake.comments), told)

    def test_findings_on_a_done_story_ask_only_for_a_push(self):
        self.fake.add(1, "Done", ["dev2"])
        store.put_pr(self.db, pr())
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.post_review", return_value={}), \
                mock.patch("soirely_queue.sync.sync_github"), \
                mock.patch("soirely_queue.actions.findings",
                           return_value=[{"path": "a", "line": 1, "blocking": True,
                                          "body": "b"}]):
            actions.review(self.as_("lead"), args(pr=9, verdict="back", findings="f",
                                                  qa=None, text="summary"))
        self.assertEqual(self.state(1), "Done")
        said = self.fake.comments[-1][1]
        self.assertIn("[dev2]", said)
        self.assertIn("the lead is woken by the push", said)
        self.assertNotIn("In Review", said)

    def test_the_notes_review_and_merge_post_wake_nobody_on_their_own(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr())
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.post_review", return_value={}), \
                mock.patch("soirely_queue.sync.sync_github"), \
                mock.patch("soirely_queue.actions.findings",
                           return_value=[{"path": "a", "line": 1, "blocking": True,
                                          "body": "b"}]):
            actions.review(self.as_("lead"), args(pr=9, verdict="back", findings="f",
                                                  qa=None, text="summary"))
        back = self.fake.comments[-1][1]
        self.assertFalse(work.wakes("dev2", {"text": back}, {"state": "Failed Code Review"}))

        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr())
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.post_review", return_value={}), \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.review(self.as_("lead"), args(pr=9, verdict="pass", findings=None,
                                                  qa="Look hard at the totals.", text="summary"))
        passed = self.fake.comments[-1][1]
        self.assertTrue(passed.startswith("[qa] (from lead)"))
        self.assertFalse(work.wakes("qa", {"text": passed}, {"state": "Passed Code Review"}))

        self.fake.add(1, "Passed Code Review", ["dev2"])
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge"), \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.merge(self.as_("dev2"), args(pr=9, text=None))
        merged = self.fake.comments[-1][1]
        self.assertTrue(merged.startswith("[qa] (from dev2)"))
        self.assertFalse(work.wakes("qa", {"text": merged}, {"state": "In QA"}))

    def test_findings_on_an_ops_story_go_to_ops(self):
        self.fake.add(1, "In Review", ["ops"])
        store.put_pr(self.db, pr())
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.post_review", return_value={}), \
                mock.patch("soirely_queue.sync.sync_github"), \
                mock.patch("soirely_queue.actions.findings",
                           return_value=[{"path": "a", "line": 1, "blocking": True,
                                          "body": "b"}]):
            actions.review(self.as_("lead"), args(pr=9, verdict="back", findings="f",
                                                  qa=None, text="summary"))
        said = self.fake.comments[-1][1]
        self.assertIn("[ops]", said)
        self.assertNotIn("[dev", said)

    def test_findings_on_a_developers_pr_on_a_translation_ticket_ask_only_for_a_push(self):
        self.fake.add(1, "In Progress", ["translation", "dev2"])
        store.put_pr(self.db, dict(pr(), branch="fix/sc-1/test-wording"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.post_review", return_value={}), \
                mock.patch("soirely_queue.sync.sync_github"), \
                mock.patch("soirely_queue.actions.findings",
                           return_value=[{"path": "a", "line": 1, "blocking": True,
                                          "body": "b"}]):
            actions.review(self.as_("lead"), args(pr=9, verdict="back", findings="f",
                                                  qa=None, text="summary"))
        self.assertEqual(self.state(1), "In Progress")
        said = self.fake.comments[-1][1]
        self.assertIn("the lead is woken by the push", said)
        self.assertNotIn("In Review", said)

    def test_a_push_after_the_pass_reviewed_again_can_fail(self):
        self.fake.add(1, "Passed Code Review", ["dev2"])
        store.put_pr(self.db, pr())
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.post_review", return_value={}), \
                mock.patch("soirely_queue.sync.sync_github"), \
                mock.patch("soirely_queue.actions.findings",
                           return_value=[{"path": "a", "line": 1, "blocking": True,
                                          "body": "b"}]):
            actions.review(self.as_("lead"), args(pr=9, verdict="back", findings="f",
                                                  qa=None, text="summary"))
        self.assertEqual(self.state(1), "Failed Code Review")

    def test_a_push_after_the_pass_sends_the_story_back_to_in_review(self):
        self.fake.add(1, "Passed Code Review", ["dev2"])
        self.as_("lead").story("sc-1")
        store.put_pr(self.db, pr("pass", at=OLD))
        self.assertEqual(actions.void_passes(self.as_("runner")), [1])
        self.assertEqual(self.state(1), "In Review")
        self.assertIn("after its pass", self.fake.comments[-1][1])
        self.assertEqual(actions.void_passes(self.as_("runner")), [])

    def test_a_pass_still_at_the_head_stays_passed(self):
        self.fake.add(1, "Passed Code Review", ["dev2"])
        self.as_("lead").story("sc-1")
        store.put_pr(self.db, pr("pass"))
        self.assertEqual(actions.void_passes(self.as_("runner")), [])
        self.assertEqual(self.state(1), "Passed Code Review")

    def test_the_linguist_merges_every_locale_with_a_merge_commit(self):
        store.put_pr(self.db, pr())
        mine = [(path, 1, 0) for path in sorted(roles.linguist_files())]
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.files", return_value=mine), \
                mock.patch("soirely_queue.github.merge") as merge:
            actions.merge(self.as_("l10n"), args(pr=9, text=None))
        merge.assert_called_once_with(9, HEAD, delete_branch=True)

    def test_the_linguist_merges_the_apis_icu_catalogues(self):
        store.put_pr(self.db, pr())
        files = [(f"services/api/translations/{name}+intl-icu.pt.json", 1, 0)
                 for name in ("messages", "errors", "emails")]
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.files", return_value=files), \
                mock.patch("soirely_queue.github.merge") as merge:
            actions.merge(self.as_("l10n"), args(pr=9, text=None))
        merge.assert_called_once_with(9, HEAD, delete_branch=True)

    def test_the_linguist_merges_the_apps_permission_strings(self):
        store.put_pr(self.db, pr())
        files = [(f"apps/mobile/locales/{locale}.json", 1, 0) for locale in ("es", "fr", "pt")]
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.files", return_value=files), \
                mock.patch("soirely_queue.github.merge") as merge:
            actions.merge(self.as_("l10n"), args(pr=9, text=None))
        merge.assert_called_once_with(9, HEAD, delete_branch=True)

    def test_the_linguist_merges_no_code(self):
        store.put_pr(self.db, pr())
        files = [("apps/web/src/i18n/locales/fr.json", 1, 0), ("apps/web/src/App.tsx", 1, 0)]
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.files", return_value=files), \
                mock.patch("soirely_queue.github.merge") as merge:
            with self.assertRaisesRegex(actions.Refused, "only locale files.*App.tsx"):
                actions.merge(self.as_("l10n"), args(pr=9, text=None))
            merge.assert_not_called()

    def test_a_developers_pr_on_a_translation_ticket_merges_and_leaves_the_ticket(self):
        for state in ("In Progress", "Passed Code Review"):
            self.fake.add(1, state, ["translation"])
            store.put_pr(self.db, dict(pr("pass"), branch="fix/sc-1/test-wording"))
            told = len(self.fake.comments)
            with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                    mock.patch("soirely_queue.github.merge") as merge, \
                    mock.patch("soirely_queue.sync.sync_github"):
                said = actions.merge(self.as_("dev"), args(pr=9, text=None))
            merge.assert_called_once_with(9, HEAD)
            self.assertEqual(self.state(1), state)
            self.assertIn(f"stays {state}", said)
            self.assertEqual(len(self.fake.comments), told)

    def test_the_linguists_own_pr_is_not_a_developers_to_merge(self):
        self.fake.add(1, "In Progress", ["translation"])
        store.put_pr(self.db, dict(pr("pass"), branch="l10n/sc-1"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge:
            with self.assertRaisesRegex(actions.Refused, "In Progress, not Passed Code Review"):
                actions.merge(self.as_("dev"), args(pr=9, text=None))
            merge.assert_not_called()

    def test_a_pass_on_a_developers_pr_on_a_translation_ticket_tags_no_qa(self):
        for state in ("In Progress", "In Review"):
            self.fake.add(1, state, ["translation"])
            store.put_pr(self.db, dict(pr(), branch="fix/sc-1/test-wording"))
            with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                    mock.patch("soirely_queue.github.post_review", return_value={}), \
                    mock.patch("soirely_queue.sync.sync_github"):
                actions.review(self.as_("lead"), args(pr=9, verdict="pass", findings=None,
                                                      qa=None, text="summary"))
            self.assertEqual(self.state(1), state)
            self.assertFalse(any("[qa]" in text for _, text, *_ in self.fake.comments))

    def test_a_pass_with_a_blocking_finding_is_refused_before_posting(self):
        self.fake.add(1, "In Review")
        store.put_pr(self.db, pr())
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.post_review") as post, \
                mock.patch("soirely_queue.actions.findings",
                           return_value=[{"path": "a", "line": 1, "blocking": True,
                                          "body": "b"}]):
            with self.assertRaisesRegex(actions.Refused, "blocking"):
                actions.review(self.as_("lead"), args(pr=9, verdict="pass", findings="f",
                                                      qa=None, text="s"))
            post.assert_not_called()

    def test_back_returns_the_story_to_its_developer(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr())
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.post_review", return_value={}) as post, \
                mock.patch("soirely_queue.sync.sync_github"), \
                mock.patch("soirely_queue.actions.findings",
                           return_value=[{"path": "a", "line": 1, "blocking": True,
                                          "body": "b"}]):
            actions.review(self.as_("lead"), args(pr=9, verdict="back", findings="f",
                                                  qa=None, text="summary"))
        body = post.call_args.args[4]
        self.assertTrue(body.startswith("## Review (from lead)"))
        self.assertTrue(body.endswith("Failed code review: 1 blocking."))
        self.assertEqual(github.verdict({"body": body, "commit": {"oid": HEAD}}),
                         {"verdict": "back", "sha": HEAD, "blocking": 1})
        self.assertEqual(self.state(1), "Failed Code Review")
        self.assertIn("[dev2] (from lead)", self.fake.comments[-1][1])


    def test_a_refresh_failing_after_the_post_still_says_it_posted(self):
        self.fake.add(1, "In Review")
        store.put_pr(self.db, pr())
        limited = github.GitHubError("gh api graphql: API rate limit exceeded")
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.post_review", return_value={}), \
                mock.patch("soirely_queue.sync.sync_github", side_effect=limited):
            said = actions.review(self.as_("lead"), args(pr=9, verdict="pass", findings=None,
                                                         qa=None, text="summary"))
        self.assertTrue(said.startswith("posted the review on PR #9"))
        self.assertIn("refresh after it failed", said)
        self.assertEqual(self.state(1), "Passed Code Review")
        self.assertIn("[qa] (from lead)", self.fake.comments[-1][1])

    def test_a_merge_tells_qa_even_when_the_refresh_after_it_fails(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr("pass"))
        limited = github.GitHubError("gh api graphql: API rate limit exceeded")
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge"), \
                mock.patch("soirely_queue.sync.sync_github", side_effect=limited):
            said = actions.merge(self.as_("dev2"), args(pr=9, text=None))
        self.assertIn("refresh after it failed", said)
        self.assertEqual(self.state(1), "Ready For QA")

    def test_a_merge_whose_handover_fails_says_how_to_finish_it(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr("pass"))
        refused = actions.ShortcutError("Shortcut 409 on PUT /api/v3/stories/1: conflict")
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge, \
                mock.patch("soirely_queue.sync.sync_github"), \
                mock.patch.object(self.fake, "update", side_effect=refused):
            with self.assertRaisesRegex(actions.Refused,
                                        f"merged PR #9 as {'m' * 40}.*409.*"
                                        "`sq dev2 merge 9` again"):
                actions.merge(self.as_("dev2"), args(pr=9, text=None))
        merge.assert_called_once_with(9, HEAD)

    def tasks(self, story_id, *done):
        self.fake.raw[story_id]["tasks"] = [
            {"id": 30 + i, "description": f"step {i}", "complete": flag}
            for i, flag in enumerate(done)]

    def test_a_merge_with_tasks_left_keeps_the_story_in_progress_and_tells_no_tester(self):
        for state in ("In Review", "Passed Code Review"):
            self.fake.add(1, state, ["dev2"])
            self.tasks(1, True, False, False)
            store.put_pr(self.db, pr("pass"))
            told = len(self.fake.comments)
            with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                    mock.patch("soirely_queue.github.merge"), \
                    mock.patch("soirely_queue.sync.sync_github"):
                said = actions.merge(self.as_("dev2"), args(pr=9, text=None))
            self.assertEqual(self.state(1), "In Progress")
            self.assertEqual(self.labels(1), {"dev2"})
            self.assertIn(f"merged PR #9 as {'m' * 40}; sc-1 is In Progress, 2 tasks left: "
                          "31 step 1, 32 step 2", said)
            self.assertNotIn("QA is told", said)
            self.assertEqual(len(self.fake.comments), told + 1)
            self.assertEqual(self.fake.comments[-1][1], "(from dev2)\nPR #9 merged as "
                             f"{'m' * 40}. Tasks left: 31 step 1, 32 step 2")

    def test_a_merge_with_tasks_left_wakes_its_builder_for_the_next_task(self):
        self.fake.add(1, "Passed Code Review", ["dev2"])
        self.tasks(1, True, False)
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge"), \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.merge(self.as_("dev2"), args(pr=9, text=None))
        self.assertEqual(self.queue_wakes("dev2"), ["sc-1 moved to In Progress"])

    def test_the_next_task_goes_to_review_after_a_merge_with_tasks_left(self):
        self.fake.add(1, "In Review", ["dev2"])
        self.tasks(1, True, False)
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge"), \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.merge(self.as_("dev2"), args(pr=9, text=None))
        actions.move(self.as_("dev2"), args(story="sc-1", state="In Review", text=None))
        self.assertEqual(self.state(1), "In Review")

    def test_a_merge_with_every_task_done_goes_to_qa(self):
        self.fake.add(1, "In Review", ["dev2"])
        self.tasks(1, True, True)
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge"), \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.merge(self.as_("dev2"), args(pr=9, text=None))
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertIn("[qa] (from dev2)", self.fake.comments[-1][1])

    def test_another_open_pr_keeps_the_state_whether_or_not_tasks_are_left(self):
        for done in ((True, False), (True, True)):
            self.fake.add(1, "In Review", ["dev2"])
            self.tasks(1, *done)
            store.put_pr(self.db, pr("pass"))
            store.put_pr(self.db, {**pr(), "number": 10})
            with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                    mock.patch("soirely_queue.github.merge"), \
                    mock.patch("soirely_queue.sync.sync_github"):
                said = actions.merge(self.as_("dev2"), args(pr=9, text=None))
            self.assertEqual(self.state(1), "In Review")
            self.assertIn("waiting on #10", said)

    def merge_with_tasks_left(self, story_id, *done):
        self.fake.add(story_id, "Passed Code Review", ["dev2"])
        self.tasks(story_id, *done)
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge"), \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.merge(self.as_("dev2"), args(pr=9, text=None))
        store.put_pr(self.db, {**pr("pass"), "state": "merged", "merge_sha": "m" * 40})

    def test_to_qa_after_the_forgotten_task_is_ticked(self):
        self.merge_with_tasks_left(1, True, False)
        self.assertEqual(self.state(1), "In Progress")
        with self.assertRaisesRegex(actions.Refused, "sc-1 has tasks left: 31 step 1: tick "
                                    "them with sq dev2 task sc-1 --done <id>"):
            actions.to_qa(self.as_("dev2"), args(story="sc-1", text=None))
        self.assertEqual(self.state(1), "In Progress")
        self.tasks(1, True, True)
        actions.to_qa(self.as_("dev2"), args(story="sc-1", text=None))
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertIn("[qa] (from dev2)", self.fake.comments[-1][1])
        self.assertIn("m" * 40, self.fake.comments[-1][1])

    def test_a_developer_ticks_a_task_and_writes_none(self):
        self.fake.add(1, "In Progress", ["dev2"])
        self.tasks(1, False)
        actions.task(self.as_("dev2"), args(story="sc-1", add=None, done="30", undo=None))
        self.assertTrue(self.fake.raw[1]["tasks"][0]["complete"])
        with self.assertRaisesRegex(actions.Refused, "product manager writes"):
            actions.task(self.as_("dev2"), args(story="sc-1", add="more", done=None, undo=None))

    def test_to_qa_takes_no_story_in_progress_for_rework_with_every_task_done(self):
        self.fake.add(1, "Failed QA", ["dev2"])
        self.tasks(1, True, True)
        store.put_pr(self.db, {**pr("pass"), "state": "merged", "merge_sha": "m" * 40})
        actions.move(self.as_("dev2"), args(story="sc-1", state="In Progress", text=None))
        with self.assertRaisesRegex(actions.Refused, "In Progress for new work since its last "
                                                     "merge: move it to In Review"):
            actions.to_qa(self.as_("dev2"), args(story="sc-1", text=None))
        self.assertEqual(self.state(1), "In Progress")

    def test_to_qa_takes_no_story_moved_on_since_a_merge_with_tasks_left(self):
        self.merge_with_tasks_left(1, True, False)
        actions.move(self.as_("dev2"), args(story="sc-1", state="In Review", text=None))
        actions.move(self.as_("dev2"), args(story="sc-1", state="In Progress", text=None))
        self.tasks(1, True, True)
        with self.assertRaisesRegex(actions.Refused, "move it to In Review"):
            actions.to_qa(self.as_("dev2"), args(story="sc-1", text=None))
        self.assertEqual(self.state(1), "In Progress")

    def test_to_qa_takes_no_story_in_progress_without_tasks(self):
        self.fake.add(1, "In Progress", ["dev2"])
        store.put_pr(self.db, {**pr("pass"), "state": "merged", "merge_sha": "m" * 40})
        with self.assertRaisesRegex(actions.Refused, "move it to In Review"):
            actions.to_qa(self.as_("dev2"), args(story="sc-1", text=None))
        self.assertEqual(self.state(1), "In Progress")

    def test_a_pass_with_two_tasks_open_tells_no_tester(self):
        for done, told in (((True, False, False), False), ((True, True, False), True)):
            self.fake.add(1, "In Review", ["dev2"])
            self.tasks(1, *done)
            store.put_pr(self.db, pr())
            with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                    mock.patch("soirely_queue.github.post_review", return_value={}), \
                    mock.patch("soirely_queue.sync.sync_github"):
                actions.review(self.as_("lead"), args(pr=9, verdict="pass", findings=None,
                                                      qa=None, text="summary"))
            self.assertEqual(self.state(1), "Passed Code Review")
            self.assertEqual(any("[qa]" in text for _, text in self.fake.comments), told)
            self.fake.comments.clear()

    def test_merging_a_merged_pr_whose_story_is_in_review_finishes_the_handover(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, {**pr("pass"), "state": "merged", "merge_sha": "m" * 40})
        with mock.patch("soirely_queue.github.merge") as merge:
            said = actions.merge(self.as_("dev2"), args(pr=9, text=None))
        merge.assert_not_called()
        self.assertIn("already merged", said)
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertIn("m" * 40, self.fake.comments[-1][1])

    def test_a_follow_up_pr_on_a_story_in_qa_merges_and_leaves_the_story(self):
        for state in ("Ready For QA", "In QA", "Failed QA", "Passsed QA", "Done"):
            self.fake.add(1, state, ["dev2"])
            store.put_pr(self.db, pr("pass"))
            told = len(self.fake.comments)
            with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                    mock.patch("soirely_queue.github.merge") as merge, \
                    mock.patch("soirely_queue.sync.sync_github"):
                said = actions.merge(self.as_("dev2"), args(pr=9, text=None))
            merge.assert_called_once_with(9, HEAD)
            self.assertEqual(self.state(1), state)
            self.assertIn(f"stays {state}", said)
            self.assertEqual(len(self.fake.comments), told)

    def test_ops_merges_its_own_pr_on_a_developers_story_and_leaves_the_story(self):
        for state in ("In Progress", "Failed QA", "Passed Code Review"):
            self.fake.add(1, state, ["dev2"])
            store.put_pr(self.db, dict(pr("pass"), branch="ops/sc-1-two-checks"))
            told = len(self.fake.comments)
            with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                    mock.patch("soirely_queue.github.merge") as merge, \
                    mock.patch("soirely_queue.sync.sync_github"):
                with self.assertRaisesRegex(actions.Refused, "PR #9 is ops's to merge"):
                    actions.merge(self.as_("dev2"), args(pr=9, text=None))
                said = actions.merge(self.as_("ops"), args(pr=9, text=None))
            merge.assert_called_once_with(9, HEAD)
            self.assertEqual(self.state(1), state)
            self.assertIn(f"stays {state}", said)
            self.assertNotIn("linguist", said)
            self.assertEqual(len(self.fake.comments), told)

    def test_a_follow_up_pr_still_needs_a_pass_at_the_head(self):
        self.fake.add(1, "Ready For QA", ["dev2"])
        store.put_pr(self.db, pr("pass", at=OLD))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge:
            with self.assertRaisesRegex(actions.Refused, "no lead pass"):
                actions.merge(self.as_("dev2"), args(pr=9, text=None))
            merge.assert_not_called()

    def test_a_follow_up_pr_is_still_its_builders_and_held_by_open_threads(self):
        self.fake.add(1, "Ready For QA", ["dev2"])
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge:
            with self.assertRaisesRegex(actions.Refused, "dev2's to merge"):
                actions.merge(self.as_("ops"), args(pr=9, text=None))
            self.fake.add(1, "In QA", ["ops"])
            with self.assertRaisesRegex(actions.Refused, "ops's to merge"):
                actions.merge(self.as_("dev2"), args(pr=9, text=None))
            self.fake.add(1, "Ready For QA", ["dev2"])
            store.put_pr(self.db, pr("pass", threads=[{"resolved": False, "comments": []}]))
            with self.assertRaisesRegex(actions.Refused, "1 review threads are open"):
                actions.merge(self.as_("dev2"), args(pr=9, text=None))
            merge.assert_not_called()

    def test_a_follow_up_pr_on_a_done_story_merges_and_leaves_it_done(self):
        self.fake.add(1, "Done", ["dev2"])
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge, \
                mock.patch("soirely_queue.sync.sync_github"):
            said = actions.merge(self.as_("dev2"), args(pr=9, text=None))
        merge.assert_called_once_with(9, HEAD)
        self.assertEqual(self.state(1), "Done")
        self.assertIn("stays Done", said)
        self.assertEqual(self.fake.comments, [])

    def test_a_done_storys_pr_still_needs_the_pass(self):
        self.fake.add(1, "Done", ["dev2"])
        store.put_pr(self.db, pr())
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge:
            with self.assertRaisesRegex(actions.Refused, "wait for the lead's review"):
                actions.merge(self.as_("dev2"), args(pr=9, text=None))
            merge.assert_not_called()

    def test_an_archived_storys_pr_is_closed_not_merged(self):
        self.fake.add(1, "Done", ["dev2"])
        self.fake.raw[1]["archived"] = True
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge:
            with self.assertRaisesRegex(actions.Refused, "archived.*pr-close 9"):
                actions.merge(self.as_("dev2"), args(pr=9, text=None))
            merge.assert_not_called()

    def test_a_pr_with_no_story_says_whose_it_is(self):
        store.put_pr(self.db, dict(pr("pass"), story_id=None))
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.merge") as merge:
            with self.assertRaisesRegex(actions.Refused, "names no story.*\\[ops\\]"):
                actions.merge(self.as_("dev2"), args(pr=9, text=None))
            merge.assert_not_called()

    def test_merging_a_merged_pr_whose_story_moved_on_is_refused(self):
        self.fake.add(1, "Ready For QA", ["dev2"])
        store.put_pr(self.db, {**pr("pass"), "state": "merged", "merge_sha": "m" * 40})
        with self.assertRaisesRegex(actions.Refused, "PR #9 is merged"):
            actions.merge(self.as_("dev2"), args(pr=9, text=None))
        self.assertEqual(self.fake.comments, [])


class Findings(unittest.TestCase):
    def test_each_finding_opens_with_its_severity(self):
        import tempfile
        with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False) as f:
            f.write("## a.ts:3 blocking\nThe guard is missing.\n## b.ts:9 nit\nnit: a word.\n")
        found = actions.findings(f.name)
        self.assertEqual([x["body"] for x in found],
                         ["blocking: The guard is missing.", "nit: a word."])
        self.assertEqual([x["blocking"] for x in found], [True, False])


class OpsOwnsItsTickets(Base):
    """Ops files, builds and merges its own infra work; the lead still reviews every one."""

    def live(self, draft=False):
        return {"headRefOid": HEAD, "mergeable": "MERGEABLE", "mergeStateStatus": "CLEAN",
                "draft": draft, "mergeCommit": "m" * 40}

    def merge(self, role="ops", draft=False):
        with mock.patch("soirely_queue.github.live", return_value=self.live(draft)), \
                mock.patch("soirely_queue.github.merge") as merged, \
                mock.patch("soirely_queue.github.ready") as ready, \
                mock.patch("soirely_queue.sync.sync_github"):
            said = actions.merge(self.as_(role), args(pr=9, text=None))
        return said, merged, ready

    def test_ops_files_its_own_story_labelled_ops(self):
        self.fake.create_story = lambda **f: self.fake.raw.setdefault(
            50, {"id": 50, "name": f["name"], "workflow_state_id": f["workflow_state_id"],
                 "moved_at": "t0", "labels": f["labels"], "comments": [], "description": ""})
        store.set_meta(self.db, "epics", {"26": {"name": "Foundation", "state": "in progress"}})
        actions.new_story(self.as_("ops"), args(name="Pin the base images", text="why",
                                                 type="chore", state="In Progress", label=None,
                                                 epic=26, estimate=None))
        self.assertEqual(self.state(50), "In Progress")
        self.assertEqual(self.labels(50), {"ops"})

    def test_ops_cannot_file_straight_into_review_or_qa(self):
        with self.assertRaisesRegex(actions.Refused, "Backlog"):
            store.set_meta(self.db, "epics", {"26": {"name": "F", "state": "in progress"}})
            actions.new_story(self.as_("ops"), args(name="x", text="y", type=None,
                                                     state="Ready For QA", label=None,
                                                     epic=26, estimate=None))

    def test_a_passed_ops_pr_merges_and_its_story_is_done_without_qa(self):
        self.fake.add(1, "In Review", ["ops"])
        store.put_pr(self.db, pr("pass"))
        said, merged, _ = self.merge()
        merged.assert_called_once_with(9, HEAD)
        self.assertEqual(self.state(1), "Done")
        self.assertIn("sc-1 is Done", said)
        self.assertNotIn("[qa]", self.fake.comments[-1][1])

    def test_an_ops_story_that_needs_qa_goes_to_qa(self):
        self.fake.add(1, "In Review", ["ops", "needs qa"])
        store.put_pr(self.db, pr("pass"))
        self.merge()
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertIn("[qa] (from ops)", self.fake.comments[-1][1])

    def test_ops_never_merges_without_the_leads_pass(self):
        self.fake.add(1, "In Review", ["ops"])
        store.put_pr(self.db, pr("back"))
        with self.assertRaisesRegex(actions.Refused, "no lead pass"):
            self.merge()

    def test_a_draft_is_marked_ready_before_it_merges(self):
        self.fake.add(1, "In Review", ["ops"])
        store.put_pr(self.db, pr("pass"))
        _, merged, ready = self.merge(draft=True)
        ready.assert_called_once_with(9)
        merged.assert_called_once()

    def test_the_story_waits_for_its_last_pull_request(self):
        self.fake.add(1, "In Review", ["ops"])
        store.put_pr(self.db, pr("pass"))
        store.put_pr(self.db, dict(pr("pass"), number=10))
        said, _, _ = self.merge()
        self.assertEqual(self.state(1), "In Review")
        self.assertIn("waiting on #10", said)

    def test_each_builder_merges_only_its_own_stories(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr("pass"))
        with self.assertRaisesRegex(actions.Refused, "dev2's to merge"):
            self.merge("ops")
        self.fake.add(1, "In Review", ["ops"])
        with self.assertRaisesRegex(actions.Refused, "ops's to merge"):
            self.merge("dev")

    def test_ops_moves_only_its_own_stories(self):
        self.fake.add(1, "Ready For Dev", ["backend"])
        with self.assertRaisesRegex(actions.Refused, "only its own stories"):
            actions.move(self.as_("ops"), args(story="sc-1", state="In Progress"))
        self.fake.add(2, "Ready For Dev", ["ops"])
        actions.move(self.as_("ops"), args(story="sc-2", state="In Progress"))
        self.assertEqual(self.state(2), "In Progress")

    def test_ops_moves_a_story_it_built_from_where_it_was_filed_to_in_review(self):
        for n, state in enumerate(("Backlog", "To Do", "Ready For Dev"), 1):
            self.fake.add(n, state, ["ops"])
            actions.move(self.as_("ops"), args(story=f"sc-{n}", state="In Review"))
            self.assertEqual(self.state(n), "In Review")

    def test_ops_never_moves_a_story_to_done_by_hand(self):
        self.fake.add(1, "In Review", ["ops"])
        with self.assertRaisesRegex(actions.Refused, "never moves a story to Done"):
            actions.move(self.as_("ops"), args(story="sc-1", state="Done"))

    def test_ops_takes_no_story_a_developer_holds(self):
        self.fake.add(1, "In Progress", ["dev1"])
        with self.assertRaisesRegex(actions.Refused, "another role's to build"):
            actions.label(self.as_("ops"), args(story="sc-1", add=["ops"], remove=None))
        self.fake.add(2, "Ready For Dev", [])
        actions.label(self.as_("ops"), args(story="sc-2", add=["ops"], remove=None))
        self.assertEqual(self.labels(2), {"ops"})
        self.assertIn("[pm] (from ops)", self.fake.comments[-1][1])
        self.assertIn("left your queue", self.fake.comments[-1][1])

    def test_ops_takes_no_story_further_along_than_in_progress(self):
        for n, state in enumerate(("To Do", "In Review", "Ready For QA", "Failed QA"), 1):
            self.fake.add(n, state, [])
            with self.assertRaisesRegex(actions.Refused, "takes over only"):
                actions.label(self.as_("ops"), args(story=f"sc-{n}", add=["ops"], remove=None))

    def test_ops_takes_no_in_progress_story_someone_holds(self):
        self.fake.add(1, "In Progress", [])
        store.put_prs(self.db, [dict(pr("pass"), branch="feat/sc-1-thing")])
        with mock.patch("soirely_queue.sync.sync_github"), \
                self.assertRaisesRegex(actions.Refused, "held"):
            actions.label(self.as_("ops"), args(story="sc-1", add=["ops"], remove=None))

    def test_ops_changes_needs_qa_only_on_its_own_stories(self):
        self.fake.add(1, "Ready For QA", ["backend", "needs qa"])
        for change in ({"add": ["needs qa"], "remove": None},
                       {"add": None, "remove": ["needs qa"]}):
            with self.assertRaisesRegex(actions.Refused, "only its own stories"):
                actions.label(self.as_("ops"), args(story="sc-1", **change))
        self.fake.add(2, "In Progress", ["ops"])
        actions.label(self.as_("ops"), args(story="sc-2", add=["needs qa"], remove=None))
        self.assertEqual(self.labels(2), {"ops", "needs qa"})

    def test_no_role_opens_a_draft(self):
        with self.assertRaisesRegex(actions.Refused, "ready for review"):
            actions.pr_create(self.as_("ops"), args(head="b", title="t", text="x", draft=True))

    def test_ops_opens_another_roles_story_only_from_an_ops_branch(self):
        self.fake.add(1, "Passsed QA", ["dev2"])
        self.fake.add(2, "In Progress", ["ops"])
        with mock.patch("soirely_queue.github.create_pr", return_value="u") as created:
            with self.assertRaisesRegex(actions.Refused, "push the branch as ops/sc-1-<slug>"):
                actions.pr_create(self.as_("ops"), args(
                    head="test/sc-1-checks", title="test: qa4's checks (sc-1)", text=BODY,
                    draft=False))
            created.assert_not_called()
            for head, title in (("ops/sc-1-checks", "test: qa4's checks (sc-1)"),
                                ("chore/sc-2/stacks", "chore: stacks (sc-2)"),
                                ("chore/stacks", "chore: stacks")):
                actions.pr_create(self.as_("ops"), args(head=head, title=title, text=BODY,
                                                        draft=False))
            actions.pr_create(self.as_("dev2"), args(
                head="test/sc-1-checks", title="test: a check (sc-1)", text=BODY, draft=False))
        self.assertEqual(created.call_count, 4)

    def test_a_body_without_the_five_headings_does_not_open(self):
        fenced = BODY.replace("## Risks", "```\n## Risks\n```")
        with mock.patch("soirely_queue.github.create_pr") as created:
            for body, missing in (("x", "Description, Risks, References, Evidence of work, "
                                        "Next Steps"),
                                  (fenced, "no Risks heading at levels 1-3;"),
                                  (BODY.replace("## Risks", "#### Risks"),
                                   "no Risks heading at levels 1-3; Risks is at level 4"),
                                  (BODY.replace("## Risks", "```\n#### Risks\n```"),
                                   "no Risks heading at levels 1-3; open")):
                with self.assertRaisesRegex(actions.Refused, missing):
                    actions.pr_create(self.as_("dev"), args(head="b", title="t", text=body,
                                                            draft=False))
            created.assert_not_called()

    def test_a_body_with_the_five_headings_opens_at_any_level(self):
        with mock.patch("soirely_queue.github.create_pr", return_value="u") as created:
            for body in (BODY, BODY.replace("## ", "# ")):
                actions.pr_create(self.as_("dev"), args(head="b", title="t", text=body,
                                                        draft=False))
        self.assertEqual(created.call_count, 2)

    def test_only_its_own_story_is_left_for_shortcut_to_link(self):
        body = BODY.replace("sc-1\n", "sc-1, [sc-28982], SC-7's footer, sc-10 and sc-12\n")
        with mock.patch("soirely_queue.github.create_pr", return_value="u") as created:
            said = actions.pr_create(self.as_("dev"), args(
                head="feature/sc-12/x", title="Terms after sc-7 (sc-12)", text=body,
                draft=False))
        _, title, sent = created.call_args.args
        self.assertEqual(title, "Terms after sc\u20117 (sc-12)")
        self.assertIn("sc\u20111, [sc\u201128982], sc\u20117's footer, sc\u201110 and "
                      "sc-12\n", sent)
        self.assertIn("5 mentions of other stories", said)

    def test_a_body_naming_only_its_own_story_goes_as_written(self):
        with mock.patch("soirely_queue.github.create_pr", return_value="u") as created:
            said = actions.pr_create(self.as_("dev"), args(head="feature/sc-1/x", title="t",
                                                           text=BODY, draft=False))
        self.assertEqual(created.call_args.args[2], BODY)
        self.assertNotIn("mention", said)

    def test_an_ops_story_wakes_ops_and_no_one_else(self):
        self.fake.add(1, "To Do", ["ops"])
        self.as_("ops").story("sc-1")
        for role in ("pm", "ux", "dev", "dev2", "bm"):
            self.assertEqual(self.queue_wakes(role), [], role)
        self.assertEqual(self.queue_wakes("ops"), ["sc-1 moved to To Do"])

    def test_a_passed_ops_pr_wakes_ops_to_merge_it(self):
        self.fake.add(1, "In Review", ["ops"])
        self.as_("ops").story("sc-1")
        store.put_prs(self.db, [pr("pass")])
        cli.refresh_work(self.db, 10_000_000)
        kinds = {(w["roles"], w["kind"]) for w in store.waiting(self.db, "ops")}
        self.assertIn(("ops", "merge"), kinds)
        self.assertFalse([w for w in store.waiting(self.db, "dev") if w["kind"] == "merge"])


class Closing(Base):
    def close(self, role, text="#346 landed the same change"):
        with mock.patch("soirely_queue.github.close") as closed, \
                mock.patch("soirely_queue.sync.sync_github"):
            said = actions.pr_close(self.as_(role), args(pr=9, text=text))
        return said, closed

    def test_ops_closes_a_developer_s_pr_and_says_why_on_it(self):
        self.fake.add(1, "Ready For QA", ["dev2"])
        store.put_pr(self.db, pr())
        said, closed = self.close("ops")
        closed.assert_called_once_with(9, "#346 landed the same change (from ops)")
        self.assertIn("closed PR #9 unmerged", said)

    def test_the_developers_close_each_other_s_but_not_another_builder_s(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, pr())
        self.close("dev")
        self.fake.add(1, "In Review", ["ops"])
        with self.assertRaisesRegex(actions.Refused, "ops's to close"):
            self.close("dev")

    def test_the_linguist_closes_a_translation_ticket_s_pr_and_a_developer_does_not(self):
        self.fake.add(1, "In Review", ["translation"])
        store.put_pr(self.db, pr())
        with self.assertRaisesRegex(actions.Refused, "l10n's to close"):
            self.close("dev")
        said, _ = self.close("l10n")
        self.assertIn("closed PR #9 unmerged", said)

    def test_no_close_without_a_reason_or_of_a_merged_pr(self):
        self.fake.add(1, "In Review", ["ops"])
        store.put_pr(self.db, pr())
        with self.assertRaisesRegex(actions.Refused, "say why"):
            self.close("ops", text=" ")
        store.put_pr(self.db, dict(pr(), state="merged"))
        with self.assertRaisesRegex(actions.Refused, "is merged"):
            self.close("ops")

    def test_a_role_that_builds_nothing_closes_nothing(self):
        store.put_pr(self.db, pr())
        with self.assertRaisesRegex(actions.Refused, "lead may not pr-close"):
            self.close("lead")


BODY = ("## Description\n\nWhat it did.\n\n## Risks\n\n- the old one\n\n## References\n\n"
        "sc-1\n\n## Evidence of work\n\nTests.\n\n## Next Steps\n\nNone.\n")


class EditingABody(Base):
    def setUp(self):
        super().setUp()
        edited = mock.patch("soirely_queue.github.edit_body")
        self.edited = edited.start()
        self.addCleanup(edited.stop)

    def live(self, state="OPEN"):
        return {"headRefOid": HEAD, "state": state, "body": BODY, "story_id": 1,
                "mergeCommit": None}

    def edit(self, role, section="Risks", text="- the new one", state="OPEN"):
        with mock.patch("soirely_queue.github.live", return_value=self.live(state)), \
                mock.patch("soirely_queue.sync.sync_github") as synced, \
                mock.patch("soirely_queue.github.merge") as merged:
            said = actions.pr_edit(self.as_(role), args(pr=9, section=section, text=text))
        merged.assert_not_called()
        synced.assert_not_called()
        return said

    def refused(self, why, role="ops", **kw):
        with self.assertRaisesRegex(actions.Refused, why):
            self.edit(role, **kw)
        self.edited.assert_not_called()

    def test_a_new_section_names_other_stories_unlinked(self):
        self.fake.add(1, "In Review", ["dev2"])
        said = self.edit("dev2", text="- sc-1 and sc-28982")
        self.edited.assert_called_once_with(
            9, BODY.replace("- the old one", "- sc-1 and sc\u201128982"))
        self.assertIn("1 mention of other stories", said)

    def add(self, body, section, text="New."):
        self.fake.add(1, "In Review", ["dev2"])
        live = dict(self.live(), body=body)
        with mock.patch("soirely_queue.github.live", return_value=live):
            said = actions.pr_edit(self.as_("dev2"), args(pr=9, section=section, text=text))
        return said, self.edited.call_args[0][1]

    def test_an_empty_body_fills_in_house_order(self):
        body = ""
        for name in ("Next steps", "Risks", "Description"):
            said, body = self.add(body, name)
        self.assertIn("added Description", said)
        self.assertEqual(body, "# Description\n\nNew.\n\n# Risks\n\nNew.\n\n# Next Steps\n\nNew.\n")

    def test_a_section_goes_after_the_nearest_earlier_one_and_keeps_every_byte(self):
        body = "Top.\r\n\r\n# Description\r\n\r\nDid.\r\n\r\n## Sub\r\n\r\nx\r\n\r\n# Next Steps\r\n\r\nNone."
        said, new = self.add(body, "Evidence")
        self.assertIn("added Evidence of work", said)
        self.assertEqual(new, "Top.\r\n\r\n# Description\r\n\r\nDid.\r\n\r\n## Sub\r\n\r\nx\r\n\r\n"
                              "# Evidence of work\r\n\r\nNew.\r\n\r\n# Next Steps\r\n\r\nNone.")

    def test_with_none_before_it_the_section_precedes_the_first_heading(self):
        _, new = self.add("Top.\n# Next Steps\n\nNone.\n", "Risks")
        self.assertEqual(new, "Top.\n\n# Risks\n\nNew.\n\n# Next Steps\n\nNone.\n")

    def test_a_body_with_text_and_no_headings_gets_it_after(self):
        _, new = self.add("Just text.", "Description")
        self.assertEqual(new, "Just text.\n\n# Description\n\nNew.\n")

    def test_names_that_cannot_be_added_are_refused(self):
        for body, section, why in (
                ("", "Summary", "no heading matches Summary; the body has: no headings; pr-edit "
                                "can add Description, Risks, References, Evidence of work or "
                                "Next Steps"),
                ("", "R", "R matches Risks and References"),
                ("#### Risks\n\nx\n", "Risks", "Risks is at level 4")):
            with self.assertRaisesRegex(actions.Refused, why):
                self.add(body, section)
        self.edited.assert_not_called()

    def test_a_heading_already_in_the_body_is_replaced_not_added(self):
        said, new = self.add("# Risks long\n\nold\n", "Risks")
        self.assertIn("replaced Risks long", said)
        self.assertEqual(new, "# Risks long\n\nNew.\n")

    def test_an_added_section_reads_back_at_once(self):
        without = BODY.replace("## Risks\n\n- the old one\n\n", "")
        store.put_pr(self.db, dict(pr("pass"), body=without))
        _, new = self.add(without, "Risks")
        stored = store.pr(self.db, 9)
        self.assertEqual(stored["body"], new)
        self.assertEqual(text.find(stored["body"], "Risks")[2], "New.")
        self.assertEqual(stored["lead"], pr("pass")["lead"])

    def test_one_section_changes_and_reads_back_at_once(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, dict(pr("pass"), body=BODY))
        said = self.edit("dev2", section="risks")
        new = BODY.replace("- the old one", "- the new one")
        self.edited.assert_called_once_with(9, new)
        self.assertIn("PR #9: replaced Risks", said)
        self.assertEqual(store.pr(self.db, 9)["body"], new)
        self.assertEqual(store.pr(self.db, 9)["lead"], pr("pass")["lead"])
        self.assertEqual(self.state(1), "In Review")

    def test_a_closed_body_is_not_corrected(self):
        self.fake.add(1, "Done", ["ops"])
        self.refused("closed unmerged", state="CLOSED")

    def test_a_merged_body_is_corrected(self):
        self.fake.add(1, "Done", ["ops"])
        self.edit("ops", state="MERGED")
        self.edited.assert_called_once_with(9, BODY.replace("- the old one", "- the new one"))

    def test_an_unknown_name_changes_nothing(self):
        self.fake.add(1, "In Review", ["ops"])
        self.refused("no heading matches Design; the body has: Description; Risks; References; "
                     "Evidence of work; Next Steps", section="Design")

    def test_a_name_matching_two_headings_changes_nothing(self):
        self.fake.add(1, "In Review", ["ops"])
        self.refused("2 headings match R", section="R")

    def test_empty_text_changes_nothing(self):
        self.fake.add(1, "In Review", ["ops"])
        self.refused("the new text is empty", text=" \n")

    def test_text_with_its_own_heading_changes_nothing(self):
        self.fake.add(1, "In Review", ["ops"])
        self.refused("brings its own heading", text="## Risks\n- x")

    def test_another_builder_s_pr_is_refused_with_whose_it_is(self):
        self.fake.add(1, "In Review", ["translation"])
        self.refused("l10n's to edit", role="dev")

    def test_a_role_that_builds_nothing_edits_nothing(self):
        self.fake.add(1, "In Review", ["dev3"])
        for role in ("lead", "pm", "qa"):
            self.refused(f"{role} may not pr-edit", role=role)

    def test_whoever_may_close_it_may_edit_it(self):
        self.fake.add(1, "In Review", ["translation"])
        self.edit("l10n")
        self.edit("ops")
        self.fake.add(1, "In Review", ["dev3"])
        self.edit("dev")
        self.assertEqual(self.edited.call_count, 3)


class PermissionAsks(Base):
    def setUp(self):
        super().setUp()
        self.fake.add(4992, "Backlog", [])
        patch = mock.patch("soirely_queue.actions.this_machine", return_value="tolu-mac")
        patch.start()
        self.addCleanup(patch.stop)

    def ask(self, role="qa2", rule="Bash(xcrun simctl boot:*)"):
        return actions.permission_ask(self.as_(role), args(
            rule=rule, for_="booting the simulator for sc-3132", without="no iOS QA here"))

    def test_an_ask_posts_the_five_parts_with_no_tag(self):
        said = self.ask()
        self.assertEqual(self.fake.comments[-1], (4992, "\n".join([
            "Permission ask (from qa2)", "Machine: tolu-mac", "Rule: Bash(xcrun simctl boot:*)",
            "For: booting the simulator for sc-3132", "Without it: no iOS QA here"])))
        self.assertIn("Don't wait", said)
        cli.refresh_work(self.db, 10_000_000)
        self.assertEqual([w for w in store.waiting(self.db, "pm") if w["kind"] == "inbox"], [])

    def test_the_same_rule_is_not_asked_twice_and_the_answer_is_given(self):
        self.ask()
        self.fake.comment(4992, "No: use the Android emulator instead.", parent_id=1)
        with self.assertRaisesRegex(actions.Refused, "owner answered: No: use the Android"):
            self.ask(role="qa3")

    def test_a_rule_must_be_a_rule(self):
        with self.assertRaisesRegex(actions.Refused, "not a permission rule"):
            self.ask(rule="sudo everything")

    def test_an_mcp_server_rule_is_asked_for(self):
        self.ask(rule="mcp__playwright")
        self.assertEqual(self.fake.comments[-1][0], 4992)
        self.assertIn("Rule: mcp__playwright", self.fake.comments[-1][1])

    def test_nobody_merges_a_change_to_the_granted_rules(self):
        self.fake.add(1, "In Review", ["ops"])
        store.put_pr(self.db, pr("pass"))
        with mock.patch("soirely_queue.github.live", return_value={
                "headRefOid": HEAD, "mergeable": "MERGEABLE", "draft": False}), \
                mock.patch("soirely_queue.github.files",
                           return_value=[("tools/queue/permissions.json", 1, 0)]), \
                mock.patch("soirely_queue.github.merge") as merged, \
                mock.patch("soirely_queue.sync.sync_github"), \
                self.assertRaisesRegex(actions.Refused, "only the owner merges it"):
            actions.merge(self.as_("ops"), args(pr=9, text=None))
        merged.assert_not_called()



class FinishedStories(Base):
    def test_a_comment_on_a_done_story_says_who_it_wakes(self):
        self.fake.add(1, "Done", ["dev3"])
        said = actions.comment(self.as_("l10n"), args(story="sc-1", to="dev", untagged=False,
                                                     reply_to=None, files=None, text="Fix the test."))
        self.assertIn("which is Done: it wakes dev3", said)
        self.assertIn("new one", said)

    def test_a_dev_comment_on_a_done_ops_story_says_it_wakes_ops(self):
        self.fake.add(1, "Done", ["ops"])
        said = actions.comment(self.as_("lead"), args(story="sc-1", to="dev", untagged=False,
                                                     reply_to=None, files=None, text="Fix it."))
        self.assertIn("which is Done: it wakes ops", said)

    def test_a_comment_on_a_done_story_says_its_files_went_up(self):
        self.fake.add(1, "Done", ["dev3"])
        said = actions.comment(self.as_("qa3"), args(story="sc-1", to="dev", untagged=False,
                                                     reply_to=None, files=["a.png", "b.png"],
                                                     text="Still broken."))
        self.assertEqual(self.fake.uploads, [(1, ["a.png", "b.png"])])
        self.assertIn("on sc-1 with 2 files, which is Done: it wakes dev3", said)

    def test_a_tagged_comment_on_an_archived_story_is_refused(self):
        self.fake.add(1, "Done", ["dev3"])
        self.fake.raw[1]["archived"] = True
        with self.assertRaisesRegex(actions.Refused, "archived, so a comment there wakes nobody"):
            actions.comment(self.as_("l10n"), args(story="sc-1", to="dev3", untagged=False,
                                                  reply_to=None, files=None, text="Still there?"))
        actions.comment(self.as_("ops"), args(story="sc-1", to=None, untagged=True,
                                             reply_to=None, files=None, text="Closed PR #498."))
        self.assertEqual(len(self.fake.comments), 1)

    def test_a_pr_on_an_archived_story_is_its_builders_to_close(self):
        self.fake.add(1, "Done", ["dev2"])
        self.fake.raw[1]["archived"] = True
        store.put_pr(self.db, pr())
        with mock.patch("soirely_queue.github.close") as close, \
                mock.patch("soirely_queue.sync.sync_github"):
            actions.pr_close(self.as_("dev2"), args(pr=9, text="sc-1 is archived"))
        close.assert_called_once_with(9, "sc-1 is archived (from dev2)")


DESIGN = "ux/sc-1-sign-in"
DEMO_FILES = [("apps/mobile/src/demo/SignIn.tsx", 40, 0), ("apps/mobile/app/demo/sign-in.tsx", 9, 0)]
WEB_DEMO_FILES = [("apps/web/src/demo/EventsBoard.tsx", 60, 0), ("apps/web/src/demo/Demo.tsx", 4, 1)]


def design(verdict=None, branch=DESIGN, **kw):
    return dict(pr(verdict, **kw), branch=branch)


class DesignPullRequests(Base):
    """The designer builds a story's boards in the design demos on a ux/ branch, opens and
    merges its pull request itself after the lead's pass, and the story keeps its state."""

    STATES = ("Needs Design", "Ready For Dev", "In Progress", "In Review", "Passed Code Review",
              "Ready For QA", "Done")

    def live(self, mergeable="MERGEABLE", head=HEAD):
        return {"headRefOid": head, "mergeable": mergeable, "mergeStateStatus": "CLEAN",
                "mergeCommit": "m" * 40, "state": "OPEN", "body": BODY, "story_id": 1,
                "branch": DESIGN}

    def merge(self, role="ux", files=DEMO_FILES, live=None):
        with mock.patch("soirely_queue.github.live", return_value=live or self.live()), \
                mock.patch("soirely_queue.github.files", return_value=files), \
                mock.patch("soirely_queue.github.merge") as merged, \
                mock.patch("soirely_queue.sync.sync_github"):
            try:
                return actions.merge(self.as_(role), args(pr=9, text=None)), merged
            except actions.Refused:
                merged.assert_not_called()
                raise

    def test_the_designer_may_run_its_pull_request_commands(self):
        for command in ("pr-create", "pr-reply", "pr-edit", "pr-close", "merge", "rerun"):
            self.assertTrue(roles.may("ux", command), command)
            self.assertIn(command, cli.role_parser("ux").commands, command)
        for command in ("review", "resolve", "to-qa"):
            self.assertFalse(roles.may("ux", command), command)

    def test_the_designer_is_refused_on_any_branch_but_its_own(self):
        self.fake.add(1, "In Review", ["dev2"])
        thread = {"id": "T1", "resolved": False, "path": "a", "line": 1,
                  "comments": [{"id": 5, "at": "t", "text": "should: x"}]}
        store.put_pr(self.db, dict(pr("pass", threads=[thread]), branch="feature/sc-1/thing"))
        why = "ux may {} only on a ux/sc-N-<slug> branch.*PR #9 is on feature/sc-1/thing"
        with mock.patch("soirely_queue.github.live",
                        return_value=dict(self.live(), branch="feature/sc-1/thing")), \
                mock.patch("soirely_queue.github.merge") as merged, \
                mock.patch("soirely_queue.github.reply") as replied, \
                mock.patch("soirely_queue.github.close") as closed, \
                mock.patch("soirely_queue.github.edit_body") as edited, \
                mock.patch("soirely_queue.github.rerun_failed") as reran, \
                mock.patch("soirely_queue.github.create_pr") as created:
            for command, call in (
                    ("merge", lambda c: actions.merge(c, args(pr=9, text=None))),
                    ("pr-reply", lambda c: actions.pr_reply(c, args(pr=9, comment=5, text="x"))),
                    ("pr-close", lambda c: actions.pr_close(c, args(pr=9, text="why"))),
                    ("pr-edit", lambda c: actions.pr_edit(c, args(pr=9, section="Risks",
                                                                  text="- new"))),
                    ("rerun", lambda c: actions.rerun(c, args(pr=9, run=None)))):
                with self.assertRaisesRegex(actions.Refused, why.format(command)):
                    call(self.as_("ux"))
            with self.assertRaisesRegex(actions.Refused, "ux may pr-create only on a ux/"):
                actions.pr_create(self.as_("ux"), args(head="feature/sc-1/thing", title="t",
                                                       text=BODY, draft=False))
            with self.assertRaisesRegex(actions.Refused, "names no story"):
                actions.pr_create(self.as_("ux"), args(head="ux/sign-in", title="t", text=BODY,
                                                       draft=False))
            with self.assertRaisesRegex(actions.Refused, "by pull request number"):
                actions.rerun(self.as_("ux"), args(pr=None, run=5))
        for called in (merged, replied, closed, edited, reran, created):
            called.assert_not_called()

    def test_the_designer_works_its_own_ux_branch(self):
        self.fake.add(1, "Ready For Dev", ["dev2"])
        thread = {"id": "T1", "resolved": False, "path": "a", "line": 1,
                  "comments": [{"id": 5, "at": "t", "text": "should: x"}]}
        store.put_pr(self.db, design(threads=[thread]))
        failed = [{"bucket": "fail", "link": "https://github.com/o/n/actions/runs/5/job/6"}]
        with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                mock.patch("soirely_queue.github.create_pr", return_value="u") as created, \
                mock.patch("soirely_queue.github.reply") as replied, \
                mock.patch("soirely_queue.github.edit_body") as edited, \
                mock.patch("soirely_queue.github.close") as closed, \
                mock.patch("soirely_queue.github.pr_checks", return_value=failed), \
                mock.patch("soirely_queue.github.rerun_failed") as reran, \
                mock.patch("soirely_queue.sync.sync_github"):
            ux = self.as_("ux")
            actions.pr_create(ux, args(head=DESIGN, title="t", text=BODY, draft=False))
            actions.pr_reply(ux, args(pr=9, comment=5, text="Fixed in abc."))
            actions.pr_edit(ux, args(pr=9, section="Risks", text="- the demo only"))
            actions.rerun(ux, args(pr=9, run=None))
            actions.pr_close(ux, args(pr=9, text="drawn again in #10"))
        created.assert_called_once()
        replied.assert_called_once_with("owner", "repo", 9, 5, "Fixed in abc. (from ux)")
        edited.assert_called_once()
        reran.assert_called_once_with("5")
        closed.assert_called_once_with(9, "drawn again in #10 (from ux)")
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_a_design_merge_with_a_file_outside_the_demo_is_refused_and_names_each(self):
        self.fake.add(1, "Ready For Dev", ["dev2"])
        store.put_pr(self.db, design("pass"))
        stray = DEMO_FILES + [("apps/mobile/src/ui/Button.tsx", 1, 1),
                              ("apps/mobile/app/(auth)/sign-in.tsx", 2, 0)]
        with self.assertRaisesRegex(actions.Refused, "changes only the design demos.*"
                                    r"apps/mobile/src/ui/Button.tsx, apps/mobile/app/\(auth\)"
                                    ) as refused:
            self.merge(files=stray)
        self.assertNotIn("SignIn.tsx", str(refused.exception))
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_a_design_merge_with_only_demo_files_merges_at_the_head_and_leaves_the_story(self):
        for state in self.STATES:
            self.fake.add(1, state, ["dev2"])
            store.put_pr(self.db, design("pass"))
            said, merged = self.merge()
            merged.assert_called_once_with(9, HEAD)
            self.assertEqual(self.state(1), state)
            self.assertIn(f"stays {state}, and no tester is told", said)
            self.assertEqual(self.fake.comments, [], state)

    def test_a_design_merge_of_the_web_demo_merges(self):
        self.fake.add(1, "Ready For Dev", ["dev2"])
        store.put_pr(self.db, design("pass"))
        said, merged = self.merge(files=DEMO_FILES + WEB_DEMO_FILES)
        merged.assert_called_once_with(9, HEAD)
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_a_design_merge_that_also_changes_a_web_route_is_refused(self):
        self.fake.add(1, "Ready For Dev", ["dev2"])
        store.put_pr(self.db, design("pass"))
        with self.assertRaisesRegex(actions.Refused, "changes only the design demos.*"
                                    "apps/web/src/routes/host/Events.tsx") as refused:
            self.merge(files=WEB_DEMO_FILES + [("apps/web/src/routes/host/Events.tsx", 3, 1)])
        self.assertNotIn("EventsBoard.tsx", str(refused.exception))
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_a_design_merge_keeps_every_other_guard(self):
        self.fake.add(1, "Ready For Dev", ["dev2"])
        held = {"resolved": False, "comments": []}
        for stored, live, why in (
                (design(), None, "no lead pass covers the head"),
                (design("back"), None, "no lead pass covers the head"),
                (design("pass", at=OLD), None, "no lead pass covers the head"),
                (design("pass"), self.live(head="d" * 40), "no lead pass covers the head"),
                (dict(design("pass"), checks="red"), None, "checks are red"),
                (design("pass", threads=[held]), None, "1 review threads are open"),
                (design("pass"), self.live("CONFLICTING"), "Merge origin/main"),
                (dict(design("pass"), state="merged"), None, "PR #9 is merged")):
            store.put_pr(self.db, stored)
            with self.assertRaisesRegex(actions.Refused, why):
                self.merge(live=live)
        store.put_pr(self.db, design("pass"))
        with self.assertRaisesRegex(actions.Refused, "permissions.json"):
            self.merge(files=[("tools/queue/permissions.json", 1, 0)])
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_no_other_role_merges_a_design_pull_request(self):
        for state in ("In Review", "Passed Code Review"):
            self.fake.add(1, state, ["dev2"])
            store.put_pr(self.db, design("pass"))
            for role in ("dev2", "dev", "ops", "l10n"):
                with self.assertRaisesRegex(actions.Refused, "the designer's: ux merges it"):
                    self.merge(role)
            store.put_pr(self.db, dict(design("pass"), state="merged", merge_sha="m" * 40))
            with self.assertRaisesRegex(actions.Refused, "ux merges it"):
                self.merge("dev2")
            self.assertEqual(self.state(1), state)
            self.assertEqual(self.fake.comments, [])

    def test_the_leads_pass_on_a_design_pr_leaves_the_story_and_tells_no_tester(self):
        for state in ("In Progress", "In Review", "Passed Code Review", "Ready For Dev"):
            self.fake.add(1, state, ["dev2"])
            store.put_pr(self.db, design())
            with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                    mock.patch("soirely_queue.github.post_review", return_value={}) as post, \
                    mock.patch("soirely_queue.sync.sync_github"):
                actions.review(self.as_("lead"), args(pr=9, verdict="pass", findings=None,
                                                      qa=None, text="summary"))
            self.assertEqual(self.state(1), state)
            self.assertEqual(self.fake.comments, [], state)
            passed = github.verdict({"body": post.call_args.args[4]})
            self.assertEqual(passed, {"verdict": "pass", "sha": HEAD})
            store.put_pr(self.db, design(passed["verdict"], at=passed["sha"]))
            said, merged = self.merge()
            merged.assert_called_once_with(9, HEAD)
            self.assertEqual(self.state(1), state)

    def test_the_leads_findings_on_a_design_pr_go_to_the_designer_and_leave_the_story(self):
        for state in ("In Review", "Passed Code Review", "Needs Design"):
            self.fake.add(1, state, ["dev2"])
            store.put_pr(self.db, design())
            told = len(self.fake.comments)
            with mock.patch("soirely_queue.github.live", return_value=self.live()), \
                    mock.patch("soirely_queue.github.post_review", return_value={}) as post, \
                    mock.patch("soirely_queue.sync.sync_github"), \
                    mock.patch("soirely_queue.actions.findings",
                               return_value=[{"path": "apps/mobile/src/demo/SignIn.tsx",
                                              "line": 1, "blocking": True, "body": "b"}]):
                actions.review(self.as_("lead"), args(pr=9, verdict="back", findings="f",
                                                      qa=None, text="summary"))
            self.assertEqual(self.state(1), state)
            self.assertEqual(len(self.fake.comments), told + 1)
            said = self.fake.comments[-1][1]
            self.assertTrue(said.startswith("[ux] (from lead)"), said)
            self.assertIn("the lead is woken by the push", said)
            self.assertEqual(github.verdict({"body": post.call_args.args[4],
                                             "commit": {"oid": HEAD}})["verdict"], "back")

    def test_an_open_design_pr_never_holds_the_developers_handover(self):
        self.fake.add(1, "Passed Code Review", ["dev2"])
        store.put_pr(self.db, dict(pr("pass"), branch="feature/sc-1/thing"))
        store.put_pr(self.db, dict(design(), number=10))
        with mock.patch("soirely_queue.github.live",
                        return_value=dict(self.live(), branch="feature/sc-1/thing")), \
                mock.patch("soirely_queue.github.merge") as merged, \
                mock.patch("soirely_queue.sync.sync_github"):
            said = actions.merge(self.as_("dev2"), args(pr=9, text=None))
        merged.assert_called_once_with(9, HEAD)
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertIn("QA is told", said)

    def test_to_qa_hands_over_the_developers_merge_not_the_designers(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, {**pr("pass"), "branch": "feature/sc-1/thing", "state": "merged",
                               "merge_sha": "m" * 40})
        store.put_pr(self.db, {**design("pass"), "number": 10, "state": "merged",
                               "merge_sha": "u" * 40})
        actions.to_qa(self.as_("dev2"), args(story="sc-1", text=None))
        self.assertEqual(self.state(1), "Ready For QA")
        self.assertIn("PR #9 merged as " + "m" * 40, self.fake.comments[-1][1])

    def test_a_design_pr_is_the_designers_to_close_or_ops(self):
        self.fake.add(1, "In Review", ["dev2"])
        store.put_pr(self.db, design())
        with mock.patch("soirely_queue.github.close") as closed, \
                mock.patch("soirely_queue.sync.sync_github"):
            with self.assertRaisesRegex(actions.Refused, "ux's to close"):
                actions.pr_close(self.as_("dev2"), args(pr=9, text="why"))
            actions.pr_close(self.as_("ops"), args(pr=9, text="stranded"))
        closed.assert_called_once_with(9, "stranded (from ops)")

    def test_red_checks_and_findings_on_a_design_pr_wake_the_designer_not_the_developer(self):
        self.fake.add(1, "In Progress", ["dev2"])
        self.as_("dev2").story("sc-1")
        unanswered = {"id": "T1", "resolved": False, "path": "a", "line": 1,
                      "comments": [{"id": 5, "at": "t", "text": "blocking: x (from lead)"}]}
        for stored, kind in ((dict(design(), checks="red"), "checks-red"),
                             (design("pass", threads=[unanswered]), "answer-threads"),
                             (design("pass"), "merge")):
            store.put_prs(self.db, [stored])
            cli.refresh_work(self.db, 10_000_000)
            self.assertIn(kind, {w["kind"] for w in store.waiting(self.db, "ux")}, kind)
            self.assertFalse([w for w in store.waiting(self.db, "dev2") if w["pr"] == 9], kind)

    def test_the_lead_is_woken_for_a_design_pr_whatever_its_storys_state(self):
        for n, state in enumerate(self.STATES, 1):
            self.fake.add(n, state, ["dev2"])
            self.as_("lead").story(f"sc-{n}")
        store.put_prs(self.db, [dict(design(), number=20 + n, story_id=n,
                                     branch=f"ux/sc-{n}-boards")
                                for n in range(1, len(self.STATES) + 1)])
        cli.refresh_work(self.db, 10_000_000)
        reviews = {w["pr"] for w in store.waiting(self.db, "lead") if w["kind"] == "review"}
        # The story In Review still has no pull request of its own, and is flagged as one.
        self.assertEqual(reviews, set(range(21, 21 + len(self.STATES))) | {None})


class DesignReview(Base):
    MERGED = ("# Design\n**Demo:** `Pill` (`/demo/pill`) · PR #9")

    def walk(self, *steps):
        for role, state in steps:
            actions.move(self.as_(role), args(story="sc-1", state=state))
            self.assertEqual(self.state(1), state)

    def woken(self, role):
        return [w["kind"] for w in store.waiting(self.db, role) if w["kind"] not in ("pick", "sweep")]

    def test_a_story_goes_through_both_reviews_and_back_from_each(self):
        self.fake.add(1, "Needs Design")
        self.walk(("ux", "In Design"), ("ux", "Design Review"), ("uxr", "Design Failed"),
                  ("ux", "In Design"), ("ux", "Design Review"), ("uxr", "Design Passed"),
                  ("ux", "In Demo"), ("ux", "Demo Review"), ("demo", "Demo Failed"),
                  ("ux", "In Demo"), ("ux", "Demo Review"), ("demo", "Demo Passed"))

    def test_the_designer_never_passes_its_own_work(self):
        self.fake.add(1, "Design Review")
        self.fake.add(2, "Demo Review")
        for story, state in (("sc-1", "Design Passed"), ("sc-2", "Demo Passed")):
            with self.assertRaisesRegex(actions.Refused, "ux never moves a story to"):
                actions.move(self.as_("ux"), args(story=story, state=state))

    def test_each_reviewer_only_comments_and_gives_its_own_verdict(self):
        for role, stage in (("uxr", "Design"), ("demo", "Demo")):
            self.assertEqual({command for command, allowed in roles.MAY.items()
                              if role in allowed}, {"comment", "note", "checkpoint", "permission-ask", "move"})
            self.assertEqual(roles.MOVES[role], {f"{stage} Passed": (f"{stage} Review",),
                                                 f"{stage} Failed": (f"{stage} Review",)})

    def test_an_undrawn_story_does_not_skip_its_design_review(self):
        self.fake.add(1, "Needs Design")
        with self.assertRaisesRegex(actions.Refused, "send it to Design Review first"):
            actions.move(self.as_("ux"), args(story="sc-1", state="In Demo"))
        store.put_prs(self.db, [dict(design(), story_id=1)])
        self.walk(("ux", "In Demo"))

    def test_a_round_wakes_its_reviewer_once_and_the_verdict_wakes_the_designer_once(self):
        for n, (role, drawn, stage) in enumerate((("uxr", "In Design", "Design"),
                                                  ("demo", "In Demo", "Demo")), 1):
            with self.subTest(role):
                self.fake.add(n, drawn)
                asked = actions.comment(self.as_("ux"), args(
                    story=f"sc-{n}", to=role, reply_to=None, untagged=False, files=None,
                    text="Review R1"))
                self.assertIn("posted", asked)
                actions.move(self.as_("ux"), args(story=f"sc-{n}", state=f"{stage} Review"))
                cli.refresh_work(self.db, 10_000_000)
                self.assertEqual(self.woken(role), ["story"])
                actions.comment(self.as_(role), args(
                    story=f"sc-{n}", to=None, untagged=True, files=None, text="**Hold** R1.",
                    reply_to=self.fake.raw[n]["comments"][0]["id"]))
                actions.move(self.as_(role), args(story=f"sc-{n}", state=f"{stage} Failed"))
                cli.refresh_work(self.db, 10_000_060)
                self.assertEqual(self.woken(role), [])
                self.assertEqual(self.woken("ux"), ["story"] * n)

    def passed(self, state="Demo Passed", demo="merged"):
        self.fake.add(1, state)
        self.fake.raw[1]["description"] += "\n\n" + self.MERGED
        self.as_("ux").story("sc-1")
        store.put_prs(self.db, [dict(design(), number=9, story_id=1, state=demo)])
        live = {"state": "MERGED" if demo == "merged" else "OPEN"}
        with mock.patch("soirely_queue.github.live", return_value=live):
            return actions.hand_over_demos(self.as_("runner"))

    def test_a_passed_demo_goes_to_the_developers_once_merged(self):
        self.assertEqual(self.passed(), [1])
        self.assertEqual(self.state(1), "Ready For Dev")

    def test_a_passed_demo_waits_for_its_merge(self):
        self.assertEqual(self.passed(demo="open"), [])
        self.assertEqual(self.state(1), "Demo Passed")

    def test_a_merged_demo_the_design_lead_has_not_passed_stays(self):
        for state in ("In Demo", "Demo Review", "Demo Failed"):
            self.assertEqual(self.passed(state), [])
            self.assertEqual(self.state(1), state)


class CounselMarketingAndStudio(Base):
    def may(self, role):
        return {command for command, allowed in roles.MAY.items() if role in allowed}

    def test_counsel_and_marketing_comment_and_amend_and_nothing_more(self):
        for role in ("legal", "mkt"):
            self.assertEqual(self.may(role), {"comment", "note", "checkpoint", "permission-ask", "edit"})

    def test_the_studio_comments_and_nothing_more(self):
        self.assertEqual(self.may("studio"), {"comment", "note", "checkpoint", "permission-ask"})

    def test_none_of_them_moves_a_story_and_each_has_its_own_skill(self):
        for role in ("legal", "mkt", "studio"):
            self.assertNotIn(role, roles.MOVES)
            self.assertEqual(roles.invoke(role), f"/{roles.ROLES[role]['skill']}")

    def test_counsel_and_marketing_add_a_dated_section_and_replace_nothing(self):
        for role in roles.DATED_ONLY:
            with self.assertRaisesRegex(actions.Refused, "adds a dated section"):
                actions.edit(self.as_(role), args(targets=["sc-1"], section="AC", dated=None,
                                                  replace=None, with_=None, dry=False,
                                                  text="x"))
            with self.assertRaisesRegex(actions.Refused, "adds a dated section"):
                actions.edit(self.as_(role), line_edit(["sc-1"], "a", "b"))

    def test_a_dated_section_from_counsel_is_added(self):
        self.fake.add(1, "Waiting On Owner")
        said = actions.edit(self.as_("legal"), args(targets=["sc-1"], section=None,
                                                    dated="Decided, 10 Dec (owner)",
                                                    replace=None, with_=None, dry=False,
                                                    text="The owner accepted it."))
        self.assertIn("added Decided, 10 Dec (owner)", said)
        self.assertIn("- works", self.fake.raw[1]["description"])

    def test_the_legal_sweep_matches_whole_words(self):
        from soirely_queue import digests
        page = {"name": "Pricing page shows the founding offer in a message", "epic": "Site"}
        age = {"name": "Sign-up asks for a minimum age", "epic": "Accounts"}
        self.assertFalse(digests.mentions(page, digests.LEGAL_WORDS))
        self.assertTrue(digests.mentions(age, digests.LEGAL_WORDS))
