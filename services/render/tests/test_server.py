"""The service fetches nothing: its fetcher refuses every URL, so a guest name cannot load one."""

import threading
import time
import unittest
import urllib.parse
from unittest import mock

import server


class Fetches(unittest.TestCase):
    def test_the_fetcher_refuses_every_url(self):
        for url in ["http://example.test/x.png", "https://example.test/a.css", "file:///etc/passwd", "data:text/plain,x"]:
            with self.assertRaises(server.Refused):
                server.Refusing().fetch(url)

    def test_an_svg_drawn_into_the_page_is_read_from_the_page_and_what_it_names_is_refused(self):
        svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><image href="http://example.test/x.png" width="4" height="4"/></svg>'
        url = "data:image/svg+xml," + urllib.parse.quote(svg)
        self.assertEqual(server.Refusing().fetch(url).read(), svg.encode())

        asked, fetch = [], server.Refusing.fetch

        def spy(fetcher, url, headers=None):
            asked.append(url)
            return fetch(fetcher, url, headers)

        with mock.patch.object(server.Refusing, "fetch", spy):
            server.render(f'<img alt="sign" src="{url}"><p>ok</p>', "t", "en")
        self.assertEqual(asked, [url, "http://example.test/x.png"])

    def test_render_hands_every_reference_to_the_refusing_fetcher(self):
        asked = []

        def spy(fetcher, url, headers=None):
            asked.append(url)
            raise server.Refused(url)

        with mock.patch.object(server.Refusing, "fetch", spy):
            pdf = server.render(
                '<style>@import url(http://example.test/a.css);</style><img src="http://example.test/x.png"><p>ok</p>',
                "t",
                "en",
            )
        self.assertTrue(pdf.startswith(b"%PDF-"))
        self.assertIn("http://example.test/a.css", asked)
        self.assertIn("http://example.test/x.png", asked)

    def test_render_uses_no_other_fetcher(self):
        with mock.patch("weasyprint.urls.URLFetcher.fetch") as default_fetch:
            server.render('<img src="http://example.test/x.png"><p>ok</p>', "t", "en")
        default_fetch.assert_not_called()


class Slots(unittest.TestCase):
    def test_a_third_render_waits_for_a_slot(self):
        started, release = [], threading.Event()

        def slow(html, title, language):
            started.append(html)
            release.wait(5)
            return b"%PDF-"

        with mock.patch.object(server, "SLOTS", threading.BoundedSemaphore(2)), mock.patch.object(server, "render", slow):
            threads = [threading.Thread(target=server.render_when_free, args=(str(n), "", "")) for n in range(3)]
            for t in threads:
                t.start()
            time.sleep(0.3)
            self.assertEqual(len(started), 2)
            release.set()
            for t in threads:
                t.join(5)
        self.assertEqual(len(started), 3)


if __name__ == "__main__":
    unittest.main()
