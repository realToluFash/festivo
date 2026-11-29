"""Renders the fixture documents through a running service and checks what a person would read.

usage: check.py BASE_URL OUT_DIR
The PDFs are left in OUT_DIR for veraPDF and the nothing-private check.
"""

import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

NAMES = {
    "latin": "Maçon Peña Łukasz Œuvre Øystein Yorùbá Ọlá Àdùnní",
    "greek": "Αλέξανδρος Παπαδόπουλος",
    "cyrillic": "Дмитрий Иванов",
    "arabic": "محمد عبد الرحمن",
    "chinese": "王小明",
    "japanese": "山田太郎",
    "korean": "김민준",
}
LAYOUTS = {"A4": "210mm 297mm", "Letter": "8.5in 11in"}
LANGUAGES = ["en", "es", "fr", "pt"]
TITLES = {"en": "Table list", "es": "Lista de mesas", "fr": "Liste des tables", "pt": "Lista de mesas"}


def page(size, language, rows):
    body = "".join(f"<tr><td>{n}</td><td>{name}</td></tr>" for n, name in rows)
    table = f"<table><tr><th>No.</th><th>Guest</th></tr>{body}</table>" if rows else ""
    return (
        f'<!doctype html><html lang="{language}"><head><meta charset="utf-8">'
        f"<title>{TITLES[language]}</title>"
        f"<style>@page {{ size: {LAYOUTS[size]}; margin: 15mm }} th, td {{ text-align: left; padding: 1mm }}</style>"
        f"</head><body><h1>{TITLES[language]}</h1>{table}</body></html>"
    )


def documents():
    scripts = list(NAMES.values())
    for size in LAYOUTS:
        for language in LANGUAGES:
            yield f"empty-{size}-{language}", size, language, []
            yield f"table-{size}-{language}", size, language, list(enumerate(scripts[:1] + ["Ada Lovelace"], 1))
            yield f"guests-{size}-{language}", size, language, [(i, f"Guest {i} {scripts[i % 7]}") for i in range(1, 501)]
    yield "scripts-A4-en", "A4", "en", list(enumerate(scripts, 1))
    yield "uncovered-A4-en", "A4", "en", [(1, "Rare \U000e0001 ￿ glyph")]


def post(base, html, title, language):
    request = urllib.request.Request(
        f"{base}/pdf",
        data=json.dumps({"html": html, "title": title, "lang": language}).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def text_of(pdf):
    return subprocess.run(["pdftotext", "-layout", str(pdf), "-"], check=True, capture_output=True, text=True).stdout


def main(base, out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    failures = []

    for name, size, language, rows in documents():
        started = time.monotonic()
        pdf = out / ("uncovered" if name.startswith("uncovered") else "") / f"{name}.pdf"
        pdf.parent.mkdir(exist_ok=True)
        pdf.write_bytes(post(base, page(size, language, rows), TITLES[language], language))
        took = time.monotonic() - started
        if name.startswith("guests-A4-en") and took >= 10:
            failures.append(f"{name} took {took:.1f}s, the limit is 10s")
        if not pdf.read_bytes().startswith(b"%PDF-"):
            failures.append(f"{name} is not a PDF")

    text = " ".join(text_of(out / "scripts-A4-en.pdf").split())
    for script, name in NAMES.items():
        if name not in text:
            failures.append(f"{script} name not found as entered: {name}")
    if "�" in text:
        failures.append("a name rendered as a replacement character")
    fonts = subprocess.run(["pdffonts", str(out / "scripts-A4-en.pdf")], check=True, capture_output=True, text=True).stdout
    if "notdef" in fonts.lower():
        failures.append("a name rendered as .notdef")

    refused = post(base, '<html><body><img src="http://127.0.0.1:1/x.png"><style>@import url(http://127.0.0.1:1/x.css);</style><p>ok</p></body></html>', "t", "en")
    if not refused.startswith(b"%PDF-"):
        failures.append("a document with a remote reference did not render")

    for failure in failures:
        print(f"::error::{failure}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
