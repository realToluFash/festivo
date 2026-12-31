"""Which Shortcut searches a sync makes: no network here."""

import datetime
import sqlite3
import tempfile
import time
import unittest
from unittest import mock

from soirely_queue import github, roles, store, sync
from soirely_queue import shortcut as shortcut_api
from soirely_queue.shortcut import ShortcutError

from .slow_server import slow_server

NOW = 1_000_000.0


class FakeShortcut:
    def __init__(self):
        self.searches = []
        self.epic_reads = 0

    def workflows(self):
        return [{"states": [{"id": i, "name": name}
                            for i, name in enumerate(roles.QUEUE_STATES, 1)]}]

    def epics(self):
        self.epic_reads += 1
        return [{"id": 2, "name": "Two", "state": "to do", "epic_state_id": 9}]

    def epic_states(self):
        return [{"id": 9, "name": "Waiting for Owner Approval"}]

    def find(self, **filters):
        if "workflow_state_id" in filters:
            self.searches.append(f'state:"{roles.QUEUE_STATES[filters["workflow_state_id"] - 1]}"')
        else:
            archived = "archived " if filters.get("archived") else ""
            self.searches.append(f"{archived}updated:{filters['updated_at_start']}")
        return []

    def story(self, story_id):
        raise AssertionError(f"no story should be fetched, asked for {story_id}")


class States(unittest.TestCase):
    def setUp(self):
        self.db = store.connect(":memory:")
        self.shortcut = FakeShortcut()

    def states(self, now):
        self.shortcut.searches.clear()
        sync.sync_shortcut(self.db, self.shortcut, now)
        return [q for q in self.shortcut.searches if q.startswith("state:")]

    def test_the_first_pass_searches_every_queue_state(self):
        self.assertEqual(len(self.states(NOW)), len(roles.QUEUE_STATES))

    def test_ready_for_dev_alone_is_searched_every_five_minutes(self):
        self.states(NOW)
        self.assertEqual(self.states(NOW + 60), [])
        self.assertEqual(self.states(NOW + 5 * 60), ['state:"Ready For Dev"'])
        self.assertEqual(self.states(NOW + 6 * 60), [])

    def test_every_state_again_after_fifteen_minutes(self):
        self.states(NOW)
        self.states(NOW + 5 * 60)
        self.assertEqual(len(self.states(NOW + 15 * 60)), len(roles.QUEUE_STATES))


class Since(unittest.TestCase):
    """A sync asks only for what changed since the last whole one, to the second."""

    def since(self, db, now):
        shortcut = FakeShortcut()
        sync.sync_shortcut(db, shortcut, now)
        return [q for q in shortcut.searches if q.startswith("updated:")]

    def at(self, seconds):
        return "updated:" + datetime.datetime.fromtimestamp(seconds, datetime.UTC).isoformat()

    def test_a_first_sync_reads_a_day_and_the_next_from_the_last_less_overlap(self):
        db = store.connect(":memory:")
        self.assertEqual(self.since(db, NOW), [self.at(NOW - 86400 - sync.OVERLAP_SECONDS)])
        self.assertEqual(self.since(db, NOW + 60),
                         [self.at(NOW - sync.OVERLAP_SECONDS)])

    def test_a_cut_sync_leaves_the_next_reading_from_the_last_whole_one(self):
        db = store.connect(":memory:")
        self.since(db, NOW)

        class Late(FakeShortcut):
            def story(self, story_id):
                raise sync.OutOfTime("out of time")

            def find(self, **filters):
                super().find(**filters)
                return [{"id": 5, "updated_at": "t1"}]
        with self.assertRaises(sync.OutOfTime):
            sync.sync_shortcut(db, Late(), NOW + 60)
        self.assertEqual(self.since(db, NOW + 120), [self.at(NOW - sync.OVERLAP_SECONDS)])

    def test_a_cut_whole_sync_is_followed_by_a_short_one_then_tried_again(self):
        db = store.connect(":memory:")
        self.since(db, NOW)
        due = NOW + sync.FULL_EVERY_SECONDS

        class Slow(FakeShortcut):
            def find(self, **filters):
                raise sync.OutOfTime("out of time")
        with self.assertRaises(sync.OutOfTime):
            sync.sync_shortcut(db, Slow(), due)
        shortcut = FakeShortcut()
        sync.sync_shortcut(db, shortcut, due + 60)
        self.assertEqual(shortcut.searches[0], self.at(NOW - sync.OVERLAP_SECONDS))
        self.assertEqual([q for q in shortcut.searches if q.startswith("state:")],
                         ['state:"Ready For Dev"'])
        self.assertEqual(len([q for q in self.states_of(db, due + 120) if q.startswith("state:")]),
                         len(roles.QUEUE_STATES))

    def test_a_cut_short_sync_after_a_cut_whole_one_keeps_the_next_short(self):
        db = store.connect(":memory:")
        self.since(db, NOW)
        due = NOW + sync.FULL_EVERY_SECONDS

        class Slow(FakeShortcut):
            def find(self, **filters):
                raise sync.OutOfTime("out of time")
        for at in (due, due + 60):
            with self.assertRaises(sync.OutOfTime):
                sync.sync_shortcut(db, Slow(), at)
        self.assertEqual([q for q in self.states_of(db, due + 120) if q.startswith("state:")],
                         ['state:"Ready For Dev"'])
        self.assertEqual(len([q for q in self.states_of(db, due + 180) if q.startswith("state:")]),
                         len(roles.QUEUE_STATES))

    def states_of(self, db, now):
        shortcut = FakeShortcut()
        sync.sync_shortcut(db, shortcut, now)
        return shortcut.searches

    def test_a_story_archived_since_is_asked_for_and_stored_archived(self):
        db = store.connect(":memory:")
        store.put_story(db, {"id": 7, "state": "Done", "done": True, "labels": [],
                             "links": [], "updated_at": "t0", "archived": False})

        class Archived(FakeShortcut):
            def find(self, **filters):
                super().find(**filters)
                return [{"id": 7, "updated_at": "t1"}] if filters.get("archived") else []

            def story(self, story_id):
                return {"id": story_id, "name": "old", "workflow_state_id": 1,
                        "updated_at": "t1", "archived": True}
        shortcut = Archived()
        sync.sync_shortcut(db, shortcut, NOW)
        self.assertIn("archived " + self.at(NOW - 86400 - sync.OVERLAP_SECONDS), shortcut.searches)
        self.assertTrue(store.story(db, 7)["archived"])

    def test_a_whole_sync_after_a_whole_one_reads_from_it_less_overlap(self):
        db = store.connect(":memory:")
        self.since(db, NOW)
        later = NOW + sync.FULL_EVERY_SECONDS
        self.assertEqual(self.since(db, later), [self.at(NOW - sync.OVERLAP_SECONDS)])

    def test_a_whole_sync_reads_no_further_back_than_fourteen_days(self):
        db = store.connect(":memory:")
        self.since(db, NOW)
        later = NOW + 30 * 86400
        self.assertEqual(self.since(db, later), [self.at(later - sync.INBOX_DAYS * 86400)])

    def test_never_further_back_than_a_day_between_full_syncs(self):
        db = store.connect(":memory:")
        store.set_meta(db, "full_at", NOW)
        store.set_meta(db, "slim_version", sync.SLIM_VERSION)
        self.assertEqual(self.since(db, NOW + 60), [self.at(NOW + 60 - 86400)])


