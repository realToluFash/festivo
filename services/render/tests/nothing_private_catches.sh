#!/bin/sh
# Proves nothing_private.sh can fail: renders one PDF carrying a line of private.txt and expects exit 1.
# usage: nothing_private_catches.sh BASE_URL OUT_DIR
set -eu

here=$(dirname "$0")
mkdir -p "$2"
secret=$(head -n 1 "$here/private.txt")
python3 -I - "$1" "$secret" > "$2/leak.pdf" <<'PY'
import json, sys, urllib.request
base, secret = sys.argv[1:3]
html = f"<!doctype html><html lang='en'><head><title>t</title></head><body><p>{secret}</p></body></html>"
request = urllib.request.Request(f"{base}/pdf", data=json.dumps({"html": html, "title": "t", "lang": "en"}).encode(), headers={"Content-Type": "application/json"})
sys.stdout.buffer.write(urllib.request.urlopen(request, timeout=60).read())
PY
if "$here/nothing_private.sh" "$2" > /dev/null; then
  echo "::error::nothing_private.sh passed a PDF that carries private text"
  exit 1
fi
