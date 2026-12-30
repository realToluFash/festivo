# Storage credentials

The runbook for the production file store (sc-558): AWS S3 in **eu-west-1 (Ireland)**, the
owner's choice of 5 Dec 2026, in one AWS account that also holds the backup bucket
(sc-30204). Until Soirely's legal entity is registered (sc-555), the account is the owner's.
Mail runs in the same account (`mail-credentials.md`). The values in `compose.yaml` and `.env.example` are
`localstack`'s, public in this repository, and never run on a deployed environment.

| Variable                  | Who makes it | Value, or where it lives                                                                                                   |
| ------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `STORAGE_ENDPOINT`        | ops          | `https://s3.eu-west-1.amazonaws.com`                                                                                       |
| `STORAGE_PUBLIC_ENDPOINT` | ops          | `https://s3.eu-west-1.amazonaws.com`, the address browsers reach both buckets on                                           |
| `STORAGE_REGION`          | ops          | `eu-west-1`                                                                                                                |
| `STORAGE_BUCKET_PRIVATE`  | ops          | the private bucket's name, made by `deploy/storage/buckets.sh`                                                             |
| `STORAGE_BUCKET_PUBLIC`   | ops          | the public bucket's name, made by the same script                                                                          |
| `STORAGE_KEY`             | ops          | the access key id of the IAM user `soirely-api-storage`, in the secret store and in `deploy/.env` on the server (mode 600) |
| `STORAGE_SECRET`          | ops          | its secret access key, in the secret store and in `deploy/.env` on the server (mode 600)                                   |

The API reads all seven from `deploy/.env` (`deploy/env.example`, Storage), and the web
container takes `STORAGE_PUBLIC_ENDPOINT` for its content security policy
(`docs/architecture/sessions.md`). Bucket names are global on S3 and not secret; choose
them once, such as `soirely-files-private` and `soirely-files-public`, and never reuse
them for the QA server.

## Every key, and where it lives

Every long-lived key on this account, and every copy of it. Someone handling a leak, or a
person leaving, starts here.

| Key                                                                                      | Where it lives                                                                     |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| the administrator's, which runs `deploy/storage/` and `deploy/backup/bucket.sh`          | the production secret store only, never on the server                              |
| the API's, `STORAGE_KEY` and `STORAGE_SECRET`                                            | the secret store, and `deploy/.env` on the server (mode 600)                       |
| the backup job's, `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` in `deploy/backup.env` | the secret store, and `deploy/backup.env` on the server (mode 600)                 |
| the restore's, `RESTORE_KEY` and `RESTORE_SECRET`                                        | the secret store only; brought to the server for a restore and taken away after it |
| the backup identity that opens a backup (age), whose public half is `BACKUP_RECIPIENT`   | the secret store only; brought to the server for a restore and taken away after it |

## The owner's account

The owner makes the AWS account, turns on MFA for its root user, and then makes one IAM
user for ops with administrator rights and MFA. Nothing below runs as root. Ops keeps that
administrator key for these scripts only, in the production secret store, never on the
server, and the API never holds it.

**Account-wide block public access** must leave `BlockPublicPolicy` and
`RestrictPublicBuckets` off, or the public bucket's policy is refused. Check it before
the first run: `aws s3control get-public-access-block --account-id <id>`. The private
bucket and the backup bucket block public access on their own.

## Making the buckets

Once per environment, and again whenever a file in `deploy/storage/` changes, from the
repository root, with the administrator key in `<admin env>` (`AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY`):

```sh
docker run --rm --env-file <admin env> -v "$PWD/deploy/storage:/storage:ro" \
  -e STORAGE_REGION=eu-west-1 -e STORAGE_BUCKET_PRIVATE=… -e STORAGE_BUCKET_PUBLIC=… \
  -e STORAGE_WEB_ORIGIN=https://<APP_HOST> \
  --entrypoint sh amazon/aws-cli:2.22.0 /storage/buckets.sh
```

It makes both buckets or brings them back to this definition, and prints every setting:

- **Both**: encryption at rest (SSE-S3), versioning on, ACLs off (bucket owner enforced),
  old versions and delete markers gone after 30 days, the tag `soirely-store=files` that the
  spend alarm counts.