class DesignBranchMoves(unittest.TestCase):
    """GitHub moves a story to Ready For Dev when a ux/ branch naming it is pushed; the sync
    puts it back in Needs Design, since its demo has not merged."""

    ID = {name: i for i, name in enumerate(roles.QUEUE_STATES, 1)}

    def move(self, old, new, **source):
        return {"actions": [{"changes": {"workflow_state_id": {
            "old": self.ID[old], "new": self.ID[new]}}}], **source}

    def branch(self, name):
        return {"references": [{"entity_type": "branch", "id": 7, "name": name}]}

    def sync(self, history, branch="ux/sc-5-pill", prs=(), failures=0, runs=1, pulls=(),
             pull_requests=(), arriving=()):
        db, test = store.connect(":memory:"), self
        store.put_prs(db, list(prs))
        updates, failing = [], [failures]

        class Pushed(FakeShortcut):
            def find(self, **filters):
                super().find(**filters)
                return [] if filters.get("archived") else [{"id": 5, "updated_at": "t1"}]

            def story(self, story_id):
                return {"id": story_id, "name": "pill", "updated_at": "t1",
                        "workflow_state_id": test.ID["Ready For Dev"],
                        "branches": [{"name": branch, "pull_requests": list(pulls)}],
                        "pull_requests": list(pull_requests)}

            def history(self, story_id):
                if failing[0]:
                    failing[0] -= 1
                    raise ShortcutError("503 Service Unavailable")
                return history

            def update(self, story_id, **fields):
                updates.append((story_id, fields))
                return dict(self.story(story_id), **fields, updated_at="t2")
        for run in range(runs):
            sync.sync_shortcut(db, Pushed(), NOW + run * 60)
            store.put_prs(db, [*prs, *arriving])
        self.synced_at = store.get_meta(db, "shortcut_at")
        self.stored = store.story(db, 5)
        return updates, self.stored["state"]

    def test_a_ux_branch_push_out_of_needs_design_is_undone(self):
        updates, state = self.sync([self.move("To Do", "Needs Design"),
                                    self.move("Needs Design", "Ready For Dev",
                                              **self.branch("ux/sc-5-pill"))])
        self.assertEqual(updates, [(5, {"workflow_state_id": self.ID["Needs Design"]})])
        self.assertEqual(state, "Needs Design")

    def test_a_ux_pull_request_opened_out_of_needs_design_is_undone(self):
        pr = {"entity_type": "pull-request", "id": 9, "number": 3888}
        updates, _ = self.sync([self.move("Needs Design", "Ready For Dev", references=[pr])],
                               prs=[{"number": 3888, "story_id": 5, "branch": "ux/sc-5-pill"}])
        self.assertEqual(len(updates), 1)

    def test_a_pull_request_sq_learns_of_after_the_move_is_undone_next_sync(self):
        opened = [self.move("Needs Design", "Ready For Dev", references=[
            {"entity_type": "pull-request", "id": 9, "number": 4161}])]
        arriving = [{"number": 4161, "story_id": 5, "branch": "ux/sc-5-pill"}]
        updates, state = self.sync(opened, arriving=arriving)
        self.assertEqual((updates, state), ([], "Ready For Dev"))
        updates, state = self.sync(opened, arriving=arriving, runs=2)
        self.assertEqual((len(updates), state), (1, "Needs Design"))

    def test_a_feature_pull_request_learnt_of_late_is_left_alone(self):
        opened = [self.move("Needs Design", "Ready For Dev", references=[
            {"entity_type": "pull-request", "id": 9, "number": 4161}])]
        updates, _ = self.sync(opened, runs=2, arriving=[
            {"number": 4161, "story_id": 5, "branch": "feature/sc-5/pill"}])
        self.assertEqual(updates, [])

    def test_a_feature_pull_request_only_shortcut_names_settles_at_once(self):
        opened = [self.move("Needs Design", "Ready For Dev", references=[
            {"entity_type": "pull-request", "id": 9, "number": 4161}])]
        updates, _ = self.sync(opened, pulls=[{"number": 3888}], pull_requests=[
            {"number": 4161, "branch_name": "feature/sc-5/pill", "closed": True}])
        self.assertEqual((updates, self.stored["updated_at"]), ([], "t1"))

    def test_a_person_moving_it_is_left_alone(self):
        updates, state = self.sync([self.move("Needs Design", "Ready For Dev",
                                              member_id="m-1")])
        self.assertEqual((updates, state), ([], "Ready For Dev"))

    def test_a_feature_branch_is_left_alone(self):
        name = "feature/sc-5/pill"
        updates, _ = self.sync([self.move("Needs Design", "Ready For Dev",
                                          **self.branch(name))], branch=name)
        self.assertEqual(updates, [])

    def test_a_move_from_another_state_is_left_alone(self):
        updates, _ = self.sync([self.move("To Do", "Ready For Dev",
                                          **self.branch("ux/sc-5-pill"))])
        self.assertEqual(updates, [])

    def test_a_history_shortcut_fails_on_is_read_again_next_sync(self):
        moved = [self.move("Needs Design", "Ready For Dev", **self.branch("ux/sc-5-pill"))]
        updates, state = self.sync(moved, failures=1)
        self.assertEqual((updates, state, self.synced_at), ([], "Ready For Dev", NOW))
        updates, state = self.sync(moved, failures=1, runs=2)
        self.assertEqual((len(updates), state), (1, "Needs Design"))

    def left(self, state, merged):
        """The story as sq last stored it in `state`, then moved on by its ux/ pull request."""
        kept = store.connect

        def connect(path):
            db = kept(path)
            store.put_story(db, {"id": 5, "state": state, "updated_at": "t0", "labels": [],
                                 "comments": [], "links": [], "done": False,
                                 "description": ""})
            return db
        with mock.patch.object(store, "connect", connect):
            return self.sync([self.move(state, "Ready For Dev", **self.branch("ux/sc-5-pill"))],
                             pulls=[{"number": 2154, "merged": merged}])

    def test_a_push_or_a_merge_never_skips_a_review(self):
        for state in ("In Design", "Design Review", "In Demo", "Demo Review", "Demo Failed"):
            for merged in (False, True):
                updates, now = self.left(state, merged)
                self.assertEqual((updates, now),
                                 ([(5, {"workflow_state_id": self.ID[state]})], state))

    def test_a_passed_demos_move_stands_once_it_merges(self):
        self.assertEqual(self.left("Demo Passed", True), ([], "Ready For Dev"))
        self.assertEqual(self.left("Demo Passed", False)[1], "Demo Passed")

    def test_a_merged_demo_stays_however_the_story_was_fetched(self):
        merged = {"number": 2154, "merged": True, "closed": True}
        updates, state = self.sync(self.pushed(), pulls=[merged])
        self.assertEqual((updates, state), ([], "Ready For Dev"))

    def test_a_closed_demo_pull_request_counts_as_finished(self):
        updates, _ = self.sync(self.pushed(), pulls=[{"number": 2154, "closed": True}])
        self.assertEqual(updates, [])

    def test_the_integrations_move_on_the_merge_stands(self):
        merge = self.move("Needs Design", "Ready For Dev",
                          references=[{"entity_type": "pull-request", "id": 9, "number": 2154}])
        updates, _ = self.sync([*self.pushed(), self.move("Ready For Dev", "Needs Design"),
                                merge], pulls=[{"number": 2154, "merged": True}],
                               prs=[{"number": 2154, "story_id": 5, "branch": "ux/sc-5-pill",
                                     "state": "open"}])
        self.assertEqual(updates, [])

    def test_a_merge_github_has_seen_before_shortcut_stands(self):
        updates, _ = self.sync(self.pushed(), pulls=[{"number": 2154}],
                               prs=[{"number": 2154, "story_id": 5, "branch": "ux/sc-5-pill",
                                     "state": "merged"}])
        self.assertEqual(updates, [])

    def test_an_open_demo_pull_request_is_undone(self):
        updates, state = self.sync(self.pushed(), pulls=[{"number": 3888}])
        self.assertEqual((len(updates), state), (1, "Needs Design"))

    def test_a_second_ux_branch_still_open_is_undone(self):
        updates, _ = self.sync(self.pushed(), pulls=[{"number": 2154, "merged": True}],
                               pull_requests=[{"number": 3888, "branch_name": "ux/sc-5-states"}])
        self.assertEqual(len(updates), 1)

    def test_a_pull_request_only_shortcut_names_resolves_the_move(self):
        merge = self.move("Needs Design", "Ready For Dev",
                          references=[{"entity_type": "pull-request", "id": 9, "number": 3888}])
        updates, _ = self.sync([merge], pulls=[{"number": 3888}])
        self.assertEqual(len(updates), 1)

    def pushed(self):
        return [self.move("Needs Design", "Ready For Dev", **self.branch("ux/sc-5-pill"))]

    def test_only_the_last_move_counts(self):
        updates, _ = self.sync([self.move("Needs Design", "Ready For Dev",
                                          **self.branch("ux/sc-5-pill")),
                                {"changed_at": "later"},
                                self.move("Ready For Dev", "Needs Design"),
                                self.move("Needs Design", "Ready For Dev", member_id="m-1")])
        self.assertEqual(updates, [])


