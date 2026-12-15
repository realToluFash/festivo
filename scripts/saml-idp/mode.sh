#!/bin/sh
case $1 in failed) m='{"_refusal":1}';; checks) m='{"audience":"https://other.example/sp"}';; *) m='{}';; esac
curl -sk --get --data-urlencode "m=$m" "https://127.0.0.1:${IDP_PORT:-38099}/mode"
