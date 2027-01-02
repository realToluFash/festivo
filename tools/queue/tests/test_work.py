import datetime
import unittest
from unittest import mock

from soirely_queue import roles, work
from soirely_queue import text as T

HEAD = "a" * 40
OLD = "b" * 40


def story(id_=1, state="In Review", labels=(), comments=(), moved_at="2026-10-18T10:00:00Z"):
    return {"id": id_, "name": "A story", "url": "", "state": state, "labels": list(labels),
            "epic": None, "position": 0, "moved_at": moved_at, "done": False,
            "description": "", "comments": list(comments)}


def comment(id_, text, parent=None, at=None):
    return {"id": id_, "parent": parent, "at": at or f"2026-10-18T10:{id_:02d}:00Z",
            "text": text}


def pr(number=7, story_id=1, head=HEAD, checks="green", lead=(), threads=(), state="open",
       carried=None):
    return {"number": number, "title": "", "url": "", "state": state, "draft": False,
            "branch": f"feature/sc-{story_id}/x", "story_id": story_id, "head_sha": head,
            "checks": checks, "mergeable": "mergeable", "merged_at": None, "merge_sha": None,
            "lead": list(lead), "threads": list(threads), "carried": carried}


def verdict(kind, sha, at="2026-10-18T11:00:00Z", id=1):
    return {"verdict": kind, "sha": sha, "at": at, "id": id}


def kinds(items, role=None):
    return sorted(i["kind"] for i in items if role is None or role in i["roles"])


class Header(unittest.TestCase):
    def test_reads_addressees_and_author(self):
        self.assertEqual(roles.header("[pm] [ux] (from qa)\nbody"),
                         {"to": ["pm", "ux"], "from": "qa"})

    def test_a_bare_dev_tag_goes_to_the_labelled_developer(self):
        self.assertEqual(roles.addressees("[dev] (from lead)\n", ["dev2"]), ["dev2"])
        self.assertEqual(roles.addressees("[dev] (from lead)\n", []), ["dev"])
        for label in ("dev3", "dev4"):
            self.assertEqual(roles.addressees("[dev] (from lead)\n", [label]), [label])

    def test_a_bare_dev_tag_on_an_ops_story_goes_to_ops(self):
        self.assertEqual(roles.addressees("[dev] (from lead)\n", ["ops"]), ["ops"])

    def test_a_former_locale_tag_or_signature_means_the_linguist(self):
        self.assertEqual(roles.addressees("[fr] [pm] (from qa2)\n", []), ["l10n", "pm"])
        self.assertEqual(roles.author("[qa] (from pt)\nDone."), "l10n")

    def test_an_old_locale_thread_is_the_linguists_and_its_reply_answers_it(self):
        asked = comment(1, "[fr] (from qa2)\nThe French label does not fit.")
        self.assertEqual([c["id"] for c in work.open_for("l10n", story(comments=[asked]))], [1])
        answered = comment(2, "[qa2] (from fr)\nShortened.", parent=1)
        self.assertEqual(work.open_for("l10n", story(comments=[asked, answered])), [])

    def test_a_report_with_no_header_is_for_nobody(self):
        self.assertEqual(roles.addressees("A QA report\n[pm] (from qa)", []), [])


class Inbox(unittest.TestCase):
    def test_a_question_stays_open_until_the_role_replies_in_its_thread(self):
        asked = story(comments=[comment(1, "[lead] (from dev)\nre-review please")])
        self.assertEqual([c["id"] for c in work.open_for("lead", asked)], [1])

        answered = story(comments=[comment(1, "[lead] (from dev)\nre-review please"),
                                   comment(2, "[dev] (from lead)\ndone", parent=1)])
        self.assertEqual(work.open_for("lead", answered), [])
        self.assertEqual(work.open_for("dev", answered)[0]["id"], 2)

    def test_a_comment_a_finished_run_dealt_with_is_not_open(self):
        asked = story(comments=[comment(1, "[lead] (from dev)\nre-review please")])
        self.assertEqual(work.open_for("lead", asked, {("lead", 1)}), [])

    def test_one_item_per_role_and_story_naming_every_open_comment(self):
        asked = story(comments=[comment(1, "[pm] (from qa)\none"),
                                comment(2, "[pm] [ux] (from qa)\ntwo")])
        items = work.inbox_items([asked])
        pm = [i for i in items if i["roles"] == ["pm"]]
        self.assertEqual(len(pm), 1)
        self.assertEqual(pm[0]["comments"], [1, 2])
        self.assertEqual([i["comments"] for i in items if i["roles"] == ["ux"]], [[2]])


class HandOffs(unittest.TestCase):
    BACK = ("[dev] (from lead)\nReview of PR #7 at abc1234: 2 blocking. https://x/7\n"
            "Answer each finding in its thread, fix, push, and hand it back to In Review.")

    def test_a_failed_review_s_note_leaves_the_developer_to_its_queue(self):
        failed = story(state="Failed Code Review", labels=["dev2"],
                       comments=[comment(1, self.BACK)])
        self.assertEqual(work.inbox_items([failed]), [])
        self.assertEqual([c["id"] for c in work.open_for("dev2", failed)], [1])

    def test_a_question_after_the_note_still_wakes_the_developer(self):
        failed = story(state="Failed Code Review", labels=["dev2"],
                       comments=[comment(1, self.BACK),
                                 comment(2, "[dev] (from lead)\nWhy is the guard gone?")])
        self.assertEqual([(i["roles"], i["comments"]) for i in work.inbox_items([failed])],
                         [(["dev2"], [2])])

    def test_the_pass_and_merge_notes_wake_no_tester(self):
        for state in ("Passed Code Review", "Ready For QA", "In QA"):
            told = story(state=state, labels=["dev2"], comments=[
                comment(1, "[qa] (from lead)\nPR #7 passed review at abc1234: https://x/7\n\n"
                           "Look hard at the totals."),
                comment(2, "[qa] (from dev2)\nPR #7 merged as " + HEAD + ". Test what landed.")])
            self.assertEqual(work.inbox_items([told]), [], state)

    def test_a_comment_to_the_testers_waits_for_the_pick_in_ready_for_qa(self):
        asked = [comment(1, "[qa] (from dev2)\nPlease also check the iPad layout.")]
        self.assertEqual(work.inbox_items([story(state="Ready For QA", comments=asked)]), [])
        self.assertEqual([i["roles"] for i in
                          work.inbox_items([story(state="In QA", comments=asked)])], [["qa"]])

    def test_a_comment_to_another_role_in_ready_for_qa_still_wakes_it(self):
        asked = [comment(1, "[pm] (from qa)\nIs AC 3 the old wording?")]
        self.assertEqual([i["roles"] for i in
                          work.inbox_items([story(state="Ready For QA", comments=asked)])],
                         [["pm"]])


class Review(unittest.TestCase):
    def test_a_push_after_the_pass_needs_another_review(self):
        items = work.review_items([story()], [pr(lead=[verdict("pass", OLD[:7])])])
        self.assertEqual(len(items), 1)
        self.assertIn("pushed after the pass", items[0]["reason"])

    def test_a_push_after_the_pass_in_passed_code_review_needs_another_review(self):
        passed = story(state="Passed Code Review")
        items = work.review_items([passed], [pr(lead=[verdict("pass", OLD[:7])])])
        self.assertEqual([i["kind"] for i in items], ["review"])
        self.assertEqual(work.review_items([passed], [pr(lead=[verdict("pass", HEAD[:7])])]), [])

    def test_passed_code_review_with_no_pull_request_is_not_flagged(self):
        self.assertEqual(work.review_items([story(state="Passed Code Review")], []), [])

    def test_a_pass_at_the_head_needs_nothing(self):
        self.assertEqual(work.review_items([story()], [pr(lead=[verdict("pass", HEAD[:7])])]), [])

    def test_the_newest_review_wins_when_an_older_one_reads_later(self):
        stale = verdict("back", OLD, at="2026-11-01T09:59:33Z", id=5727296759)
        passed = verdict("pass", HEAD, at="2026-11-01T09:50:51Z", id=5727472450)
        self.assertIs(work.latest_verdict(pr(lead=[passed, stale])), passed)
        self.assertEqual(work.review_items([story(state="Passed Code Review")],
                                           [pr(lead=[stale, passed])]), [])

    def test_a_pass_carried_over_a_merge_of_main_needs_nothing(self):
        carried = pr(lead=[verdict("pass", OLD[:7])], carried=OLD[:7])
        self.assertEqual(work.review_items([story()], [carried]), [])

    def test_findings_at_the_head_wait_until_the_story_comes_back(self):
        found = [verdict("back", HEAD, at="2026-10-18T11:00:00Z")]
        waiting = story(moved_at="2026-10-18T10:00:00Z")
        returned = story(moved_at="2026-10-18T12:00:00Z")
        self.assertEqual(work.review_items([waiting], [pr(lead=found)]), [])
        self.assertEqual(len(work.review_items([returned], [pr(lead=found)])), 1)

    def test_checks_still_running_are_not_ready(self):
        self.assertEqual(work.review_items([story()], [pr(checks="pending")]), [])

    def test_red_checks_in_review_wake_the_developer_and_not_the_lead(self):
        red = pr(checks="red")
        self.assertEqual(work.review_items([story()], [red]), [])
        self.assertEqual([(i["kind"], i["roles"]) for i in work.developer_items([story()], [red])],
                         [("checks-red", ["dev"])])
        self.assertEqual(len(work.review_items([story()], [pr()])), 1)

    def test_a_green_head_that_conflicts_with_main_wakes_the_developer_and_not_the_lead(self):
        conflicting = dict(pr(), mergeable="conflicting")
        self.assertEqual(work.review_items([story()], [conflicting]), [])
        self.assertEqual([(i["kind"], i["roles"])
                          for i in work.developer_items([story()], [conflicting])],
                         [("conflict", ["dev"])])

    def test_in_review_with_no_pull_request_is_flagged_unless_one_merged(self):
        self.assertEqual(len(work.review_items([story()], [])), 1)
        self.assertEqual(work.review_items([story()], [pr(state="merged")]), [])


class SidePullRequests(unittest.TestCase):
    """A developer's pull request on a linguist's ticket, such as a test taking new wording."""

    def ticket(self, state="In Progress", labels=("translation",)):
        return story(9, state, labels=labels)

    def side(self, branch="fix/sc-9/test-wording", **kw):
        return dict(pr(40, 9, **kw), branch=branch)

    def test_it_wakes_the_lead_whatever_state_the_ticket_is_in(self):
        for state in ("To Do", "In Progress", "In Review", "Passed Code Review"):
            items = work.review_items([self.ticket(state)], [self.side()])
            self.assertEqual([(i["kind"], i["pr"]) for i in items], [("review", 40)], state)

    def test_a_failed_review_comes_back_to_its_developer_not_the_linguist(self):
        back = self.side(lead=[verdict("back", HEAD[:7])])
        for state in ("To Do", "In Progress", "In Review", "Passed Code Review"):
            ticket = self.ticket(state, labels=("translation", "dev2"))
            items = work.developer_items([ticket], [back])
            self.assertEqual([(i["kind"], i["roles"], i["pr"]) for i in items],
                             [("findings", ["dev2"], 40)], state)
        ticket = self.ticket(labels=("translation", "dev2"))
        pushed = self.side(head=OLD, lead=[verdict("back", HEAD[:7])])
        self.assertEqual(kinds(work.developer_items([ticket], [pushed])), [])
        [item] = [i for i in work.derive([ticket], [back]) if i["kind"] == "findings"]
        self.assertEqual(item["priority"], work.FINISHING)

    def test_the_linguists_own_pr_on_an_in_progress_ticket_wakes_no_lead(self):
        self.assertEqual(work.review_items([self.ticket()], [self.side("l10n/sc-9")]), [])

    def test_once_passed_and_green_it_wakes_its_developer_to_merge(self):
        passed = self.side(lead=[verdict("pass", HEAD[:7])])
        for state in ("To Do", "In Progress", "In Review", "Passed Code Review"):
            items = work.developer_items([self.ticket(state)], [passed])
            self.assertEqual([(i["kind"], i["roles"]) for i in items], [("merge", ["dev"])], state)

    def test_no_developer_is_told_to_move_the_ticket_to_review(self):
        for branch in ("fix/sc-9/test-wording", "l10n/sc-9"):
            items = work.developer_items([self.ticket()], [self.side(branch)])
            self.assertEqual([i for i in items if set(i["roles"]) & set(roles.DEVS)], [])

    def test_the_linguists_own_pr_wakes_the_linguist_when_its_checks_finish(self):
        for state in ("To Do", "Ready For Dev", "In Progress", "Failed QA"):
            for checks, kind in (("green", "merge"), ("red", "checks-red")):
                items = work.developer_items([self.ticket(state)],
                                             [self.side("l10n/sc-9", checks=checks)])
                self.assertEqual([(i["kind"], i["roles"]) for i in items], [(kind, ["l10n"])],
                                 (state, checks))

    def test_the_linguists_conflicting_pr_asks_the_linguist_for_main_whatever_its_checks(self):
        for checks in ("green", "red", "pending"):
            conflicting = dict(self.side("l10n/sc-9", checks=checks), mergeable="conflicting")
            items = work.developer_items([self.ticket()], [conflicting])
            self.assertEqual([(i["kind"], i["roles"]) for i in items], [("conflict", ["l10n"])],
                             checks)

    def test_the_linguists_pr_with_checks_running_wakes_nobody(self):
        self.assertEqual(work.developer_items([self.ticket()],
                                              [self.side("l10n/sc-9", checks="pending")]), [])

    def test_a_merged_pr_on_the_ticket_hands_nothing_to_qa(self):
        for branch in ("fix/sc-9/test-wording", "l10n/sc-9"):
            merged = self.side(branch, state="merged", lead=[verdict("pass", HEAD[:7])])
            for state in ("In Progress", "In Review", "Passed Code Review"):
                self.assertEqual(work.developer_items([self.ticket(state)], [merged]), [])

    def test_a_push_after_the_pass_leaves_the_ticket_in_its_state(self):
        pushed = self.side(head="b" * 40, lead=[verdict("pass", HEAD[:7])])
        self.assertEqual(work.voided_passes([self.ticket("Passed Code Review")], [pushed]), [])
        built = self.ticket("Passed Code Review", labels=())
        self.assertEqual(work.voided_passes([built], [pushed]), [(built, pushed)])

    def test_a_story_that_is_not_a_linguists_ticket_reviews_and_merges_as_before(self):
        for labels in ((), ("translation", "ops")):
            built = self.ticket(labels=labels)
            self.assertEqual(work.review_items([built], [self.side()]), [])
            self.assertEqual(kinds(work.developer_items([built], [self.side()])), ["to-review"])
            merged = self.side(state="merged", lead=[verdict("pass", HEAD[:7])])
            self.assertEqual(kinds(work.developer_items([self.ticket("Passed Code Review", labels)],
                                                        [merged])), ["to-qa"])


