#!/usr/bin/env bash
# Deletes every line older than LOG_RETENTION_DAYS from Docker's json-file logs, then
# sleeps an hour and does it again. LOG_DIR is Docker's containers folder; only its
# *-json.log files are read. SWEEP_ONCE=true sweeps once and exits.
set -euo pipefail
export LC_ALL=C

dir="${LOG_DIR:-/var/lib/docker/containers}"
days="${LOG_RETENTION_DAYS:-30}"

sweep_file() {
  local file="$1" cutoff="$2" offset size
  # Docker writes a line as {"log":…,"stream":…,"time":"<UTC>",…}, in time order.
  offset="$(awk -v cutoff="$cutoff" '
    { if (match($0, /"stream":"std(out|err)","time":"[^"]*"/)) {
        t = substr($0, RSTART, RLENGTH); sub(/.*"time":"/, "", t)
        if (substr(t, 1, 19) >= cutoff) { print off; found = 1; exit }
      } else { print off; found = 1; exit }
      off += length($0) + 1 }
    END { if (!found) print off + 0 }' "$file")"
  [ "$offset" -gt 0 ] || return 0
  # Shifted in place, never replaced: Docker holds the file open and appends to it.
  dd if="$file" of="$file" bs=1M iflag=skip_bytes skip="$offset" conv=notrunc status=none
  size="$(stat -c %s "$file")"
  truncate -s "$(( size > offset ? size - offset : 0 ))" "$file"
  echo "swept $file: $offset bytes older than $days days removed"
}

sweep() {
  local cutoff file
  cutoff="$(date -u -d "@$(( $(date +%s) - days * 86400 ))" +%Y-%m-%dT%H:%M:%S)"
  while IFS= read -r file; do
    sweep_file "$file" "$cutoff"
  done < <(find "$dir" -mindepth 2 -maxdepth 2 -type f -name '*-json.log*')
}

while true; do
  sweep
  [ "${SWEEP_ONCE:-false}" = true ] && exit 0
  sleep 3600
done
