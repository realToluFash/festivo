"""Shortcut's REST API, with the token from SHORTCUT_API_TOKEN."""

import http.client
import json
import mimetypes
import os
import pathlib
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

API = "https://api.app.shortcut.com"
TEAM = "6acb7a32-5acb-464f-b80d-b0994da161b4"
OWNER = "6acb7a32-5323-4319-be6c-6d43226fd986"
WORKFLOW = 500000005


def fetch(request, timeout):
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read() or b"null")


class ShortcutError(RuntimeError):
    pass


class OutOfTime(ShortcutError):
    """The deadline passed before Shortcut answered."""


# How often a request waited on under a deadline looks at the clock again.
WAIT_SLICE_SECONDS = 0.25


def shortcut_host(url):
    """Whether the token may go to `url`: Shortcut's own host, over https only."""
    parts = urllib.parse.urlsplit(url)
    host = parts.hostname or ""
    return parts.scheme == "https" and (host == "shortcut.com" or host.endswith(".shortcut.com"))


class TokenStaysWithShortcut(urllib.request.HTTPRedirectHandler):
    """A redirect away from Shortcut, to a storage host say, is followed without the token."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        follow = super().redirect_request(req, fp, code, msg, headers, newurl)
        if follow is not None and not shortcut_host(newurl):
            follow.remove_header("Shortcut-token")
        return follow


FILES = urllib.request.build_opener(TokenStaysWithShortcut)


class Shortcut:
    def __init__(self, token=None, deadline=None, clock=time.monotonic):
        self.token = token or os.environ.get("SHORTCUT_API_TOKEN")
        if not self.token:
            raise ShortcutError("SHORTCUT_API_TOKEN is not set")
        self.deadline, self.clock = deadline, clock

    def time_left(self, failure, wanted=60):
        if self.deadline is None:
            return wanted
        left = self.deadline - self.clock()
        if left <= 0:
            raise OutOfTime(f"out of time: {failure}")
        return min(wanted, left)

    def call(self, method, path, body=None, attempts=3, raw=None, content_type=None,
             safe=None):
        """Retries what Shortcut fails now and then: a 5xx, a dropped connection, a read
        that times out, and on a PUT the 409 a concurrent edit of the same story returns.
        Only GET and PUT, which are safe to repeat (RFC 9110 section 9.2.2), and a `safe`
        POST that only reads."""
        safe = method in ("GET", "PUT") if safe is None else safe
        url = path if path.startswith("http") else API + path
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None
                                            else None)
        request = urllib.request.Request(url, data=data, method=method, headers={
            "Shortcut-Token": self.token,
            "Content-Type": content_type or "application/json"})
        failure = "Shortcut call failed"
        where = f"{method} {path.split('?')[0]}"
        for attempt in range(attempts):
            timeout = self.time_left(failure)
            try:
                return self.send(request, timeout, f"Shortcut timed out on {where}")
            except urllib.error.HTTPError as error:
                detail = error.read().decode(errors="replace")[:200]
                failure = f"Shortcut {error.code} on {where}: {detail}"
                transient = error.code >= 500 or (error.code == 409 and method == "PUT")
                if not transient or not safe:
                    break
            except urllib.error.URLError as error:
                failure = f"Shortcut unreachable on {where}: {error.reason}"
                if not safe:
                    break
            except TimeoutError:
                failure = f"Shortcut timed out on {where}"
                if not safe:
                    break
            except (ConnectionError, http.client.HTTPException) as error:
                failure = f"Shortcut dropped the connection on {where}: {error!r}"
                if not safe:
                    break
            if attempt + 1 < attempts:
                time.sleep(self.time_left(failure, 2 ** attempt))
        self.time_left(failure)
        raise ShortcutError(failure)

    def send(self, request, timeout, failure):
        """The request's answer. `timeout` bounds each socket read, not the whole answer, so
        under a deadline the request runs on a thread of its own and is abandoned once the
        deadline passes, however steadily a slow answer keeps arriving."""
        if self.deadline is None:
            return fetch(request, timeout)
        done, outcome = threading.Event(), {}

        def run():
            try:
                outcome["answer"] = fetch(request, timeout)
            except BaseException as error:
                outcome["error"] = error
            finally:
                done.set()

        threading.Thread(target=run, daemon=True).start()
        while not done.wait(min(WAIT_SLICE_SECONDS, max(self.deadline - self.clock(), 0))):
            self.time_left(failure)
        if "error" in outcome:
            raise outcome["error"]
        return outcome["answer"]

    def search(self, query, pages=20):
        found = []
        path = "/api/v3/search/stories?" + urllib.parse.urlencode(
            {"query": query, "page_size": 25, "detail": "slim"})
        for _ in range(pages):
            body = self.call("GET", path)
            found.extend(body["data"])
            if not body.get("next"):
                break
            path = body["next"]
        return found

    def find(self, **filters):
        """Unarchived stories matching `filters`, in one call however many: unlike `search`,
        it is not paged 25 at a time, and `updated_at_start` takes a time, not only a day."""
        return self.call("POST", "/api/v3/stories/search", {"archived": False, **filters},
                         safe=True)

    def story(self, story_id):
        return self.call("GET", f"/api/v3/stories/{story_id}")

    def update(self, story_id, **fields):
        return self.call("PUT", f"/api/v3/stories/{story_id}", fields)

    def history(self, story_id):
        return self.call("GET", f"/api/v3/stories/{story_id}/history")

    def workflows(self):
        return self.call("GET", "/api/v3/workflows")

    def epics(self):
        return self.call("GET", "/api/v3/epics")

    def epic_states(self):
        return self.call("GET", "/api/v3/epic-workflow")["epic_states"]

    def epic(self, epic_id):
        return self.call("GET", f"/api/v3/epics/{epic_id}")

    def update_epic(self, epic_id, **fields):
        return self.call("PUT", f"/api/v3/epics/{epic_id}", fields)

    def labels(self):
        return self.call("GET", "/api/v3/labels?slim=true")

    def comment(self, story_id, text, parent_id=None):
        body = {"text": text}
        if parent_id:
            body["parent_id"] = parent_id
        return self.call("POST", f"/api/v3/stories/{story_id}/comments", body)

    def create_story(self, **fields):
        return self.call("POST", "/api/v3/stories", {"group_id": TEAM, **fields})

    def create_epic(self, **fields):
        return self.call("POST", "/api/v3/epics",
                         {"group_ids": [TEAM], "owner_ids": [OWNER], **fields})

    def add_task(self, story_id, description):
        return self.call("POST", f"/api/v3/stories/{story_id}/tasks",
                         {"description": description})

    def complete_task(self, story_id, task_id, complete=True):
        return self.call("PUT", f"/api/v3/stories/{story_id}/tasks/{task_id}",
                         {"complete": complete})

    def relate(self, subject_id, object_id, verb="relates to"):
        return self.call("POST", "/api/v3/story-links",
                         {"subject_id": subject_id, "object_id": object_id, "verb": verb})

    def unrelate(self, link_id):
        return self.call("DELETE", f"/api/v3/story-links/{link_id}")

    def download(self, url):
        """A story file's bytes. Its url answers only with the token, which goes to no host
        but Shortcut's."""
        if not shortcut_host(url):
            raise ShortcutError(f"a story file is served by Shortcut over https, not {url}")
        request = urllib.request.Request(url, headers={"Shortcut-Token": self.token})
        try:
            with FILES.open(request, timeout=self.time_left("download")) as answer:
                return answer.read()
        except urllib.error.HTTPError as error:
            raise ShortcutError(f"Shortcut {error.code} on a file download") from error
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            raise ShortcutError(f"Shortcut unreachable on a file download: {error}") from error

    def upload(self, story_id, paths):
        boundary = uuid.uuid4().hex
        parts = [f"--{boundary}\r\nContent-Disposition: form-data; name=\"story_id\"\r\n\r\n"
                 f"{story_id}\r\n".encode()]
        for index, path in enumerate(paths):
            path = pathlib.Path(path)
            kind = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            parts.append(
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"file{index}\"; "
                f"filename=\"{path.name}\"\r\nContent-Type: {kind}\r\n\r\n".encode()
                + path.read_bytes() + b"\r\n")
        parts.append(f"--{boundary}--\r\n".encode())
        return self.call("POST", "/api/v3/files", raw=b"".join(parts),
                         content_type=f"multipart/form-data; boundary={boundary}")


