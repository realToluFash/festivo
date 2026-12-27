import os
import tempfile
import unittest

from soirely_queue import store

NOW = 1_000_000.0


def item(fingerprint, roles, kind="story", comments=None):
    return {"fingerprint": fingerprint, "pool": roles[0], "roles": roles, "kind": kind,
            "reason": fingerprint, "priority": 40, "story_id": 1, "pr": None,
            "comments": comments}


class Claims(unittest.TestCase):
    def setUp(self):
        self.db = store.connect(":memory:")

    def test_a_pooled_item_goes_to_one_role_only(self):
        store.record(self.db, [item("qa:story:sc-1", ["qa", "qa2"])], NOW)
        self.assertIsNotNone(store.claim(self.db, "qa", NOW))
        self.assertIsNone(store.claim(self.db, "qa2", NOW))

    def test_a_role_holds_one_item_at_a_time(self):
        store.record(self.db, [item("a", ["dev"]), item("b", ["dev"])], NOW)
        store.claim(self.db, "dev", NOW)
        self.assertIsNone(store.claim(self.db, "dev", NOW))
        self.assertIsNotNone(store.held_by(self.db, "dev", NOW))

    def test_a_role_with_several_workers_holds_one_item_each(self):
        store.record(self.db, [dict(item(f, ["pm"]), story_id=n)
                               for n, f in enumerate("abc")], NOW)
        first = store.claim(self.db, "pm", NOW, worker="pm", workers=2)
        second = store.claim(self.db, "pm", NOW, worker="pm-2", workers=2)
        self.assertNotEqual(first["id"], second["id"])
        self.assertIsNone(store.claim(self.db, "pm", NOW, worker="pm-3", workers=2))
        self.assertIsNone(store.claim(self.db, "pm", NOW, worker="pm", workers=3))
        self.assertEqual(store.held_by(self.db, "pm", NOW, "pm-2")["id"], second["id"])

    def test_two_workers_never_hold_the_same_story(self):
        store.record(self.db, [dict(item("a", ["pm"]), story_id=7),
                               dict(item("b", ["pm"]), story_id=7),
                               dict(item("c", ["pm"]), story_id=8)], NOW)
        store.claim(self.db, "pm", NOW, worker="pm", workers=2)
        self.assertEqual(store.claim(self.db, "pm", NOW, worker="pm-2", workers=2)["story_id"], 8)

    def test_two_lead_workers_never_hold_the_same_pull_request(self):
        store.record(self.db, [dict(item("review", ["lead"]), story_id=None, pr=40),
                               dict(item("threads", ["lead"]), story_id=None, pr=40),
                               dict(item("other", ["lead"]), story_id=None, pr=41)], NOW)
        self.assertEqual(store.claim(self.db, "lead", NOW, worker="lead", workers=2)["pr"], 40)
        self.assertEqual(store.claim(self.db, "lead", NOW, worker="lead-2", workers=2)["pr"], 41)

    def test_a_claim_made_by_hand_counts_as_the_first_worker_s(self):
        store.record(self.db, [item("a", ["pm"]), item("b", ["pm"])], NOW)
        store.claim(self.db, "pm", NOW)
        self.assertIsNotNone(store.held_by(self.db, "pm", NOW, "pm"))
        self.assertIsNone(store.held_by(self.db, "pm", NOW, "pm-2"))

    def test_a_lapsed_lease_puts_the_item_back(self):
        store.record(self.db, [item("a", ["dev"])], NOW)
        store.claim(self.db, "dev", NOW)
        later = NOW + (store.LEASE_MINUTES + 1) * 60
        store.record(self.db, [item("a", ["dev"])], later)
        self.assertIsNone(store.held_by(self.db, "dev", later))
        self.assertIsNotNone(store.claim(self.db, "dev", later))

    def test_an_open_item_takes_its_new_priority(self):
        store.record(self.db, [item("a", ["dev"]), item("b", ["dev"])], NOW)
        store.record(self.db, [item("a", ["dev"]), dict(item("b", ["dev"]), priority=5)],
                     NOW + 60)
        self.assertEqual(store.claim(self.db, "dev", NOW + 60)["fingerprint"], "b")

    def test_an_open_item_follows_the_roles_it_is_now_derived_for(self):
        store.record(self.db, [item("dev:story:sc-1", ["dev", "dev2"])], NOW)
        store.record(self.db, [item("dev:story:sc-1", ["dev", "dev2", "dev3"])], NOW + 60)
        self.assertEqual(store.waiting(self.db, "dev3")[0]["fingerprint"], "dev:story:sc-1")
        self.assertIsNotNone(store.claim(self.db, "dev3", NOW + 60))

    def test_a_role_dropped_from_an_open_item_is_no_longer_offered_it(self):
        store.record(self.db, [item("a", ["qa", "qa2"])], NOW)
        store.record(self.db, [item("a", ["qa"])], NOW + 60)
        self.assertEqual(store.waiting(self.db, "qa2"), [])

    def test_a_claimed_item_keeps_its_roles(self):
        store.record(self.db, [item("a", ["dev", "dev2"])], NOW)
        store.claim(self.db, "dev", NOW)
        store.record(self.db, [item("a", ["dev2", "dev3"])], NOW + 60)
        row = store.held_by(self.db, "dev", NOW + 60)
        self.assertEqual(row["roles"], "dev,dev2")

    def test_a_gone_item_reopens_for_its_new_roles(self):
        store.record(self.db, [item("a", ["dev"])], NOW)
        store.record(self.db, [], NOW + 60)
        store.record(self.db, [item("a", ["dev", "dev2"])], NOW + 120)
        self.assertEqual(store.waiting(self.db, "dev2")[0]["status"], "open")

    def test_within_a_priority_the_lower_rank_is_claimed_first(self):
        store.record(self.db, [dict(item("a", ["dev"]), rank=4),
                               dict(item("b", ["dev"]), rank=1)], NOW)
        self.assertEqual(store.claim(self.db, "dev", NOW)["fingerprint"], "b")

    def test_a_queue_from_before_ranks_gains_the_column(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "queue.db")
            old = store.connect(path)
            old.execute("drop table work")
            old.execute("create table work (id integer primary key, fingerprint text unique, "
                        "pool text, roles text, kind text, story_id integer, pr integer, "
                        "reason text, priority integer, comments text, status text default "
                        "'open', claimed_by text, lease_until real, first_seen real, "
                        "done_at real, note text)")
            old.close()
            db = store.connect(path)
            store.record(db, [item("a", ["dev"])], NOW)
            self.assertEqual(store.claim(db, "dev", NOW)["rank"], 0)
            db.close()

    def test_finished_work_does_not_come_back(self):
        store.record(self.db, [item("a", ["dev"])], NOW)
        row = store.claim(self.db, "dev", NOW)
        store.finish(self.db, row["id"], "built", NOW)
        store.record(self.db, [item("a", ["dev"])], NOW + 60)
        self.assertIsNone(store.claim(self.db, "dev", NOW + 60))

    def finish_review(self, at):
        row = store.claim(self.db, "lead", at)
        store.finish(self.db, row["id"], "read, not posted", at)

    def test_a_finished_review_still_due_comes_back_after_half_an_hour(self):
        review = item("lead:review:#40@abc", ["lead"], "review")
        store.record(self.db, [review], NOW)
        self.finish_review(NOW)
        store.record(self.db, [review], NOW + 29 * 60)
        self.assertEqual(store.waiting(self.db, "lead"), [])
        store.record(self.db, [review], NOW + 30 * 60)
        self.assertIsNotNone(store.claim(self.db, "lead", NOW + 30 * 60))

    def test_a_finished_review_comes_back_three_times_each_wait_twice_the_last(self):
        review = item("lead:review:#40@abc", ["lead"], "review")
        store.record(self.db, [review], NOW)
        at = NOW
        for minutes in (30, 60, 120):
            self.finish_review(at)
            store.record(self.db, [review], at + (minutes - 1) * 60)
            self.assertEqual(store.waiting(self.db, "lead"), [])
            at += minutes * 60
            store.record(self.db, [review], at)
            self.assertEqual(len(store.waiting(self.db, "lead")), 1)
        self.finish_review(at)
        store.record(self.db, [review], at + 24 * 60 * 60)
        self.assertEqual(store.waiting(self.db, "lead"), [])

    def finish_held(self, at):
        row = store.claim(self.db, "qa4", at)
        store.finish(self.db, row["id"], "waiting on [ops] for the app rows", at)

    def test_a_story_left_in_qa_reminds_its_tester_again_each_wait_twice_the_last(self):
        held = item("qa4:held:sc-7:2026-11-16", ["qa4"], "held")
        store.record(self.db, [held], NOW)
        at = NOW
        for hours in (2, 4, 8, 16, 24, 24):
            self.finish_held(at)
            store.record(self.db, [held], at + hours * 3600 - 60)
            self.assertEqual(store.waiting(self.db, "qa4"), [])
            at += hours * 3600
            store.record(self.db, [held], at)
            self.assertEqual(len(store.waiting(self.db, "qa4")), 1)

    def test_a_story_that_left_in_qa_reminds_nobody(self):
        store.record(self.db, [item("qa4:held:sc-7:2026-11-16", ["qa4"], "held")], NOW)
        self.finish_held(NOW)
        store.record(self.db, [], NOW + 48 * 3600)
        self.assertEqual(store.waiting(self.db, "qa4"), [])

    def test_a_finished_review_no_longer_due_stays_finished(self):
        store.record(self.db, [item("lead:review:#40@abc", ["lead"], "review")], NOW)
        self.finish_review(NOW)
        store.record(self.db, [], NOW + 60 * 60)
        self.assertEqual(store.waiting(self.db, "lead"), [])

    def test_finished_work_other_than_a_review_stays_finished_while_still_derived(self):
        inbox = item("lead:inbox", ["lead"], "inbox", [11])
        store.record(self.db, [inbox], NOW)
        store.finish(self.db, store.claim(self.db, "lead", NOW)["id"], None, NOW)
        store.record(self.db, [inbox], NOW + 60 * 60)
        self.assertEqual(store.waiting(self.db, "lead"), [])

    def test_work_that_no_longer_applies_is_retired(self):
        store.record(self.db, [item("a", ["dev"])], NOW)
        store.record(self.db, [], NOW + 60)
        self.assertEqual(store.waiting(self.db, "dev"), [])

    def test_finishing_an_inbox_item_marks_its_comments_handled(self):
        store.record(self.db, [item("lead:inbox", ["lead"], "inbox", [11, 12])], NOW)
        row = store.claim(self.db, "lead", NOW)
        store.finish(self.db, row["id"], None, NOW)
        self.assertEqual(store.handled(self.db), {("lead", 11), ("lead", 12)})
        self.assertEqual(store.last_run(self.db, "lead"), NOW)

    def test_worked_on_is_when_the_role_last_finished_an_item_on_each_story(self):
        story = lambda fp, story_id: dict(item(fp, ["l10n", "pm"]), story_id=story_id)
        store.record(self.db, [story("a", 1), story("b", 1), story("c", 2), story("d", 3)], NOW)
        for role, at in (("l10n", NOW + 10), ("l10n", NOW + 20), ("pm", NOW + 30)):
            store.finish(self.db, store.claim(self.db, role, NOW)["id"], None, at)
        store.claim(self.db, "l10n", NOW + 40)
        self.assertEqual(store.worked_on(self.db, "l10n"), {1: NOW + 20})
        self.assertEqual(store.worked_on(self.db, "pm"), {2: NOW + 30})



