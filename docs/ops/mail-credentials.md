# Mail credentials

The runbook for the account, token and records that production mail needs (sc-557). The
provider is Postmark, on the Pro plan, in an account the company owns. Locally and on QA,
`MAILER_DSN=smtp://mailpit:1025` catches every email and nothing here applies: no account,
no token.

| Variable                      | Who makes it | Where it lives                                                                     |
| ----------------------------- | ------------ | ---------------------------------------------------------------------------------- |
| `MAILER_DSN`                  | owner        | the production secret store, as `postmark+api://<server token>@default`            |
| `MAIL_FROM`                   | ops          | `Soirely <no-reply@mail.soirely.com>` in production                                |
| `MAIL_WEBHOOK_SECRET`         | ops          | the production secret store, as `user:password`, the same on all three webhooks    |
| `MAIL_WEBHOOK_ALLOWED_RANGES` | ops          | Postmark's published webhook addresses, commas (`deploy/README.md`, "Addresses …") |
| `MAIL_INBOUND_SECRET`         | ops          | the production secret store, as `user:password`, on the inbound webhook alone      |
| `MAIL_REPLY_DOMAIN`           | ops          | `reply.mail.soirely.com` in production                                             |

`MAILER_DSN` carries the **server token**, never the account token. A server token sends
from one server and reads its messages; the account token manages every server, domain and
sender signature in the account. Neither goes into the repository, a log, a comment or a
ticket; name them by variable only.

The pre-flight refuses a deploy with either inbound variable empty. In the API, an empty
`MAIL_INBOUND_SECRET` refuses every reply with a 401, and an empty `MAIL_REPLY_DOMAIN`
leaves the reply address off guests' emails, so a guest's reply goes to `MAIL_FROM`.

## The server and its streams

One Postmark server for production, with three **transactional** message streams. Their
ids are fixed, because the API names the stream on every email (`MailStream`):

| Stream id       | What goes on it                                                                        |
| --------------- | -------------------------------------------------------------------------------------- |
| `account`       | every account and security email (`AccountMail`): codes, resets, security notices      |
| `notifications` | every other email to members and staff, such as an event-change notice                 |
| `guests`        | every email to a guest: invitations, reminders, the notice that the hosts have written |

Each stream keeps its own suppression list, so a spam complaint about a notice or an
invitation never stops that person's sign-in codes. There is no broadcast stream (sc-557,
"Decided, 5 Dec (pm, on ops's #127875)"). Every email names its stream, so the server's
default `outbound` stream stays empty. A stream id the server does not have is refused
(Postmark error 1235, "message stream not found"), never sent on `outbound`: a mismatched
id shows up as refused sends in the notification worker's log and in Failed deliveries.

On each of the three streams, add one webhook to `https://<API_HOST>/api/webhooks/mail`,
with basic auth from `MAIL_WEBHOOK_SECRET`, and the Delivery, Bounce and Spam Complaint
events. Leave **Include message content** off.

## Guests' replies: the inbound stream

A guest's reply goes to `reply+<token>@reply.mail.soirely.com`, where the token names the
event. Postmark receives it and posts it to the API, which adds it to the guest's
conversation (sc-3976). That needs the Pro plan; Basic has no inbound. A server has one
inbound stream, with one domain and one webhook. In that stream's **Settings**:

1. **Inbound domain**: `reply.mail.soirely.com`, the same as `MAIL_REPLY_DOMAIN`. Publish its
   MX record first (DNS, below).
2. **Webhook**: `https://<user>:<password>@<API_HOST>/api/webhooks/mail/inbound`, where
   `<user>:<password>` is `MAIL_INBOUND_SECRET`. Postmark takes the credentials in the URL, so
   make the password with `openssl rand -hex 32`, which needs no escaping, and never paste
   the URL anywhere else. Use a different value from `MAIL_WEBHOOK_SECRET`.
