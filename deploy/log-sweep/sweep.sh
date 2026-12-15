#!/usr/bin/env bash
# Deletes every line older than LOG_RETENTION_DAYS from Docker's json-file logs, then
# sleeps an hour and does it again. LOG_DIR is Docker's containers folder; only its
# *-json.log files are read. SWEEP_ONCE=true sweeps once and exits.
set -euo pipefail
export LC_ALL=C

dir="${LOG_DIR:-/var/lib/docker/containers}"
days="${LOG_RETENTION_DAYS:-30}"

sweep_file() {
  local file="$1" cutoff="$2" offset inode size now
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
  # Docker rotated the file while it was read: the offset belongs to the old one.
  [ "$(stat -c %i "$file" 2>/dev/null)" = "$inode" ] || return 0
  size="$(stat -c %s "$file")"
  [ "$size" -ge "$offset" ] || return 0
  # Shifted in place, never replaced: Docker holds the file open and appends to it.
  dd if="$file" of="$file" bs=1M iflag=skip_bytes oflag=seek_bytes skip="$offset" seek=0 conv=notrunc status=none
  # Lines Docker appended after the copy began sit past the old end: move them up behind it.
  while now="$(stat -c %s "$file")"; [ "$now" -gt "$size" ]; do
    dd if="$file" of="$file" bs=1M iflag=skip_bytes,count_bytes oflag=seek_bytes \
      skip="$size" seek="$(( size - offset ))" count="$(( now - size ))" conv=notrunc status=none
    size="$now"
  done
  # A line written between the last stat and this truncate is cut: accepted, microseconds wide.
  truncate -s "$(( size - offset ))" "$file"
  echo "swept $file: $offset bytes older than $days days removed"
}

sweep() {
  local cutoff file
  cutoff="$(date -u -d "@$(( $(date +%s) - days * 86400 ))" +%Y-%m-%dT%H:%M:%S)"
  while IFS= read -r file; do
    sweep_file "$file" "$cutoff" || echo "skipped $file" >&2
  done < <(find "$dir" -mindepth 2 -maxdepth 2 -type f -name '*-json.log*')
}

while true; do
  sweep
  [ "${SWEEP_ONCE:-false}" = true ] && exit 0
  sleep 3600
done
