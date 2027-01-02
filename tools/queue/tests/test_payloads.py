import unittest
from unittest import mock

from soirely_queue import payloads
from soirely_queue import text as T


class Lines:
    def __init__(self, role):
        self.role = role
        self.lines = []

    def add(self, *lines):
        self.lines.extend(lines)


def ticket(labels=("translation",)):
    return {"id": 9, "state": "In Progress", "labels": list(labels)}


def pr(branch):
    return {"number": 40, "branch": branch, "story_id": 9}


class Merge(unittest.TestCase):
    def render(self, role, story, pull, mergeable="MERGEABLE"):
        p = Lines(role)
        with mock.patch.object(payloads.github, "live", return_value={"mergeable": mergeable}), \
                mock.patch.object(payloads.V, "pr_status"):
            payloads.merge(p, pull, story, {"id": 5})
        return " ".join(p.lines)

    def test_the_linguist_merges_its_own_and_then_hands_the_ticket_to_qa(self):
        said = self.render("l10n", ticket(), pr("l10n/sc-9"))
        self.assertIn("merges it once it changes only locale files", said)
        self.assertNotIn("moves the story to Ready For QA", said)

    def test_a_developers_side_pr_on_a_ticket_is_the_developers_to_merge(self):
        said = self.render("dev", ticket(), pr("fix/sc-9/test-wording"))
        self.assertIn("so the merge is still yours", said)
        self.assertNotIn("moves the story to Ready For QA", said)

    def test_any_other_pr_merges_and_hands_its_story_to_qa(self):
        said = self.render("dev", ticket(labels=()), pr("feature/sc-9/x"))
        self.assertIn("moves the story to Ready For QA", said)

    def test_the_designers_pr_merges_from_the_demo_area_and_leaves_the_story(self):
        said = self.render("ux", ticket(labels=("dev2",)), pr("ux/sc-9-sign-in"))
        self.assertIn("once it changes only apps/mobile/src/demo/, apps/mobile/app/demo/, apps/web/src/demo/", said)
        self.assertIn("sc-9 stays In Progress and no tester is told", said)
        self.assertNotIn("moves the story to Ready For QA", said)

    def test_the_designer_merging_a_demo_only_story_s_demo_is_told_to_send_it_to_review(self):
        drawn = dict(ticket(labels=("demo only",)), state="Needs Design")
        said = self.render("ux", drawn, pr("ux/sc-9-sign-in"))
        self.assertIn("once its demo is whole, move it to In Demo and send it to Demo Review", said)

    def test_a_conflicting_linguist_pr_is_told_of_no_lead_review(self):
        said = self.render("l10n", ticket(), pr("l10n/sc-9"), mergeable="CONFLICTING")
        self.assertIn("Merge origin/main into the branch and push", said)
        self.assertNotIn("lead", said)
        self.assertIn("lead reviews the new head",
                      self.render("dev", ticket(labels=()), pr("feature/sc-9/x"), "CONFLICTING"))


class Conflict(unittest.TestCase):
    def test_it_says_to_merge_main_in_and_that_the_push_voids_the_pass(self):
        p = Lines("dev2")
        with mock.patch.object(payloads.V, "pr_status"):
            payloads.conflict(p, pr("feature/sc-9/x"), ticket(labels=()), {"id": 5})
        said = " ".join(p.lines)
        self.assertIn("on feature/sc-9/x: `git fetch origin && git merge origin/main`", said)
        self.assertIn("by merging, not by rebasing", said)
        self.assertIn("`--force-with-lease`, never `--force`", said)
        self.assertNotIn("Never rebase or force-push", said)
        self.assertIn("A push after a pass voids it, and the lead reviews the new head", said)
        self.assertIn("sq dev2 done 5", said)

    def test_a_linguist_is_told_the_green_checks_wake_it_and_nothing_of_a_lead(self):
        p = Lines("l10n")
        with mock.patch.object(payloads.V, "pr_status"):
            payloads.conflict(p, pr("l10n/sc-9"), ticket(), {"id": 5})
        said = " ".join(p.lines)
        self.assertIn("The green checks on the new head wake you to merge", said)
        self.assertNotIn("lead", said)


