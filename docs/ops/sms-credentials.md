# SMS credentials

The runbook for the accounts, tokens and senders that production SMS needs (sc-556). The
provider is Twilio, worldwide. Locally and on QA, `SMS_API_BASE` points at smocker, which
accepts every text and keeps its history. Nothing here applies there: no account, no token.

## The accounts

One Twilio **parent account**, held by the owner (sc-556, bullet 1), with two
**subaccounts**. The API never holds the parent account's credentials.

| Subaccount | What it sends                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------------- |
| codes      | the codes Soirely pays for: phone verification, account recovery, staff sign-in                |
| events     | every text an organisation pays for in credits (sc-3946 onward), and a speaker's cue-text code |

Neither kind is ever sent from the other's subaccount. Spend triggers, geo permissions and the
card limit are set as sc-556's AC says; ops shows each one on the story.

## The variables

| Variable                   | Who makes it | Where it lives                                                           |
| -------------------------- | ------------ | ------------------------------------------------------------------------ |
| `SMS_API_BASE`             | ops          | `https://api.twilio.com` in production                                   |
| `SMS_CODES_ACCOUNT_SID`    | owner        | the production secret store: the codes subaccount's SID (`AC…`)          |
| `SMS_CODES_AUTH_TOKEN`     | owner        | the production secret store: the codes subaccount's primary auth token   |
| `SMS_CODES_FROM`           | owner        | a number the codes subaccount holds, in E.164                            |
| `SMS_EVENTS_ACCOUNT_SID`   | owner        | the production secret store: the events subaccount's SID (`AC…`)         |
| `SMS_EVENTS_AUTH_TOKEN`    | owner        | the production secret store: the events subaccount's primary auth token  |
| `SMS_EVENTS_FROM`          | owner        | a number the events subaccount holds, in E.164                           |
| `SMS_ALPHANUMERIC_SENDERS` | ops          | `234=Soirely` once Nigeria has approved the id, listing both subaccounts |

"Who makes it" is whoever can, in the console: until the release that is the owner alone,
the only administrator. Ops puts each value in the secret store and deploys. The tokens never
go into the repository, a log, a comment or a ticket; name them by variable only.

Each token does two jobs. The API sends with it (HTTP basic auth, `TwilioTextMessageSender`),
and it checks that a delivery report at `/api/webhooks/sms/status` was signed by that
subaccount (`TwilioSignature`). Twilio signs those reports with the subaccount's **primary**
auth token, so the value in the secret store must be the primary one once a rotation ends.

## Scope (sc-556, bullet 5)

An auth token is full access to its subaccount: it can send, but also read every message,
buy numbers and change settings. Bullet 5 asks for a key whose scope is sending. Twilio's
restricted API key (`SK…`) can be limited to creating messages, but the API cannot send with
one today, and the report signature still needs the auth token. Until that is settled on
sc-556, the auth tokens above are what production runs with.

## Who rotates each token

The **owner**, or a Twilio administrator the owner has added, makes the new token. **Ops**
puts it in the secret store and deploys. Rotate a subaccount's token when it is known or
suspected to have leaked, or when someone who has seen it leaves. Never on a schedule. The
two subaccounts are rotated separately; rotating one never touches the other.

1. In the Twilio console, switch to the subaccount, open **API keys & tokens**, and create a
   **secondary auth token**. Both tokens now authenticate sends.
2. Replace that subaccount's `SMS_…_AUTH_TOKEN` with the secondary token in the production
   secret store.
3. Deploy the api, which restarts the notification worker with it.
4. At once, **promote** the secondary token to primary in the console. The old token stops
   working. Between steps 3 and 4 Twilio still signs reports with the old token, so a
   delivery report in that gap is refused with a 401 and that text keeps its last status.
   Keep the gap to a minute.
5. Check the send: for codes, verify a test phone from production; for events, send a test
   event's invitation by SMS. Each shows in that subaccount's **Messaging logs**, and the
   delivery's status in Soirely reaches Delivered.
6. Read the api's and the notification worker's logs for 401s from Twilio or refused reports
   at `/api/webhooks/sms/status` since step 3.

If a token has leaked, do step 4 before checking anything else: a leaked token is worse than
a minute of lost reports.

The parent account's own token is never put in the secret store. If it leaks, the owner
rotates it the same way in the parent account, and nothing in production needs a deploy.

## Smoke test after the first deploy

The production bullets of sc-556 (bullet 11): verifying a Nigerian, a UK and a US number each
delivers the code within one minute, the Nigerian one from `Soirely`, and an event text to
each of the three numbers arrives from Soirely's sender for that country.
