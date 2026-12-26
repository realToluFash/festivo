#!/bin/sh
# Starts LocalStack as its own entrypoint would, and on a graceful stop (docker
# stop, restart, compose recreate) saves the buckets once more while the store
# still serves, so nothing uploaded or deleted since the last pass is lost.
PYTHON="${PERSIST_PYTHON:-/opt/code/localstack/.venv/bin/python}"
# Written by buckets.sh once the saved objects are back. A stop before that finds the
# buckets empty or half filled, and saving then would empty the copy. A restart keeps
# this container's filesystem, so the mark of the last run is removed first.
READY_MARK="${STORAGE_READY_MARK:-/tmp/storage-restored}"
rm -f "${READY_MARK}"

docker-entrypoint.sh "$@" &
child=$!

stop() {
  if [ -e "${READY_MARK}" ]; then
    "${PYTHON}" /etc/localstack/persist.py save || true
  fi
  kill -TERM "${child}" 2>/dev/null
}
trap stop TERM INT

# wait returns early when a trapped signal arrives; wait again for the real exit.
wait "${child}"
status=$?
if kill -0 "${child}" 2>/dev/null; then
  wait "${child}"
  status=$?
fi
exit "${status}"
