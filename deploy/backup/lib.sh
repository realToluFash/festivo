# Shared by the backup container's scripts. POSIX sh: the image's shell is busybox.

# One JSON line at critical on stderr, the shape the API's own log lines take, and the
# same line on to Sentry, which emails the owner its alert (deploy/README.md, "Alerts on").
critical() {
  message="$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g')"
  datetime="$(date -u +%Y-%m-%dT%H:%M:%S+00:00)"
  printf '{"message":"%s","context":{"date":"%s"},"level":500,"level_name":"CRITICAL","channel":"backup","datetime":"%s","extra":{}}\n' \
    "$message" "${2:-}" "$datetime" >&2
  to_sentry "$message" "${2:-}" "$datetime"
}

# A kind is the line with its figures, dates and times taken out: one Sentry issue, one
# alert. Enough for the backup's own lines; it lacks the API's rule for long ids.
line_kind() {
  printf '%s' "$1" | sed -E \
    -e 's/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/<id>/g' \
    -e 's/[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?(Z|[+-][0-9]{2}:?[0-9]{2})?/<time>/g' \
    -e 's/[0-9]{4}-[0-9]{2}-[0-9]{2}/<date>/g' \
    -e 's/[0-9]{1,2}:[0-9]{2}(:[0-9]{2})?/<time>/g' \
    -e 's/[0-9]+([.,][0-9]+)*/<n>/g'
}

# Sends an escaped line to Sentry when SENTRY_DSN is set: at most one of a kind every
# ten minutes, and never failing the job, whose line is already on stderr.
to_sentry() {
  [ -n "${SENTRY_DSN:-}" ] || return 0
  kind="$(line_kind "$1")"
  window="${SENTRY_WINDOW_DIR:-/tmp/sentry-sent}/$(printf '%s' "$kind" | sha256sum | cut -c1-64)"
  now="$(date -u +%s)"
  mkdir -p "${window%/*}" 2>/dev/null || true
  last="$(cat "$window" 2>/dev/null || true)"
  case "$last" in '' | *[!0-9]*) last=0 ;; esac
  [ $((now - last)) -lt 600 ] && return 0
  printf '%s' "$now" >"$window" 2>/dev/null || true

  rest="${SENTRY_DSN#*://}"
  scheme="${SENTRY_DSN%%://*}"
  key="${rest%%@*}"
  host="${rest#*@}"
  project="${host##*/}"
  host="${host%/*}"
  id="$(cat /proc/sys/kernel/random/uuid | tr -d -)"
  printf '{"event_id":"%s"}\n{"type":"event"}\n{"event_id":"%s","timestamp":"%s","platform":"other","level":"fatal","logger":"backup","message":{"formatted":"%s"},"environment":"%s","server_name":"backup","tags":{"container":"backup"},"fingerprint":["%s"],"extra":{"context":{"date":"%s"}}}\n' \
    "$id" "$id" "$3" "$1" "${SENTRY_ENVIRONMENT:-}" "$kind" "$2" \
    | curl --silent --output /dev/null --max-time 10 \
      --header "X-Sentry-Auth: Sentry sentry_version=7, sentry_key=$key, sentry_client=soirely-backup/1" \
      --header 'Content-Type: application/x-sentry-envelope' \
      --data-binary @- "$scheme://$host/api/$project/envelope/" || true
}

s3api() {
  if [ -n "${BACKUP_ENDPOINT:-}" ]; then
    aws --endpoint-url "$BACKUP_ENDPOINT" --region "$BACKUP_REGION" s3api "$@"
  else
    aws --region "$BACKUP_REGION" s3api "$@"
  fi
}

# Every backup in the bucket, "<key> <size>" one per line, oldest first. Listing
# needs no read of any backup, so the writer's credentials can do it.
backups() {
  listed="$(s3api list-objects-v2 --bucket "$BACKUP_BUCKET" --query 'Contents[].[Key,Size]' --output text)" || return 1
  printf '%s\n' "$listed" | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}\.dump\.age[[:space:]]' | sort || true
}
