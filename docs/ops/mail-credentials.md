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
| `MAIL_SES_IDENTITY_ARN`  | ops          | `deploy/.env`: `arn:aws:ses:eu-west-1:<account>:identity/mail.soirely.com`. No secret                    |
| `MAIL_EVENTS_TOPIC_ARN`  | ops          | `deploy/.env`: the SNS topic of the delivery reports. No secret                                          |
| `MAIL_INBOUND_TOPIC_ARN` | ops          | `deploy/.env`: the SNS topic of the guests' replies, a different one. No secret                          |
| `MAIL_INBOUND_BUCKET`    | ops          | `deploy/.env`: the S3 bucket the replies wait in. No secret                                              |

There is **one credential**, the access key in `MAILER_DSN`. An AWS secret can hold `/` and `+`,
which must be written `%2F` and `%2B` there, or the DSN is misread. The webhooks have no secret:
SNS signs each message and the API checks the signature. Nothing here goes into the repository, a
log, a comment or a ticket; name it by variable only.

The pre-flight refuses a production deploy whose DSN is not SES in eu-west-1, or whose identity or
topics are not in that region. In the API, an empty topic refuses every message on its webhook with
a 401, and an empty `MAIL_REPLY_DOMAIN` leaves the reply address off guests' emails, so a guest's
reply goes to `MAIL_FROM`.

## The sending domain and the three configuration sets

Verify `mail.soirely.com` as a **domain identity** in eu-west-1, with Easy DKIM (RSA 2048) and the
custom MAIL FROM domain `bounce.mail.soirely.com`. A new account is in the SES sandbox and sends
only to verified addresses, so ask for production access first.

Create three **configuration sets**, with exactly these names, because the API names the set on
every email (`MailStream`). All three carry transactional mail only:

| Configuration set | What goes on it                                                                        | Suppression                                                        |
| ----------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `account`         | every account and security email (`AccountMail`): codes, resets, security notices      | overridden, with **no** suppression reasons, so a code always goes |
| `notifications`   | every other email to members and staff, such as an event-change notice                 | the account's list: bounces and complaints                         |
| `guests`          | every email to a guest: invitations, reminders, the notice that the hosts have written | scope **tenant**: bounces and complaints                           |

Scope `TENANT` on `guests` keeps each organisation's suppressions apart, and makes SES refuse a
send on that set that names no tenant. A set the account does not have is refused too, never sent
without one: it shows as refused sends in the notification worker's log and in Failed deliveries.
Leave open and click tracking off on all three.

On each set add one **event destination**: Amazon SNS, to the topic in `MAIL_EVENTS_TOPIC_ARN`, for
Deliveries, Hard bounces and Complaints. The API passes over any other event.

## Each organisation's tenant

A guest's email is sent as the **SES tenant** of the organisation whose event it is for, so one
organisation's complaints and bounces never stop another's mail. `app:mail:provision-tenants` runs
every minute (`services/api/config/crontab`). It makes the tenant `org-<organisation id>` for each
organisation without one, those older than the move to SES and those made since, 15 a run and the
newest first, allows it the domain and the `guests` set, and records it in
`organisations.mail_tenant`.

**Before the first deploy that sends through SES**, count the organisations and run it by hand
until none is left, so no guest's email waits:

```sh
docker compose exec notification-worker php bin/console app:mail:provision-tenants
```

Until an organisation has its tenant, or if the recorded name is not a valid one, an email to its
guests is **not submitted**. It is retried like any other failed send, then recorded Failed. A
refusal by SES is an `error` line, "An organisation has no mail tenant, so its guests get no
email", and is tried again the next minute. SES limits how many tenants an account may have: check
the quota under Service Quotas, and ask for more before the organisations reach it.

A new tenant has SES's **Standard** reputation policy, which can pause it when its bounces or
complaints are high. The organisation's guests then get no email, and each send is refused. Look
at the tenant in the SES console, settle the cause with the organisation, and resume it there. A
tenant is not deleted when its organisation is.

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
hour, the longest SNS allows, and a dead-letter queue (SQS) for what outlasts it:

```sh
aws sns set-subscription-attributes --region eu-west-1 --subscription-arn <arn> \
  --attribute-name DeliveryPolicy \
  --attribute-value '{"healthyRetryPolicy":{"minDelayTarget":20,"maxDelayTarget":300,"numRetries":15,"backoffFunction":"linear"}}'
```

## Guests' replies: receiving

A guest's reply goes to `reply+<token>@reply.mail.soirely.com`, where the token names the event
(sc-3976). SES receives it, writes it to a bucket and tells the API through SNS. The API reads it
from the bucket and adds it to the guest's conversation.

1. **Bucket**, in eu-west-1, of its own: public access blocked, S3-managed encryption, and a
   lifecycle rule that **deletes every object after 7 days**, because these are guests' words and
   addresses. The policy lets `ses.amazonaws.com` put objects, with `aws:SourceAccount` set to the
   account. Name it in `MAIL_INBOUND_BUCKET`.
2. **Topic** `mail-inbound`, set up as the events topic is, `SignatureVersion` 2 included. Name it
   in `MAIL_INBOUND_TOPIC_ARN`, and subscribe `https://<API_HOST>/api/webhooks/mail/inbound`.
3. **Receipt rule set**, made the active one, with one rule: recipient `reply.mail.soirely.com`,
   TLS required, **spam and virus scanning on**, and one action, deliver to the S3 bucket with the
   inbound topic as its SNS topic. Leave **message encryption off**: SES encrypts on its side with
   a key the API does not use, and the reply could not be read.

**The spam check** is the API's, on SES's verdicts. A reply is kept only when both the spam and the
virus verdict are `PASS` or `GRAY`, which is SES unable to tell. `FAIL`, `PROCESSING_FAILED` or a
missing verdict drops it with a warning in the log that names the mail's id. The mail stays in the
bucket under that id until the lifecycle rule deletes it, so ops can read it in that time. Turning
scanning off therefore stops every reply.

Mail with no known token gets a 200 and is dropped, so a message to a made-up address at the domain
proves nothing. When the bucket cannot be read, the API answers 503 and SNS tries again. A message
handed over twice is stored once.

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
alone. It can send from the one domain, make tenants and read the replies. It cannot delete
anything, change a configuration set, read a suppression list or touch the storage buckets:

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
      "Action": ["ses:CreateTenant", "ses:CreateTenantResourceAssociation"],
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::<the inbound bucket>/*"
    }
  ]
}
```

This policy has not yet run against a live account: check it with one send of each kind and one
tenant when sc-201495 opens the account.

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
- `node .qa/bin/qa-env.mjs mail-delivered` posts SES's delivery, bounce, complaint and suppression
  events, and `mail-reply` a guest's reply, both signed with the key pair in
  `services/api/config/sns-stand-in`. That key is public. Only the `dev` and `test` environments
  trust it, so it proves nothing to production.
- A stack with `MAILER_DSN='ses+api://dev:dev@smocker:8080?plain=1'` sends through the SES transport
  to Smocker, where the history shows each email's configuration set, tenant and tags.

## Smoke test after the first deploy

The production bullets of sc-557, which need production running and the steps above done:

1. A verification code reaches a Gmail, an Outlook and a Yahoo inbox, not spam. Gmail's
   **Show original** shows SPF, DKIM and DMARC as `PASS`.
2. With a test address on the account's suppression list, a sign-in code still reaches it.
3. A send on each configuration set to `bounce@simulator.amazonses.com`, SES's mailbox simulator,
   ends with that delivery's `provider_report` reading Bounced.
4. A guest's email to `complaint@simulator.amazonses.com` shows Reported as spam.
5. A host's message notice to a test guest carries `List-Unsubscribe` with one HTTPS URL
   and no `mailto:`, and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`.
6. A reply to that notice, sent from the test guest's own inbox, appears in the guest's
   conversation.