class Epics(unittest.TestCase):
    def test_epics_are_read_every_minute_with_their_state_name(self):
        db, shortcut = store.connect(":memory:"), FakeShortcut()
        sync.sync_shortcut(db, shortcut, NOW)
        sync.sync_shortcut(db, shortcut, NOW + 30)
        sync.sync_shortcut(db, shortcut, NOW + 60)
        self.assertEqual(shortcut.epic_reads, 2)
        self.assertEqual(store.get_meta(db, "epics")["2"]["state_name"],
                         "Waiting for Owner Approval")


class PullRequestStories(unittest.TestCase):
    """An open pull request's story is fetched however old it is, and a missing one once."""

    def test_the_story_of_an_open_pr_is_fetched_and_a_missing_one_remembered(self):
        db, asked = store.connect(":memory:"), []

        class Shortcut(FakeShortcut):
            def story(self, story_id):
                asked.append(story_id)
                if story_id == 404:
                    raise sync.ShortcutError("Shortcut 404 on GET /api/v3/stories/404: gone")
                return {"id": story_id, "name": "old", "workflow_state_id": 1,
                        "completed": True, "archived": story_id == 11}

        store.put_prs(db, [{"number": n, "story_id": s, "state": state, "head_sha": "a"}
                           for n, s, state in ((1, 10, "open"), (2, 11, "open"),
                                               (3, 404, "open"), (4, 12, "merged"),
                                               (5, None, "open"))])
        sync.pr_stories(db, Shortcut(), NOW)
        sync.pr_stories(db, Shortcut(), NOW + 60)
        self.assertEqual(sorted(asked), [10, 11, 404])
        self.assertTrue(store.story(db, 10)["done"])
        self.assertTrue(store.story(db, 11)["archived"])
        self.assertEqual(store.get_meta(db, "missing_stories"), [404])

    def test_a_stored_pr_story_is_not_fetched_again(self):
        db, asked = store.connect(":memory:"), []

        class Shortcut(FakeShortcut):
            def story(self, story_id):
                asked.append(story_id)
                return {"id": story_id, "name": "old", "workflow_state_id": 1}

        store.put_prs(db, [{"number": 1, "story_id": 10, "state": "open", "head_sha": "a"}])
        sync.pr_stories(db, Shortcut(), NOW)
        sync.pr_stories(db, Shortcut(), NOW + sync.FULL_EVERY_SECONDS)
        self.assertEqual(asked, [10])


