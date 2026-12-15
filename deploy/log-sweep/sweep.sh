#!/usr/bin/env bash
# Deletes every line older than LOG_RETENTION_DAYS from Docker's json-file logs, then
# sleeps an hour and does it again. LOG_DIR is Docker's containers folder; only the rotated
# *-json.log.1 to .4 files are touched: the live *-json.log is written by Docker at its own
# offset, so shifting it from outside leaves NUL holes. SWEEP_ONCE=true sweeps once and exits.
set -euo pipefail
export LC_ALL=C

dir="${LOG_DIR:-/var/lib/docker/containers}"
days="${LOG_RETENTION_DAYS:-30}"

sweep_file() {
  local file="$1" cutoff="$2" offset inode tmp
  inode="$(stat -c %i "$file")"
  # Docker writes {"log":…,"stream":…,["attrs":{…},]"time":"<UTC>"} in time order, time last.
  # A line without one is kept, and so is everything after it.
  offset="$(awk -v cutoff="$cutoff" '
    BEGIN { off = 0 }
    { if (match($0, /"time":"[^"]*"}$/)) {
        t = substr($0, RSTART + 8, 19)
        if (t >= cutoff) { print off; found = 1; exit }
      } else { print off; found = 1; exit }
      off += length($0) + 1 }
    END { if (!found) print off }' "$file")"
  [ "$offset" -gt 0 ] || return 0
  # A rotated file is never written to again, so it is copied whole minus its old lines and
  # swapped in by rename: nothing is shifted in place. A rotation that renamed it meanwhile
  # shows as a changed inode, and the file is left for the next hour.
  tmp="$(mktemp "$file.sweep.XXXXXX")"
  tail -c "+$(( offset + 1 ))" "$file" > "$tmp"
  if [ "$(stat -c %i "$file" 2>/dev/null)" != "$inode" ]; then rm -f "$tmp"; return 0; fi
  chmod --reference="$file" "$tmp"
  mv -f "$tmp" "$file"
  echo "swept $file: $offset bytes older than $days days removed"
}

sweep() {
  local cutoff file
  cutoff="$(date -u -d "@$(( $(date +%s) - days * 86400 ))" +%Y-%m-%dT%H:%M:%S)"
  while IFS= read -r file; do
    sweep_file "$file" "$cutoff" || echo "skipped $file" >&2
  done < <(find "$dir" -mindepth 2 -maxdepth 2 -type f -name '*-json.log.[1-9]')
}

while true; do
  sweep
  [ "${SWEEP_ONCE:-false}" = true ] && exit 0
  sleep 3600
done