class Batches(unittest.TestCase):
    def setUp(self):
        self.db = store.connect(":memory:")

    def inbox(self, *stories, role="qa", more=()):
        store.record(self.db, [dict(item(f"inbox:{role}:sc-{n}", [role], kind="inbox"),
                                    story_id=n) for n in stories] + list(more), NOW)

    def ids(self, worker="qa"):
        return [row["id"] for row in store.held(self.db, "qa", NOW, worker)]

    def test_unset_or_one_claims_one_inbox_item_as_before(self):
        self.inbox(1, 2, 3)
        store.claim(self.db, "qa", NOW, worker="qa")
        self.assertEqual(self.ids(), [1])
        store.release(self.db, 1)
        store.claim(self.db, "qa", NOW, worker="qa", batch=1)
        self.assertEqual(self.ids(), [1])

    def test_a_batch_takes_the_roles_next_inbox_items_in_queue_order_up_to_its_size(self):
        self.inbox(1, 2, 3, 4)
        self.db.execute("update work set priority = 10 where id = 3")
        top = store.claim(self.db, "qa", NOW, worker="qa", batch=3)
        self.assertEqual(top["id"], 3)
        self.assertEqual(self.ids(), [3, 1, 2])
        self.assertEqual(store.held_by(self.db, "qa", NOW, "qa")["id"], 3)
        self.assertEqual([row["status"] for row in store.waiting(self.db, "qa")], ["open"])

    def test_other_work_is_never_batched_nor_joins_a_batch(self):
        self.inbox(2, 3, more=[dict(item("qa:story:sc-1", ["qa"]), priority=1)])
        store.claim(self.db, "qa", NOW, worker="qa", batch=5)
        self.assertEqual(self.ids(), [3])
        store.finish(self.db, 3, now=NOW)
        store.claim(self.db, "qa", NOW, worker="qa", batch=5)
        self.assertEqual(self.ids(), [1, 2])

    def test_a_batch_skips_a_story_another_worker_holds_or_another_machine_claimed(self):
        self.inbox(1, 2, 3, 4, role="pm",
                   more=[dict(item("story:sc-2", ["pm"]), story_id=2, priority=1)])
        store.claim(self.db, "pm", NOW, worker="pm", workers=2)
        store.claim(self.db, "pm", NOW, worker="pm-2", workers=2, batch=5,
                    skip={("pm", "sc-3")})
        self.assertEqual([row["story_id"] for row in store.held(self.db, "pm", NOW, "pm-2")],
                         [1, 4])

    def test_a_solo_item_or_one_picked_out_runs_alone(self):
        self.inbox(1, 2, 3)
        self.db.execute("update work set solo = 1 where id = 2")
        store.claim(self.db, "qa", NOW, worker="qa", batch=5,
                    alone=lambda row: row["story_id"] == 3)
        self.assertEqual(self.ids(), [1])
        store.finish(self.db, 1, now=NOW)
        store.claim(self.db, "qa", NOW, worker="qa", batch=5)
        self.assertEqual(self.ids(), [2])

    def test_a_worker_holding_a_batch_counts_once_against_the_roles_workers(self):
        self.inbox(1, 2, 3, role="pm")
        store.claim(self.db, "pm", NOW, worker="pm", workers=2, batch=2)
        self.assertIsNotNone(store.claim(self.db, "pm", NOW, worker="pm-2", workers=2))

    def test_an_item_handed_back_is_open_and_stays_solo_until_done(self):
        self.inbox(1, 2)
        store.claim(self.db, "qa", NOW, worker="qa", batch=2)
        store.hand_back(self.db, 2)
        row = store.item(self.db, 2)
        self.assertEqual((row["status"], row["claimed_by"], row["solo"]), ("open", None, 1))
        self.assertEqual(self.ids(), [1])

    def test_a_queue_from_before_batches_gains_the_solo_column(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "queue.db")
            old = store.connect(path)
            old.execute("alter table work drop column solo")
            old.close()
            self.assertIn("solo", {row["name"] for row in
                                   store.connect(path).execute("pragma table_info(work)")})


