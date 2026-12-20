"""The Shortcut client's retries, against a stubbed urlopen."""

import http.client
import io
import time
import unittest
import urllib.error
import urllib.request
from unittest import mock

from soirely_queue import shortcut
from soirely_queue.shortcut import OutOfTime, Shortcut, ShortcutError

from .slow_server import slow_server


def refusal(code):
    return urllib.error.HTTPError("u", code, "x", {}, io.BytesIO(b"conflict"))


class Ok:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def read(self):
        return b'{"id": 1}'


class Retries(unittest.TestCase):
    def call(self, method, outcomes):
        with mock.patch("urllib.request.urlopen", side_effect=outcomes) as opened, \
                mock.patch("time.sleep"):
            try:
                return Shortcut("t").call(method, "/api/v3/stories/1", {}), opened.call_count
            except ShortcutError as error:
                return error, opened.call_count

    def test_a_put_retries_a_conflict(self):
        said, calls = self.call("PUT", [refusal(409), Ok()])
        self.assertEqual((said, calls), ({"id": 1}, 2))

    def test_a_post_is_never_repeated(self):
        said, calls = self.call("POST", [refusal(409), Ok()])
        self.assertIsInstance(said, ShortcutError)
        self.assertEqual(calls, 1)

    def test_a_refusal_other_than_a_conflict_is_final(self):
        said, calls = self.call("PUT", [refusal(422), Ok()])
        self.assertIn("422", str(said))
        self.assertEqual(calls, 1)

    def test_a_get_retries_a_read_that_times_out(self):
        said, calls = self.call("GET", [TimeoutError("The read operation timed out"), Ok()])
        self.assertEqual((said, calls), ({"id": 1}, 2))

    def test_a_put_retries_a_connection_lost_mid_response(self):
        said, calls = self.call("PUT", [http.client.IncompleteRead(b"{"), Ok()])
        self.assertEqual((said, calls), ({"id": 1}, 2))

    def test_a_post_that_times_out_is_not_repeated_and_names_shortcut(self):
        said, calls = self.call("POST", [TimeoutError("The read operation timed out"), Ok()])
        self.assertEqual(str(said), "Shortcut timed out on POST /api/v3/stories/1")
        self.assertEqual(calls, 1)

    def test_a_find_is_a_post_that_only_reads_so_it_retries(self):
        with mock.patch("urllib.request.urlopen",
                        side_effect=[TimeoutError("timed out"), Ok()]) as opened, \
                mock.patch("time.sleep"):
            self.assertEqual(Shortcut("t").find(workflow_state_id=7), {"id": 1})
        self.assertEqual(opened.call_count, 2)
        sent = opened.call_args.args[0]
        self.assertEqual((sent.get_method(), sent.full_url.rsplit("/api", 1)[1]),
                         ("POST", "/v3/stories/search"))
        self.assertEqual(sent.data, b'{"archived": false, "workflow_state_id": 7}')

    def test_a_get_that_always_times_out_names_shortcut(self):
        said, calls = self.call("GET", [TimeoutError("The read operation timed out")] * 3)
        self.assertEqual(str(said), "Shortcut timed out on GET /api/v3/stories/1")
        self.assertEqual(calls, 3)


class Download(unittest.TestCase):
    def test_a_file_comes_back_as_its_bytes_with_the_token_sent(self):
        with mock.patch.object(shortcut.FILES, "open", return_value=Ok()) as opened:
            data = Shortcut("t").download("https://media.app.shortcut.com/api/files/1")
        self.assertEqual(data, b'{"id": 1}')
        self.assertEqual(opened.call_args.args[0].get_header("Shortcut-token"), "t")

    def test_the_token_never_goes_to_a_host_other_than_shortcut_s(self):
        for url in ("https://example.com/f/1", "https://shortcut.com.example.com/f/1",
                    "http://media.app.shortcut.com/f/1"):
            with mock.patch.object(shortcut.FILES, "open") as opened, \
                    self.assertRaisesRegex(ShortcutError, "served by Shortcut"):
                Shortcut("t").download(url)
            opened.assert_not_called()

    def test_a_redirect_away_from_shortcut_drops_the_token_and_one_within_keeps_it(self):
        def follow(newurl):
            request = urllib.request.Request("https://media.app.shortcut.com/api/files/1",
                                             headers={"Shortcut-Token": "t"})
            return shortcut.TokenStaysWithShortcut().redirect_request(
                request, None, 302, "Found", {}, newurl)
        self.assertIsNone(follow("https://bucket.s3.amazonaws.com/f/1").get_header("Shortcut-token"))
        self.assertEqual(follow("https://app.shortcut.com/f/1").get_header("Shortcut-token"), "t")
        self.assertIsNone(follow("http://app.shortcut.com/f/1").get_header("Shortcut-token"))

    def test_a_refused_download_names_the_code(self):
        with mock.patch.object(shortcut.FILES, "open", side_effect=refusal(404)), \
                self.assertRaisesRegex(ShortcutError, "404"):
            Shortcut("t").download("https://media.app.shortcut.com/api/files/1")


class Clock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


class Deadline(unittest.TestCase):
    """A sync's Shortcut stops at its deadline rather than retrying past it."""

    def test_each_wait_is_cut_to_the_time_left(self):
        clock = Clock()
        clock.now = 15.0
        with mock.patch("urllib.request.urlopen", return_value=Ok()) as opened:
            Shortcut("t", deadline=25.0, clock=clock).call("GET", "/api/v3/stories/1")
        self.assertEqual(opened.call_args.kwargs["timeout"], 10.0)

    def test_a_read_timed_out_at_the_deadline_is_out_of_time_not_retried(self):
        clock = Clock()

        def times_out(*_, timeout):
            clock.now += timeout
            raise TimeoutError("The read operation timed out")

        with mock.patch("urllib.request.urlopen", side_effect=times_out) as opened, \
                mock.patch("time.sleep"):
            with self.assertRaises(OutOfTime):
                Shortcut("t", deadline=25.0, clock=clock).call("GET", "/api/v3/stories/1")
        self.assertEqual(opened.call_count, 1)

    def test_a_call_after_the_deadline_never_starts(self):
        clock = Clock()
        clock.now = 30.0
        with mock.patch("urllib.request.urlopen") as opened:
            with self.assertRaises(OutOfTime):
                Shortcut("t", deadline=25.0, clock=clock).call("GET", "/api/v3/stories/1")
        opened.assert_not_called()

    def test_an_answer_that_keeps_trickling_is_abandoned_at_the_deadline(self):
        with slow_server() as (url, served):
            begun = time.monotonic()
            with self.assertRaises(OutOfTime):
                Shortcut("t", deadline=begun + 0.5).call("GET", url + "/api/v3/stories/1")
            took = time.monotonic() - begun
        self.assertEqual(served, ["/api/v3/stories/1"])
        self.assertLess(took, 1.0)

    def test_without_a_deadline_a_read_timeout_is_retried(self):
        with mock.patch("urllib.request.urlopen",
                        side_effect=[TimeoutError("timed out"), Ok()]) as opened, \
                mock.patch("time.sleep"):
            said = Shortcut("t").call("GET", "/api/v3/stories/1")
        self.assertEqual((said, opened.call_count), ({"id": 1}, 2))
