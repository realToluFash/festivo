"""Turns the API's HTML into a tagged PDF/UA-1 PDF. Stateless, and it fetches nothing."""

import json
import os
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from weasyprint import CSS, HTML
from weasyprint.urls import URLFetcher

MAX_BODY = 32 * 1024 * 1024
SLOTS = threading.BoundedSemaphore(int(os.environ.get("RENDER_CONCURRENCY", "2")))
LANGUAGE = re.compile(r"^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$")
STYLE = CSS(filename=os.path.join(os.path.dirname(os.path.abspath(__file__)), "document.css"))


class Refused(Exception):
    pass


class Refusing(URLFetcher):
    def fetch(self, url, headers=None):
        if url.startswith("data:image/svg+xml,"):
            return super().fetch(url, headers)
        raise Refused(url)


def render(html, title, language):
    document = HTML(string=html, base_url="about:blank", url_fetcher=Refusing())
    rendered = document.render(stylesheets=[STYLE], pdf_variant="pdf/ua-1")
    if title:
        rendered.metadata.title = title
    if language:
        rendered.metadata.lang = language
    return rendered.write_pdf(pdf_variant="pdf/ua-1")


def render_when_free(html, title, language):
    with SLOTS:
        return render(html, title, language)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def reply(self, status, body=b"", content_type="text/plain"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            self.reply(200, b"ok")
        else:
            self.reply(404)

    def do_POST(self):
        if self.path != "/pdf":
            return self.reply(404)
        try:
            length = int(self.headers.get("Content-Length", "-1"))
        except ValueError:
            length = -1
        if length < 0 or length > MAX_BODY:
            return self.reply(400, b"bad length")
        try:
            payload = json.loads(self.rfile.read(length))
            html, title, language = payload["html"], payload.get("title", ""), payload.get("lang", "")
            if not isinstance(html, str) or not isinstance(title, str) or not isinstance(language, str):
                raise ValueError
            if language and not LANGUAGE.match(language):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return self.reply(400, b"expected JSON with html, title and lang")
        try:
            pdf = render_when_free(html, title, language)
        except Exception as error:
            print(f"render failed: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
            return self.reply(500, b"render failed")
        self.reply(200, pdf, "application/pdf")

    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()
