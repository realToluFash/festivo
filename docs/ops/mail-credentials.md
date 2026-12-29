# Mail credentials

The runbook for the account, credentials and records that production mail needs (sc-557,
sc-218916). The provider is Amazon SES in **eu-west-1 (Ireland)**, in the AWS account the owner
holds (`storage-credentials.md`). Locally and on QA, `MAILER_DSN=smtp://mailpit:1025` catches
every email and nothing here applies: no account, no credentials. The owner's access to the
account, its legal clearance, the live DNS and the production smoke test are sc-201495.

| Variable                 | Who makes it | Where it lives                                                                                           |
| ------------------------ | ------------ | -------------------------------------------------------------------------------------------------------- |
| `MAILER_DSN`             | owner        | the production secret store, as `ses+api://<access key id>:<secret>@default`, the secret **URL-encoded** |
| `MAIL_FROM`              | ops          | `Soirely <no-reply@mail.soirely.com>` in production                                                      |
| `MAIL_REPLY_DOMAIN`      | ops          | `reply.mail.soirely.com` in production                                                                   |
| `MAIL_EVENTS_TOPIC_ARN`  | ops          | `deploy/.env`: the SNS topic of the delivery reports. No secret                                          |
| `MAIL_INBOUND_TOPIC_ARN` | ops          | `deploy/.env`: the SNS topic of the guests' replies, a different one. No secret                          |
| `MAIL_INBOUND_BUCKET`    | ops          | `deploy/.env`: the S3 bucket the replies wait in. No secret                                              |

There is **one credential**, the access key in `MAILER_DSN`. An AWS secret can hold `/` and `+`,
which must be written `%2F` and `%2B` there, or the DSN is misread. The webhooks have no secret:
SNS signs each message and the API checks the signature. Nothing here goes into the repository, a
log, a comment or a ticket; name it by variable only.

The pre-flight refuses a production deploy whose DSN is not SES in eu-west-1, or whose topics
are not in that region. In the API, an empty topic refuses every message on its webhook with
a 401, and an empty `MAIL_REPLY_DOMAIN` leaves the reply address off guests' emails, so a guest's
reply goes to `MAIL_FROM`.

## The sending domain and the three configuration sets

Verify `mail.soirely.com` as a **domain identity** in eu-west-1, with Easy DKIM (RSA 2048) and the
custom MAIL FROM domain `bounce.mail.soirely.com`. A new account is in the SES sandbox and sends
only to verified addresses, so ask for production access first.

Create three **configuration sets**, with exactly these names, because the API names the set on
every email (`MailStream`). All three carry transactional mail only:

| Configuration set | What goes on it                                                                        |
| ----------------- | -------------------------------------------------------------------------------------- |
| `account`         | every account and security email (`AccountMail`): codes, resets, security notices      |
| `notifications`   | every other email to members and staff, such as an event-change notice                 |
| `guests`          | every email to a guest: invitations, reminders, the notice that the hosts have written |

A set the account does not have is refused, never sent without one: it shows as refused sends in
the notification worker's log and in Failed deliveries. Leave open and click tracking off on all
three. SES tenants are not used.

The one tag Soirely puts on an email is `delivery`, its delivery's id. Never add one that holds an
address, a name, words or a reply token: SES keeps tags and repeats them in every event.

On each set add one **event destination**: Amazon SNS, to the topic in `MAIL_EVENTS_TOPIC_ARN`, for
Deliveries, Hard bounces and Complaints. The API passes over any other event.

## SES's own suppression list stays off

Soirely decides who is not written to (`docs/architecture/notifications.md`), because its stops
differ by organisation and never hold back a sign-in code. SES's **account-level** list would stop an
address on every route, so it is off in eu-west-1, and each set also overrides it with suppression
off. The account setting is what an email sent with no set would get.

```sh
aws sesv2 put-account-suppression-attributes --region eu-west-1 --cli-input-json '{"SuppressedReasons":[]}'
for set in account notifications guests; do
  aws sesv2 put-configuration-set-suppression-options --region eu-west-1 \
    --cli-input-json "{\"ConfigurationSetName\":\"$set\",\"SuppressedReasons\":[]}"
done
```

