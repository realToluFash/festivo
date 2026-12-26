#!/bin/sh
# LocalStack runs this on every start of the store, including a restart by
# Docker, which comes back with no buckets (persistence is a Pro feature).
# The objects come back from the volume at the end (persist.py), before the
# store reports ready.
set -eu

awslocal s3 mb "s3://${BUCKET_PUBLIC}" 2>/dev/null || true

# The second is the API suite's own (phpunit.dist.xml): app:prune-prepared-exports deletes every
# export file its database has no row for, which in a shared bucket is the suite's.
for private in "${BUCKET_PRIVATE}" soirely-private-test; do
  awslocal s3 mb "s3://${private}" 2>/dev/null || true

  # Deny anonymous reads on the private bucket EXPLICITLY. Relying on a
  # default is how a local environment ends up more permissive than
  # production, and the difference stays invisible until something
  # private turns out to be readable by anybody holding the URL.
  awslocal s3api put-public-access-block \
    --bucket "${private}" \
    --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

  # As in production: a download under way outlives its file's deletion
  # only where versioning keeps the bytes (sc-209171).
  awslocal s3api put-bucket-versioning \
    --bucket "${private}" --versioning-configuration Status=Enabled

  # A cover photo's original carries its EXIF and GPS until the API
  # re-encodes and deletes it. One a closed tab never confirmed or
  # cancelled is deleted after a day (sc-3590). An old version of a
  # prepared export goes a day after its deletion (sc-209171).
  awslocal s3api put-bucket-lifecycle-configuration \
    --bucket "${private}" --lifecycle-configuration \
    '{"Rules":[{"ID":"event-cover-uploads","Status":"Enabled","Filter":{"Prefix":"event_cover/"},"Expiration":{"Days":1}},{"ID":"audit-exports-old-versions-1-day","Status":"Enabled","Filter":{"Prefix":"audit-exports/"},"NoncurrentVersionExpiration":{"NoncurrentDays":1}},{"ID":"organisation-exports-old-versions-1-day","Status":"Enabled","Filter":{"Prefix":"organisation-exports/"},"NoncurrentVersionExpiration":{"NoncurrentDays":1}},{"ID":"guest-data-exports-old-versions-1-day","Status":"Enabled","Filter":{"Prefix":"guest-data-exports/"},"NoncurrentVersionExpiration":{"NoncurrentDays":1}}]}'

  # The web client PUTs a cover straight to the private bucket, so the
  # store must answer that preflight for the web origin alone. A
  # deployed store needs the same rule (docs/architecture/sessions.md).
  awslocal s3api put-bucket-cors --bucket "${private}" --cors-configuration \
    '{"CORSRules":[{"AllowedOrigins":["'"${CORS_WEB_ORIGIN}"'"],"AllowedMethods":["PUT"],"AllowedHeaders":["Content-Type"]}]}'
done

# The public bucket is public on purpose: an invitation page is read by
# a guest with no account and no credentials.
awslocal s3api put-bucket-policy --bucket "${BUCKET_PUBLIC}" --policy \
  '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":"*","Action":"s3:GetObject","Resource":"arn:aws:s3:::'"${BUCKET_PUBLIC}"'/*"}]}'

# Only after the buckets are configured, and before the store is ready, so nothing
# reads or writes while the saved objects are put back. The loop starts after the
# restore, so an empty store never overwrites the copy.
PYTHON=/opt/code/localstack/.venv/bin/python
"${PYTHON}" /etc/localstack/persist.py restore
touch "${STORAGE_READY_MARK:-/tmp/storage-restored}"
setsid "${PYTHON}" /etc/localstack/persist.py loop >/proc/1/fd/1 2>&1 </dev/null &

echo "buckets ready"