class FormerLinguists(unittest.TestCase):
    def test_what_the_locale_roles_dealt_with_and_noted_is_the_linguists(self):
        db = store.connect(":memory:")
        store.mark_handled(db, "fr", [41, 42])
        store.mark_handled(db, "pm", [43])
        store.add_note(db, "pt", 7, "pt merged at abc1234", NOW)
        store.merge_linguists(db)
        store.merge_linguists(db)
        self.assertLessEqual({("l10n", 41), ("l10n", 42)}, store.handled(db))
        self.assertNotIn(("l10n", 43), store.handled(db))
        self.assertEqual([row["note"] for row in store.notes(db, "l10n", 7)],
                         ["pt merged at abc1234"])

    def test_the_copy_runs_on_the_first_connect_only(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "queue.db")
            store.connect(path).close()
            db = store.connect(path)
            store.mark_handled(db, "fr", [51])
            db.close()
            db = store.connect(path)
            self.assertNotIn(("l10n", 51), store.handled(db))
            db.close()


class OwnersOrder(unittest.TestCase):
    def setUp(self):
        self.db = store.connect(":memory:")
        store.record(self.db, [dict(item(f, ["dev", "dev2"]), story_id=n)
                               for n, f in enumerate("abcd", 1)], NOW)
        self.ids = {row["reason"]: row["id"] for row in store.waiting(self.db, "dev")}

    def order(self, role="dev"):
        return "".join(row["reason"] for row in store.waiting(self.db, role))

    def test_what_the_owner_places_is_claimed_first_and_the_rest_follow_in_sqs_order(self):
        store.place(self.db, "dev", [self.ids["c"], self.ids["a"]])
        self.assertEqual(self.order(), "cabd")
        self.assertEqual(store.claim(self.db, "dev", NOW)["reason"], "c")

    def test_one_roles_order_leaves_a_shared_item_where_it_was_for_the_others(self):
        store.place(self.db, "dev", [self.ids["d"]])
        self.assertEqual((self.order(), self.order("dev2")), ("dabc", "abcd"))

    def test_an_item_that_no_longer_waits_is_left_out_and_none_puts_sqs_order_back(self):
        store.claim(self.db, "dev2", NOW)
        self.assertEqual(store.place(self.db, "dev", [self.ids["a"], self.ids["d"], 999]),
                         [self.ids["d"]])
        self.assertEqual(self.order(), "dbc")
        self.assertEqual(store.place(self.db, "dev", []), [])
        self.assertEqual(self.order(), "bcd")

    def test_a_sync_keeps_the_order_and_new_work_joins_behind_what_was_placed(self):
        store.place(self.db, "dev", [self.ids["d"], self.ids["b"]])
        store.record(self.db, [dict(item(f, ["dev", "dev2"]), story_id=n, priority=5 if f == "e"
                                    else 40) for n, f in enumerate("abcde", 1)], NOW + 60)
        self.assertEqual(self.order(), "dbeac")

    def test_a_place_goes_with_its_item_once_it_is_finished(self):
        store.place(self.db, "dev", [self.ids["d"]])
        store.finish(self.db, store.claim(self.db, "dev", NOW)["id"])
        store.record(self.db, [], NOW + 60)
        self.assertEqual(self.db.execute("select count(*) from places").fetchone()[0], 0)