**Check it** after the setup, and again after the smoke test's bounces and complaints:

```sh
aws sesv2 get-account --region eu-west-1 --query SuppressionAttributes      # no reasons
for set in account notifications guests; do
  aws sesv2 get-configuration-set --region eu-west-1 --configuration-set-name "$set" \
    --query SuppressionOptions                                              # SuppressedReasons: []
done
aws sesv2 list-suppressed-destinations --region eu-west-1                   # empty
```

`null` for a set means it has no override and follows the account: set it again. Turning the list
off leaves the addresses already on it, so if it is not empty, find out when it was on, then remove
each with `aws sesv2 delete-suppressed-destination`. These commands need an administrator: the
runtime's key cannot run them. They have not yet run against a live account (sc-201495).

**SES's global list** is Amazon's, covers every SES customer and cannot be turned off. When it holds
an address, SES takes the email and reports a bounce of subtype `Suppressed`. That delivery becomes
Failed with `provider_blocked` (**Not sent** for a guest's), is not retried, and marks nothing as
bounced or complained and stops nothing, because it is no news from the mailbox. It can hold back a
sign-in code too. If a person says no code comes, look for `provider_blocked` on their deliveries,
have them check the address, and offer another way to sign in. Do not ask for a resend: the next is
refused the same way until Amazon drops the address.

## Delivery reports: the events topic

1. Create a **standard** SNS topic in eu-west-1, `mail-events`, and set its
   **`SignatureVersion` to `2`** (SHA-256). The API refuses version 1, SNS's default:

   ```sh
   aws sns set-topic-attributes --region eu-west-1 --topic-arn <arn> \
     --attribute-name SignatureVersion --attribute-value 2
   ```

2. Give it an access policy that lets only `ses.amazonaws.com` publish, with `aws:SourceAccount`
   set to the account.
3. Set `MAIL_EVENTS_TOPIC_ARN`, deploy, then subscribe `https://<API_HOST>/api/webhooks/mail` over
   HTTPS with **raw message delivery off**, because a raw message has no signature. The API confirms
   the subscription itself; check that it reads Confirmed.

The API takes a message only when SNS's signature is right, the certificate is SNS's own in
eu-west-1 and the topic is the one configured. Anything else gets a 401 and changes nothing. SNS
does not retry a 401. A 503 or no answer it retries for about a minute by default, less than a deploy
can take, so on **both** topics' subscriptions set a delivery policy that spreads the retries over an
hour, the longest SNS allows, and a dead-letter queue (SQS) for what outlasts it. A notice
holds the sender, subject and reply address of a guest's mail, so the queue is in eu-west-1, private
and encrypted, and keeps a message **5 days** (`MessageRetentionPeriod` 432000). SQS counts from when
the message reached the queue, at most about an hour after SES received the mail, so it is gone inside
the seven days:

```sh
aws sns set-subscription-attributes --region eu-west-1 --subscription-arn <arn> \
  --attribute-name DeliveryPolicy \
  --attribute-value '{"healthyRetryPolicy":{"minDelayTarget":20,"maxDelayTarget":300,"numRetries":15,"backoffFunction":"linear"}}'
```

## Guests' replies: receiving

A guest's reply goes to `reply+<token>@reply.mail.soirely.com`, where the token names the event
(sc-3976). SES receives it, writes it to a bucket and tells the API through SNS. The API reads it
from the bucket, adds it to the guest's conversation and deletes the original.

1. **Bucket**, in eu-west-1, of its own: all public access blocked, S3-managed encryption,
   **versioning never turned on**, no replication, and a lifecycle rule that expires objects and
   noncurrent versions after 6 days, as a second line. The policy lets `ses.amazonaws.com` put
   objects, with `aws:SourceAccount` set to the account. Name it in `MAIL_INBOUND_BUCKET`, and put
   nothing else in it: everything there is deleted.
2. **Topic** `mail-inbound`, set up as the events topic is, `SignatureVersion` 2 included. Name it
   in `MAIL_INBOUND_TOPIC_ARN`, and subscribe `https://<API_HOST>/api/webhooks/mail/inbound`.
3. **Receipt rule set**, made the active one, with one rule: recipient `reply.mail.soirely.com`,
   TLS required, **spam and virus scanning on**, and one action, deliver to the S3 bucket with the
   inbound topic as its SNS topic. Leave **message encryption off**: SES encrypts on its side with
   a key the API does not use, and the reply could not be read.

**The spam check** is the API's, on SES's verdicts. A reply is kept only when both the spam and the
virus verdict are `PASS` or `GRAY`, which is SES unable to tell. `FAIL`, `PROCESSING_FAILED` or a
missing verdict drops it with a warning in the log that names the mail's id. The mail stays in the
bucket under that id for six days, so ops can read it in that time. Turning scanning off therefore
stops every reply.

Mail with no known token gets a 200 and is dropped, so a message to a made-up address at the domain
proves nothing. When the bucket cannot be read, the API answers 503 and SNS tries again. A message
handed over twice is stored once.

### Deleting the raw replies

No raw copy of a guest's reply, attachments included, is held more than **seven days** after its
receipt (sc-218916):

- **Recorded**: the original is deleted at once. The conversation keeps the reply's words.
- **Refused, unreadable, or not deleted when recorded**: `app:mail:erase-raw-replies` runs every hour
  (`services/api/config/crontab`) and deletes every object and old version received over six days ago.
  It does this rather than the lifecycle rule because S3 promises no time for a rule to act.
- **The dead-letter queues** drop a message after five days.

A run that fails logs "Guests' raw replies due for deletion are still held" as an `error`, and the
next hour tries again. There is one day to settle it.

**Check it** when the bucket is made, after the smoke test and whenever that line appears:

```sh
aws s3api get-public-access-block --bucket <the inbound bucket>     # all four true
aws s3api get-bucket-location --bucket <the inbound bucket>         # eu-west-1
aws s3api get-bucket-versioning --bucket <the inbound bucket>       # nothing
aws s3api list-object-versions --bucket <the inbound bucket> \
  --query 'sort_by(Versions || `[]`, &LastModified)[0].LastModified'  # null, or under 7 days ago
aws sqs get-queue-attributes --region eu-west-1 --queue-url <each dead-letter queue> \
  --attribute-names MessageRetentionPeriod                          # 432000
```

The object SES writes when the rule is made, `AMAZON_SES_SETUP_NOTIFICATION`, goes the same way.

## DNS, for `mail.soirely.com`

Mail is sent from `mail.soirely.com`, never `soirely.com`, so a reputation problem there doesn't
touch the company's own mailboxes. SES shows the exact values once the identity is made. Whoever
makes it hands them to ops, who publish them (sc-201495):

- **DKIM** (RFC 6376): the three CNAME records SES names, `<token>._domainkey.mail.soirely.com`.
- **MAIL FROM**, which is what SPF (RFC 7208) checks: at `bounce.mail.soirely.com`, an MX record,
  priority 10, to `feedback-smtp.eu-west-1.amazonses.com`, and the TXT record
  `v=spf1 include:amazonses.com ~all`.
- **DMARC** (RFC 7489): a TXT record of its own at `_dmarc.mail.soirely.com`, starting at
  `v=DMARC1; p=none; rua=mailto:<the mailbox the owner names>`. Without it, `soirely.com`'s record
  would cover the subdomain (RFC 7489 §6.6.3). Move it to `p=quarantine` once the aggregate reports
  show only SES sending, and pass.
- **Inbound MX** (RFC 5321 §5): an MX record at `reply.mail.soirely.com`, priority 10, to
  `inbound-smtp.eu-west-1.amazonaws.com`. Only this name gets it: an MX on `soirely.com` would take
  the company's own mail.

Check each value against the one SES shows before publishing, and remove Postmark's records.

## The runtime's access

An IAM user of its own, `soirely-mail`, with no console sign-in, one access key and this policy
alone. It can send from the one domain, and list, read and delete the replies in the inbound
bucket. It cannot change a configuration set, touch a suppression list or reach the storage buckets:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["ses:SendEmail", "ses:SendRawEmail"],
      "Resource": [
        "arn:aws:ses:eu-west-1:<account>:identity/mail.soirely.com",
        "arn:aws:ses:eu-west-1:<account>:configuration-set/account",
        "arn:aws:ses:eu-west-1:<account>:configuration-set/notifications",
        "arn:aws:ses:eu-west-1:<account>:configuration-set/guests"
      ]
    },
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket", "s3:ListBucketVersions"],
      "Resource": "arn:aws:s3:::<the inbound bucket>"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:DeleteObject", "s3:DeleteObjectVersion"],
      "Resource": "arn:aws:s3:::<the inbound bucket>/*"
    }
  ]
}
```

This policy has not yet run against a live account: check it with one send of each kind, one
reply and one run of `app:mail:erase-raw-replies` when sc-201495 opens the account. Without
`s3:ListBucket`, S3 answers a missing object with a 403, and a replayed notice is retried for nothing.

## Who rotates the access key

The **owner**, or an administrator of the AWS account, makes the key. **Ops** puts it in the secret
store and deploys. Rotate when the key is known or suspected to have leaked, or when someone who has
seen it leaves. Never on a schedule. An IAM user holds two keys at once, so nothing stops:

1. Make a second access key on `soirely-mail`.
2. Replace the key id and the URL-encoded secret in `MAILER_DSN` in the production secret store.
3. Deploy the api, which restarts the notification worker and the scheduler with it.
4. Send yourself a verification code from production, and reply to a test guest's notice.
5. **Deactivate** the old key, read the notification worker's logs for refused sends for a day, then
   delete it. If the key had leaked, deactivate it first and accept the gap: a send refused then is
   retried with backoff (`docs/architecture/notifications.md`).

The topics have no credential to rotate: SNS renews its own signing certificate. If a topic is made
again its ARN changes, so set the new one and deploy before subscribing.

## Testing without the account

- Mailpit catches the emails of any stack left on its default `MAILER_DSN`.
- `node .qa/bin/qa-env.mjs mail-delivered` posts SES's delivery, bounce, complaint and global-list
  refusal (`EVENT=blocked`) events, and `mail-reply` a guest's reply, both signed with the key pair in
  `services/api/config/sns-stand-in`. That key is public. Only the `dev` and `test` environments
  trust it, so it proves nothing to production.
- A stack with `MAILER_DSN='ses+api://dev:dev@smocker:8080?plain=1'` sends through the SES transport
  to Smocker, where the history shows each email's configuration set and tags.
- The API's tests cover the bucket and the seven days, on fixture times: `SesTest`,
  `GuestConversationsTest`. No stack has an inbound bucket.

## Smoke test after the first deploy

The production bullets of sc-557, which need production running and the steps above done:

1. A verification code reaches a Gmail, an Outlook and a Yahoo inbox, not spam. Gmail's
   **Show original** shows SPF, DKIM and DMARC as `PASS`.
2. A send on each configuration set to `bounce@simulator.amazonses.com`, SES's mailbox simulator,
   ends with that delivery's `provider_report` reading Bounced, and a sign-in code to the same
   address is still submitted.
3. A guest's email to `complaint@simulator.amazonses.com` shows Reported as spam.
4. A send on `account` and one on `guests` to `suppressionlist@simulator.amazonses.com` each read
   `provider_blocked`, and nothing new is bounced, complained or stopped. The account's list is still
   off and empty (the checks above).
5. A host's message notice to a test guest carries `List-Unsubscribe` with one HTTPS URL
   and no `mailto:`, and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`.
6. A reply to that notice, sent from the test guest's own inbox, appears in the guest's
   conversation, and the bucket no longer holds it.