def thread(*texts, resolved=False):
    return {"id": "T", "resolved": resolved, "outdated": False, "path": "x", "line": 1,
            "comments": [{"id": 100 + i, "at": "", "text": t} for i, t in enumerate(texts)]}


class Threads(unittest.TestCase):
    passed = [verdict("pass", HEAD[:7])]

    def test_a_reply_on_a_finding_wakes_the_lead_in_any_state(self):
        for state in ("In Review", "In Progress", "Ready For QA"):
            items = work.review_items([story(state=state)], [pr(
                lead=self.passed, threads=[thread("should: x", "Kept as is. (from dev)")])])
            self.assertEqual([(i["kind"], i["roles"]) for i in items], [("threads", ["lead"])])

    def test_replies_wait_for_the_review_while_the_story_is_still_coming_back(self):
        answered = [thread("blocking: x", "Fixed in abc. (from dev)")]
        for state in ("Failed Code Review", "In Progress", "In Review"):
            for lead in ([verdict("back", HEAD[:7])], [verdict("pass", OLD[:7])]):
                self.assertEqual(work.review_items(
                    [story(state=state)], [pr(lead=lead, checks="pending", threads=answered)]),
                    [], (state, lead[0]["verdict"]))

    def test_replies_on_a_design_pr_still_wake_the_lead_while_its_story_is_built(self):
        design = dict(pr(lead=[verdict("back", HEAD[:7])], checks="pending",
                         threads=[thread("blocking: x", "Fixed. (from ux)")]),
                      branch="ux/sc-1/demo")
        self.assertEqual([i["kind"] for i in work.review_items(
            [story(state="Failed Code Review")], [design])], ["threads"])

    def test_a_finding_with_no_reply_or_the_lead_last_waits(self):
        for t in (thread("nit: x"), thread("nit: x", "Fixed. (from dev)", "Not yet. (from lead)"),
                  thread("nit: x", "Fixed. (from dev)", resolved=True)):
            self.assertEqual(work.review_items([story()], [pr(lead=self.passed, threads=[t])]), [])

    def test_an_answered_thread_with_no_severity_wakes_the_lead_too(self):
        for first in ("Why this? (from qa)", "Can this wait? (from lead)", "Why this?"):
            t = thread(first, "Because. (from dev)")
            items = work.review_items([story()], [pr(lead=self.passed, threads=[t])])
            self.assertEqual([(i["kind"], i["roles"]) for i in items], [("threads", ["lead"])])

    def test_a_review_item_already_carries_the_threads(self):
        items = work.review_items([story()], [pr(threads=[thread("blocking: x", "Done.")])])
        self.assertEqual([i["kind"] for i in items], ["review"])

    def test_each_new_reply_is_new_work(self):
        one = work.review_items([story()], [pr(lead=self.passed,
                                               threads=[thread("nit: x", "a (from dev)")])])
        two = work.review_items([story()], [pr(lead=self.passed, threads=[
            thread("nit: x", "a (from dev)", "b (from lead)", "c (from dev)")])])
        self.assertNotEqual(one[0]["fingerprint"], two[0]["fingerprint"])


class Developer(unittest.TestCase):
    def test_a_pass_at_the_head_with_no_open_thread_is_a_merge(self):
        items = work.developer_items([story(labels=["dev2"])],
                                     [pr(lead=[verdict("pass", HEAD[:7])])])
        self.assertEqual([(i["kind"], i["roles"]) for i in items], [("merge", ["dev2"])])

    def test_a_pass_and_red_checks_wake_only_the_labelled_developer(self):
        for label in ("dev3", "dev4"):
            passed = work.developer_items([story(labels=[label])],
                                          [pr(lead=[verdict("pass", HEAD[:7])])])
            red = work.developer_items([story(labels=[label])], [pr(checks="red")])
            self.assertEqual([i["roles"] for i in passed + red], [[label], [label]])

    def test_a_pass_carried_over_a_merge_of_main_is_a_merge(self):
        carried = pr(lead=[verdict("pass", OLD[:7])], carried=OLD[:7])
        self.assertEqual(kinds(work.developer_items([story()], [carried])), ["merge"])

    def test_a_pull_request_that_conflicts_with_main_asks_for_main_and_nothing_else(self):
        conflicting = dict(pr(lead=[verdict("pass", HEAD[:7])]), mergeable="conflicting")
        for state in ("In Progress", "Failed Code Review", "In Review", "Passed Code Review"):
            items = work.developer_items([story(state=state, labels=["dev2"])], [conflicting])
            self.assertEqual([(i["kind"], i["roles"]) for i in items], [("conflict", ["dev2"])])
            self.assertIn("merge origin/main", items[0]["reason"])
        red = dict(pr(checks="red"), mergeable="conflicting")
        self.assertEqual(kinds(work.developer_items([story(labels=["dev2"])], [red])),
                         ["conflict"])

    def test_a_conflicting_draft_is_not_raised_as_a_conflict(self):
        draft = dict(pr(), mergeable="conflicting", draft=True)
        self.assertNotIn("conflict", kinds(work.developer_items([story()], [draft])))

    def test_an_open_thread_holds_the_merge(self):
        thread = {"id": "T", "resolved": False, "outdated": False, "path": "x", "line": 1,
                  "comments": []}
        items = work.developer_items([story()], [pr(lead=[verdict("pass", HEAD[:7])],
                                                    threads=[thread])])
        self.assertEqual(items, [])

    def test_a_pass_with_an_unanswered_thread_wakes_the_developer(self):
        for t in (thread("should: x"), thread("should: x", "a (from dev2)", "b (from lead)")):
            items = work.developer_items([story(labels=["dev2"])],
                                         [pr(lead=[verdict("pass", HEAD[:7])], threads=[t])])
            self.assertEqual([(i["kind"], i["roles"]) for i in items],
                             [("answer-threads", ["dev2"])])

    def test_a_thread_the_developer_answered_last_waits_on_the_lead(self):
        t = thread("should: x", "Kept as is. (from dev2)")
        items = work.developer_items([story(labels=["dev2"])],
                                     [pr(lead=[verdict("pass", HEAD[:7])], threads=[t])])
        self.assertEqual(items, [])

    def test_a_thread_with_no_severity_the_developer_answered_still_wakes_someone(self):
        t = thread("Why this? (from qa)", "Because. (from dev2)")
        passed = pr(lead=[verdict("pass", HEAD[:7])], threads=[t])
        self.assertEqual(work.developer_items([story(labels=["dev2"])], [passed]), [])
        self.assertEqual(kinds(work.review_items([story(labels=["dev2"])], [passed])),
                         ["threads"])

    def test_each_new_lead_reply_is_new_work_for_the_developer(self):
        def one(*texts):
            return work.developer_items([story(labels=["dev2"])], [pr(
                lead=[verdict("pass", HEAD[:7])], threads=[thread(*texts)])])[0]["fingerprint"]
        self.assertNotEqual(one("nit: x"), one("nit: x", "a (from dev2)", "b (from lead)"))

    def test_merged_at_the_passed_sha_goes_to_qa(self):
        merged = pr(state="merged", lead=[verdict("pass", HEAD[:7])])
        self.assertEqual(kinds(work.developer_items([story()], [merged])), ["to-qa"])

    def test_a_merged_step_with_tasks_left_is_not_handed_to_qa(self):
        merged = pr(state="merged", lead=[verdict("pass", HEAD[:7])])
        stepped = dict(story(), tasks=[{"id": 1, "text": "web", "done": True},
                                       {"id": 2, "text": "app", "done": False}])
        self.assertEqual(kinds(work.developer_items([stepped], [merged])), [])
        stepped["tasks"][1]["done"] = True
        self.assertEqual(kinds(work.developer_items([stepped], [merged])), ["to-qa"])

    def test_a_merged_step_no_pass_covers_still_asks_the_lead(self):
        unpassed = pr(state="merged")
        stepped = dict(story(), state="In Review",
                       tasks=[{"id": 1, "text": "web", "done": True},
                              {"id": 2, "text": "app", "done": False}])
        self.assertEqual(kinds(work.developer_items([stepped], [unpassed])),
                         ["merged-unpassed"])

    def test_a_merged_step_waits_on_the_next_steps_open_pr_with_every_task_ticked(self):
        merged = pr(state="merged", lead=[verdict("pass", HEAD[:7])])
        last = dict(pr(), number=8)
        stepped = dict(story(), state="In Review",
                       tasks=[{"id": 1, "text": "web", "done": True},
                              {"id": 2, "text": "app", "done": True}])
        self.assertNotIn("to-qa", kinds(work.developer_items([stepped], [merged, last])))

    def test_red_checks_and_green_in_progress(self):
        self.assertEqual(kinds(work.developer_items([story()], [pr(checks="red")])),
                         ["checks-red"])
        self.assertEqual(kinds(work.developer_items([story(state="In Progress")], [pr()])),
                         ["to-review"])


class Carried(unittest.TestCase):
    def setUp(self):
        self.asked = []

    def same(self, answer):
        def same_change(before, after):
            self.asked.append((before, after))
            return answer
        return same_change

    def test_a_head_making_the_passed_change_carries_the_pass(self):
        cache = {}
        passed = pr(lead=[verdict("pass", OLD[:7])])
        self.assertEqual(work.carried(passed, cache, self.same(True)), OLD[:7])
        self.assertEqual(self.asked, [(OLD[:7], HEAD)])
        self.assertEqual(cache, {f"{OLD[:7]}..{HEAD}": True})

    def test_an_answer_is_asked_once_per_pair(self):
        cache = {f"{OLD[:7]}..{HEAD}": False}
        passed = pr(lead=[verdict("pass", OLD[:7])])
        self.assertIsNone(work.carried(passed, cache, self.same(True)))
        self.assertEqual(self.asked, [])

    def test_a_merged_pull_request_carries_nothing(self):
        merged = pr(state="merged", lead=[verdict("pass", OLD[:7])])
        self.assertIsNone(work.carried(merged, {}, self.same(True)))
        self.assertEqual(self.asked, [])
        self.assertEqual(kinds(work.developer_items([story()], [merged])), ["merged-unpassed"])

    def test_a_merged_pull_request_keeps_the_carry_made_while_open(self):
        before = pr(lead=[verdict("pass", OLD[:7])], carried=OLD[:7])
        merged = pr(state="merged", lead=[verdict("pass", OLD[:7])])
        kept = work.carried(merged, {}, self.same(False), before)
        self.assertEqual(kept, OLD[:7])
        self.assertEqual(self.asked, [])
        merged["carried"] = kept
        self.assertEqual(kinds(work.developer_items([story()], [merged])), ["to-qa"])

    def test_a_merged_head_keeps_no_carry_made_at_another_head_or_pass(self):
        merged = pr(state="merged", lead=[verdict("pass", OLD[:7])])
        for before in (pr(head="c" * 40, lead=[verdict("pass", OLD[:7])], carried=OLD[:7]),
                       pr(lead=[verdict("pass", "d" * 7)], carried="d" * 7),
                       pr(lead=[verdict("pass", OLD[:7])])):
            self.assertIsNone(work.carried(merged, {}, self.same(True), before))
        self.assertEqual(self.asked, [])

    def test_nothing_to_carry_without_a_pass_or_with_one_at_the_head(self):
        for lead in ([], [verdict("back", OLD)], [verdict("pass", HEAD[:7])]):
            self.assertIsNone(work.carried(pr(lead=lead), {}, self.same(True)))
        self.assertEqual(self.asked, [])

    def test_only_the_carried_sha_covers(self):
        passed = verdict("pass", OLD[:7])
        self.assertTrue(work.covers(passed, HEAD, carried=OLD[:7]))
        self.assertFalse(work.covers(passed, HEAD, carried="c" * 7))
        self.assertFalse(work.covers(passed, HEAD))


