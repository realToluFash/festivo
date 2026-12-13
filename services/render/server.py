"""Turns the API's HTML into a tagged PDF/UA-1 PDF. Stateless, and it fetches nothing."""

import json
import multiprocessing
import os
import re
import selectors
import socket
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from pydyf import PDF
from weasyprint import CSS, HTML, layout
from weasyprint.formatting_structure.boxes import MarginBox
from weasyprint.images import SVGImage
from weasyprint.pdf import tags
from weasyprint.pdf.stream import Stream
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


class Margins:
    """WeasyPrint 70 gives a page margin's text a structure element outside the tree, which a reader still finds through the parent tree on every page: a running head or foot is an artifact instead (PDF/UA-1 7.8)."""

    marked, build = Stream.marked, tags._build_box_tree

    @staticmethod
    def boxes(margin):
        stack = [margin]
        while stack:
            box = stack.pop()
            box = getattr(box, "_box", box)
            yield box
            stack.extend(getattr(box, "children", ()))

    @staticmethod
    def mark(page):
        for margin in page._page_box.children:
            if isinstance(margin, MarginBox):
                for box in Margins.boxes(margin):
                    box.in_margin = True

    def marked_unless_margin(stream, box, tag):
        return stream.artifact() if getattr(box, "in_margin", False) else Margins.marked(stream, box, tag)

    def build_outside_margins(box, parent, pdf, page_number, nums, annotations, marks):
        if not isinstance(box, MarginBox):
            return Margins.build(box, parent, pdf, page_number, nums, annotations, marks)
        for inside in Margins.boxes(box):
            marks.pop(inside, None)
        return iter(())


class Drawn:
    """A Floor plan places one table's SVG hundreds of times on a page, and WeasyPrint 70 walks the SVG again for each: drawn once at each size, then placed by reference, its PDF takes half the work to write (sc-149889)."""

    draw = SVGImage.draw

    def draw_once(image, stream, width, height, style):
        drawn = image.__dict__.setdefault("drawn", {})
        key = (id(stream._resources), width, height)
        if key not in drawn:
            group = stream.add_group(-width, -height, 3 * width, 3 * height)
            del group.extra["Group"]
            Drawn.draw(image, group, width, height, style)
            drawn[key] = (stream._resources, group.id)
        stream.draw_x_object(drawn[key][1])


class EmptyMargins:
    """WeasyPrint 70 sizes all 16 margin boxes of every page before it drops the empty ones: a document with nothing in its margins, such as 726 table cards, skips them (sc-153628)."""

    make = layout.make_margin_boxes
    SIDES = {"top": ("left", "center", "right"), "bottom": ("left", "center", "right"), "left": ("top", "middle", "bottom"), "right": ("top", "middle", "bottom")}
    BOXES = [f"@{side}-{part}" for side, parts in SIDES.items() for part in parts] + [f"@{v}-{h}-corner" for v in ("top", "bottom") for h in ("left", "right")]

    @staticmethod
    def generated(style):
        return style is not None and style["content"] not in ("normal", "inhibit", "none")

    def make_unless_empty(context, page, state):
        if any(EmptyMargins.generated(context.style_for(page.page_type, box)) for box in EmptyMargins.BOXES):
            return EmptyMargins.make(context, page, state)
        return iter(())


class Pages:
    """pydyf 0.13 lists every page again each time a tag asks for its own: kept until a page is added, 726 table cards are written in half the work (sc-153628)."""

    listed = PDF.page_references.fget

    def listed_once(pdf):
        count, references = pdf.__dict__.get("listed_pages", (-1, ()))
        if count != len(pdf.pages["Kids"]):
            count, references = pdf.listed_pages = len(pdf.pages["Kids"]), Pages.listed(pdf)
        return references


layout.make_margin_boxes = EmptyMargins.make_unless_empty
PDF.page_references = property(Pages.listed_once)
Stream.marked = Margins.marked_unless_margin
tags._build_box_tree = Margins.build_outside_margins
SVGImage.draw = Drawn.draw_once


def render(html, title, language):
    document = HTML(string=html, base_url="about:blank", url_fetcher=Refusing())
    rendered = document.render(stylesheets=[STYLE], pdf_variant="pdf/ua-1")
    for page in rendered.pages:
        Margins.mark(page)
    if title:
        rendered.metadata.title = title
    if language:
        rendered.metadata.lang = language
    return rendered.write_pdf(pdf_variant="pdf/ua-1")


class Abandoned(Exception):
    pass


def render_apart(made, html, title, language):
    try:
        with open("/proc/self/oom_score_adj", "w") as score:
            score.write("1000")
    except OSError:
        pass
    try:
        made.send((True, render(html, title, language)))
    except Exception as error:
        made.send((False, f"{type(error).__name__}: {error}"))


def gone(client):
    try:
        return client.recv(1, socket.MSG_PEEK | socket.MSG_DONTWAIT) == b""
    except BlockingIOError:
        return False
    except OSError:
        return True


def render_watched(html, title, language, client=None):
    """In a process of its own, so the memory it took is returned, the service outlives one the kernel kills, and one whose client has hung up stops (sc-149889)."""
    made, sent = PROCESSES.Pipe(duplex=False)
    worker = PROCESSES.Process(target=render_apart, args=(sent, html, title, language), daemon=True)
    worker.start()
    sent.close()
    watched = selectors.DefaultSelector()
    watched.register(made, selectors.EVENT_READ)
    if client is not None:
        watched.register(client, selectors.EVENT_READ)
    try:
        while True:
            ready = {key.fileobj for key, _ in watched.select()}
            if made in ready:
                try:
                    done, result = made.recv()
                except EOFError:
                    worker.join()
                    raise RuntimeError(f"the render process ended with {worker.exitcode}") from None
                if not done:
                    raise RuntimeError(result)
                return result
            if gone(client):
                raise Abandoned()
            watched.unregister(client)
    finally:
        watched.close()
        made.close()
        if worker.is_alive():
            worker.kill()
        worker.join()


def render_when_free(html, title, language, client=None):
    with SLOTS:
        return render_watched(html, title, language, client)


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
            pdf = render_when_free(html, title, language, self.connection)
        except Abandoned:
            self.close_connection = True
            return
        except Exception as error:
            print(f"render failed: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
            return self.reply(500, b"render failed")
        self.reply(200, pdf, "application/pdf")

    def log_message(self, format, *args):
        pass


PROCESSES = multiprocessing.get_context("forkserver")

if __name__ == "__main__":
    multiprocessing.set_forkserver_preload(["__main__"])
    ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()
