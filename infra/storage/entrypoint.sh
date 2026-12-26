#!/bin/sh
# Starts LocalStack as its own entrypoint would, and on a graceful stop (docker
# stop, restart, compose recreate) saves the buckets once more while the store
# still serves, so nothing uploaded or deleted since the last pass is lost.
PYTHON=/opt/code/localstack/.venv/bin/python

docker-entrypoint.sh "$@" &
child=$!

stop() {
  "${PYTHON}" /etc/localstack/persist.py save || true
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