class Queue(unittest.TestCase):
    def test_an_unlabelled_ready_story_is_one_item_every_developer_can_claim(self):
        items = [i for i in work.queue_items([story(state="Ready For Dev")]) if i["pool"] == "dev"]
        self.assertEqual(len(items), 1)
        self.assertEqual(sorted(items[0]["roles"]), ["dev", "dev2", "dev3", "dev4", "dev5"])

    def test_beyond_ready_for_dev_a_developer_sees_only_its_own_label(self):
        for state in ("Failed Code Review", "Failed QA", "In Progress", "Ready For Dev"):
            for label in ("dev1", "dev2", "dev3", "dev4"):
                items = work.queue_items([story(state=state, labels=[label])])
                self.assertEqual(sorted(r for i in items for r in i["roles"]),
                                 [roles.developer_of([label])], (state, label))

    def test_developer_one_also_keeps_unlabelled_work_beyond_ready_for_dev(self):
        for state in ("Failed Code Review", "Failed QA", "In Progress"):
            items = work.queue_items([story(state=state)])
            self.assertEqual(sorted(r for i in items for r in i["roles"]), ["dev"], state)

    def test_ready_for_qa_is_one_item_for_every_tester(self):
        items = work.queue_items([story(state="Ready For QA")])
        self.assertEqual([sorted(i["roles"]) for i in items], [["qa", "qa2", "qa3", "qa4", "qa5", "qa6", "qa7", "qa8"]])

    def test_a_story_that_needs_ios_is_no_tester_s_without_xcode(self):
        labelled = story(1, state="Ready For QA", labels=["needs ios"])
        named = {**story(2, state="Ready For QA"), "name": "On an iPhone and an iPad, it reads"}
        self.assertEqual(work.queue_items([labelled, named], ios=False), [])
        items = work.queue_items([labelled, named], ios=True)
        self.assertEqual([sorted(i["roles"]) for i in items], [["qa", "qa2", "qa3", "qa4", "qa5", "qa6", "qa7", "qa8"]] * 2)

    def test_a_story_naming_an_iphone_later_is_still_offered_without_xcode(self):
        later = {**story(state="Ready For QA"), "name": "Cancel is off on an iPhone and Android"}
        items = work.queue_items([later], ios=False)
        self.assertEqual([i["story_id"] for i in items], [1])

    def test_needs_ios_holds_back_only_the_testers(self):
        ready = story(state="Ready For Dev", labels=["needs ios"])
        items = work.queue_items([ready], ios=False)
        self.assertEqual([i["roles"] for i in items], [["dev", "dev2", "dev3", "dev4", "dev5"]])

    def test_needs_xcode_is_no_developer_s_without_xcode(self):
        ready = story(state="Ready For Dev", labels=["needs xcode"])
        self.assertEqual(work.queue_items([ready], ios=False), [])
        items = work.queue_items([ready], ios=True)
        self.assertEqual([i["roles"] for i in items], [["dev", "dev2", "dev3", "dev4", "dev5"]])

    def test_dev5_takes_a_story_that_needs_no_xcode_too(self):
        plain = story(state="Ready For Dev")
        self.assertEqual([i["roles"] for i in work.queue_items([plain], ios=True)], [["dev", "dev2", "dev3", "dev4", "dev5"]])

    def test_needs_xcode_leaves_a_claimed_story_with_its_developer(self):
        failed = story(state="Failed QA", labels=["dev2", "needs xcode"])
        items = work.queue_items([failed], ios=False)
        self.assertEqual([i["roles"] for i in items], [["dev2"]])

    def test_needs_xcode_holds_back_no_tester(self):
        ready = story(state="Ready For QA", labels=["needs xcode"])
        items = work.queue_items([ready], ios=False)
        self.assertEqual([sorted(i["roles"]) for i in items], [["qa", "qa2", "qa3", "qa4", "qa5", "qa6", "qa7", "qa8"]])

    def test_a_translation_ticket_is_only_the_linguists(self):
        for state in ("To Do", "Ready For Dev", "In Progress", "Failed QA"):
            items = work.queue_items([story(state=state, labels=["translation"])])
            self.assertEqual(sorted(r for i in items for r in i["roles"]), ["l10n"], state)

    def test_a_role_s_own_move_is_no_wake_for_it(self):
        moved = story(state="Needs Design", moved_at="t1")
        items = work.queue_items([moved], {(1, "Needs Design", "t1"): "ux"})
        self.assertEqual(items, [])

    def test_the_product_manager_taking_a_story_up_still_grooms_it(self):
        taken = story(state="To Do", moved_at="t1")
        items = work.queue_items([taken], {(1, "To Do", "t1"): "pm"})
        self.assertEqual([i["roles"] for i in items], [["pm"]])

    def test_a_merge_with_tasks_left_wakes_its_builder_though_it_made_the_move(self):
        held = story(state="In Progress", labels=["dev2"], moved_at="t1")
        own = {(1, "In Progress", "t1"): "dev2"}
        self.assertEqual(work.queue_items([held], own), [])
        items = work.queue_items(
            [held], {**own, (1, work.HELD_AT_MERGE, "t1"): "dev2"})
        self.assertEqual([r for i in items for r in i["roles"]], ["dev2"])

    def test_each_state_wakes_its_roles(self):
        for state, woken in (("Backlog", ["bm", "pm"]), ("To Do", ["pm"]),
                             ("Needs Design", ["ux"]), ("Failed Code Review", ["dev2"]),
                             ("Design Review", ["uxr"]), ("Design Failed", ["ux"]),
                             ("Design Passed", ["ux"]), ("Demo Review", ["demo"]),
                             ("Demo Failed", ["ux"]), ("Demo Passed", []),
                             ("Failed QA", ["dev2"]), ("In Progress", ["dev2"])):
            items = work.queue_items([story(state=state, labels=["dev2"])])
            self.assertEqual(sorted(r for i in items for r in i["roles"]), woken, state)
        for state in ("Passed Code Review", "Waiting On Owner", "Passsed QA"):
            self.assertEqual(work.queue_items([story(state=state, labels=["dev2"])]), [], state)

    def test_rework_comes_before_new_work(self):
        stories = [story(id_=n, state=s, labels=["dev2"]) for n, s in
                   enumerate(("Ready For Dev", "In Progress", "Failed QA", "Failed Code Review"))]
        items = sorted(work.queue_items(stories), key=lambda i: i["priority"])
        self.assertEqual([i["reason"].split(" moved to ")[1] for i in items],
                         ["Failed Code Review", "Failed QA", "In Progress", "Ready For Dev"])

    def test_a_failed_story_back_for_qa_waits_for_the_tester_who_failed_it(self):
        import calendar, time
        moved = "2026-10-18T10:00:00Z"
        at = calendar.timegm(time.strptime(moved, "%Y-%m-%dT%H:%M:%SZ"))
        back = story(state="Ready For QA", labels=["qa failed"], moved_at=moved,
                     comments=[comment(1, "QA claim: qa2")])
        soon = work.queue_items([back], now=at + 10 * 60)
        self.assertEqual([i["roles"] for i in soon], [["qa2"]])
        later = work.queue_items([back], now=at + (roles.RETEST_MINUTES + 1) * 60)
        self.assertEqual([sorted(i["roles"]) for i in later], [["qa", "qa2", "qa3", "qa4", "qa5", "qa6", "qa7", "qa8"]])

    def test_a_story_never_failed_is_for_any_tester(self):
        fresh = story(state="Ready For QA", comments=[comment(1, "QA claim: qa2")])
        self.assertIsNone(work.retester(fresh))

    def test_the_same_move_by_another_role_still_wakes_it(self):
        moved = story(state="In Progress", labels=["dev2"], moved_at="t1")
        by_lead = work.queue_items([moved], {(1, "In Progress", "t1"): "lead"})
        self.assertEqual([i["roles"] for i in by_lead], [["dev2"]])
        by_itself = work.queue_items([moved], {(1, "In Progress", "t1"): "dev2"})
        self.assertEqual(by_itself, [])

    def test_a_move_recorded_earlier_does_not_hide_the_next_one(self):
        moved_again = story(state="To Do", moved_at="t2")
        items = work.queue_items([moved_again], {(1, "To Do", "t1"): "pm"})
        self.assertIn("pm", [r for i in items for r in i["roles"]])


class Held(unittest.TestCase):
    def test_a_story_left_in_qa_is_its_tester_s_before_anything_new(self):
        held = story(id_=1, state="In QA", comments=[comment(1, "QA claim: qa2")])
        ready = story(id_=2, state="Ready For QA")
        items = work.queue_items([held, ready]) + work.held_items([held, ready])
        mine = sorted((i for i in items if "qa2" in i["roles"]), key=lambda i: i["priority"])
        self.assertEqual([(i["kind"], i["story_id"]) for i in mine], [("held", 1), ("story", 2)])
        self.assertEqual([i["roles"] for i in work.held_items([held])], [["qa2"]])

    def test_a_story_given_back_is_held_by_nobody_and_open_to_every_tester(self):
        given = story(state="In QA", labels=["qa failed"],
                      comments=[comment(1, "QA claim: qa2"),
                                comment(2, "QA claim released: qa2, Docker is down")])
        self.assertEqual(work.held_items([given]), [])
        self.assertIsNone(roles.last_tester(given))
        now = datetime.datetime.now(datetime.timezone.utc)
        back = dict(given, state="Ready For QA", moved_at=now.isoformat())
        self.assertIsNone(work.retester(back, now.timestamp()))


class HeldBuilds(unittest.TestCase):
    def held(self, stories, prs=(), moves=None, now=0, ios=True):
        return work.held_items(stories, list(prs), moves, now, ios)

    def test_a_dev1_story_in_progress_with_no_pr_is_held_for_dev(self):
        items = self.held([story(state="In Progress", labels=["dev1"])])
        self.assertEqual([(i["kind"], i["roles"], i["priority"]) for i in items],
                         [("held", ["dev"], work.QUEUE - 1)])
        self.assertEqual(items[0]["reason"],
                         "sc-1 is In Progress under your claim with no pull request")

    def test_an_open_pr_makes_none(self):
        self.assertEqual(self.held([story(state="In Progress")], [pr(story_id=1)]), [])

    def test_a_translation_story_makes_none(self):
        self.assertEqual(self.held([story(state="In Progress", labels=["translation"])]), [])

    def test_an_ops_story_is_held_for_ops(self):
        items = self.held([story(state="In Progress", labels=["ops"])])
        self.assertEqual([i["roles"] for i in items], [["ops"]])

    def test_it_comes_back_the_next_day_and_not_the_same_day(self):
        s = story(state="In Progress")
        first, same = self.held([s], now=100), self.held([s], now=200)
        later = self.held([s], now=100 + work.DAY)
        self.assertEqual(first[0]["fingerprint"], same[0]["fingerprint"])
        self.assertNotEqual(first[0]["fingerprint"], later[0]["fingerprint"])

    def test_a_move_ends_it(self):
        self.assertEqual(self.held([story(state="In Review")]), [])

    def test_the_day_the_owner_moved_it_the_queue_item_wakes_the_builder_not_this(self):
        s = story(state="In Progress", moved_at="2026-10-18T10:00:00Z")
        moved = work.T.epoch(s["moved_at"])
        self.assertEqual(self.held([s], now=moved + 60), [])
        self.assertEqual(len(self.held([s], now=moved + work.DAY)), 1)

    def test_the_day_the_builder_moved_it_itself_this_wakes_it(self):
        s = story(state="In Progress", moved_at="2026-10-18T10:00:00Z")
        moved = work.T.epoch(s["moved_at"])
        self.assertEqual(len(self.held([s], moves={(1, "In Progress", s["moved_at"]): "dev"},
                                       now=moved + 60)), 1)

    def test_a_story_the_role_cannot_take_makes_none(self):
        s = story(state="In Progress")
        with mock.patch.object(roles, "can_take", return_value=False):
            self.assertEqual(self.held([s]), [])

    def test_a_merge_with_tasks_left_makes_no_second_item(self):
        s = story(state="In Progress", labels=["dev2"], moved_at="t1")
        self.assertEqual(self.held([s], moves={(1, work.HELD_AT_MERGE, "t1"): "dev2"}), [])


class EveryWakeStillHappens(unittest.TestCase):
    """Each wake from before a role's own moves stopped waking it, with such a move on record."""

    now = 10_000_000

    def woken(self, stories=(), prs=(), main_run=None, moves=None, last_runs=None):
        runs = last_runs if last_runs is not None else {r: self.now for r in roles.ROLES}
        items = work.derive(list(stories), list(prs), main_run, runs, set(), self.now,
                            frozenset(), moves or {})
        return {(i["kind"], r) for i in items for r in i["roles"]}

    def test_a_tagged_question(self):
        asked = story(state="In Progress", labels=["dev2"], moved_at="t1",
                      comments=[comment(1, "[pm] (from dev2)\nWhich limit?")])
        found = self.woken([asked], moves={(1, "In Progress", "t1"): "dev2"})
        self.assertIn(("inbox", "pm"), found)

    def test_a_story_new_in_the_role_s_queue(self):
        failed = story(state="Failed QA", labels=["dev2"], moved_at="t1")
        found = self.woken([failed], moves={(1, "Failed QA", "t1"): "qa2"})
        self.assertIn(("story", "dev2"), found)
        self.assertNotIn(("story", "pm"), found)
        self.assertNotIn(("story", "ux"), found)

    def test_a_pull_request_s_checks_and_review_steps(self):
        moves = {(1, "In Progress", "t1"): "dev2", (1, "In Review", "t1"): "dev2"}
        building = story(state="In Progress", labels=["dev2"], moved_at="t1")
        self.assertIn(("checks-red", "dev2"),
                      self.woken([building], [pr(checks="red")], moves=moves))
        self.assertIn(("to-review", "dev2"), self.woken([building], [pr()], moves=moves))
        reviewing = story(state="In Review", labels=["dev2"], moved_at="t1")
        self.assertIn(("review", "lead"), self.woken([reviewing], [pr()], moves=moves))
        passed = pr(lead=[verdict("pass", HEAD[:7])])
        self.assertIn(("merge", "dev2"), self.woken([reviewing], [passed], moves=moves))
        merged = pr(state="merged", lead=[verdict("pass", HEAD[:7])])
        self.assertIn(("to-qa", "dev2"), self.woken([reviewing], [merged], moves=moves))

    def test_main_going_red_for_ops(self):
        red = {"conclusion": "failure", "headSha": HEAD, "url": "u"}
        self.assertIn(("main", "ops"), self.woken(main_run=red))

    def test_each_role_s_heartbeat(self):
        waiting = story(state="Ready For QA", moved_at="t1")
        found = self.woken([waiting], moves={(1, "Ready For QA", "t1"): "dev2"}, last_runs={})
        for role in ("pm", "ux", "bm", "ops", "l10n", "cd"):
            self.assertIn(("sweep", role), found)
        for role in ("qa", "qa2", "qa3", "qa4", "qa5", "qa6", "qa7", "qa8"):
            self.assertIn(("pick", role), found)

    def test_a_developer_s_heartbeat_after_moving_its_own_story(self):
        building = [story(1, state="In Progress", labels=["dev2"], moved_at="t1"),
                    story(2, state="In Progress", labels=["dev1"], moved_at="t1")]
        moves = {(1, "In Progress", "t1"): "dev2", (2, "In Progress", "t1"): "dev"}
        found = self.woken(building, moves=moves, last_runs={})
        self.assertIn(("pick", "dev2"), found)
        self.assertIn(("pick", "dev"), found)
        self.assertNotIn("lead", {r for _, r in found})


