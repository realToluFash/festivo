#!/usr/bin/env bash
# deploy/deploy.sh <sha>: deploys that commit of main to this server.
#
# The pre-flight first, then the images, then the migrations against the new
# image while the old API still serves, and only then the new containers.
set -euo pipefail

sha="${1:?usage: deploy/deploy.sh <sha of a commit on origin/main>}"
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/.."

git fetch --quiet origin
sha="$(git rev-parse --verify "$sha^{commit}")"
if ! git merge-base --is-ancestor "$sha" origin/main; then
  echo "$sha is not on origin/main; only merged main is deployed." >&2
  exit 1
fi
git -c advice.detachedHead=false checkout --quiet --detach "$sha"

"$here/preflight.sh"

export DEPLOY_SHA="$sha"
compose=(docker compose --project-directory "$here" --env-file "$here/.env" -f "$here/compose.yaml")
# The inbox runs on a QA deploy only: the kind is read as preflight read it, so the two agree.
if [ "$("$here/preflight.sh" --kind)" = qa ]; then
  compose+=(--profile qa)
fi
# The log shipper runs only while Axiom is on; turned off, a running one is removed.
if [ "$("$here/preflight.sh" --axiom)" = true ]; then
  compose+=(--profile axiom)
else
  "${compose[@]}" --profile axiom rm --stop --force log-shipper
fi

# The backup runs everywhere but on a QA deploy with no backup.env.
built=(api web render)
if [ "$("$here/preflight.sh" --backup)" = on ]; then
  compose+=(--profile backup)
  built+=(backup)
fi

# With DEPLOY_REGISTRY in .env (e.g. ghcr.io/<owner>/), api, web and render are the images CI
# built from this commit and nothing of them is built here; unset, they are built on this host.
registry="$(sed -n 's/^DEPLOY_REGISTRY=//p' "$here/.env" | tail -n1)"
if [ -n "$registry" ]; then
  export DEPLOY_REGISTRY="$registry"
  # A failed pull stops here, before any migration or container change, so what serves keeps serving.
  for image in api web render; do
    "${compose[@]}" pull "$image" || { echo "Pull of the $image image for $sha failed; nothing was changed and nothing was built here." >&2; exit 1; }
  done
  built=()
  if [ "$("$here/preflight.sh" --backup)" = on ]; then built=(backup); fi
fi
[ "${#built[@]}" -eq 0 ] || "${compose[@]}" build "${built[@]}"
"${compose[@]}" up -d --wait postgres redis mercure
"${compose[@]}" run --rm --no-deps api \
  php bin/console doctrine:migrations:migrate --no-interaction --allow-no-migration
"${compose[@]}" up -d --wait --remove-orphans

# Only reached when every container above came up healthy; a failed deploy exits before this.
"$here/healthy.sh" record "$sha"

echo "Deployed $sha ($(git log -1 --format=%s "$sha"))."
