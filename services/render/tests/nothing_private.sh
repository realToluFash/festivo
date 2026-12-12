#!/bin/sh
# The check the API's document tests reuse: no PDF in a directory carries anything private.
# usage: nothing_private.sh PDF_DIR [PRIVATE_LIST]   (one private string per line, default private.txt)
set -eu

dir=$1
list=${2:-"$(dirname "$0")/private.txt"}
status=0

for pdf in "$dir"/*.pdf; do
  text=$(pdftotext -layout "$pdf" - | tr -s ' \n' '  ')
  while IFS= read -r secret; do
    [ -n "$secret" ] || continue
    if printf '%s' "$text" | grep -qF -- "$secret"; then
      echo "::error::$pdf carries private text: $secret"
      status=1
    fi
  done < "$list"
done

exit "$status"
