import sqlite3
import tempfile
import unittest
from pathlib import Path

from soirely_queue import store


class PutPrsTest(unittest.TestCase):
    def setUp(self):
        self.db = store.connect(Path(tempfile.mkdtemp()) / "q.db")

    def test_failure_keeps_the_old_rows(self):
        store.put_prs(self.db, [{"number": 1}, {"number": 2}])
        with self.assertRaises(TypeError):
            store.put_prs(self.db, [{"number": 3}, {"number": 4, "bad": object()}])
        self.assertEqual([1, 2], [pr["number"] for pr in store.prs(self.db)])
        self.assertFalse(self.db.in_transaction)

    def test_duplicate_numbers_do_not_fail(self):
        store.put_prs(self.db, [{"number": 1}, {"number": 1, "head_sha": "b"}])
        self.assertEqual(1, len(store.prs(self.db)))
