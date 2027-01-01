#!/bin/sh
# Makes the API's IAM user, or brings an existing one to this policy, and prints the
# policy back (sc-558). It makes no access key: docs/ops/storage-credentials.md does,
# so the secret is printed once, by hand, into the secret store.
set -eu
. "$(dirname "$0")/lib.sh"

user="${STORAGE_API_USER:-soirely-api-storage}"
private="arn:aws:s3:::$STORAGE_BUCKET_PRIVATE"
public="arn:aws:s3:::$STORAGE_BUCKET_PUBLIC"

# Only what ObjectStore calls: head, get and copy read; put and copy write; delete;
# list. A delete that names a version is refused, so a leaked key cannot purge what
# versioning keeps.
policy='{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ListTheTwoBuckets",
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": ["'"$private"'", "'"$public"'"]
    },
    {
      "Sid": "GetPutDeleteTheirObjects",
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": ["'"$private"'/*", "'"$public"'/*"]
    },
    {
      "Sid": "NeverDeleteAnOldVersion",
      "Effect": "Deny",
      "Action": "s3:DeleteObjectVersion",
      "Resource": "*"
    }
  ]
}'

if ! aws_ iam get-user --user-name "$user" >/dev/null 2>&1; then
  aws_ iam create-user --user-name "$user" --tags Key=soirely-store,Value=files >/dev/null
fi
aws_ iam put-user-policy --user-name "$user" --policy-name soirely-file-storage --policy-document "$policy"

if [ -n "$(aws_ iam list-attached-user-policies --user-name "$user" --query 'AttachedPolicies[].PolicyArn' --output text)" ] \
  || [ "$(aws_ iam list-user-policies --user-name "$user" --query 'length(PolicyNames)' --output text)" != 1 ] \
  || [ -n "$(aws_ iam list-groups-for-user --user-name "$user" --query 'Groups[].GroupName' --output text)" ]; then
  echo "$user has a policy or a group besides soirely-file-storage: remove it, the API gets nothing else." >&2
  exit 1
fi

aws_ iam get-user-policy --user-name "$user" --policy-name soirely-file-storage --query PolicyDocument --output json
aws_ iam list-access-keys --user-name "$user" --query 'AccessKeyMetadata[].[AccessKeyId,Status,CreateDate]' --output text
echo "$user may act on $STORAGE_BUCKET_PRIVATE and $STORAGE_BUCKET_PUBLIC only."
