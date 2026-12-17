"""The service fetches nothing: its fetcher refuses every URL, so a guest name cannot load one."""

import http.client
import json
import os
import re
import signal
import socket
import threading
import time
import unittest
import urllib.parse
import zlib
from unittest import mock

import pydyf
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

        def slow(html, title, language, client=None):
            started.append(html)
            release.wait(5)
            return b"%PDF-"

        with mock.patch.object(server, "SLOTS", threading.BoundedSemaphore(2)), mock.patch.object(server, "render_watched", slow):
            threads = [threading.Thread(target=server.render_when_free, args=(str(n), "", "")) for n in range(3)]
            for t in threads:
                t.start()
            time.sleep(0.3)
            self.assertEqual(len(started), 2)
            release.set()
            for t in threads:
                t.join(5)
        self.assertEqual(len(started), 3)


class Apart(unittest.TestCase):
    """sc-149889: a render the client has given up on stops, and one the kernel kills takes only itself with it."""

    SLOW = "".join(f"<p>Line {n}</p>" for n in range(40000))

    def setUp(self):
        self.workers = []
        context = server.PROCESSES

        class Watched:
            Pipe = staticmethod(context.Pipe)

            @staticmethod
            def Process(*args, **kwargs):
                worker = context.Process(*args, **kwargs)
                self.workers.append(worker)
                return worker

        patched = mock.patch.object(server, "PROCESSES", Watched)
        patched.start()
        self.addCleanup(patched.stop)
        self.service = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=self.service.serve_forever, daemon=True).start()
        self.addCleanup(self.service.server_close)
        self.addCleanup(self.service.shutdown)
        self.port = self.service.server_address[1]

    def post(self, html):
        body = json.dumps({"html": html, "title": "t", "lang": "en"}).encode()
        client = socket.create_connection(("127.0.0.1", self.port))
        client.sendall(b"POST /pdf HTTP/1.1\r\nHost: render\r\nContent-Type: application/json\r\nContent-Length: " + str(len(body)).encode() + b"\r\n\r\n" + body)
        return client

    def rendering(self):
        deadline = time.monotonic() + 30
        while not (self.workers and self.workers[-1].pid) and time.monotonic() < deadline:
            time.sleep(0.05)
        self.assertTrue(self.workers, "no render started")
        return self.workers[-1]

    def stopped(self, worker):
        deadline = time.monotonic() + 5
        while worker.exitcode is None and time.monotonic() < deadline:
            time.sleep(0.05)
        return worker.exitcode is not None

    def get(self, path):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        connection.request("GET", path)
        status = connection.getresponse().status
        connection.close()
        return status

    def made(self):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=60)
        connection.request("POST", "/pdf", json.dumps({"html": "<p>next</p>", "title": "t", "lang": "en"}), {"Content-Type": "application/json"})
        response = connection.getresponse()
        made = response.status, response.read()
        connection.close()
        return made

    def test_a_render_whose_client_goes_away_stops_and_the_service_makes_the_next_pdf(self):
        client = self.post(self.SLOW)
        worker = self.rendering()
        time.sleep(0.5)
        client.close()

        self.assertTrue(self.stopped(worker), "the render went on after its client went away")
        self.assertEqual(worker.exitcode, -signal.SIGKILL)
        self.assertEqual(self.get("/health"), 200)
        status, pdf = self.made()
        self.assertEqual(status, 200)
        self.assertTrue(pdf.startswith(b"%PDF-"))

    def test_a_render_the_kernel_kills_answers_500_and_the_service_makes_the_next_pdf(self):
        client = self.post(self.SLOW)
        worker = self.rendering()
        os.kill(worker.pid, signal.SIGKILL)
        client.settimeout(10)
        answer = client.recv(256)
        client.close()

        self.assertTrue(answer.startswith(b"HTTP/1.1 500 "), answer)
        self.assertEqual(self.get("/health"), 200)
        status, pdf = self.made()
        self.assertEqual(status, 200)
        self.assertTrue(pdf.startswith(b"%PDF-"))


