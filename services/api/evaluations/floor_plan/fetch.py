#!/usr/bin/env python3
"""Fetches the ten venues' own floor plans the floor_plan evaluation set names (sc-3996).

They are the venues' documents, so only their addresses are in the repository. Each is saved
beside this file, which git ignores, as the page of the PDF or as a picture made to look like
a phone's photo of the printed page: turned, seen at an angle, unevenly lit and compressed.
Needs poppler's pdfseparate and pdftoppm, and Pillow. Name a folder to keep the documents in,
and a second run downloads none of them again.
"""

import hashlib
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

HERE = Path(__file__).resolve().parent
CHICO = 'https://www.chicorec.gov/files/'
PALM = 'https://docs.palmcoastgov.com/parks/community-center/layout-guide.pdf'
WESTSIDE = 'https://sbparksandrec.santabarbaraca.gov/sites/default/files/2022-08/Westside Neighborhood Center Sample Floor Plans.pdf'

# file: address, the SHA-256 of the whole document, the page
PLANS = {
    'chico-main-hall.pdf': (CHICO + 'ab2c83e38/Creekside+Floor+Plan+-+150+v2.pdf', '1cf158cccf812b39d3ba10ca2e8bddf377884801e4516836d2d441abbd9245af', 1),
    'chico-willow-hall.jpg': (CHICO + 'e9a741071/DFJ+Center+-+96.pdf', '7f52a5f105a6a310b0399bcb1932996f1ceeb6cd72a94929a754dc7f87e0c284', 1),
    'millville-wedding.pdf': ('https://millville.delaware.gov/wp-content/uploads/2026/02/room-set-up-template-wedding-2025.pdf', '905bc5a0f6c1f9edba6d52f836a86c0d65b72ec06bc9d7386eb169f4227dd1a3', 1),
    'palm-coast-116.jpg': (PALM, 'ff3f16673e19949ccc7a43ab3a4488343f878e0e8c267efa820a2403265c2eb6', 6),
    'palm-coast-112.pdf': (PALM, 'ff3f16673e19949ccc7a43ab3a4488343f878e0e8c267efa820a2403265c2eb6', 14),
    'palm-coast-101.jpg': (PALM, 'ff3f16673e19949ccc7a43ab3a4488343f878e0e8c267efa820a2403265c2eb6', 22),
    'westside-event.pdf': (WESTSIDE, 'dc70905943038e3671442f5001b417502469c981743dbd70c54177efd721aadf', 1),
    'westside-wedding.jpg': (WESTSIDE, 'dc70905943038e3671442f5001b417502469c981743dbd70c54177efd721aadf', 8),
    'wpunj-ballroom.jpg': ('https://ww2.wpunj.edu/University-Commons/images/Ballroom ABC - Update Room Setups 7.2.2026.pdf', 'de7acfe5d1657938a698c4b4b1c86f4419805d92b015feba007fc489b237fd0c', 4),
    'gmu-atrium.pdf': ('http://es.gmu.edu/venues/Venue Set-ups/JC Set-ups/JC - Atrium Event Standard 240.pdf', '593f5424a9a995a194fe4c27795658a6236edf0c09f8cafd39f9cd11d738bc12', 1),
}


def document(address: str, sha256: str, folder: Path) -> Path:
    path = folder / f'{sha256}.pdf'
    if not path.exists():
        request = urllib.request.Request(urllib.parse.quote(address, safe=':/+%'), headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(request, timeout=60) as answer:
            data = answer.read()
        if hashlib.sha256(data).hexdigest() != sha256:
            sys.exit(f'{address} is no longer the document whose tables were counted.')
        path.write_bytes(data)
    return path


def coefficients(corners: list[tuple[float, float]], width: int, height: int) -> list[float]:
    """Pillow's perspective, from each corner of the photo back to the page's."""
    rows = []
    for (x, y), (u, v) in zip(corners, [(0, 0), (width, 0), (width, height), (0, height)]):
        rows.append([x, y, 1, 0, 0, 0, -u * x, -u * y, u])
        rows.append([0, 0, 0, x, y, 1, -v * x, -v * y, v])
    for i in range(8):
        pivot = max(range(i, 8), key=lambda r: abs(rows[r][i]))
        rows[i], rows[pivot] = rows[pivot], rows[i]
        rows[i] = [value / rows[i][i] for value in rows[i]]
        for r in range(8):
            if r != i:
                rows[r] = [a - rows[r][i] * b for a, b in zip(rows[r], rows[i])]
    return [row[8] for row in rows]


def photo(page: Image.Image) -> Image.Image:
    width, height = page.size
    out = (int(width * 1.12), int(height * 1.12))
    x, y = width * 0.06, height * 0.06
    corners = [(x * 1.5, y * 0.9), (x + width * 0.985, y * 1.35), (x + width * 1.02, y + height * 1.01), (x * 0.7, y + height * 0.985)]
    page = page.convert('RGBA').transform(out, Image.Transform.PERSPECTIVE, coefficients(corners, width, height), Image.Resampling.BICUBIC)
    desk = Image.new('RGBA', out, (112, 88, 66, 255))
    desk.alpha_composite(page)
    light = Image.linear_gradient('L').resize(out).rotate(12, fillcolor=128).point(lambda v: 255 - v // 3)
    lit = ImageChops.multiply(desk.convert('RGB'), Image.merge('RGB', (light, light, light.point(lambda v: v * 94 // 100))))
    return lit.filter(ImageFilter.GaussianBlur(0.8))


def main() -> None:
    with tempfile.TemporaryDirectory() as scratch:
        kept = Path(sys.argv[1] if len(sys.argv) > 1 else scratch)
        for name, (address, sha256, page) in PLANS.items():
            whole = document(address, sha256, kept)
            made = HERE / name
            if made.suffix == '.pdf':
                subprocess.run(['pdfseparate', '-f', str(page), '-l', str(page), whole, made], check=True)
            else:
                drawn = Path(scratch) / 'page'
                subprocess.run(['pdftoppm', '-f', str(page), '-l', str(page), '-r', '200', '-png', '-singlefile', whole, drawn], check=True)
                photo(Image.open(drawn.with_suffix('.png'))).save(made, 'JPEG', quality=82)
            print(hashlib.sha256(made.read_bytes()).hexdigest(), name)


if __name__ == '__main__':
    main()
