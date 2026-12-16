#!/bin/sh
# Makes the private and the public bucket, or brings existing ones to this
# definition, and prints each setting back (sc-558). Run with credentials that may
# administer the buckets, never the API's.
set -eu
. "$(dirname "$0")/lib.sh"

: "${STORAGE_WEB_ORIGIN:?the production web app's origin, such as https://app.soirely.com}"
case "$STORAGE_WEB_ORIGIN" in
  https://*[!A-Za-z0-9.:-]* | https://) echo "STORAGE_WEB_ORIGIN must be one https origin with no wildcard or path: $STORAGE_WEB_ORIGIN" >&2; exit 1 ;;
  https://*) ;;
  *) echo "STORAGE_WEB_ORIGIN must be one https origin, never * or null: $STORAGE_WEB_ORIGIN" >&2; exit 1 ;;
esac

make_bucket() {
  if ! aws_ s3api head-bucket --bucket "$1" >/dev/null 2>&1; then
    if [ "$STORAGE_REGION" = us-east-1 ]; then
      aws_ s3api create-bucket --bucket "$1" >/dev/null
    else
      aws_ s3api create-bucket --bucket "$1" \
        --create-bucket-configuration "LocationConstraint=$STORAGE_REGION" >/dev/null
    fi
  fi
  aws_ s3api put-bucket-ownership-controls --bucket "$1" \
    --ownership-controls 'Rules=[{ObjectOwnership=BucketOwnerEnforced}]'
  aws_ s3api put-bucket-encryption --bucket "$1" --server-side-encryption-configuration \
    '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"},"BucketKeyEnabled":true}]}'
  aws_ s3api put-bucket-versioning --bucket "$1" --versioning-configuration Status=Enabled
  # The spend budget (budget.sh) counts what carries this tag, and nothing else.
  aws_ s3api put-bucket-tagging --bucket "$1" --tagging 'TagSet=[{Key=soirely-store,Value=files}]'
}

make_bucket "$STORAGE_BUCKET_PRIVATE"
make_bucket "$STORAGE_BUCKET_PUBLIC"

aws_ s3api put-public-access-block --bucket "$STORAGE_BUCKET_PRIVATE" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws_ s3api put-bucket-lifecycle-configuration --bucket "$STORAGE_BUCKET_PRIVATE" \
  --lifecycle-configuration "file://$here/private-lifecycle.json" >/dev/null
aws_ s3api put-bucket-cors --bucket "$STORAGE_BUCKET_PRIVATE" --cors-configuration \
  '{"CORSRules":[{"AllowedOrigins":["'"$STORAGE_WEB_ORIGIN"'"],"AllowedMethods":["PUT"],"AllowedHeaders":["Content-Type"]}]}'

# Public on purpose: an invitation page is read by a guest with no account (sc-3590).
# ACLs stay blocked; only the policy, which grants a read and nothing else, opens it.
aws_ s3api put-public-access-block --bucket "$STORAGE_BUCKET_PUBLIC" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=false,RestrictPublicBuckets=false
aws_ s3api put-bucket-policy --bucket "$STORAGE_BUCKET_PUBLIC" --policy \
  '{"Version":"2012-10-17","Statement":[{"Sid":"AnyoneReadsAnObject","Effect":"Allow","Principal":"*","Action":"s3:GetObject","Resource":"arn:aws:s3:::'"$STORAGE_BUCKET_PUBLIC"'/*"}]}'
aws_ s3api put-bucket-lifecycle-configuration --bucket "$STORAGE_BUCKET_PUBLIC" \
  --lifecycle-configuration "file://$here/public-lifecycle.json" >/dev/null
if aws_ s3api get-bucket-cors --bucket "$STORAGE_BUCKET_PUBLIC" >/dev/null 2>&1; then
  aws_ s3api delete-bucket-cors --bucket "$STORAGE_BUCKET_PUBLIC"
fi

for bucket in "$STORAGE_BUCKET_PRIVATE" "$STORAGE_BUCKET_PUBLIC"; do
  echo "── $bucket"
  aws_ s3api get-bucket-location --bucket "$bucket" --output json
  aws_ s3api get-public-access-block --bucket "$bucket" --output json
  aws_ s3api get-bucket-encryption --bucket "$bucket" --output json
  aws_ s3api get-bucket-versioning --bucket "$bucket" --output json
  aws_ s3api get-bucket-lifecycle-configuration --bucket "$bucket" --output json
  aws_ s3api get-bucket-tagging --bucket "$bucket" --output json
done
aws_ s3api get-bucket-cors --bucket "$STORAGE_BUCKET_PRIVATE" --output json
aws_ s3api get-bucket-policy --bucket "$STORAGE_BUCKET_PUBLIC" --query Policy --output text
echo "$STORAGE_BUCKET_PRIVATE and $STORAGE_BUCKET_PUBLIC are ready."