class Margins(unittest.TestCase):
    HTML = (
        "<style>@page { size: A6; margin: 80pt 20pt 40pt; @top-center { content: element(head) } @bottom-center { content: element(foot) } }"
        " @page :first { margin-top: 20pt; @top-center { content: none } } .again { position: running(head) } footer { position: running(foot) }</style>"
        '<header class="again"><h1>Running head</h1><p>Event line</p></header><footer><p>Running foot</p></footer>'
        "<h1>Running head</h1><p>Event line</p>" + "".join(f"<p>Line {n}</p>" for n in range(60))
    )

    @staticmethod
    def readable(pdf):
        parts = [pdf]
        for body in re.findall(rb"stream\r?\n(.*?)\r?\nendstream", pdf, re.S):
            try:
                parts.append(zlib.decompress(body))
            except zlib.error:
                pass
        return b"\n".join(parts)

    def test_a_running_head_and_foot_are_artifacts_and_page_ones_head_is_read_once(self):
        pdf = self.readable(server.render(self.HTML, "t", "en"))
        pages = len(re.findall(rb"/Type\s*/Page\b", pdf))
        self.assertGreater(pages, 2)
        self.assertEqual(len(re.findall(rb"/S\s*/H1\b", pdf)), 1)
        self.assertGreaterEqual(len(re.findall(rb"/Artifact\s+BMC", pdf)), 2 * pages - 1)

    def test_the_body_is_still_tagged(self):
        pdf = self.readable(server.render(self.HTML, "t", "en"))
        self.assertEqual(len(re.findall(rb"/S\s*/P\b", pdf)), 61)


class DrawsOnce(unittest.TestCase):
    def test_an_svg_placed_many_times_is_drawn_once_and_each_place_is_still_a_figure(self):
        svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><circle cx="2" cy="2" r="1.5" fill="#fff" stroke="#000" stroke-width="0.3"/></svg>'
        url = "data:image/svg+xml," + urllib.parse.quote(svg)
        pages = "".join('<div class="p">' + "".join(f'<img alt="Table {p}-{n}" src="{url}" style="width: 8mm">' for n in range(30)) + "</div>" for p in range(2))
        pdf = server.render("<style>@page { size: A6 } .p { break-after: page }</style>" + pages, "t", "en")
        streams = [zlib.decompress(body) for body in re.findall(rb"stream\r?\n(.*?)\r?\nendstream", pdf, re.S)]
        readable = b"\n".join([pdf, *streams])
        self.assertEqual(len(re.findall(rb"/Type\s*/Page\b", readable)), 2)
        self.assertEqual(sum(1 for stream in streams if re.search(rb" c\s", stream)), 1)
        self.assertEqual(sum(stream.count(b" Do") for stream in streams), 60)
        self.assertEqual(len(re.findall(rb"/S\s*/Figure\b", readable)), 60)


class EmptyMargins(unittest.TestCase):
    def test_only_a_page_with_something_in_a_margin_has_its_margins_made(self):
        for keyword in (None, "@top-center", "@left-middle", "@bottom-right-corner"):
            style = f'<style>@page {{ margin: 40pt; {keyword} {{ content: "Edge" }} }}</style>' if keyword else ""
            with mock.patch.object(server.EmptyMargins, "make", wraps=server.EmptyMargins.make) as make:
                server.render(style + "<p>ok</p>", "t", "en")
            self.assertEqual(make.call_count, 1 if keyword else 0, keyword)


class ListsPagesOnce(unittest.TestCase):
    def test_the_pages_are_listed_once_for_every_tag_and_again_when_one_is_added(self):
        listed = []

        def spy(pdf):
            listed.append(len(pdf.pages["Kids"]) // 3)
            return listing(pdf)

        listing = server.Pages.listed
        with mock.patch.object(server.Pages, "listed", spy):
            pdf = server.render("<style>p { break-after: page }</style>" + "<p>One</p>" * 20, "t", "en")
            self.assertEqual(listed, [20])

            made = server.PDF()
            for count in (1, 2):
                made.add_page(pydyf.Dictionary({}))
                self.assertEqual(made.page_references, listing(made))
                self.assertEqual(len(made.page_references), count)
        self.assertTrue(pdf.startswith(b"%PDF-"))


if __name__ == "__main__":
    unittest.main()
