"""Stands in for Axiom on a QA server, to prove the log shipper (deploy/README.md, "Turning Axiom on").

serve: records every request it is sent, its path, token and events, one JSON line each, in /records.
check <container>: reads that container's stdout, then its stderr, from `docker logs`, on stdin and
prints each line the record lacks, then a count; exits non-zero if any is missing or the token was
wrong.
"""

import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

RECORD = "/records/received.ndjson"


class Recorder(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        text = body.decode("utf-8", "replace").strip()
        events = json.loads(text) if text.startswith("[") else [json.loads(line) for line in text.splitlines() if line]
        with open(RECORD, "a", encoding="utf-8") as record:
            for event in events:
                record.write(json.dumps({"path": self.path, "authorization": self.headers.get("Authorization"), "event": event}) + "\n")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b"{}")

    def log_message(self, *args):
        pass


def check(container):
    token = "Bearer " + os.environ["AXIOM_TOKEN"]
    received, wrong_token = set(), 0
    with open(RECORD, encoding="utf-8") as record:
        for line in record:
            entry = json.loads(line)
            if entry["authorization"] != token:
                wrong_token += 1
            if entry["event"].get("container") == container:
                received.add(entry["event"].get("message"))
    lines = [line.rstrip("\n") for line in sys.stdin if line.strip()]
    missing = [line for line in lines if line not in received]
    for line in missing:
        print("missing:", line)
    print(f"{container}: {len(lines) - len(missing)} of {len(lines)} lines received; {wrong_token} without the token")
    return 1 if missing or wrong_token or not lines else 0


if __name__ == "__main__":
    if sys.argv[1:2] == ["check"]:
        sys.exit(check(sys.argv[2]))
    os.makedirs(os.path.dirname(RECORD), exist_ok=True)
    ThreadingHTTPServer(("0.0.0.0", 8080), Recorder).serve_forever()