class DemoPullRequests(unittest.TestCase):
    """A demo-only story whose demo merged before the window of 15 merges still has it."""

    def setUp(self):
        self.db, self.asked = store.connect(":memory:"), []

    def story(self, id_, state="Ready For Dev", labels=("demo only",), **extra):
        store.put_story(self.db, {"id": id_, "name": "demo", "state": state,
                                  "labels": list(labels), "done": False, **extra})

    def merged(self, number, story_id):
        return {"number": number, "story_id": story_id, "state": "merged", "head_sha": "a",
                "branch": f"ux/sc-{story_id}-demo", "merged_at": "2026-11-07T19:00:00Z"}

    def run_at(self, now, found=None):
        def search(story_id):
            self.asked.append(story_id)
            if isinstance(found, Exception):
                raise found
            return [self.merged(40 + story_id, story_id)]
        with mock.patch.object(github, "merged_for_story", side_effect=search):
            sync.demo_prs(self.db, now)
        return sorted(pr["number"] for pr in store.prs(self.db))

    def test_a_stranded_demo_is_found_and_stored_beside_the_window(self):
        self.story(1)
        store.put_prs(self.db, [self.merged(99, 5)])
        self.assertEqual(self.run_at(NOW), [41, 99])
        self.assertEqual(store.prs_for_story(self.db, 1)[0]["number"], 41)
        self.assertEqual(self.asked, [1])

    def test_it_is_searched_once_a_day_and_kept_across_syncs(self):
        self.story(1)
        self.run_at(NOW)
        store.put_prs(self.db, [])
        self.assertEqual(self.run_at(NOW + 60), [41])
        store.put_prs(self.db, [])
        self.run_at(NOW + sync.DEMO_SEARCH_SECONDS)
        self.assertEqual(self.asked, [1, 1])

    def test_a_failed_search_keeps_what_was_found(self):
        self.story(1)
        self.run_at(NOW)
        store.put_prs(self.db, [])
        self.assertEqual(self.run_at(NOW + sync.DEMO_SEARCH_SECONDS,
                                     github.GitHubError("rate")), [41])

    def test_one_drawn_or_failed_is_searched_too_so_its_designer_is_still_told(self):
        self.story(1, state="Needs Design")
        self.story(2, state="Failed QA")
        self.assertEqual(self.run_at(NOW), [41, 42])
        self.assertEqual(self.asked, [1, 2])

    def test_only_a_demo_only_story_waiting_on_its_build_is_searched(self):
        self.story(1, labels=())
        self.story(2, state="Ready For QA")
        self.story(3, done=True, state="Done")
        self.story(4, archived=True)
        self.story(5)
        store.put_prs(self.db, [self.merged(50, 5)])
        self.assertEqual(self.run_at(NOW), [50])
        self.assertEqual(self.asked, [])


class MergedPullRequests(unittest.TestCase):
    """A story waiting on its hand-over still has its merge once the merge left the window."""

    def setUp(self):
        self.db, self.asked = store.connect(":memory:"), []

    def story(self, id_, state="Passed Code Review", labels=("dev4",), **extra):
        store.put_story(self.db, {"id": id_, "name": "built", "state": state,
                                  "labels": list(labels), "done": False, **extra})

    def merged(self, number, story_id, branch=None, at="2026-12-11T03:33:00Z", state="merged"):
        return {"number": number, "story_id": story_id, "state": state, "head_sha": "a",
                "branch": branch or f"feature/sc-{story_id}/x", "merged_at": at}

    def run_at(self, now, found=()):
        def search(story_id):
            self.asked.append(story_id)
            if isinstance(found, Exception):
                raise found
            return [pr for pr in found if pr["story_id"] == story_id]
        with mock.patch.object(github, "merged_for_story", side_effect=search):
            sync.merged_prs(self.db, now)
        return sorted(pr["number"] for pr in store.prs(self.db))

    def test_the_last_merge_of_its_own_is_stored_beside_the_window(self):
        self.story(1)
        found = [self.merged(30, 1, at="2026-11-26T11:25:00Z"), self.merged(36, 1),
                 self.merged(60, 1, branch="ops/sc-1-flows", at="2026-12-11T05:30:00Z"),
                 self.merged(27, 1, branch="ux/sc-1-demo", at="2026-12-12T00:00:00Z")]
        self.assertEqual(self.run_at(NOW, found), [36])

    def test_a_merge_found_is_kept_a_day_and_nothing_found_is_asked_again_hourly(self):
        self.story(1)
        self.story(2)
        self.run_at(NOW, [self.merged(36, 1)])
        store.put_prs(self.db, [])
        self.assertEqual(self.run_at(NOW + sync.MERGE_SEARCH_SECONDS, [self.merged(36, 1)]),
                         [36])
        self.assertEqual(self.asked, [1, 2, 2])
        store.put_prs(self.db, [])
        self.run_at(NOW + sync.DEMO_SEARCH_SECONDS, [self.merged(36, 1)])
        self.assertEqual(self.asked.count(1), 2)

    def test_a_failed_search_keeps_what_was_found(self):
        self.story(1)
        self.run_at(NOW, [self.merged(36, 1)])
        store.put_prs(self.db, [])
        self.assertEqual(self.run_at(NOW + sync.DEMO_SEARCH_SECONDS,
                                     github.GitHubError("rate")), [36])

    def test_only_a_story_in_passed_code_review_with_none_of_its_own_stored_is_searched(self):
        self.story(1, state="Ready For QA")
        self.story(2, state="In Progress")
        self.story(3, done=True, state="Done")
        self.story(4, archived=True)
        self.story(5, labels=("demo only",))
        self.story(6, labels=("translation",))
        self.story(7)
        self.story(8, state="In Review")
        store.put_prs(self.db, [self.merged(70, 7)])
        self.run_at(NOW)
        self.assertEqual(self.asked, [])

    def test_a_search_cut_short_keeps_the_searches_it_finished(self):
        for id_ in (1, 2, 3):
            self.story(id_)

        def search(story_id):
            self.asked.append(story_id)
            if story_id == 3:
                raise github.OutOfTime("out of time in gh api graphql")
            return [self.merged(30 + story_id, story_id)] if story_id == 1 else []
        with mock.patch.object(github, "merged_for_story", side_effect=search), \
                self.assertRaises(github.OutOfTime):
            sync.merged_prs(self.db, NOW)
        self.assertEqual(sorted(store.get_meta(self.db, "merged_prs")), ["1", "2"])
        self.assertEqual(sorted(pr["number"] for pr in store.prs(self.db)), [31])
        store.put_prs(self.db, [])
        self.asked.clear()
        self.run_at(NOW + 60)
        self.assertEqual(self.asked, [3])

    def test_a_search_cut_short_keeps_the_older_ones_of_wanted_stories_only(self):
        for id_ in (1, 2, 3):
            self.story(id_)
        self.run_at(NOW, [self.merged(31, 1), self.merged(32, 2), self.merged(33, 3)])
        store.put_prs(self.db, [])
        self.story(1, state="In Review")

        def search(story_id):
            raise github.OutOfTime("out of time in gh api graphql")
        with mock.patch.object(github, "merged_for_story", side_effect=search), \
                self.assertRaises(github.OutOfTime):
            sync.merged_prs(self.db, NOW + sync.DEMO_SEARCH_SECONDS * 2)
        self.assertEqual(sorted(store.get_meta(self.db, "merged_prs")), ["2", "3"])
        self.assertEqual(sorted(pr["number"] for pr in store.prs(self.db)), [32, 33])

    def test_another_role_s_pull_request_in_the_window_does_not_stop_the_search(self):
        self.story(1)
        store.put_prs(self.db, [self.merged(60, 1, branch="ops/sc-1-flows")])
        self.assertEqual(self.run_at(NOW, [self.merged(36, 1)]), [36, 60])