class Heartbeat(unittest.TestCase):
    def test_a_role_with_a_queue_picks_after_its_heartbeat(self):
        now = 10_000_000
        stories = [story(state="Ready For QA")]
        due = work.heartbeat_items(stories, {"qa": now - 31 * 60}, set(), now)
        self.assertIn("qa", [r for i in due if i["kind"] == "pick" for r in i["roles"]])
        quiet = work.heartbeat_items(stories, {"qa": now - 5 * 60}, set(), now)
        self.assertNotIn("qa", [r for i in quiet for r in i["roles"]])

    def test_the_linguist_picks_from_its_queue_between_sweeps(self):
        now = 10_000_000
        tickets = [story(state="In Progress", labels=["translation"])]
        quiet = {"l10n": now - 31 * 60}

        def l10n(stories, swept):
            return [i["kind"] for i in work.heartbeat_items(stories, quiet, set(), now,
                                                            last_sweeps={"l10n": swept})
                    if i["roles"] == ["l10n"]]
        self.assertEqual(l10n(tickets, now - 40 * 60), ["pick"])
        self.assertEqual(l10n(tickets, now - 121 * 60), ["sweep"])
        self.assertEqual(l10n(tickets, None), ["sweep"])
        self.assertEqual(l10n([], now - 40 * 60), [])

    def test_ops_picks_from_its_queue_between_sweeps(self):
        now = 10_000_000
        left = [story(state="Ready For Dev", labels=["ops"])]
        quiet = {"ops": now - 121 * 60}

        def ops(stories, swept):
            return [i["kind"] for i in work.heartbeat_items(stories, quiet, set(), now,
                                                            last_sweeps={"ops": swept})
                    if i["roles"] == ["ops"]]
        self.assertEqual(ops(left, now - 200 * 60), ["pick"])
        self.assertEqual(ops(left, now - 361 * 60), ["sweep"])
        self.assertEqual(ops([], now - 200 * 60), [])
        self.assertEqual([i for i in work.heartbeat_items(
            left, quiet, set(), now, last_sweeps={"ops": now - 200 * 60},
            last_picks={"ops": now - 60 * 60}) if i["roles"] == ["ops"]], [])

    def test_ops_picks_two_hours_after_its_last_pick_however_often_it_ran_since(self):
        now = 10_000_000
        left = [story(state="Ready For Dev", labels=["ops"])]
        swept = {"ops": now - 200 * 60}

        def ops(picked):
            return [i["kind"] for i in work.heartbeat_items(
                left, {"ops": now - 5 * 60}, set(), now, last_sweeps=swept,
                last_picks={"ops": picked}) if i["roles"] == ["ops"]]
        self.assertEqual(ops(now - 121 * 60), ["pick"])
        self.assertEqual(ops(now - 60 * 60), [])

    def test_a_role_counting_from_its_last_run_is_kept_quiet_by_other_work(self):
        now = 10_000_000
        due = work.heartbeat_items([story(state="Ready For QA")], {"qa": now - 5 * 60}, set(),
                                   now, last_picks={"qa": now - 300 * 60})
        self.assertNotIn("qa", [r for i in due if i["kind"] == "pick" for r in i["roles"]])

    def test_other_sweeping_roles_sweep_whatever_their_last_sweep(self):
        now = 10_000_000
        items = work.heartbeat_items([story(state="To Do")], {"pm": now - 121 * 60}, set(), now,
                                     last_sweeps={"pm": now - 60})
        self.assertEqual([i["kind"] for i in items if i["roles"] == ["pm"]], ["sweep"])

    def test_the_designer_sweeps_once_overdue_though_busy_and_ahead_of_its_comments(self):
        now = 10_000_000
        waiting = [story(state="Needs Design")]

        def ux(swept, busy=("ux",), ran=now - 60):
            return [(i["kind"], i["priority"], i["fingerprint"])
                    for i in work.heartbeat_items(waiting, {"ux": ran}, set(busy), now,
                                                  last_sweeps={"ux": swept})
                    if i["roles"] == ["ux"]]
        self.assertEqual(ux(now - 239 * 60), [])
        late = now - 241 * 60
        self.assertEqual(ux(late), [("sweep", work.INBOX - 1, f"ux:sweep:overdue:{late}")])
        self.assertEqual(ux(None), [("sweep", work.INBOX - 1, "ux:sweep:overdue:0")])
        # Quiet as well as overdue, it is still one sweep, not two.
        self.assertEqual(len(ux(late, busy=(), ran=now - 121 * 60)), 1)
        # Not overdue, the quiet spell's sweep comes as before.
        self.assertEqual([k for k, _, _ in ux(now - 60, busy=(), ran=now - 121 * 60)], ["sweep"])

    def test_the_product_manager_sweeps_once_overdue_though_busy(self):
        now = 10_000_000
        waiting = [story(state="Backlog")]

        def pm(swept):
            return [(i["kind"], i["priority"], i["fingerprint"])
                    for i in work.heartbeat_items(waiting, {"pm": now - 60}, {"pm"}, now,
                                                  last_sweeps={"pm": swept})
                    if i["roles"] == ["pm"]]
        self.assertEqual(pm(now - 239 * 60), [])
        late = now - 241 * 60
        self.assertEqual(pm(late), [("sweep", work.INBOX - 1, f"pm:sweep:overdue:{late}")])
        self.assertEqual(pm(None), [("sweep", work.INBOX - 1, "pm:sweep:overdue:0")])

    def test_a_role_with_no_queue_and_no_sweep_stays_asleep(self):
        items = work.heartbeat_items([], {}, set(), 10_000_000)
        self.assertNotIn("dev", [r for i in items for r in i["roles"]])
        self.assertIn("pm", [r for i in items for r in i["roles"]])


if __name__ == "__main__":
    unittest.main()


class FinishingFirst(unittest.TestCase):
    def order(self, stories, prs=()):
        items = work.derive(stories, list(prs))
        return [(i["story_id"], i["kind"]) for i in sorted(items, key=lambda i: i["priority"])
                if "dev" in i["roles"] and i["story_id"]]

    def test_a_failed_or_passed_story_goes_ahead_of_other_comments(self):
        asked = [comment(1, "[dev] (from pm)\nA question.")]
        stories = [story(1, "Backlog", comments=asked),
                   story(2, "Failed QA", labels=["dev1"]),
                   story(3, "Passed Code Review", labels=["dev1"]),
                   story(4, "Failed Code Review", labels=["dev1"])]
        lead = [verdict("pass", HEAD)]
        found = self.order(stories, [pr(9, 3, lead=lead)])
        self.assertEqual(found[-1], (1, "inbox"))
        self.assertEqual({k for k in found[:-1]}, {(2, "story"), (3, "merge"), (4, "story")})

    def test_a_passed_merge_and_a_conflict_go_ahead_of_comments_in_any_state(self):
        asked = [comment(1, "[dev] (from pm)\nA question.")]
        stories = [story(1, "Backlog", comments=asked), story(2, "In Review", labels=["dev1"]),
                   story(3, "In Progress", labels=["dev1"])]
        prs = [pr(8, 2, lead=[verdict("pass", HEAD)]),
               dict(pr(9, 3), mergeable="conflicting")]
        found = self.order(stories, prs)
        self.assertLess(found.index((2, "merge")), found.index((1, "inbox")))
        self.assertLess(found.index((3, "conflict")), found.index((1, "inbox")))

    def test_the_lead_reviews_before_it_answers_comments(self):
        asked = [comment(1, "[lead] (from pm)\nA question.")]
        stories = [story(1, "Backlog", comments=asked), story(2, "In Review", labels=["dev1"])]
        items = [i for i in work.derive(stories, [pr(9, 2)]) if i["roles"] == ["lead"]]
        first = min(items, key=lambda i: i["priority"])
        self.assertEqual((first["kind"], first["priority"]), ("review", work.FINISHING))

    def test_a_roles_own_red_or_reviewed_pull_request_comes_before_its_comments(self):
        asked = [comment(1, "[dev] (from pm)\nA question.")]
        thread = {"id": "t", "resolved": False, "outdated": False, "path": "a.py", "line": 1,
                  "comments": [{"id": 5, "text": "should: name it", "at": "2026-10-18T11:00:00Z"}]}
        stories = [story(1, "Backlog", comments=asked),
                   story(2, "In Progress", labels=["dev1"]),
                   story(3, "In Progress", labels=["dev1"]),
                   story(4, "Passed Code Review", labels=["dev1"])]
        prs = [pr(8, 2, checks="red"), pr(9, 3),
               pr(10, 4, lead=[verdict("pass", HEAD)], threads=[thread])]
        items = {i["kind"]: i["priority"] for i in work.derive(stories, prs)
                 if i["roles"] == ["dev"]}
        for kind in ("checks-red", "to-review", "answer-threads"):
            self.assertEqual(items[kind], work.FINISHING, kind)
        self.assertLess(work.FINISHING, items["inbox"])

    def test_a_merged_story_moves_to_qa_first(self):
        merged = pr(9, 1, lead=[verdict("pass", HEAD)], state="merged")
        items = work.derive([story(1, "In Review", labels=["dev1"])], [merged])
        [to_qa] = [i for i in items if i["kind"] == "to-qa"]
        self.assertEqual(to_qa["priority"], work.FINISHING)


class EpicByEpic(unittest.TestCase):
    EPICS = {"2": {"name": "Two", "position": 2, "state": "in progress"},
             "5": {"name": "Five", "position": 5, "state": "in progress"}}

    def build(self, id_, epic, position, state="Ready For Dev"):
        return dict(story(id_, state), epic_id=epic, position=position)

    def order(self, stories, epics=EPICS):
        items = [i for i in work.queue_items(stories, epics=epics) if "dev" in i["roles"]]
        return [i["story_id"] for i in sorted(items, key=lambda i: (i["priority"], i["rank"]))]

    def test_an_earlier_epic_comes_first_whatever_the_story_order(self):
        stories = [self.build(1, 5, 1), self.build(2, 2, 9), self.build(3, 2, 4)]
        self.assertEqual(self.order(stories), [3, 2, 1])

    def test_the_epic_list_order_wins_over_the_epic_number(self):
        epics = {"2": {"name": "Two", "position": 7, "state": "in progress"},
                 "5": {"name": "Five", "position": 1, "state": "in progress"}}
        self.assertEqual(self.order([self.build(1, 2, 1), self.build(2, 5, 2)], epics), [2, 1])

    def test_a_story_in_no_epic_comes_last(self):
        self.assertEqual(self.order([self.build(1, None, 1), self.build(2, 5, 9)]), [2, 1])

    def test_without_positions_the_epic_number_orders_them(self):
        self.assertEqual(self.order([self.build(1, 5, 1), self.build(2, 2, 9)], {}), [2, 1])


class HeldEpics(unittest.TestCase):
    def epics(self, state):
        return {"2": {"name": "Two", "state": state, "state_name": "Waiting for Owner Approval"}}

    def dev_stories(self, stories, epics):
        return [i["story_id"] for i in work.queue_items(stories, epics=epics)
                if "dev" in i["roles"]]

    def test_an_epic_not_in_progress_holds_its_ready_for_dev_stories(self):
        ready = dict(story(1, "Ready For Dev"), epic_id=2)
        self.assertEqual(self.dev_stories([ready], self.epics("to do")), [])
        self.assertEqual(self.dev_stories([ready], self.epics("in progress")), [1])

    def test_started_work_and_rework_in_a_held_epic_carry_on(self):
        started = dict(story(1, "In Progress", labels=["dev1"]), epic_id=2)
        failed = dict(story(2, "Failed QA", labels=["dev1"]), epic_id=2)
        self.assertEqual(sorted(self.dev_stories([started, failed], self.epics("to do"))),
                         [1, 2])

    def test_a_story_in_no_epic_is_never_held(self):
        self.assertEqual(self.dev_stories([story(1, "Ready For Dev")], self.epics("to do")), [1])

    def test_a_held_epic_wakes_nobody_to_pick(self):
        ready = dict(story(1, "Ready For Dev"), epic_id=2)
        picks = [i for i in work.heartbeat_items([ready], {}, set(), 10_000, self.epics("to do"))
                 if i["roles"] == ["dev"]]
        self.assertEqual(picks, [])


