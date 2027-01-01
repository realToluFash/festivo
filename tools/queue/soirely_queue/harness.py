"""Keeps a tester's copy of the QA harness on `main`, on `sq`'s own green rule. The copy lives
outside git so that checking out an old commit keeps it; only this brings it forward."""

import os
import subprocess

from . import store, update

COPY = ".qa/bin/qa-env.mjs"
SOURCE = "scripts/qa-env.mjs"


def last_green(db, path, main):
    """The newest commit of main's last runs that CI passed, or None. main's runs are cancelled
    as the next merge lands, so its tip is often unpassed while an earlier commit is green."""
    for run in store.get_meta(db, "main_history") or []:
        sha = run.get("headSha")
        if not sha or sha == main or not update.green(db, sha):
            continue
        ancestor = subprocess.run(["git", "-C", str(path), "merge-base", "--is-ancestor", sha,
                                   main], capture_output=True, check=False)
        if ancestor.returncode == 0:
            return sha
    return None


def refresh(db, path, main):
    """Replaces the copy with main's harness at the start of a tester's run. Returns the line
    the worker is told, or None when the copy is missing or already main's."""
    copy = path / COPY
    try:
        copy.stat()
    except FileNotFoundError:
        return None
    except OSError as error:
        return f"Your QA harness ({COPY}) was kept: it could not be read ({error})."
    short = main[:7]
    shown = subprocess.run(["git", "-C", str(path), "show", f"{main}:{SOURCE}"],
                           capture_output=True, check=False)
    if shown.returncode:
        reason = shown.stderr.decode(errors="replace").strip()[:200]
        return f"Your QA harness ({COPY}) was kept: main at {short} could not be read ({reason})."
    try:
        if copy.read_bytes() == shown.stdout:
            return None
    except OSError as error:
        return f"Your QA harness ({COPY}) was kept: it could not be read ({error})."
    verdict = update.green(db, main)
    said = f"main at {short}"
    if not verdict:
        waiting = (f"main at {short} changes it, but CI has "
                   f"{'not passed it' if verdict is False else 'no result for it yet'}")
        passed = last_green(db, path, main)
        if passed is None:
            return f"Your QA harness ({COPY}) was kept: {waiting}."
        shown = subprocess.run(["git", "-C", str(path), "show", f"{passed}:{SOURCE}"],
                               capture_output=True, check=False)
        if shown.returncode or copy.read_bytes() == shown.stdout:
            return f"Your QA harness ({COPY}) was kept: {waiting}."
        said = f"main at {passed[:7]}, the newest commit CI passed ({waiting})"
    staged = copy.with_name(copy.name + ".new")
    try:
        staged.write_bytes(shown.stdout)
        os.chmod(staged, copy.stat().st_mode & 0o7777)
        os.replace(staged, copy)
    except OSError as error:
        staged.unlink(missing_ok=True)
        return f"Your QA harness ({COPY}) was kept: it could not be replaced ({error})."
    return f"Your QA harness ({COPY}) was updated to {said}."