class Blockers(unittest.TestCase):
    """A story's blockers are fetched whatever state they are in, so each is judged by it."""

    def test_a_blocker_no_search_found_is_fetched_once(self):
        db, asked = store.connect(":memory:"), []

        class Shortcut(FakeShortcut):
            def story(self, story_id):
                asked.append(story_id)
                if story_id == 404:
                    raise sync.ShortcutError("Shortcut 404 on GET /api/v3/stories/404: gone")
                return {"id": story_id, "name": "blocker", "workflow_state_id": 1}

        links = [{"verb": "blocks", "subject": b, "object": 1} for b in (7, 404)]
        store.put_story(db, {"id": 1, "state": "Ready For Dev", "done": False, "labels": [],
                             "links": links, "updated_at": "t0"})
        sync.sync_blockers(db, Shortcut(), {"1": "In Review"}, {})
        sync.sync_blockers(db, Shortcut(), {"1": "In Review"}, {})
        self.assertEqual(asked, [7, 404])
        self.assertEqual(store.story(db, 7)["state"], "In Review")


class OutOfTimeInAPart(unittest.TestCase):
    """A deadline that passes while one story is fetched cuts the sync; nothing is marked
    rechecked that was not."""

    class Late(FakeShortcut):
        def story(self, story_id):
            raise sync.OutOfTime("out of time: Shortcut timed out")

    def test_a_blocker_fetch_out_of_time_cuts_the_full_sync(self):
        db = store.connect(":memory:")
        store.set_meta(db, "slim_version", sync.SLIM_VERSION)
        links = [{"verb": "blocks", "subject": 7, "object": 1}]
        store.put_story(db, {"id": 1, "state": "Ready For Dev", "done": False, "labels": [],
                             "links": links, "updated_at": "t0"})
        with self.assertRaises(sync.OutOfTime):
            sync.sync_shortcut(db, self.Late(), NOW, full=True)
        self.assertIsNone(store.get_meta(db, "full_at"))
        self.assertIsNone(store.get_meta(db, "missing_stories"))

    def test_a_pr_story_fetch_out_of_time_remembers_nothing_missing(self):
        db = store.connect(":memory:")
        store.put_prs(db, [{"number": 1, "story_id": 10, "state": "open", "head_sha": "a"}])
        with self.assertRaises(sync.OutOfTime):
            sync.pr_stories(db, self.Late(), NOW)
        self.assertIsNone(store.get_meta(db, "missing_stories"))

    def test_github_out_of_time_stops_without_waiting_on_another_writer(self):
        with tempfile.TemporaryDirectory() as folder:
            path = f"{folder}/queue.db"
            db = store.connect(path)
            store.set_meta(db, "repository", ["o", "n"])
            other = sqlite3.connect(path, isolation_level=None)
            other.execute("begin immediate")
            begun = time.monotonic()
            try:
                with github.deadline(begun - 1), self.assertRaises(github.OutOfTime):
                    sync.sync_github(db)
            finally:
                other.execute("rollback")
                other.close()
                db.close()
            self.assertLess(time.monotonic() - begun, 1)

    def test_a_new_slim_version_cut_after_the_delete_leaves_the_next_sync_full(self):
        class LateSearch(FakeShortcut):
            def find(self, **filters):
                raise sync.OutOfTime("out of time: Shortcut timed out")

        db = store.connect(":memory:")
        store.set_meta(db, "full_at", NOW - 5 * 60)
        store.put_story(db, {"id": 1, "state": "In Review", "done": False, "labels": [],
                             "links": [], "updated_at": "t0"})
        with self.assertRaises(sync.OutOfTime):
            sync.sync_shortcut(db, LateSearch(), NOW)
        self.assertIsNone(store.story(db, 1).get("updated_at"))
        shortcut = FakeShortcut()
        shortcut.story = lambda story_id: {"id": story_id, "name": "One", "updated_at": "t0"}
        sync.sync_shortcut(db, shortcut, NOW + 60)
        self.assertIn('state:"In Review"', shortcut.searches)
        self.assertEqual(store.story(db, 1)["updated_at"], "t0")

    def test_a_slim_bump_keeps_stored_stories_and_reads_them_again(self):
        db = store.connect(":memory:")
        store.put_story(db, {"id": 7, "state": "Passed Code Review", "done": False,
                             "labels": [], "links": [], "updated_at": "t0"})
        read = []

        def story(story_id):
            read.append(story_id)
            return {"id": story_id, "name": "Seven", "updated_at": "t0"}
        shortcut = FakeShortcut()
        shortcut.story = story
        sync.sync_shortcut(db, shortcut, NOW)
        self.assertEqual(read, [7])
        self.assertEqual(store.story(db, 7)["updated_at"], "t0")

    def test_a_stored_story_gone_from_shortcut_after_a_bump_does_not_stop_the_sync(self):
        db = store.connect(":memory:")
        for story_id in (7, 8):
            store.put_story(db, {"id": story_id, "state": "Passed Code Review", "done": False,
                                 "labels": [], "links": [], "updated_at": "t0"})

        def story(story_id):
            if story_id == 8:
                raise sync.ShortcutError("Shortcut 404 on GET /api/v3/stories/8: gone")
            return {"id": story_id, "name": "Seven", "updated_at": "t0"}
        shortcut = FakeShortcut()
        shortcut.story = story
        sync.sync_shortcut(db, shortcut, NOW)
        self.assertEqual(store.story(db, 7)["updated_at"], "t0")
        self.assertIsNone(store.story(db, 8))
        self.assertEqual(store.get_meta(db, "missing_stories"), [8])
        self.assertEqual(store.get_meta(db, "full_at"), NOW)