class Unblocked(unittest.TestCase):
    MERGED = "2026-10-20T09:00:00Z"

    def ticket(self, state="To Do", labels=("translation",), covers=(4,), comments=()):
        return dict(story(9, state, labels=labels, comments=comments),
                    links=[{"verb": "relates to", "subject": 9, "object": c} for c in covers])

    def merged(self, number=40, story_id=4, at=MERGED, branch="dev/sc-4/build"):
        return dict(pr(number, story_id, state="merged"), merged_at=at, branch=branch)

    def wakes(self, stories, prs, runs=None, raised=()):
        return [(i["roles"], i["story_id"], i["pr"], i["reason"])
                for i in work.unblocked_items(stories, prs, runs, raised)]

    def test_a_merged_pr_of_a_linked_story_wakes_the_linguist_on_the_ticket(self):
        for state in ("To Do", "In Progress"):
            self.assertEqual(self.wakes([self.ticket(state)], [self.merged()]),
                             [(["l10n"], 9, 40, "PR #40 (sc-4) merged: sc-9 can start")])

    def test_a_ready_for_dev_ticket_is_woken_when_a_feature_it_covers_merges(self):
        self.assertEqual(self.wakes([self.ticket("Ready For Dev")], [self.merged()]),
                         [(["l10n"], 9, 40, "PR #40 (sc-4) merged: sc-9 can start")])

    def test_a_story_linking_to_the_ticket_is_not_one_it_covers(self):
        ticket = dict(story(9, "To Do", labels=["translation"]),
                      links=[{"verb": "relates to", "subject": 4, "object": 9}])
        self.assertEqual(work.covered(ticket), [])
        self.assertEqual(self.wakes([ticket], [self.merged()]), [])

    def test_the_linguists_own_translation_pr_wakes_nobody(self):
        self.assertEqual(self.wakes([self.ticket()], [self.merged(branch="l10n/sc-4")]), [])

    def test_a_developers_pr_on_the_ticket_itself_wakes_the_linguist_to_go_on(self):
        merged = self.merged(41, 9, branch="fix/sc-9/test-wording")
        self.assertEqual(self.wakes([self.ticket("In Progress")], [merged]),
                         [(["l10n"], 9, 41, "PR #41 (sc-9) merged: sc-9 can go on")])

    def test_its_own_merged_pr_wakes_the_linguist_on_a_ticket_left_in_review(self):
        merged = self.merged(41, 9, branch="fix/sc-9/test-wording")
        for state in ("In Review", "Passed Code Review", "Ready For QA"):
            self.assertEqual(self.wakes([self.ticket(state)], [merged, self.merged()]),
                             [(["l10n"], 9, 41, "PR #41 (sc-9) merged: sc-9 can go on")], state)

    def test_a_raised_wake_stays_after_its_pr_leaves_the_synced_merges(self):
        row = {"fingerprint": "l10n:unblocked:sc-9:#40", "story_id": 9, "pr": 40,
               "reason": "PR #40 (sc-4) merged: sc-9 can start",
               "first_seen": T.epoch(self.MERGED) + 30}
        self.assertEqual(self.wakes([self.ticket()], [], raised=[row]),
                         [(["l10n"], 9, 40, "PR #40 (sc-4) merged: sc-9 can start")])
        self.assertEqual(self.wakes([self.ticket()], [self.merged()], raised=[row]),
                         [(["l10n"], 9, 40, "PR #40 (sc-4) merged: sc-9 can start")])
        later = {9: row["first_seen"] + 60}
        self.assertEqual(self.wakes([self.ticket()], [], later, raised=[row]), [])
        self.assertEqual(self.wakes([self.ticket("Ready For QA")], [], raised=[row]), [])

    def test_a_raised_wake_to_go_on_stays_on_a_ticket_left_in_review(self):
        start = {"fingerprint": "l10n:unblocked:sc-9:#40", "story_id": 9, "pr": 40,
                 "reason": "PR #40 (sc-4) merged: sc-9 can start",
                 "first_seen": T.epoch(self.MERGED) + 30}
        go_on = dict(start, fingerprint="l10n:unblocked:sc-9:#41", pr=41,
                     reason="PR #41 (sc-9) merged: sc-9 can go on")
        self.assertEqual(self.wakes([self.ticket("In Review")], [], raised=[start, go_on]),
                         [(["l10n"], 9, 41, "PR #41 (sc-9) merged: sc-9 can go on")])

    def test_an_open_pr_wakes_nobody(self):
        self.assertEqual(self.wakes([self.ticket()], [pr(40, 4)]), [])

    def test_each_covered_story_wakes_it_as_its_pr_merges(self):
        ticket = self.ticket(covers=(4, 5))
        self.assertEqual([w[2] for w in self.wakes([ticket], [self.merged(), pr(41, 5)])], [40])
        both = [self.merged(), self.merged(41, 5, "2026-10-20T10:00:00Z")]
        self.assertEqual([w[2] for w in self.wakes([ticket], both)], [40, 41])

    def test_a_merge_before_the_linguists_last_run_on_the_ticket_raises_nothing(self):
        after = T.epoch(self.MERGED) + 60
        self.assertEqual(self.wakes([self.ticket()], [self.merged()], {9: after}), [])
        self.assertEqual(len(self.wakes([self.ticket()], [self.merged()], {9: after - 120})), 1)

    def test_a_comment_the_linguist_signed_after_the_merge_counts_as_a_run(self):
        signed = comment(1, "[pm] (from l10n)\nStarted.", at="2026-10-20T09:30:00Z")
        self.assertEqual(self.wakes([self.ticket(comments=[signed])], [self.merged()]), [])
        earlier = comment(1, "[pm] (from l10n)\nWaiting.", at="2026-10-19T09:00:00Z")
        self.assertEqual(len(self.wakes([self.ticket(comments=[earlier])], [self.merged()])), 1)

    def test_a_ticket_in_another_state_or_without_the_label_raises_nothing(self):
        for ticket in (self.ticket("Ready For QA"), self.ticket("Failed QA"),
                       self.ticket(labels=()), dict(self.ticket(), done=True)):
            self.assertEqual(self.wakes([ticket], [self.merged()]), [])

    def test_derive_raises_it_once_per_ticket_and_pr(self):
        items = work.derive([self.ticket()], [self.merged()], translated={})
        self.assertEqual([i["fingerprint"] for i in items if i["kind"] == "unblocked"],
                         ["l10n:unblocked:sc-9:#40"])


class PmQueue(unittest.TestCase):
    def test_pm_takes_the_backlog_after_every_to_do_story(self):
        stories = [story(1, "Backlog"), story(2, "To Do"), story(3, "Backlog", ["translation"])]
        items = {i["story_id"]: i["priority"] for i in work.queue_items(stories)
                 if i["roles"] == ["pm"]}
        self.assertEqual(set(items), {1, 2})
        self.assertLess(items[2], items[1])

    def test_the_backlog_comes_epic_by_epic(self):
        early, late = story(1, "Backlog"), story(2, "Backlog")
        early["epic_id"], late["epic_id"] = 2, 5
        epics = {"2": {"position": 1, "state": "to do"}, "5": {"position": 2, "state": "to do"}}
        ranks = {i["story_id"]: i["rank"] for i in work.queue_items([late, early], epics=epics)
                 if i["roles"] == ["pm"]}
        self.assertLess(ranks[1], ranks[2])


class FinishedStories(unittest.TestCase):
    """A Done story still wakes its roles; an archived one wakes its builder to close."""

    DAY_AFTER = T.epoch("2026-10-19T12:00:00Z")

    def done(self, comments=(), labels=("dev3",), archived=False):
        return dict(story(state="Done", labels=labels, comments=comments,
                          moved_at="2026-10-18T10:30:00Z"), done=True, archived=archived)

    def test_a_comment_after_the_story_is_done_wakes_its_role_and_says_so(self):
        asked = comment(40, "[dev3] (from l10n)\nThe test on #556 needs the new wording.")
        items = work.inbox_items([self.done([asked])])
        self.assertEqual([(i["kind"], i["roles"], i["comments"]) for i in items],
                         [("inbox", ["dev3"], [40])])

    def test_one_left_open_before_it_was_done_wakes_nobody(self):
        asked = comment(10, "[dev3] (from lead)\nAn old question.")
        self.assertEqual(work.inbox_items([self.done([asked])]), [])

    def test_an_archived_story_wakes_nobody_by_comment(self):
        asked = comment(40, "[dev3] (from l10n)\nStill there?")
        self.assertEqual(work.inbox_items([self.done([asked], archived=True)]), [])

    def test_an_open_pr_on_a_done_story_wakes_the_lead_to_review_it(self):
        items = work.review_items([self.done()], [pr()])
        self.assertEqual([(i["kind"], i["pr"]) for i in items], [("review", 7)])
        reviewed = pr(lead=[verdict("pass", HEAD[:7])])
        self.assertEqual(work.review_items([self.done()], [reviewed]), [])
        self.assertEqual(work.review_items([self.done()], [dict(pr(), draft=True)]), [])
        self.assertEqual(work.review_items([self.done()], [pr(checks="pending")]), [])
        self.assertEqual(work.review_items([self.done()], [pr(checks="red")]), [])

    def test_its_builder_is_woken_by_red_checks_by_the_pass_and_by_a_conflict(self):
        red = work.developer_items([self.done()], [pr(checks="red")])
        self.assertEqual([(i["kind"], i["roles"]) for i in red], [("checks-red", ["dev3"])])
        passed = pr(lead=[verdict("pass", HEAD[:7])])
        merge = work.developer_items([self.done()], [passed])
        self.assertEqual([(i["kind"], i["roles"]) for i in merge], [("merge", ["dev3"])])
        conflict = work.developer_items([self.done()], [dict(passed, mergeable="conflicting")])
        self.assertEqual([(i["kind"], i["roles"]) for i in conflict], [("conflict", ["dev3"])])
        self.assertIn("merge origin/main", conflict[0]["reason"])
        self.assertNotEqual(conflict[0]["fingerprint"], merge[0]["fingerprint"])

    def test_a_merged_pr_on_a_done_story_hands_nothing_on(self):
        merged = pr(state="merged", lead=[verdict("pass", HEAD[:7])])
        self.assertEqual(work.developer_items([self.done()], [merged]), [])

    def test_a_pr_on_an_archived_story_wakes_its_builder_once_to_close_it(self):
        archived = self.done(archived=True)
        first = work.developer_items([archived], [pr()])
        pushed = work.developer_items([archived], [pr(head=OLD, checks="red")])
        self.assertEqual([(i["kind"], i["roles"]) for i in first], [("close", ["dev3"])])
        self.assertEqual(first[0]["fingerprint"], pushed[0]["fingerprint"])
        self.assertEqual(work.review_items([archived], [pr()]), [])
        self.assertEqual(work.developer_items([archived], [pr(state="merged")]), [])


class FollowUps(unittest.TestCase):
    """An open pull request on a story QA has, or has had, is reviewed and merged while the
    story keeps its state."""

    STATES = ("Ready For QA", "In QA", "Failed QA", "Passsed QA", "Done")

    def on(self, state, **kw):
        return dict(story(state=state, labels=["dev2"], **kw), done=state == "Done")

    def test_an_unreviewed_follow_up_wakes_the_lead(self):
        for state in self.STATES:
            items = work.review_items([self.on(state)], [pr()])
            self.assertEqual([(i["kind"], i["roles"], i["pr"]) for i in items],
                             [("review", ["lead"], 7)], state)
            self.assertIn("not reviewed yet", items[0]["reason"])
            self.assertEqual(work.review_items([self.on(state)], [pr(checks="pending")]), [])

    def test_a_failed_review_comes_back_to_the_developer_and_the_story_stays(self):
        back = pr(lead=[verdict("back", HEAD[:7])])
        for state in self.STATES:
            items = work.developer_items([self.on(state)], [back])
            self.assertEqual([(i["kind"], i["roles"]) for i in items],
                             [("findings", ["dev2"])], state)
        pushed = pr(head=OLD, lead=[verdict("back", HEAD[:7])])
        self.assertEqual(kinds(work.developer_items([self.on("Done")], [pushed])), [])
        [item] = [i for i in work.derive([self.on("Done")], [back]) if i["kind"] == "findings"]
        self.assertEqual(item["priority"], work.FINISHING)

    def test_a_linguists_own_pr_never_waits_on_the_lead(self):
        for state in self.STATES:
            ticket = dict(story(state=state, labels=["translation"]), done=state == "Done")
            own = dict(pr(), branch="l10n/sc-1")
            self.assertEqual(work.review_items([ticket], [own]), [], state)
            self.assertEqual(kinds(work.review_items([ticket], [pr()])), ["review"], state)

    def test_a_pass_at_the_head_wakes_its_builder_to_merge(self):
        passed = pr(lead=[verdict("pass", HEAD[:7])])
        for state in self.STATES:
            self.assertEqual(work.review_items([self.on(state)], [passed]), [], state)
            items = work.developer_items([self.on(state)], [passed])
            self.assertEqual([(i["kind"], i["roles"]) for i in items], [("merge", ["dev2"])],
                             state)

    def test_open_threads_or_red_checks_hold_the_merge(self):
        held = pr(lead=[verdict("pass", HEAD[:7])],
                  threads=[thread("blocking: x", "Done.")])
        red = pr(checks="red", lead=[verdict("pass", HEAD[:7])])
        for state in self.STATES:
            self.assertNotIn("merge", kinds(work.developer_items([self.on(state)], [held])))
            self.assertEqual(kinds(work.developer_items([self.on(state)], [red])),
                             ["checks-red"])
            self.assertEqual(work.review_items([self.on(state)], [red]), [])

    def test_a_push_after_the_pass_takes_it_back_to_the_lead(self):
        pushed = pr(head=OLD, lead=[verdict("pass", HEAD[:7])])
        for state in self.STATES:
            items = work.review_items([self.on(state)], [pushed])
            self.assertEqual([i["kind"] for i in items], ["review"], state)
            self.assertIn("pushed after the pass", items[0]["reason"])
            self.assertNotIn("merge", kinds(work.developer_items([self.on(state)], [pushed])))

    def test_a_move_after_findings_is_no_hand_back(self):
        back = pr(lead=[verdict("back", HEAD[:7])])
        for state in self.STATES:
            moved = self.on(state, moved_at="2026-10-19T10:00:00Z")
            self.assertEqual(work.review_items([moved], [back]), [], state)

    def test_an_archived_story_offers_only_the_close(self):
        for state in self.STATES:
            archived = dict(self.on(state), archived=True)
            self.assertEqual(work.review_items([archived], [pr()]), [])
            passed = pr(lead=[verdict("pass", HEAD[:7])])
            self.assertEqual(kinds(work.developer_items([archived], [passed])), ["close"])

    def test_a_storys_own_pr_still_goes_through_review(self):
        self.assertEqual(kinds(work.developer_items([story(state="In Progress",
                                                           labels=["dev2"])], [pr()])),
                         ["to-review"])
        self.assertEqual(kinds(work.review_items([story(labels=["dev2"])], [pr()])),
                         ["review"])
        passed = pr(lead=[verdict("pass", HEAD[:7])])
        self.assertEqual(kinds(work.developer_items(
            [story(state="Passed Code Review", labels=["dev2"])], [passed])), ["merge"])
        for state in ("Ready For Dev", "Backlog", "Needs Design"):
            self.assertEqual(work.review_items([story(state=state)], [pr()]), [], state)



