"""A local HTTP server that never finishes an answer: it trickles a byte at a time, well
inside any per-read timeout, or refuses every request with a 503 Shortcut would retry."""

import contextlib
import http.server
import threading
import time


@contextlib.contextmanager
def slow_server(mode="trickle"):
    stop = threading.Event()
    served = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def handle_one(self):
            served.append(self.path)
            if mode == "refuse":
                self.send_response(503)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Content-Length", str(10 ** 6))
            self.end_headers()
            with contextlib.suppress(OSError):
                while not stop.is_set():
                    self.wfile.write(b" ")
                    self.wfile.flush()
                    time.sleep(0.05)

        do_GET = do_POST = do_PUT = handle_one

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}", served
    finally:
        stop.set()
        server.shutdown()
        server.server_close()