class Budget(unittest.TestCase):
    """A sync that runs out of its budget stops without failing the tick."""

    def setUp(self):
        self.db = store.connect(":memory:")
        self.clock = 0.0
        self.made, self.find_deadlines = [], []

    def client(self, slow):
        test = self

        class Slow(FakeShortcut):
            def __init__(self, deadline, clock):
                super().__init__()
                self.deadline = deadline
                test.made.append(self)

            def find(self, **filters):
                test.find_deadlines.append(self.deadline)
                if slow:
                    test.clock = self.deadline
                    raise sync.OutOfTime("out of time: Shortcut timed out")
                return []
        return Slow

    def run_sync(self, slow=False, github_step=None):
        with mock.patch.object(sync, "sync_github", side_effect=github_step or (lambda db: None)):
            return sync.sync(self.db, NOW, clock=lambda: self.clock, client=self.client(slow))

    def test_a_shortcut_part_out_of_time_is_cut_not_an_error(self):
        store.set_meta(self.db, "synced_ok_at", NOW - 60)
        self.assertEqual(self.run_sync(slow=True), [])
        report = store.get_meta(self.db, "sync_report")
        self.assertEqual((report["at"], report["cut"]), (NOW, ["shortcut"]))
        self.assertEqual(store.get_meta(self.db, "synced_ok_at"), NOW - 60)

    def test_shortcut_stops_short_of_the_budget_so_github_has_the_rest(self):
        self.clock = 100.0
        self.run_sync()
        self.assertEqual(set(self.find_deadlines),
                         {100.0 + sync.BUDGET_SECONDS - sync.GITHUB_SECONDS})
        self.assertEqual([made.deadline for made in self.made],
                         [100.0 + sync.BUDGET_SECONDS - sync.GITHUB_SECONDS,
                          100.0 + sync.BUDGET_SECONDS])
        self.assertEqual(store.get_meta(self.db, "synced_ok_at"), NOW)

    def test_a_shortcut_that_finishes_early_hands_over_at_once(self):
        def started(db):
            self.github_at = self.clock

        class Quick(FakeShortcut):
            def __init__(this, deadline, clock):
                super().__init__()
                this.deadline = deadline

            def find(this, **filters):
                self.clock = 3.0
                return []

        with mock.patch.object(sync, "sync_github", side_effect=started):
            sync.sync(self.db, NOW, clock=lambda: self.clock, client=Quick)
        self.assertEqual(self.github_at, 3.0)
        self.assertEqual(store.get_meta(self.db, "synced_ok_at"), NOW)

    def test_github_out_of_time_is_cut_and_pr_stories_and_demos_skipped(self):
        def slow_github(db):
            raise github.OutOfTime("out of time in gh api graphql")

        with mock.patch.object(sync, "pr_stories") as stories, \
                mock.patch.object(sync, "demo_prs") as demos:
            self.assertEqual(self.run_sync(github_step=slow_github), [])
        stories.assert_not_called()
        demos.assert_not_called()
        self.assertEqual(store.get_meta(self.db, "sync_report")["cut"], ["github"])

    def test_each_part_reports_how_long_it_took(self):
        def github_takes_four(db):
            self.clock += 4

        self.run_sync(github_step=github_takes_four)
        self.assertEqual(store.get_meta(self.db, "sync_report")["took"],
                         {"shortcut": 0.0, "github": 4.0, "demo prs": 0.0,
                          "merged prs": 0.0, "pr stories": 0.0})

    def test_a_manual_sync_has_no_budget(self):
        with mock.patch.object(sync, "sync_github"), mock.patch.object(sync, "pr_stories"):
            sync.sync(self.db, NOW, budget=None, client=self.client(False))
        self.assertIsNone(self.made[0].deadline)