class DesignPullRequests(unittest.TestCase):
    """The designer's pull request, from a ux/ branch: the lead reviews it and the designer
    is woken for it whatever state its story is in, and the story's developer never is."""

    STATES = ("Backlog", "To Do", "Needs Design", "Ready For Dev", "In Progress", "In Review",
              "Failed Code Review", "Passed Code Review", "Ready For QA", "In QA", "Failed QA",
              "Done")

    def on(self, state, labels=("dev2",), **kw):
        return dict(story(state=state, labels=labels, **kw), done=state == "Done")

    def design(self, **kw):
        return dict(pr(40, 1, **kw), branch="ux/sc-1-sign-in")

    def test_it_is_told_apart_by_its_branch_alone(self):
        self.assertTrue(roles.is_design_branch("ux/sc-1-sign-in"))
        for branch in ("feature/sc-1/x", "l10n/sc-1", "fix/ux/sc-1", "", None):
            self.assertFalse(roles.is_design_branch(branch), branch)
        self.assertTrue(work.design_pr(self.design()))
        self.assertFalse(work.design_pr(pr()))

    def test_the_lead_reviews_it_whatever_state_its_story_is_in(self):
        for state in self.STATES:
            items = [i for i in work.review_items([self.on(state)], [self.design()]) if i["pr"]]
            self.assertEqual([(i["kind"], i["roles"], i["pr"]) for i in items],
                             [("review", ["lead"], 40)], state)
            self.assertIn("design PR #40", items[0]["reason"])
            self.assertIn("not reviewed yet", items[0]["reason"])

    def test_a_pass_at_the_head_needs_nothing_and_a_push_after_it_needs_a_review(self):
        passed = self.design(lead=[verdict("pass", HEAD[:7])])
        pushed = self.design(head=OLD, lead=[verdict("pass", HEAD[:7])])
        for state in self.STATES:
            self.assertEqual([i for i in work.review_items([self.on(state)], [passed])
                              if i["pr"]], [], state)
            items = [i for i in work.review_items([self.on(state)], [pushed]) if i["pr"]]
            self.assertEqual(kinds(items), ["review"], state)
            self.assertIn("pushed after the pass", items[0]["reason"])

    def test_a_failed_review_wakes_the_designer_in_any_state(self):
        back = self.design(lead=[verdict("back", HEAD[:7])])
        for state in self.STATES:
            items = work.developer_items([self.on(state)], [back])
            self.assertEqual([(i["kind"], i["roles"]) for i in items], [("findings", ["ux"])],
                             state)
        pushed = self.design(head=OLD, lead=[verdict("back", HEAD[:7])])
        self.assertEqual(work.developer_items([self.on("Needs Design")], [pushed]), [])
        [item] = [i for i in work.derive([self.on("Needs Design")], [back])
                  if i["kind"] == "findings"]
        self.assertEqual(item["priority"], work.FINISHING)

    def test_a_story_move_after_findings_is_no_hand_back_and_no_new_review(self):
        back = self.design(lead=[verdict("back", HEAD[:7])])
        for state in ("In Review", "Passed Code Review", "Ready For Dev"):
            moved = self.on(state, moved_at="2026-10-19T10:00:00Z")
            self.assertEqual([i for i in work.review_items([moved], [back]) if i["pr"]], [],
                             state)
        early, late = (work.review_items([self.on("Ready For Dev", moved_at=at)],
                                         [self.design()])[0]["fingerprint"]
                       for at in ("2026-10-18T10:00:00Z", "2026-10-19T10:00:00Z"))
        self.assertEqual(early, late)

    def test_red_checks_wake_the_designer_and_not_the_lead_or_the_developer(self):
        red = self.design(checks="red")
        for state in self.STATES:
            self.assertEqual([i for i in work.review_items([self.on(state)], [red]) if i["pr"]],
                             [], state)
            items = work.developer_items([self.on(state)], [red])
            self.assertEqual([(i["kind"], i["roles"]) for i in items], [("checks-red", ["ux"])],
                             state)

    def test_the_pass_open_threads_and_a_conflict_wake_the_designer_in_any_state(self):
        passed = self.design(lead=[verdict("pass", HEAD[:7])])
        held = self.design(lead=[verdict("pass", HEAD[:7])],
                           threads=[thread("blocking: x (from lead)")])
        conflicting = dict(self.design(), mergeable="conflicting")
        for state in self.STATES:
            for found, kind in ((passed, "merge"), (held, "answer-threads"),
                                (conflicting, "conflict")):
                items = work.developer_items([self.on(state)], [found])
                self.assertEqual([(i["kind"], i["roles"]) for i in items], [(kind, ["ux"])],
                                 (state, kind))

    def test_no_one_is_told_to_move_the_story_to_review(self):
        for state in ("In Progress", "Failed Code Review"):
            self.assertEqual(work.developer_items([self.on(state)], [self.design()]), [])
            self.assertEqual(work.waits_on(self.on(state), self.design()),
                             ("lead", "lead to review it"))

    def test_a_merged_design_pr_hands_nothing_to_qa_and_wakes_no_linguist(self):
        merged = self.design(state="merged", lead=[verdict("pass", HEAD[:7])])
        merged["merged_at"] = "2026-10-18T12:00:00Z"
        for state in ("In Review", "Passed Code Review"):
            self.assertEqual(work.developer_items([self.on(state)], [merged]), [], state)
        ticket = dict(story(9, "In Progress", labels=["translation"]),
                      links=[{"verb": "relates to", "subject": 9, "object": 1}])
        self.assertEqual(work.unblocked_items([self.on("Ready For QA"), ticket], [merged]), [])

    def test_a_push_after_the_pass_leaves_the_story_in_passed_code_review(self):
        pushed = self.design(head=OLD, lead=[verdict("pass", HEAD[:7])])
        self.assertEqual(work.voided_passes([self.on("Passed Code Review")], [pushed]), [])

    def test_a_story_in_review_with_only_a_design_pr_still_has_none_of_its_own(self):
        items = work.review_items([self.on("In Review")], [self.design()])
        self.assertIn("with no open pull request", items[0]["reason"])
        self.assertEqual(items[1]["pr"], 40)

    def test_it_waits_on_the_designer_for_every_step_but_the_review(self):
        passed = self.design(lead=[verdict("pass", HEAD[:7])])
        back = self.design(lead=[verdict("back", HEAD[:7])])
        for state in ("Ready For Dev", "In Review", "Done"):
            self.assertEqual(work.waits_on(self.on(state), passed), ("ux", "ux to merge it"))
            self.assertEqual(work.waits_on(self.on(state), back),
                             ("ux", "ux to fix the findings and push"))
            self.assertEqual(work.waits_on(self.on(state), dict(passed, checks="red"))[0], "ux")

    def test_a_developers_or_a_linguists_pr_is_routed_as_before(self):
        self.assertEqual(work.builder(self.on("In Review"), pr()), "dev2")
        ticket = story(1, "In Progress", labels=["translation"])
        self.assertEqual(work.builder(ticket, dict(pr(), branch="l10n/sc-1")), "l10n")
        self.assertEqual(work.builder(ticket, pr()), "dev")
        self.assertTrue(work.side_pr(ticket, pr()))
        self.assertFalse(work.side_pr(ticket, self.design()))
        self.assertEqual(work.builder(ticket, self.design()), "ux")

class WaitingOnOwnerPullRequests(unittest.TestCase):
    def test_a_pr_whose_story_waits_on_the_owner_waits_on_the_owner_not_the_lead(self):
        on = story(1, "Waiting On Owner", labels=["dev1"])
        back = pr(lead=[verdict("back", OLD[:7])])
        self.assertEqual(work.waits_on(on, back),
                         ("owner", "the owner: sc-1 is in Waiting On Owner"))
        self.assertEqual(work.waits_on(story(1, "In Review", labels=["dev1"]), back),
                         ("lead", "lead to review it"))

    def test_the_prs_the_lead_reviews_in_any_state_still_wait_on_the_lead(self):
        on = story(1, "Waiting On Owner", labels=["dev1"])
        ticket = story(1, "Waiting On Owner", labels=["translation", "dev1"])
        for found, held in (
                (dict(pr(), branch="ops/sc-1-two-checks"), on),
                (dict(pr(), branch="ux/sc-1-sign-in"), on),
                (pr(), ticket)):
            self.assertEqual(work.waits_on(held, found), ("lead", "lead to review it"))


class OpsPullRequests(unittest.TestCase):
    """Ops's pull request on another role's story, from an ops/ branch, is ops's to finish:
    the story's developer is not woken for it, and the story keeps its state."""
    passed = [verdict("pass", HEAD[:7])]

    def ops(self, **kw):
        return dict(pr(**kw), branch="ops/sc-1-two-checks")

    def test_its_open_threads_and_its_merge_wake_ops_not_the_developer(self):
        for state in ("In Progress", "In Review", "Failed QA", "Ready For QA"):
            on = story(1, state, labels=["dev2"])
            held = self.ops(lead=self.passed, threads=[thread("should: assert first")])
            self.assertEqual([(i["kind"], i["roles"]) for i in work.developer_items([on], [held])],
                             [("answer-threads", ["ops"])])
            self.assertEqual([(i["kind"], i["roles"])
                              for i in work.developer_items([on], [self.ops(lead=self.passed)])],
                             [("merge", ["ops"])])
            self.assertEqual(work.waits_on(on, self.ops(lead=self.passed)),
                             ("ops", "ops to merge it"))

    def test_a_failed_review_comes_back_to_ops_not_the_developer(self):
        back = self.ops(lead=[verdict("back", HEAD[:7])])
        for state in ("In Progress", "In Review", "Failed QA", "Ready For QA"):
            on = story(1, state, labels=["dev2"])
            self.assertEqual([(i["kind"], i["roles"]) for i in work.developer_items([on], [back])],
                             [("findings", ["ops"])], state)
        on = story(1, "In Progress", labels=["dev2"])
        pushed = self.ops(head=OLD, lead=[verdict("back", HEAD[:7])])
        self.assertEqual(kinds(work.developer_items([on], [pushed])), [])
        [item] = [i for i in work.derive([on], [back]) if i["kind"] == "findings"]
        self.assertEqual(item["priority"], work.FINISHING)

    def test_it_never_moves_the_developers_story(self):
        building = story(1, "In Progress", labels=["dev2"])
        self.assertEqual(work.developer_items([building], [self.ops()]), [])
        self.assertEqual(work.waits_on(building, self.ops()), ("lead", "lead to review it"))
        merged = dict(self.ops(lead=self.passed), state="merged")
        self.assertEqual(work.developer_items([story(1, "Passed Code Review", labels=["dev2"])],
                                              [merged]), [])

    def test_the_lead_reviews_it_in_any_state(self):
        for state in ("In Progress", "Ready For QA"):
            self.assertEqual(kinds(work.review_items([story(1, state, labels=["dev2"])],
                                                     [self.ops()])), ["review"])

    def test_an_ops_branch_on_ops_own_story_is_routed_as_before(self):
        own = story(1, "In Progress", labels=["ops"])
        self.assertFalse(work.ops_pr(own, self.ops()))
        self.assertFalse(work.side_pr(own, self.ops()))
        self.assertEqual(kinds(work.developer_items([own], [self.ops()])), ["to-review"])


class OwnerDraws(unittest.TestCase):
    """The epics whose design goes to the owner: nothing on them wakes ux."""
    GUEST_APP = roles.OWNER_DRAWS[0]

    def ux(self, epic, prs=(), **kw):
        found = work.derive([dict(story(1, **kw), epic_id=epic)], list(prs), last_runs={"ux": 1},
                            last_sweeps={"ux": 1}, now=2)
        return [i["kind"] for i in found if "ux" in i["roles"]]

    def demo(self, **kw):
        return dict(pr(7, 1, **kw), branch="ux/sc-1-x")

    def test_a_story_or_a_comment_there_wakes_ux_for_nothing(self):
        asked = [comment(1, "[ux] (from pm)\nPlease draw the empty state.")]
        for state in ("Needs Design", "Design Passed", "In Demo", roles.WAITING):
            self.assertIn("inbox", self.ux(30, state=state, comments=asked))
            for epic in roles.OWNER_DRAWS:
                self.assertEqual(self.ux(epic, state=state, comments=asked), [])

    def test_the_uplift_is_ux_s_again(self):
        uplift = 190493
        asked = [comment(1, "[ux] (from pm)\nPlease draw the empty state.")]
        self.assertIn("inbox", self.ux(uplift, state=roles.WAITING, comments=asked))
        self.assertIn("story", self.ux(uplift, state="Needs Design"))
        red = [self.demo(checks="red")]
        self.assertEqual(self.ux(uplift, red, state=roles.WAITING), ["checks-red"])

    def test_another_role_still_hears_its_comments_there(self):
        asked = [comment(1, "[ux] [pm] (from qa)\nWhich is right?")]
        found = work.derive([dict(story(1, comments=asked), epic_id=self.GUEST_APP)], [])
        self.assertEqual([i["roles"] for i in found if i["kind"] == "inbox"], [["pm"]])

    def test_a_red_demo_there_is_its_own_session_s_and_a_passed_one_still_merges(self):
        red = [self.demo(checks="red")]
        self.assertEqual(self.ux(30, red, state=roles.WAITING), ["checks-red"])
        self.assertEqual(self.ux(self.GUEST_APP, red, state=roles.WAITING), [])
        passed = [self.demo(lead=[verdict("pass", HEAD[:7])])]
        self.assertEqual(self.ux(self.GUEST_APP, passed, state=roles.WAITING), ["merge"])

    def test_a_stranded_demo_there_waits_on_the_owner(self):
        red = self.demo(checks="red")
        self.assertEqual(work.waits_on(dict(story(1), epic_id=self.GUEST_APP), red)[0], "owner")
        self.assertEqual(work.waits_on(dict(story(1), epic_id=30), red)[0], "ux")