class OwnersOrderAndBatches(unittest.TestCase):
    def setUp(self):
        self.db = store.connect(":memory:")
        store.record(self.db, [dict(item(f, ["pm"], kind="inbox" if f in "abc" else "story"),
                                    story_id=n, priority=10 if f in "abc" else 40)
                               for n, f in enumerate("abcs", 1)], NOW)
        self.ids = {row["reason"]: row["id"] for row in store.waiting(self.db, "pm")}

    def held(self):
        return "".join(row["reason"] for row in store.held(self.db, "pm", NOW))

    def waiting(self):
        return "".join(row["reason"] for row in store.waiting(self.db, "pm"))

    def test_a_batch_ends_at_a_placed_story_so_no_comment_is_claimed_ahead_of_it(self):
        store.place(self.db, "pm", [self.ids["a"], self.ids["s"]])
        store.claim(self.db, "pm", NOW, batch=5)
        self.assertEqual((self.held(), self.waiting()), ("a", "sbc"))

    def test_a_placed_comment_does_not_jump_a_placed_story_above_it(self):
        store.place(self.db, "pm", [self.ids["a"], self.ids["s"], self.ids["b"]])
        store.claim(self.db, "pm", NOW, batch=5)
        self.assertEqual((self.held(), self.waiting()), ("a", "sbc"))

    def test_a_batch_runs_on_through_unplaced_work_as_it_always_did(self):
        store.record(self.db, [dict(item(f, ["pm"], kind="inbox" if f in "abc" else "story"),
                                    story_id=n, priority=10 if f in "ac" else 40)
                               for n, f in enumerate("abcs", 1)], NOW)
        store.claim(self.db, "pm", NOW, batch=5)
        self.assertEqual(self.held(), "acb")

    def test_a_batch_is_held_in_the_order_the_owner_placed_it(self):
        store.place(self.db, "pm", [self.ids["c"], self.ids["a"]])
        top = store.claim(self.db, "pm", NOW, batch=5)
        self.assertEqual((top["reason"], self.held()), ("c", "cab"))
        self.assertEqual(store.held_by(self.db, "pm", NOW)["reason"], "c")