3. **SpamAssassin threshold**: on. Postmark recommends no value, so record the one chosen on
   the setup story. A message above it never reaches the API. Postmark keeps it for 10 days,
   and **Bypass** in the stream's activity lets a real reply through.

The API takes an inbound post only over HTTPS and from `MAIL_WEBHOOK_ALLOWED_RANGES`, as it
does the delivery webhooks. Postmark retries any answer but a 200 or a 403, 10 times over
about 10 hours, then marks the message **Inbound Error**. Mail with no known token gets a 200
and is dropped, so a message sent to a made-up address at the domain proves nothing.

## DNS, for `mail.soirely.com`

Mail is sent from `mail.soirely.com`, never `soirely.com`, so a reputation problem there
doesn't touch the company's own mailboxes. Postmark shows the exact values when the domain
is added; ops publishes them.

- **DKIM** (RFC 6376): the TXT record Postmark names, `<selector>._domainkey.mail.soirely.com`.
- **Return-Path**, which is what SPF (RFC 7208) checks: `pm-bounces.mail.soirely.com`, a
  CNAME to `pm.mtasv.net`, set as the domain's custom Return-Path in Postmark.
- **DMARC** (RFC 7489): a TXT record of its own at `_dmarc.mail.soirely.com`, starting at
  `v=DMARC1; p=none; rua=mailto:<the mailbox the owner names>`. Without it,
  `soirely.com`'s record would cover the subdomain (RFC 7489 §6.6.3). Move it to
  `p=quarantine` once the aggregate reports show only Postmark sending, and pass.

- **Inbound MX** (RFC 5321 §5): an MX record at `reply.mail.soirely.com`, priority 10, to
  `inbound.postmarkapp.com`. That is the value Postmark documents; check it against the one
  the account shows before publishing. Only this name gets it: an MX on `soirely.com` would
  take the company's own mail.

## Who rotates the server token

The **owner**, or a Postmark user the owner has made an administrator, makes the token.
**Ops** puts it in the secret store and deploys. Rotate when the token is known or
suspected to have leaked, or when someone who has seen it leaves. Never on a schedule.

1. In Postmark, open the production server's **API Tokens**. If it offers to add a second
   token, add one. If it offers only to reset the token, the old one stops at once, so do
   steps 1 to 3 back to back.
2. Replace the token in `MAILER_DSN` in the production secret store.
3. Deploy the api, which restarts the notification worker with it.
4. Send yourself a verification code from production and check it in the `account`
   stream's activity.
5. Delete the old token, if step 1 added a second one rather than resetting.
6. Read the notification worker's logs for refused sends since step 1. A send refused in
   the gap is retried with backoff (`docs/architecture/notifications.md`), so a short gap
   delays mail rather than losing it.

`MAIL_WEBHOOK_SECRET` is rotated the same way, but on all three webhooks and in the secret
store together, since a webhook with the old credentials gets a 401 and its report is lost.

`MAIL_INBOUND_SECRET` is rotated on its own: replace it in the secret store, deploy the api,
then change the inbound webhook's URL straight away. While the two differ, each reply gets a
401 and Postmark retries it, so a short gap delays replies. After the last retry a reply stays
in Postmark as **Inbound Error** until it is retried there. Check for those afterwards.

## Smoke test after the first deploy

The production bullets of sc-557, which need production running and the steps above done:

1. A verification code reaches a Gmail, an Outlook and a Yahoo inbox, not spam. Gmail's
   **Show original** shows SPF, DKIM and DMARC as `PASS`.
2. With a test address suppressed by hand on `guests` and `notifications`, a sign-in code
   still reaches it, and shows in the `account` stream's activity.
3. A send to an address that hard-bounces, once on each stream, ends with that delivery's
   `provider_report` reading Bounced.
4. A host's message notice to a test guest carries `List-Unsubscribe` with one HTTPS URL
   and no `mailto:`, and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`.
5. A reply to that notice, sent from the test guest's own inbox, appears in the guest's
   conversation, and the inbound stream's activity shows it as processed.