class SlowShortcut(unittest.TestCase):
    """Against a real socket: a Shortcut answer that never completes, one that is refused and
    retried, and several searches in flight at once each give way to GitHub on time, and the
    whole sync stops at its budget. The budget is scaled down from 25 s with GitHub's share."""

    BUDGET, GITHUB = 1.0, 0.2

    def setUp(self):
        self.db = store.connect(":memory:")
        store.set_meta(self.db, "slim_version", sync.SLIM_VERSION)
        store.set_meta(self.db, "states", {str(i): name
                                           for i, name in enumerate(roles.QUEUE_STATES, 1)})
        store.set_meta(self.db, "epics", {})
        store.set_meta(self.db, "lookups_at", NOW)
        store.set_meta(self.db, "epics_at", NOW)
        store.set_meta(self.db, "synced_ok_at", NOW - 60)
        self.github_at = None

    def run_sync(self, mode, github_step=None, full=False):
        def started(db):
            self.github_at = time.monotonic()
            if github_step:
                github_step()

        with slow_server(mode) as (url, served), \
                mock.patch.object(shortcut_api, "API", url), \
                mock.patch.object(sync, "GITHUB_SECONDS", self.GITHUB), \
                mock.patch.object(sync, "sync_github", side_effect=started):
            self.begun = time.monotonic()
            errors = sync.sync(self.db, NOW, full=full, budget=self.BUDGET,
                               client=lambda deadline, clock: shortcut_api.Shortcut(
                                   "t", deadline=deadline, clock=clock))
            self.ended = time.monotonic()
        self.served = served
        return errors

    def assert_github_on_time(self):
        self.assertLess(self.github_at - self.begun, self.BUDGET - self.GITHUB + 0.3)
        self.assertLess(self.ended - self.begun, self.BUDGET + 0.3)
        self.assertEqual(store.get_meta(self.db, "sync_report")["cut"], ["shortcut"])
        self.assertEqual(store.get_meta(self.db, "synced_ok_at"), NOW - 60)
        self.assertIsNone(store.get_meta(self.db, "shortcut_at"))

    def test_an_answer_that_never_completes(self):
        self.assertEqual(self.run_sync("trickle"), [])
        self.assert_github_on_time()

    def test_a_request_waiting_to_retry(self):
        self.assertEqual(self.run_sync("refuse"), [])
        self.assert_github_on_time()
        self.assertGreater(len(self.served), 2)

    def test_several_slow_searches_in_flight(self):
        self.assertEqual(self.run_sync("trickle", full=True), [])
        self.assert_github_on_time()
        self.assertGreater(len(self.served), 2)

    def test_both_held_past_the_budget_stop_at_it(self):
        real_run = github.subprocess.run

        def gh_hangs(args, **kwargs):
            return real_run(["sleep", "30"], **kwargs)

        with mock.patch.object(github.subprocess, "run", side_effect=gh_hangs):
            self.assertEqual(self.run_sync("trickle", lambda: github.gh("api", "graphql")), [])
        self.assertLess(self.ended - self.begun, self.BUDGET + 0.3)
        report = store.get_meta(self.db, "sync_report")
        self.assertEqual(report["cut"], ["shortcut", "github"])
        self.assertEqual(store.get_meta(self.db, "synced_ok_at"), NOW - 60)


class SlowWindow(unittest.TestCase):
    """The 14-day search took 20 s of the 25 s budget (sc-186626): a whole sync must finish
    inside the budget the timer uses when the search is slow only for a wide window."""

    def whole_sync(self, db, now, clock):
        class Slow(FakeShortcut):
            def find(self, **filters):
                super().find(**filters)
                since = filters.get("updated_at_start")
                wide = since and (datetime.datetime.fromisoformat(since).timestamp()
                                  < now - 2 * 86400)
                clock.now += 20 if wide else 1
                if clock.now > self.deadline:
                    raise sync.OutOfTime("out of time")
                return []

        def client(deadline, clock):
            shortcut = Slow()
            shortcut.deadline = deadline
            return shortcut

        with mock.patch.object(sync, "sync_github"), mock.patch.object(sync, "pr_stories"):
            sync.sync(db, now, force=True, full=True, clock=clock, client=client)

    def test_a_whole_sync_after_a_whole_one_completes_in_the_budget(self):
        class Clock:
            now = 0.0

            def __call__(self):
                return self.now
        db = store.connect(":memory:")
        store.set_meta(db, "slim_version", sync.SLIM_VERSION)
        store.set_meta(db, "full_at", NOW - sync.FULL_EVERY_SECONDS)
        self.whole_sync(db, NOW, Clock())
        self.assertEqual(store.get_meta(db, "sync_report")["cut"], [])
        self.assertEqual(store.get_meta(db, "full_at"), NOW)
        self.assertEqual(store.get_meta(db, "synced_ok_at"), NOW)

    def test_the_first_whole_sync_after_a_slim_bump_completes_in_the_budget(self):
        class Clock:
            now = 0.0

            def __call__(self):
                return self.now
        db = store.connect(":memory:")
        self.whole_sync(db, NOW, Clock())
        self.assertEqual(store.get_meta(db, "sync_report")["cut"], [])
        self.assertEqual(store.get_meta(db, "full_at"), NOW)


class Overlap(unittest.TestCase):
    """A sync that finishes after a later-started one leaves the later one's report."""

    def test_the_later_started_sync_keeps_the_report(self):
        db = store.connect(":memory:")

        def client(deadline, clock):
            shortcut = FakeShortcut()
            shortcut.deadline = deadline
            return shortcut

        with mock.patch.object(sync, "sync_github"), mock.patch.object(sync, "pr_stories"):
            sync.sync(db, NOW + 10, client=client)
            sync.sync(db, NOW, force=True, client=client)
        self.assertEqual(store.get_meta(db, "sync_report")["at"], NOW + 10)
        self.assertEqual(store.get_meta(db, "synced_ok_at"), NOW + 10)

    def test_a_report_that_fails_to_store_leaves_no_transaction_open(self):
        db = store.connect(":memory:")
        with mock.patch.object(store, "set_meta", side_effect=sqlite3.OperationalError("full")):
            with self.assertRaises(sqlite3.OperationalError):
                sync.publish(db, NOW, [], {}, [])
        self.assertFalse(db.in_transaction)
        sync.publish(db, NOW, [], {}, [])
        self.assertEqual(store.get_meta(db, "synced_ok_at"), NOW)