- **Private**: all four block-public-access settings on. Under `event_cover/`, an object
  expires a day after it was written and an old version a day after it became old
  (sc-3590, ops #13849). Under `audit-exports/`, `organisation-exports/` and
  `guest-data-exports/`, an old version expires a day after it became old, not 30
  (sc-209171). One CORS rule: `PUT` with
  `Content-Type` from `STORAGE_WEB_ORIGIN` alone. The script refuses anything but one
  `https://` origin.
- **Public**: ACLs blocked; a policy that lets anyone with no credentials get an object and
  nothing else. No expiry under `event_cover/`, where it keeps the published covers, and no
  CORS rule: no browser uploads to it.

The local and QA stacks do not run this script: `infra/storage/ready.d/buckets.sh` makes
their buckets in `localstack` on every start, with the same CORS, `event_cover/` and prepared
export rules, and versioning on the private bucket.

## The API's credentials

The API runs on the deploy server, outside AWS (sc-1612), so a role is not available to it
without IAM Roles Anywhere and a certificate authority of our own. It uses one IAM user,
`soirely-api-storage`, with one inline policy and nothing else:

- `s3:ListBucket` on the two buckets; `s3:GetObject`, `s3:PutObject` and `s3:DeleteObject`
  on their objects. That is every call `services/api/src/Storage/ObjectStore.php` makes.
- `s3:DeleteObjectVersion` denied everywhere: a delete that names a version is refused, so
  a leaked key cannot purge what versioning keeps.
- Nothing on the backup bucket or any other bucket.

Make or update the user (the script refuses a user carrying any other policy or group):

```sh
docker run --rm --env-file <admin env> -v "$PWD/deploy/storage:/storage:ro" \
  -e STORAGE_REGION=eu-west-1 -e STORAGE_BUCKET_PRIVATE=… -e STORAGE_BUCKET_PUBLIC=… \
  --entrypoint sh amazon/aws-cli:2.22.0 /storage/api-user.sh
```

Then make its key, with nothing recording the terminal:

```sh
docker run --rm --env-file <admin env> amazon/aws-cli:2.22.0 \
  iam create-access-key --user-name soirely-api-storage
```

Put `AccessKeyId` into `STORAGE_KEY` and `SecretAccessKey` into `STORAGE_SECRET` in the
secret store and in `deploy/.env` on the server (mode 600), then clear the terminal. Neither
value goes into the repository, a log, a comment or a ticket; name them by variable only.

## Rotating the API's key

Who: ops, with the administrator key. The owner can do it from the console as well. Rotate
when the key is known or suspected to have leaked, when someone who held it leaves, and
otherwise once a year. A user holds at most two keys, which is what makes this seamless:

1. `iam create-access-key --user-name soirely-api-storage` as above; put the new pair into
   the secret store and `deploy/.env`.
2. Deploy (`deploy/deploy.sh`). Every container that takes the api's environment restarts
   on the new key.
3. Save a cover on an event, and check it shows on the invitation page.
4. `iam update-access-key --user-name soirely-api-storage --access-key-id <old id> --status Inactive`.
   Watch for a day; anything still on the old key fails with `InvalidAccessKeyId`, and the
   old key can be made `Active` again while you find it.
5. `iam delete-access-key --user-name soirely-api-storage --access-key-id <old id>`.

After a leak, do step 4 at once, before step 3, and read CloudTrail for the old key's calls.
Versioning keeps every object the key deleted or overwrote for 30 days, a prepared export or a
cover original for one, and the key could not delete a version.

## The spend alarm

An email when the month's spend on the two buckets, storage, requests and egress together,
passes **USD 25** (bm's memo #15315; launch volume costs under USD 1 a month, so the alarm
means something is wrong). It counts what carries the `soirely-store=files` tag, which
`buckets.sh` sets, so the backup bucket is not in it.

**It goes to the owner and to ops**: the address the owner gave the account, and the ops
address, both in `STORAGE_SPEND_ALARM_TO`. Make it once the buckets exist, and again to
change a recipient:

```sh
docker run --rm --env-file <admin env> -v "$PWD/deploy/storage:/storage:ro" \
  -e STORAGE_SPEND_ALARM_TO="<owner's address> <ops address>" \
  --entrypoint sh amazon/aws-cli:2.22.0 /storage/budget.sh
```

AWS offers a new tag for cost allocation up to a day after it first sees it; until then the
script stops and says to run it again tomorrow. To see that the email arrives, set the
alarm's threshold to USD 0.01 in the console for a day, then run the script again.

## The backup bucket

Made in the same account and region by `deploy/backup/bucket.sh` (`deploy/README.md`,
Backups), with `BACKUP_REGION=eu-west-1`. Its credentials are the backup job's and the
restore's, not the API's. The API's user above has no statement that names it.

## Smoke test in production

With `AWS_*` set to the API's key (`STORAGE_KEY`, `STORAGE_SECRET`) unless a step says
otherwise:

1. `aws s3api put-object` a file to the private bucket under `smoke/`; `aws s3 presign` it
   with `--expires-in 60`; `curl` the URL (200), wait two minutes, `curl` it again (403);
   then `aws s3api delete-object` it.
2. With the administrator key, `aws s3api list-object-versions` on that key; then, with the
   API's key, `delete-object --version-id` one of the versions it lists: `AccessDenied`. An
   administrator removes it afterwards.
3. Save a cover on an event on the production web client. Its invitation page shows it in a
   private window, and the image's URL is on the public bucket. Saving deletes the original;
   its key is the `key` in the sign-upload response, in the browser's network tab. With the
   administrator key (the API's key cannot list versions), right after the save,
   `aws s3api list-object-versions --bucket <private bucket> --prefix <original key>` shows
   a delete marker and one old version. Two days later it shows neither; AWS expires objects
   up to a day after they are due. To see the one-day rule's `Expiration` header,
   `aws s3api head-object` an upload not yet saved, such as step 1's file put under
   `event_cover/` instead of `smoke/`.
4. With no credentials (`curl`): the original's URL without its signature is refused, a
   listing of either bucket (`curl https://s3.eu-west-1.amazonaws.com/<bucket>`) is
   refused, and a `PUT` or `DELETE` to a key on the public bucket is refused.
5. An `OPTIONS` preflight to the private bucket with `Origin: https://example.com` and
   `Access-Control-Request-Method: PUT` gets no `Access-Control-Allow-Origin`.
6. The API's key refused on the backup bucket: `aws s3api list-objects-v2 --bucket <backup bucket>`
   gives `AccessDenied`.
7. The backup bucket's checks in `deploy/README.md`, Backups: block public access and
   encryption printed back by `bucket.sh`, its 35-day rule, and the backup job's key refused
   a read, an overwrite and a delete of a backup.