class Review(unittest.TestCase):
    def render(self, labels):
        p = Lines("lead")
        with mock.patch.multiple(payloads.V, header=mock.DEFAULT, notes=mock.DEFAULT,
                                 description=mock.DEFAULT, comments=mock.DEFAULT):
            payloads.review(p, None, {"id": 5}, ticket(labels=labels), None, {})
        return " ".join(p.lines)

    def test_with_no_pr_it_asks_whoever_builds_the_story(self):
        self.assertIn("--to ops`", self.render(("ops",)))
        self.assertIn("--to dev2`", self.render(("dev2",)))

    def test_a_design_pr_prints_the_design_section_in_full_beside_the_ac(self):
        for branch, sections in (("ux/sc-9-sign-in", (T.is_ac, T.is_design)),
                                 ("feature/sc-9/x", (T.is_ac,))):
            pull = dict(pr(branch), head_sha="b0bd492", checks="green")
            with mock.patch.object(payloads, "V") as views, \
                    mock.patch.object(payloads, "cached_diff"), \
                    mock.patch.object(payloads.W, "latest_verdict", return_value=None):
                payloads.review(Lines("lead"), None, {"id": 5}, ticket(labels=()), pull, {})
            views.description.assert_called_once_with(
                mock.ANY, mock.ANY, always=sections, only=sections, outline_rest=True)


class Owner(unittest.TestCase):
    def render(self, story_id):
        from soirely_queue import store
        db = store.connect(":memory:")
        store.put_story(db, ticket(labels=()))
        row = store.item(db, store.add_owned(db, "dev2", "rebase it on main", story_id))
        p = Lines("dev2")
        with mock.patch.object(payloads, "story_for") as story_for:
            payloads.render(p, db, row, None)
        return " ".join(p.lines), story_for.called

    def test_the_owners_words_are_the_work_with_the_story_when_it_names_one(self):
        said, with_story = self.render(9)
        self.assertIn("The owner put this in your queue from sq web:   rebase it on main", said)
        self.assertIn("dev2 done 1 --note", said)
        self.assertTrue(with_story)
        self.assertFalse(self.render(None)[1])


if __name__ == "__main__":
    unittest.main()


class FollowUp(unittest.TestCase):
    def test_a_done_storys_pr_merges_and_leaves_the_story_done(self):
        said = Merge.render(Merge(), "dev", dict(ticket(labels=()), done=True, state="Done"),
                            pr("feature/sc-9/x"))
        self.assertIn("sc-9 stays Done", said)
        self.assertNotIn("Ready For QA", said)


    def test_a_done_storys_inbox_says_it_is_done(self):
        p = Lines("dev")
        story = dict(ticket(labels=()), done=True, state="Done", description="")
        with mock.patch.object(payloads, "V"), \
                mock.patch.object(payloads.store, "prs_for_story", return_value=[]):
            payloads.inbox(p, None, {"id": 5}, story)
        said = " ".join(p.lines)
        self.assertIn("sc-9 is Done and stays Done", said)
        story.update(done=False, state="In Progress")
        p = Lines("dev")
        with mock.patch.object(payloads, "V"), \
                mock.patch.object(payloads.store, "prs_for_story", return_value=[]):
            payloads.inbox(p, None, {"id": 5}, story)
        self.assertNotIn("stays Done", " ".join(p.lines))


class StrandedList(unittest.TestCase):
    def test_each_stranded_pr_shows_its_age_story_and_step(self):
        from soirely_queue import store
        db = store.connect(":memory:")
        store.put_prs(db, [{"number": 355, "story_id": None, "state": "open", "draft": False,
                            "head_sha": "a" * 40, "title": "fix: conflicts surface",
                            "updated_at": "2026-10-21T10:00:00Z"}])
        p = Lines("ops")
        with mock.patch.object(payloads.time, "time", return_value=T.epoch("2026-10-25T12:00:00Z")):
            payloads.stranded(p, db, {"id": 5})
        said = "\n".join(p.lines)
        self.assertIn("#355 98h idle · no story · fix: conflicts surface", said)
        self.assertIn("waits on: a story (no sc-N in its branch or title)", said)
        self.assertIn("sq ops pr-close <n>", said)


