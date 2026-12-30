#!/usr/bin/env bash
# deploy/healthy.sh record <sha> | show: this server's record of the full SHAs that passed deploy
# health checks. The file (DEPLOY_HEALTHY_FILE, default deploy/.healthy-shas) holds two lines:
#   current=<sha>    the last SHA whose deploy passed its health checks
#   previous=<sha>   the healthy SHA that one replaced (a different SHA, never the same)
set -euo pipefail

file="${DEPLOY_HEALTHY_FILE:-$(cd "$(dirname "$0")" && pwd)/.healthy-shas}"
value() { [ -f "$file" ] && sed -n "s/^$1=//p" "$file" | tail -n1 || true; }

case "${1:-}" in
  record)
    sha="${2:?usage: deploy/healthy.sh record <full 40-character sha>}"
    [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "$sha is not a full lowercase SHA." >&2; exit 1; }
    current="$(value current)"
    previous="$(value previous)"
    # The same SHA again changes nothing; a different one moves current into previous.
    if [ "$current" != "$sha" ]; then
      [ -z "$current" ] || previous="$current"
      tmp="$(mktemp "$file.XXXXXX")"
      printf 'current=%s\n' "$sha" > "$tmp"
      [ -z "$previous" ] || printf 'previous=%s\n' "$previous" >> "$tmp"
      mv "$tmp" "$file"
    fi
    ;;
  show)
    cat "$file" 2>/dev/null || echo "no deploy record at $file" >&2
    ;;
  *)
    echo "usage: deploy/healthy.sh record <sha> | show" >&2
    exit 2
    ;;
esac
