"""The service fetches nothing: its fetcher refuses every URL, so a guest name cannot load one."""

import unittest
from unittest import mock

import server


class Fetches(unittest.TestCase):
    def test_the_fetcher_refuses_every_url(self):
        for url in ["http://example.test/x.png", "https://example.test/a.css", "file:///etc/passwd", "data:text/plain,x"]:
            with self.assertRaises(server.Refused):
                server.Refusing().fetch(url)

    def test_a_remote_image_and_import_load_nothing(self):
        with mock.patch("urllib.request.urlopen", side_effect=AssertionError("fetched")), \
             mock.patch("socket.create_connection", side_effect=AssertionError("fetched")):
            pdf = server.render(
                '<style>@import url(http://example.test/a.css);</style><img src="http://example.test/x.png"><p>ok</p>',
                "t",
                "en",
            )
        self.assertTrue(pdf.startswith(b"%PDF-"))


if __name__ == "__main__":
    unittest.main()