VCS_KINDS = ("pull-request", "branch", "commit")


def history_moves(entry):
    """The workflow state changes of a story history entry, each as {"old": id, "new": id}."""
    return [change for action in entry.get("actions", [])
            if (change := (action.get("changes") or {}).get("workflow_state_id"))]


def history_vcs(entry):
    """The branches, pull requests and commits a story history entry names."""
    return [thing for thing in [*entry.get("references", []), *entry.get("actions", [])]
            if thing.get("entity_type") in VCS_KINDS]


def slim(raw, states, epics):
    """The parts of a story the roles read, small enough to keep many of."""
    epic = epics.get(str(raw.get("epic_id"))) if raw.get("epic_id") else None
    return {
        "id": raw["id"],
        "name": raw["name"],
        "url": raw.get("app_url"),
        "state": states.get(str(raw.get("workflow_state_id"))),
        "labels": sorted(label["name"] for label in raw.get("labels", [])),
        "owners": raw.get("owner_ids") or [],
        "epic": epic["name"] if isinstance(epic, dict) else epic,
        "epic_id": raw.get("epic_id"),
        "type": raw.get("story_type"),
        "position": raw.get("position"),
        "moved_at": raw.get("moved_at"),
        "updated_at": raw.get("updated_at"),
        "done": bool(raw.get("completed") or raw.get("archived")),
        "archived": bool(raw.get("archived")),
        "description": raw.get("description") or "",
        "tasks": [{"id": t["id"], "text": t["description"], "done": t["complete"]}
                  for t in raw.get("tasks", [])],
        "links": [{"verb": link.get("verb"), "subject": link.get("subject_id"),
                   "object": link.get("object_id")} for link in raw.get("story_links", [])],
        "comments": [
            {"id": c["id"], "parent": c.get("parent_id"), "at": c.get("created_at"),
             "author": c.get("author_id"), "text": c.get("text") or ""}
            for c in raw.get("comments", []) if not c.get("deleted")
        ],
    }