class CatchUp(unittest.TestCase):
    """A sync cut at its budget keeps the stories it read, so a backlog clears over ticks."""

    ID = {name: i for i, name in enumerate(roles.QUEUE_STATES, 1)}

    def board(self, count, reads, state="To Do", branch=None, history=()):
        """A fake holding `count` changed stories, that answers `reads` story reads a tick."""
        test, left, updates = self, [0], []

        class Board(FakeShortcut):
            def find(self, **filters):
                super().find(**filters)
                if filters.get("archived") or "workflow_state_id" in filters:
                    return []
                return [{"id": i, "updated_at": "t1"} for i in range(1, count + 1)]

            def story(self, story_id):
                if not (branch and story_id == 1):
                    if left[0] <= 0:
                        raise sync.OutOfTime("out of time: Shortcut timed out")
                    left[0] -= 1
                raw = {"id": story_id, "name": "s", "updated_at": "t1",
                       "workflow_state_id": test.ID[state]}
                if branch and story_id == 1:
                    raw["branches"] = [{"name": branch, "pull_requests": []}]
                return raw

            def history(self, story_id):
                return list(history)

            def update(self, story_id, **fields):
                updates.append((story_id, fields))
                return dict(self.story(story_id), **fields)
        self.refill = lambda: left.__setitem__(0, reads)
        self.updates = updates
        return Board()

    def tick(self, db, shortcut, now):
        self.refill()
        try:
            sync.sync_shortcut(db, shortcut, now)
        except sync.OutOfTime:
            return False
        return True

    def test_a_backlog_of_a_thousand_is_read_over_ticks_and_ends_whole(self):
        db, shortcut = store.connect(":memory:"), self.board(1000, 150)
        ticks = 0
        while not self.tick(db, shortcut, NOW + 60 * ticks):
            ticks += 1
            self.assertIsNone(store.get_meta(db, "shortcut_at"))
            self.assertEqual(store.get_meta(db, "full_at"), NOW - 86400)
            self.assertLess(ticks, 10)
        self.assertEqual(len(store.stories(db)), 1000)
        ticks += 1
        self.assertTrue(self.tick(db, shortcut, NOW + 60 * ticks))
        self.assertEqual(store.get_meta(db, "full_at"), NOW + 60 * ticks)

    def test_a_cut_keeps_what_it_read_so_the_next_tick_reads_only_the_rest(self):
        db, shortcut = store.connect(":memory:"), self.board(100, 40)
        self.assertFalse(self.tick(db, shortcut, NOW))
        self.assertEqual(len(store.stories(db)), 40)

    def test_a_story_a_cut_stored_still_gets_the_ux_push_check_later(self):
        pushed = {"actions": [{"changes": {"workflow_state_id": {
            "old": self.ID["Needs Design"], "new": self.ID["Ready For Dev"]}}}],
            "references": [{"entity_type": "branch", "id": 7, "name": "ux/sc-1-pill"}]}
        db = store.connect(":memory:")
        shortcut = self.board(5, 1, state="Ready For Dev", branch="ux/sc-1-pill",
                              history=[pushed])
        self.assertFalse(self.tick(db, shortcut, NOW))
        self.assertIsNone(store.story(db, 1)["updated_at"])
        self.assertEqual(self.updates, [])
        self.assertTrue(self.tick(db, shortcut, NOW + 60) or self.tick(db, shortcut, NOW + 120)
                        or self.tick(db, shortcut, NOW + 180))
        self.assertEqual(self.updates, [(1, {"workflow_state_id": self.ID["Needs Design"]})])


class Stall(unittest.TestCase):
    def test_no_stall_inside_fifteen_minutes_and_none_after_a_whole_sync(self):
        db = store.connect(":memory:")
        store.set_meta(db, "synced_ok_at", NOW)
        self.assertIsNone(sync.stalled(db, NOW + 14 * 60))
        self.assertIn("completed 12 Jan", sync.stalled(db, NOW + 15 * 60))

    def test_it_names_each_part_the_last_tick_cut(self):
        db = store.connect(":memory:")
        store.set_meta(db, "synced_ok_at", NOW)
        store.set_meta(db, "sync_report", {"at": NOW, "took": {}, "cut": ["shortcut", "github"]})
        self.assertTrue(sync.stalled(db, NOW + 3600).endswith("the last tick cut shortcut, github"))


class RerunRed(unittest.TestCase):
    """A red head's failed jobs are rerun once before its builder is woken."""

    HEAD = "c" * 40
    LINK = "https://github.com/o/r/actions/runs/{run}/job/9"

    def setUp(self):
        self.db, self.said, self.reran = store.connect(":memory:"), [], []
        self.put(checks="red")

    def put(self, checks, head=HEAD):
        store.put_pr(self.db, {"number": 7, "story_id": 1, "state": "open", "draft": False,
                               "head_sha": head, "checks": checks})

    def checks(self):
        return store.prs(self.db)[0]["checks"]

    def tick(self, now, found):
        with mock.patch.object(github, "pr_checks", return_value=found), \
                mock.patch.object(github, "rerun_failed", side_effect=self.reran.append):
            sync.rerun_red(self.db, now, self.said.append)

    def failed(self, run="41"):
        return {"bucket": "fail", "link": self.LINK.format(run=run)}

    def test_a_red_head_is_rerun_once_and_reads_pending_meanwhile(self):
        self.tick(NOW, [self.failed("41"), self.failed("42"), {"bucket": "pass"}])
        self.assertEqual(self.reran, ["41", "42"])
        self.assertEqual(self.checks(), "pending")
        self.assertIn("PR #7: reran the failed jobs of runs 41, 42", self.said[0])
        self.put(checks="red")
        self.tick(NOW + 60, [self.failed()])
        self.assertEqual((self.reran, self.checks()), (["41", "42"], "pending"))
        self.put(checks="red")
        self.tick(NOW + sync.RERUN_GRACE + 60, [self.failed()])
        self.assertEqual((self.reran, self.checks()), (["41", "42"], "red"))

    def test_a_run_with_jobs_still_going_waits_for_them(self):
        self.tick(NOW, [self.failed(), {"bucket": "pending"}])
        self.assertEqual((self.reran, self.checks()), ([], "pending"))
        self.tick(NOW + 60, [self.failed()])
        self.assertEqual(self.reran, ["41"])

    def test_a_sync_keeps_a_head_being_rerun_pending(self):
        self.tick(NOW, [self.failed()])
        prs = [{"number": 7, "state": "open", "head_sha": self.HEAD, "checks": "red"}]
        sync.hold_red(prs, store.get_meta(self.db, "reran_red"), NOW + 60)
        self.assertEqual(prs[0]["checks"], "pending")

    def test_a_new_head_is_rerun_again(self):
        self.tick(NOW, [self.failed()])
        self.put(checks="red", head="d" * 40)
        self.tick(NOW + sync.RERUN_GRACE + 60, [self.failed("43")])
        self.assertEqual(self.reran, ["41", "43"])

    def test_a_failure_with_no_run_to_rerun_wakes_the_builder_at_once(self):
        self.tick(NOW, [{"bucket": "fail", "link": "https://ci.example/status/1"}])
        self.assertEqual((self.reran, self.checks()), ([], "red"))