class OwnersWork(unittest.TestCase):
    def setUp(self):
        self.db = store.connect(":memory:")
        store.record(self.db, [item("a", ["dev"])], NOW)

    def test_work_the_owner_adds_is_first_and_outlives_a_sync_that_never_derived_it(self):
        added = store.add_owned(self.db, "dev", "tidy the seed script", None, NOW)
        store.record(self.db, [item("a", ["dev"])], NOW + 60)
        first = store.waiting(self.db, "dev")[0]
        self.assertEqual((first["id"], first["kind"], first["reason"], first["story_id"]),
                         (added, store.OWNER, "tidy the seed script", None))

    def test_it_is_taken_back_only_while_it_waits_and_only_if_the_owner_added_it(self):
        added = store.add_owned(self.db, "dev", "tidy the seed script", None, NOW)
        derived = store.waiting(self.db, "dev")[1]["id"]
        self.assertFalse(store.drop_owned(self.db, "dev", derived))
        self.assertFalse(store.drop_owned(self.db, "pm", added))
        self.assertTrue(store.drop_owned(self.db, "dev", added))
        self.assertEqual([row["id"] for row in store.waiting(self.db, "dev")], [derived])
        held = store.add_owned(self.db, "dev", "again", None, NOW)
        store.claim(self.db, "dev", NOW)
        self.assertFalse(store.drop_owned(self.db, "dev", held))


if __name__ == "__main__":
    unittest.main()
