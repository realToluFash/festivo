# Shared by the storage scripts. POSIX sh, run in amazon/aws-cli (docs/ops/storage-credentials.md).

: "${STORAGE_BUCKET_PRIVATE:?}" "${STORAGE_BUCKET_PUBLIC:?}" "${STORAGE_REGION:?}"

here="$(cd "$(dirname "$0")" && pwd)"

aws_() {
  if [ -n "${STORAGE_ADMIN_ENDPOINT:-}" ]; then
    aws --endpoint-url "$STORAGE_ADMIN_ENDPOINT" --region "$STORAGE_REGION" "$@"
  else
    aws --region "$STORAGE_REGION" "$@"
  fi
}
