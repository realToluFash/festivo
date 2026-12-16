"""Two 500-guest renders at once against the memory-limited container: both must come back as PDFs.

usage: concurrent.py BASE_URL
"""

import sys
from concurrent.futures import ThreadPoolExecutor

from check import page, post


def main(base):
    rows = [(i, f"Guest {i} Maçon Peña Łukasz") for i in range(1, 501)]
    html = page("A4", "en", rows)
    with ThreadPoolExecutor(2) as pool:
        pdfs = list(pool.map(lambda _: post(base, html, "Table list", "en"), range(2)))
    if not all(pdf.startswith(b"%PDF-") for pdf in pdfs):
        print("::error::two concurrent renders did not both produce a PDF")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