class DemoOnlyStories(unittest.TestCase):
    """A story labelled `demo only` with no pull request off ux/ is built once its demo
    merges: the product manager moves it to Ready For QA, and no developer is handed it."""

    WAITING = ("Ready For Dev", "In Progress", "In Review", "Failed Code Review",
               "Passed Code Review")
    LATER = ("Ready For QA", "In QA", "Passsed QA", "Done")
    FAILED = "2026-10-18T10:00:00Z"

    def on(self, state, labels=("dev2", "demo only"), **kw):
        return dict(story(state=state, labels=labels, **kw), done=state == "Done")

    def demo(self, number=40, lead=(verdict("pass", HEAD[:7]),), state="merged",
             merged_at="2026-10-18T12:00:00Z"):
        found = dict(pr(number, 1, lead=lead, state=state), branch=f"ux/sc-1-demo-{number}")
        found["merged_at"] = merged_at if state == "merged" else None
        return found

    def pm_items(self, stories, prs):
        return [i for i in work.derive(stories, prs) if i["kind"] == "demo-merged"]

    def offered(self, stories, prs):
        return sorted({r for i in work.derive(stories, prs) if i["kind"] == "story"
                       for r in i["roles"] if work.builds(r)})

    def builders(self, stories, prs):
        return [role for role in roles.ROLES if work.builds(role)
                and work.queued(role, stories, prs=prs)]

    def test_pm_is_told_to_move_it_to_ready_for_qa(self):
        for state in self.WAITING:
            items = self.pm_items([self.on(state)], [self.demo()])
            self.assertEqual([(i["roles"], i["story_id"]) for i in items], [(["pm"], 1)], state)
            self.assertEqual(items[0]["reason"], f"sc-1: its demo merged in PR #40 at "
                                                 f"{HEAD[:7]}: move it to Ready For QA")
            self.assertLess(items[0]["priority"], work.SWEEP)

    def test_a_merge_no_pass_covers_says_so(self):
        for lead in ((), (verdict("pass", OLD[:7]),), (verdict("back", HEAD[:7]),)):
            items = self.pm_items([self.on("In Review")], [self.demo(lead=lead)])
            self.assertTrue(items[0]["reason"].endswith(
                "move it to Ready For QA (no lead review)"), lead)

    def test_it_waits_while_any_of_its_pull_requests_is_open(self):
        app, web = self.demo(40), self.demo(41, state="open")
        self.assertEqual(self.pm_items([self.on("In Review")], [app, web]), [])
        web = self.demo(41, merged_at="2026-10-18T13:00:00Z")
        items = self.pm_items([self.on("In Review")], [app, web])
        self.assertEqual([i["pr"] for i in items], [41])

    def test_in_failed_qa_only_a_demo_merged_after_the_failure_counts(self):
        failed = self.on("Failed QA", moved_at=self.FAILED)
        before = self.demo(merged_at="2026-10-18T09:00:00Z")
        self.assertEqual(self.pm_items([failed], [before]), [])
        after = self.demo(41, merged_at="2026-10-18T11:00:00Z")
        self.assertEqual(self.pm_items([failed], [before, dict(after, state="open")]), [])
        items = self.pm_items([failed], [before, after])
        self.assertEqual([(i["roles"], i["pr"]) for i in items], [(["pm"], 41)])

    def test_in_needs_design_the_designer_is_told_to_send_it_to_review(self):
        drawn = self.on("Needs Design", moved_at=self.FAILED)
        before = self.demo(merged_at="2026-10-18T09:00:00Z")
        self.assertEqual(self.pm_items([drawn], [before]), [])
        after = self.demo(41, merged_at="2026-10-18T11:00:00Z")
        self.assertEqual(self.pm_items([drawn], [after, self.demo(42, state="open")]), [])
        items = self.pm_items([drawn], [before, after])
        self.assertEqual([(i["roles"], i["pr"]) for i in items], [(["ux"], 41)])
        self.assertTrue(items[0]["reason"].endswith("send it to Demo Review once the demo "
                                                    "is whole"))

    def test_it_is_gone_from_ready_for_qa_on_and_once_archived(self):
        self.assertEqual(len(self.pm_items([self.on("In Review")], [self.demo()])), 1)
        for state in self.LATER:
            self.assertEqual(self.pm_items([self.on(state)], [self.demo()]), [], state)
        archived = dict(self.on("In Review"), archived=True)
        self.assertEqual(self.pm_items([archived], [self.demo()]), [])

    def test_no_developer_is_offered_it_in_any_state(self):
        for state in ("Ready For Dev", "In Progress", "Failed Code Review", "Failed QA"):
            unlabelled = self.on(state, labels=("dev2",))
            self.assertIn("dev2", self.builders([unlabelled], [self.demo()]), state)
            for prs in ([], [self.demo(state="open")], [self.demo()]):
                only = self.on(state)
                self.assertEqual(self.builders([only], prs), [], (state, prs))
                offered = [i for i in work.derive([only], prs, now=10 ** 10)
                           if i["kind"] in ("story", "pick")]
                self.assertEqual([r for i in offered for r in i["roles"] if work.builds(r)],
                                 [], (state, prs))

    def woken(self, stories, prs, role="ux"):
        return [(i["reason"], i["priority"]) for i in work.derive(stories, prs)
                if i["kind"] == "story" and role in i["roles"]]

    def test_in_failed_qa_ux_who_built_it_is_woken_without_a_tag(self):
        failed = self.on("Failed QA", moved_at="2026-10-19T09:00:00Z")
        for prs in ([self.demo()], []):
            self.assertEqual([reason for reason, _ in self.woken([failed], prs)],
                             ["sc-1 moved to Failed QA"], prs)
        drawing = dict(self.on("Needs Design"), id=2)
        (_, rework), (_, draw) = sorted(
            self.woken([failed, drawing], [self.demo()]), key=lambda x: x[0])
        self.assertLess(rework, draw)

    def test_ux_is_not_offered_a_failed_story_a_developer_built(self):
        own, later = pr(41, 1, state="merged"), "2026-10-19T09:00:00Z"
        for stories, prs in (([self.on("Failed QA", ("dev2",), moved_at=later)], [self.demo()]),
                             ([self.on("Failed QA", moved_at=later)], [self.demo(), own])):
            self.assertEqual(self.woken(stories, prs), [], (stories, prs))
            self.assertEqual(work.queued("ux", stories, prs=prs), [])
            self.assertIn("dev2", self.builders(stories, prs))

    def test_uxs_hold_ends_while_its_fix_is_open_and_once_it_merges_after_the_failure(self):
        failed = self.on("Failed QA", moved_at=self.FAILED)
        before = self.demo(merged_at="2026-10-18T09:00:00Z")
        self.assertEqual(len(work.queued("ux", [failed], prs=[before])), 1)
        fixing = self.demo(41, state="open")
        self.assertEqual(work.queued("ux", [failed], prs=[before, fixing]), [])
        fixed = self.demo(41, merged_at="2026-10-18T11:00:00Z")
        self.assertEqual(work.queued("ux", [failed], prs=[before, fixed]), [])
        self.assertEqual([i["roles"] for i in self.pm_items([failed], [before, fixed])],
                         [["pm"]])

    def test_uxs_hold_ends_only_where_pms_item_begins(self):
        failed = self.on("Failed QA", moved_at=self.FAILED)
        fixed = self.demo(41, merged_at="2026-10-18T11:00:00Z")
        with mock.patch.object(work, "demo_items", return_value=[]):
            self.assertEqual(len(work.queued("ux", [failed], prs=[fixed])), 1)
        self.assertEqual(work.queued("ux", [failed], prs=[fixed]), [])

    def test_ux_is_offered_it_only_in_failed_qa(self):
        for state in self.WAITING + self.LATER:
            self.assertEqual(work.queued("ux", [self.on(state)], prs=[self.demo()]), [], state)

    def test_the_lead_is_not_told_it_has_no_pull_request(self):
        items = work.review_items([self.on("In Review")], [self.demo()])
        self.assertEqual(items, [])
        bare = work.review_items([self.on("In Review")], [])
        self.assertIn("with no open pull request", bare[0]["reason"])

    def test_an_unlabelled_story_moves_as_today(self):
        plain = ("dev2",)
        for state in self.WAITING:
            self.assertEqual(self.pm_items([self.on(state, plain)], [self.demo()]), [], state)
        self.assertIn("dev2", self.offered([self.on("Ready For Dev", plain)], [self.demo()]))
        lead = work.review_items([self.on("In Review", plain)], [self.demo()])
        self.assertIn("with no open pull request", lead[0]["reason"])

    def test_a_story_with_a_developers_pull_request_moves_as_today(self):
        own = pr(41, 1, lead=[verdict("pass", HEAD[:7])], state="merged")
        for labels in (("dev2",), ("dev2", "demo only")):
            for state in self.WAITING:
                stories, prs = [self.on(state, labels)], [self.demo(), own]
                self.assertEqual(self.pm_items(stories, prs), [], (labels, state))
            merged = work.developer_items([self.on("In Review", labels)], [self.demo(), own])
            self.assertEqual([(i["kind"], i["pr"]) for i in merged], [("to-qa", 41)])
            unpassed = dict(own, lead=[])
            merged = work.developer_items([self.on("Passed Code Review", labels)],
                                          [self.demo(), unpassed])
            self.assertEqual([(i["kind"], i["pr"]) for i in merged], [("merged-unpassed", 41)])
            building = dict(pr(41, 1), state="open")
            self.assertIn("dev2", self.offered([self.on("Ready For Dev", labels)],
                                               [self.demo(), building]))


class Stranded(unittest.TestCase):
    NOW = T.epoch("2026-10-25T12:00:00Z")

    def open_pr(self, number, story_id, updated="2026-10-25T11:00:00Z", **kw):
        return dict(pr(number, story_id, **kw), updated_at=updated, title=f"PR {number}")

    def test_a_pr_with_no_story_or_idle_a_day_is_stranded_with_its_step(self):
        stories = [story(1, "In Review"), story(2, "In Progress"),
                   dict(story(3, "Done"), done=True, archived=True)]
        prs = [self.open_pr(355, None), self.open_pr(400, 9),
               self.open_pr(401, 1, updated="2026-10-24T10:00:00Z"),
               self.open_pr(402, 2, updated="2026-10-21T10:00:00Z"),
               self.open_pr(403, 3, updated="2026-10-23T10:00:00Z"),
               self.open_pr(404, 1),
               dict(self.open_pr(405, 1, updated="2026-10-01T10:00:00Z"), state="merged")]
        found = {f["pr"]["number"]: (f["role"], f["step"], f["hours"])
                 for f in work.stranded(stories, prs, self.NOW)}
        self.assertEqual(sorted(found), [355, 400, 401, 402, 403])
        self.assertEqual(found[355][0], None)
        self.assertIn("no sc-N", found[355][1])
        self.assertIn("sc-9 is not in Shortcut", found[400][1])
        self.assertEqual(found[401][:2], ("lead", "lead to review it"))
        self.assertEqual(found[401][2], 26)
        self.assertEqual(found[402][:2], ("dev", "dev to move sc-2 to In Review"))
        self.assertIn("archived", found[403][1])

    def test_a_side_pr_on_a_translation_ticket_waits_on_the_lead_in_any_state(self):
        side = self.open_pr(7, 1, updated="2026-10-20T10:00:00Z")
        for state in ("In Progress", "Failed Code Review", "In Review", "Passed Code Review",
                      "Ready For QA"):
            ticket = story(1, state, labels=["translation", "dev1"])
            self.assertEqual(work.waits_on(ticket, side), ("lead", "lead to review it"))
        both = story(1, "In Progress", labels=["translation", "ops"])
        self.assertEqual(work.waits_on(both, side), ("ops", "ops to move sc-1 to In Review"))

    def test_a_passed_pr_waits_on_its_builder_to_merge_or_bring_main_in(self):
        passed = self.open_pr(7, 1, updated="2026-10-20T10:00:00Z",
                              lead=[verdict("pass", HEAD[:7])])
        done = dict(story(1, "Done", labels=["dev2"]), done=True)
        self.assertEqual(work.waits_on(done, passed), ("dev2", "dev2 to merge it"))
        self.assertEqual(work.waits_on(done, dict(passed, mergeable="conflicting")),
                         ("dev2", "dev2 to merge main in"))
        self.assertEqual(work.waits_on(done, dict(passed, checks="red"))[0], "dev2")
        unreviewed = dict(self.open_pr(7, 1), mergeable="conflicting")
        self.assertEqual(work.waits_on(story(1, "In Review", labels=["dev2"]), unreviewed),
                         ("dev2", "dev2 to merge main in"))
        self.assertEqual(work.waits_on(story(1, "In Review", labels=["dev2"]),
                                       dict(unreviewed, checks="pending")),
                         ("dev2", "dev2 to merge main in"))

    def test_a_pr_sent_back_at_its_head_waits_on_its_builder_until_handed_back_unpushed(self):
        back = self.open_pr(7, 1, updated="2026-10-20T10:00:00Z",
                            lead=[verdict("back", HEAD[:7])])
        done = dict(story(1, "Done", labels=["dev2"]), done=True)
        self.assertEqual(work.waits_on(done, back),
                         ("dev2", "dev2 to fix the findings and push"))
        self.assertEqual(work.waits_on(done, dict(back, head_sha="f" * 40)),
                         ("lead", "lead to review it"))
        failed = story(1, "Failed Code Review", labels=["dev2"], moved_at="2026-10-19T10:00:00Z")
        self.assertEqual(work.waits_on(failed, back),
                         ("dev2", "dev2 to fix the findings and push"))
        handed_back = story(1, "In Review", labels=["dev2"], moved_at="2026-10-19T10:00:00Z")
        self.assertEqual(work.waits_on(handed_back, back), ("lead", "lead to review it"))

    def test_ops_gets_one_stranded_item_a_day_and_none_when_nothing_is(self):
        prs = [self.open_pr(355, None)]
        items = work.stranded_items([], prs, self.NOW)
        later = work.stranded_items([], prs + [self.open_pr(356, None)], self.NOW + 3600)
        tomorrow = work.stranded_items([], prs, self.NOW + work.DAY)
        self.assertEqual([(i["kind"], i["roles"]) for i in items], [("stranded", ["ops"])])
        self.assertEqual(items[0]["fingerprint"], later[0]["fingerprint"])
        self.assertNotEqual(items[0]["fingerprint"], tomorrow[0]["fingerprint"])
        self.assertEqual(work.stranded_items([story(1)], [self.open_pr(7, 1)], self.NOW), [])
        self.assertIn("stranded", kinds(work.derive([], prs, now=self.NOW)))


def blocks(subject, object_):
    return {"verb": "blocks", "subject": subject, "object": object_}


