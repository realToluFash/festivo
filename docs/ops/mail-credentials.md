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

`MAILER_DSN` carries the **server token**, never the account token. A server token sends
from one server and reads its messages; the account token manages every server, domain and
sender signature in the account. Neither goes into the repository, a log, a comment or a
ticket; name them by variable only.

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

The server's inbound stream receives replies for `reply.mail.soirely.com` (sc-3976), with
inbound blocking by spam score on. That needs the Pro plan; Basic has no inbound.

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