class BlockingLoop(unittest.TestCase):
    def stories(self, *links):
        found = []
        for id_, blocker in ((3966, 3978), (3978, 3976), (3976, 3966)):
            found.append({"id": id_, "name": f"story {id_}", "state": "Ready For Dev",
                          "labels": [], "done": False,
                          "links": [{"verb": "blocks", "subject": blocker, "object": id_}]})
        return found

    def test_the_loop_is_named_with_each_link_and_the_command_that_removes_one(self):
        p = Lines("pm")
        with mock.patch.object(payloads.store, "stories", return_value=self.stories()):
            payloads.loop(p, None, {"id": 5, "story_id": 3966})
        said = "\n".join(p.lines)
        self.assertIn("sc-3966 [Ready For Dev] story 3966 · blocked by sc-3978", said)
        self.assertIn("sc-3976 [Ready For Dev] story 3976 · blocked by sc-3966", said)
        self.assertIn("sq pm relate sc-3978 sc-3966 --verb blocks --remove", said)

    def test_a_loop_broken_since_the_item_was_made_says_so(self):
        stories = self.stories()
        stories[0]["links"] = []
        p = Lines("pm")
        with mock.patch.object(payloads.store, "stories", return_value=stories):
            payloads.loop(p, None, {"id": 5, "story_id": 3966})
        self.assertIn("The loop is broken already", "\n".join(p.lines))


class DemoMerged(unittest.TestCase):
    def render(self, role):
        p = Lines(role)
        story = {"id": 9, "state": "Needs Design", "labels": ["demo only"]}
        with mock.patch.object(payloads.V, "header", return_value=["sc-9"]):
            payloads.demo_merged(p, None, {"id": 5}, story, None)
        return "\n".join(p.lines)

    def test_the_designer_sends_the_story_to_demo_review(self):
        self.assertIn('sq ux move sc-9 "In Demo"', self.render("ux"))

    def test_the_product_manager_sends_it_to_qa(self):
        self.assertIn('sq pm move sc-9 "Ready For QA"', self.render("pm"))


class Plan(unittest.TestCase):
    def test_the_person_comes_from_the_fingerprint_and_the_claim_is_the_body_s_last_line(self):
        story = {"id": 9, "state": "Ready For QA", "labels": [],
                 "moved_at": "2026-10-29T12:04:00Z"}
        row = {"id": 5, "fingerprint": payloads.W.plan_fingerprint(story, "@tester-one"),
               "reason": "reworded"}
        p = Lines("qa2")
        with mock.patch.object(payloads, "story_for"):
            payloads.plan(p, None, row, story)
        said = "\n".join(p.lines)
        self.assertIn("Write @tester-one's test plan", said)
        self.assertIn("comment sc-9 --to @tester-one --files", said)
        self.assertIn("qa-env.mjs --tester lan serve", said)
        self.assertIn("\nQA claim: @tester-one\nPLAN\n", said)
        self.assertNotIn("\\n", said)


class HeldBuild(unittest.TestCase):
    def render(self, role, branch):
        from soirely_queue import store
        db = store.connect(":memory:")
        store.put_story(db, {"id": 9, "state": "In Progress", "labels": ["dev1"]})
        row = {"id": 5, "kind": "held", "story_id": 9, "pr": None,
               "reason": "sc-9 is In Progress under your claim with no pull request"}
        p = Lines(role)
        with mock.patch.object(payloads, "story_for"), \
                mock.patch.object(payloads, "story_branch", return_value=branch):
            payloads.render(p, db, row, None)
        return " ".join(p.lines)

    def test_a_builder_is_told_it_is_in_progress_with_no_pr_and_the_branch(self):
        said = self.render("dev", "dev1/sc-9/x")
        self.assertIn("sc-9 is In Progress under your claim with no pull request", said)
        self.assertIn("Its branch: dev1/sc-9/x.", said)
        self.assertNotIn("no report followed", said)

    def test_a_builder_gives_back_what_it_cannot_build_with_unclaim(self):
        said = self.render("dev", None)
        self.assertIn("sq dev unclaim sc-9 [--mac]", said)
        self.assertNotIn('move sc-9 "Ready For Dev"', said)

    def test_without_a_branch_it_says_none_is_on_origin(self):
        self.assertIn("No branch of it is on origin.", self.render("dev", None))


class StoryBranch(unittest.TestCase):
    def branch(self, out):
        with mock.patch.object(payloads.subprocess, "run") as run:
            run.return_value.stdout = out
            return payloads.story_branch(9)

    def test_the_build_branch_is_named_before_a_ux_demo_branch(self):
        self.assertEqual(self.branch("origin/ux/sc-9/demo origin/dev1/sc-9/x"), "dev1/sc-9/x")

    def test_a_ux_branch_alone_is_still_named_and_none_gives_none(self):
        self.assertEqual(self.branch("origin/ux/sc-9/demo"), "ux/sc-9/demo")
        self.assertIsNone(self.branch(""))