class HeldByBlockers(unittest.TestCase):
    def held(self, *links, state="Ready For Dev", labels=()):
        return dict(story(1, state, labels=labels), links=list(links))

    def blocker(self, state, id_=7, **extra):
        return dict(story(id_, state), links=[blocks(id_, 1)], **extra)

    def offered(self, stories, role="dev"):
        return [i["story_id"] for i in work.queue_items(stories) if role in i["roles"]]

    def test_a_blocker_not_yet_merged_holds_the_story_from_every_developer(self):
        for state in ("To Do", "Ready For Dev", "In Progress", "In Review",
                      "Passed Code Review", "Waiting On Owner"):
            stories = [self.held(blocks(7, 1)), self.blocker(state)]
            for role in roles.DEVS:
                self.assertNotIn(1, self.offered(stories, role), (state, role))
                self.assertNotIn(1, [s["id"] for s in work.queued(role, stories)])

    def test_an_ops_story_is_held_from_ops_too(self):
        stories = [self.held(blocks(7, 1), labels=["ops"]), self.blocker("In Review")]
        self.assertNotIn(1, self.offered(stories, "ops"))

    def test_a_blocker_from_ready_for_qa_on_has_merged(self):
        for state in work.MERGED:
            stories = [self.held(blocks(7, 1)), self.blocker(state, done=state == "Done")]
            self.assertIn(1, self.offered(stories), state)

    def test_stories_that_block_each_other_in_a_circle_wake_the_product_manager_once(self):
        stories = [dict(story(3966, "Ready For Dev"), links=[blocks(3978, 3966)]),
                   dict(story(3978, "Ready For Dev"), links=[blocks(3976, 3978)]),
                   dict(story(3976, "Ready For Dev"), links=[blocks(3966, 3976)]),
                   dict(story(4330, "Ready For Dev"), links=[blocks(3966, 4330)])]
        self.assertEqual([[s["id"] for s in loop] for loop in work.blocking_loops(stories)],
                         [[3966, 3976, 3978]])
        found = [i for i in work.derive(stories, []) if i["kind"] == "loop"]
        self.assertEqual([(i["roles"], i["story_id"], i["fingerprint"]) for i in found],
                         [(["pm"], 3966, "pm:loop:3966-3976-3978")])
        self.assertIn("sc-3966, sc-3976, sc-3978 block each other", found[0]["reason"])

    def test_a_chain_or_a_loop_one_of_whose_stories_is_claimed_is_no_loop(self):
        chain = [dict(story(1, "Ready For Dev"), links=[blocks(2, 1)]),
                 dict(story(2, "Ready For Dev"), links=[blocks(3, 2)]),
                 story(3, "Ready For Dev")]
        self.assertEqual(work.blocking_loops(chain), [])
        claimed = [dict(story(1, "Ready For Dev"), links=[blocks(2, 1)]),
                   dict(story(2, "In Progress"), links=[blocks(1, 2)])]
        self.assertEqual(work.blocking_loops(claimed), [])

    def test_an_archived_blocker_holds_nothing(self):
        stories = [self.held(blocks(7, 1)), self.blocker("To Do", archived=True, done=True)]
        self.assertIn(1, self.offered(stories))

    def test_a_blocker_the_sync_has_not_stored_holds_it(self):
        self.assertEqual(work.holding(self.held(blocks(7, 1)), []),
                         [{"id": 7, "state": "unknown"}])

    def test_only_a_blocks_link_with_the_story_as_object_holds_it(self):
        links = [blocks(1, 8), {"verb": "relates to", "subject": 7, "object": 1},
                 {"verb": "duplicates", "subject": 7, "object": 1}]
        self.assertIn(1, self.offered([self.held(*links), self.blocker("To Do")]))

    def test_a_translation_ticket_s_link_holds_nothing(self):
        ticket = dict(self.blocker("To Do"), labels=["translation"])
        self.assertIn(1, self.offered([self.held(blocks(7, 1)), ticket]))

    def test_a_claimed_story_is_never_held(self):
        for state in ("In Progress", "Failed QA", "Failed Code Review"):
            stories = [self.held(blocks(7, 1), state=state, labels=["dev1"]),
                       self.blocker("To Do")]
            self.assertIn(1, self.offered(stories), state)

    def test_the_last_blocker_merging_offers_the_story_as_new_work(self):
        ready = self.held(blocks(7, 1))
        before = [i["fingerprint"] for i in work.queue_items([dict(ready, links=[])])]
        after = [i["fingerprint"] for i in work.queue_items([ready, self.blocker("Ready For QA")])
                 if i["story_id"] == 1 and "dev" in i["roles"]]
        self.assertEqual(len(after), 1)
        self.assertNotIn(after[0], before)

    def test_a_story_the_product_manager_parked_in_to_do_comes_back_when_its_blocker_merges(self):
        parked = dict(self.held(blocks(7, 1), state="To Do"), moved_at="t1")
        own = {(1, "To Do", "t1"): "pm"}
        pm = lambda blocker: [i for i in work.queue_items([parked, blocker], own)
                              if i["story_id"] == 1 and i["roles"] == ["pm"]]
        self.assertEqual(pm(self.blocker("In Progress")), [])
        woken = pm(self.blocker("Ready For QA"))
        self.assertEqual([i["fingerprint"] for i in woken],
                         ["pm:story:sc-1:To Do:t1:after:sc-7"])

    def test_a_held_story_wakes_nobody_to_pick(self):
        stories = [self.held(blocks(7, 1)), self.blocker("In Review")]
        picks = [i for i in work.heartbeat_items(stories, {}, set(), 10_000)
                 if i["roles"] == ["dev"]]
        self.assertEqual(picks, [])

    def test_a_story_with_no_blocker_is_offered_as_before(self):
        self.assertIn(1, self.offered([self.held()]))


PERSON = "@tester-one"
TESTERS = {PERSON: {"machine": "stack-mac", "member": "member-1"}}


def by_person(id_, text, at=None):
    return {**comment(id_, text, at=at), "author": "member-1"}


@mock.patch.object(roles, "MANUAL_TESTING", True)
class People(unittest.TestCase):
    def test_a_header_names_a_person_as_author_or_addressee(self):
        self.assertEqual(roles.header(f"[qa] (from {PERSON})\nbody"),
                         {"to": ["qa"], "from": PERSON})
        self.assertEqual(roles.header(f"[{PERSON}] (from qa3)\nplan"),
                         {"to": [PERSON], "from": "qa3"})

    def test_their_question_goes_to_the_tester_that_wrote_their_plan(self):
        plan = comment(1, f"[{PERSON}] (from qa3)\nsteps\n\nQA claim: {PERSON}")
        asked = comment(2, f"[qa] (from {PERSON})\nstep 2 shows nothing")
        s = story(state="In QA", comments=[plan, asked])
        self.assertEqual([c["id"] for c in work.open_for("qa3", s, testers=TESTERS)], [2])
        self.assertEqual(work.open_for("qa", s, testers=TESTERS), [])

    def test_a_comment_their_account_writes_with_no_header_is_theirs_for_qa(self):
        plan = comment(1, f"[{PERSON}] (from qa2)\nsteps\n\nQA claim: {PERSON}")
        s = story(state="In QA", comments=[plan, by_person(2, "where is the QR code?")])
        self.assertEqual([c["id"] for c in work.open_for("qa2", s, testers=TESTERS)], [2])
        self.assertEqual(work.open_for("qa2", s), [])

    def test_a_story_they_own_is_planned_on_their_machine_only(self):
        s = {**story(state="Ready For QA"), "owners": ["member-1"]}
        items = work.plan_items([s], TESTERS, "stack-mac")
        self.assertEqual([(i["kind"], i["pool"], i["roles"]) for i in items],
                         [("plan", "qa", list(roles.TESTERS))])
        self.assertLess(items[0]["priority"], work.QUEUE)
        self.assertGreater(items[0]["priority"], work.INBOX)
        self.assertEqual(work.plan_items([s], TESTERS, "elsewhere"), [])

    def test_a_manual_qa_story_reaching_ready_for_qa_is_planned_once(self):
        s = story(state="Ready For QA", labels=["manual qa"])
        self.assertEqual(kinds(work.plan_items([s], TESTERS, "stack-mac")), ["plan"])
        planned = {**s, "comments": [comment(1, f"[{PERSON}] (from qa)\nsteps\n\nQA claim: "
                                                f"{PERSON}", at="2026-10-18T10:30:00Z")]}
        self.assertEqual(work.plan_items([planned], TESTERS, "stack-mac"), [])
        self.assertEqual(work.plan_items([{**s, "state": "In QA"}], TESTERS, "stack-mac"), [])

    def test_back_in_ready_for_qa_after_their_claim_it_is_planned_again(self):
        plan = comment(1, f"[{PERSON}] (from qa)\nsteps\n\nQA claim: {PERSON}",
                       at="2026-10-18T09:00:00Z")
        s = story(state="Ready For QA", labels=["manual qa"], comments=[plan])
        self.assertEqual(kinds(work.plan_items([s], TESTERS, "stack-mac")), ["plan"])

    def test_no_agent_tester_is_offered_a_story_kept_for_a_person(self):
        labelled = story(1, "Ready For QA", labels=["manual qa"])
        owned = {**story(2, "Ready For QA"), "owners": ["member-1"]}
        claimed = story(3, "Ready For QA", comments=[
            comment(1, f"[{PERSON}] (from qa)\nsteps\n\nQA claim: {PERSON}")])
        free = story(4, "Ready For QA")
        items = work.queue_items([labelled, owned, claimed, free], testers=TESTERS)
        self.assertEqual({i["story_id"] for i in items if i["kind"] == "story"}, {4})

    def test_agent_claims_still_read_as_before(self):
        s = story(state="In QA", comments=[comment(1, "QA claim: qa2")])
        self.assertEqual(roles.last_tester(s), "qa2")
        self.assertIsNone(roles.planner(s))
        self.assertFalse(roles.kept_for_person(s, TESTERS))


@mock.patch.object(roles, "MANUAL_TESTING", False)
class NoManualTester(unittest.TestCase):
    def test_nothing_is_planned_or_kept_for_a_person_while_manual_testing_is_off(self):
        labelled = story(1, "Ready For QA", labels=["manual qa"])
        owned = {**story(2, "Ready For QA"), "owners": ["member-1"]}
        claimed = story(3, "Ready For QA", comments=[
            comment(1, f"[{PERSON}] (from qa)\nsteps\n\nQA claim: {PERSON}")])
        free = story(4, "Ready For QA")
        self.assertEqual(work.plan_items([labelled, owned, claimed], TESTERS, "stack-mac"), [])
        items = work.queue_items([labelled, owned, claimed, free], testers=TESTERS)
        self.assertEqual({i["story_id"] for i in items if i["kind"] == "story"}, {1, 2, 3, 4})

    def test_needs_ios_still_routes_a_story_while_manual_testing_is_off(self):
        s = story(1, "Ready For QA", labels=["needs ios"])
        self.assertFalse(roles.can_take("qa2", s, lambda: False))
        self.assertTrue(roles.can_take("qa2", s, lambda: True))


class DemoNotMerged(unittest.TestCase):
    DRAWN = "# AC\n- shows it\n\n# Design\n**Artboard:** `It.dc.html`\n\n"

    def drawn(self, demo_line, state="Ready For Dev"):
        return dict(story(1, state), description=self.DRAWN + demo_line)

    def offered(self, stories, prs, role="dev"):
        return [s["id"] for s in work.queued(role, stories, prs=prs)]

    def test_a_story_whose_demo_is_open_is_offered_to_no_builder(self):
        stories = [self.drawn("**Demo:** `It` in the app's demo · PR #40")]
        for role in roles.ROLES:
            if work.builds(role):
                self.assertEqual(self.offered(stories, [pr(40, state="open")], role), [], role)

    def test_a_story_whose_demo_merged_is_offered(self):
        stories = [self.drawn("**Demo:** `It` in the app's demo · PR #40")]
        self.assertEqual(self.offered(stories, [pr(40, state="merged")]), [1])

    def test_a_demo_half_merged_across_the_clients_still_holds_it(self):
        stories = [self.drawn("**Demo:** app PR #40 · web PR #41")]
        self.assertEqual(self.offered(stories, [pr(40, state="merged"), pr(41, state="open")]),
                         [])

    def test_a_demo_line_reading_none_is_offered_whatever_it_cites(self):
        stories = [self.drawn("**Demo:** none: copy only, see #40")]
        self.assertEqual(self.offered(stories, [pr(40, state="open")]), [1])

    def test_rework_is_offered_whatever_its_demo_line_says(self):
        stories = [self.drawn("**Demo:** PR #40", state="Failed QA")]
        self.assertEqual(self.offered(stories, [pr(40, state="open")]), [1])


class MergedBySq(unittest.TestCase):
    def merges(self, state="Passed Code Review", labels=("dev2",), branch="feature/sc-1/x",
               tasks=(), others=()):
        built = dict(story(state=state, labels=labels), tasks=list(tasks))
        mine = dict(pr(), branch=branch)
        return work.merged_by_sq(built, mine, [mine, *others])

    def test_a_storys_only_pull_request_with_nothing_left_is_sqs_to_merge(self):
        self.assertTrue(self.merges())
        self.assertTrue(self.merges(tasks=[{"id": 1, "done": True}]))
        self.assertTrue(self.merges(others=[dict(pr(number=8), branch="ux/sc-1-demo")]))

    def test_a_story_built_in_steps_or_split_is_left_to_its_developer(self):
        self.assertFalse(self.merges(tasks=[{"id": 1, "done": True}, {"id": 2, "done": False}]))
        self.assertFalse(self.merges(others=[pr(number=8)]))
        self.assertTrue(self.merges(others=[pr(number=8, state="merged")]))

    def test_only_a_story_in_passed_code_review_moves_by_sqs_merge(self):
        self.assertFalse(self.merges(state="In Review"))

    def test_a_merge_that_leaves_its_story_where_it_is_is_sqs(self):
        self.assertTrue(self.merges(state="In Progress", branch="ux/sc-1-demo"))
        self.assertTrue(self.merges(state="In QA", branch="ops/sc-1-checks"))
        self.assertTrue(self.merges(state="Ready For QA"))

    def test_a_translation_ticket_and_a_demo_only_design_stay_with_their_role(self):
        self.assertFalse(self.merges(state="In Progress", labels=("translation",),
                                     branch="fix/sc-1/wording"))
        self.assertFalse(self.merges(state="Needs Design", labels=("demo only",),
                                     branch="ux/sc-1-demo"))
