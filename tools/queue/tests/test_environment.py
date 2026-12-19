import importlib
import os
import unittest
from unittest import mock

import tests


class WorkerVariablesTest(unittest.TestCase):
    def test_importing_the_suite_clears_the_worker_variables(self):
        worker = {"SOIRELY_WORKER": "1", "SQ_RUN_DIR": "/tmp/run"}
        with mock.patch.dict(os.environ, worker):
            importlib.reload(tests)

            self.assertNotIn("SOIRELY_WORKER", os.environ)
            self.assertNotIn("SQ_RUN_DIR", os.environ)
