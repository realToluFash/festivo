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

| Variable                    | Who makes it | Where it lives                                                              |
| --------------------------- | ------------ | --------------------------------------------------------------------------- |
| `SMS_API_BASE`              | ops          | `https://api.twilio.com` in production                                      |
| `SMS_PRICING_API_BASE`      | ops          | `https://pricing.twilio.com` in production: Twilio's price list (sc-148721) |
| `SMS_CODES_ACCOUNT_SID`     | owner        | the production secret store: the codes subaccount's SID (`AC…`)             |
| `SMS_CODES_API_KEY_SID`     | owner        | the production secret store: the codes subaccount's restricted key (`SK…`)  |
| `SMS_CODES_API_KEY_SECRET`  | owner        | the production secret store: that key's secret, shown once at creation      |
| `SMS_CODES_AUTH_TOKEN`      | owner        | the production secret store: the codes subaccount's primary auth token      |
| `SMS_CODES_FROM`            | owner        | a number the codes subaccount holds, in E.164                               |
| `SMS_EVENTS_ACCOUNT_SID`    | owner        | the production secret store: the events subaccount's SID (`AC…`)            |
| `SMS_EVENTS_API_KEY_SID`    | owner        | the production secret store: the events subaccount's restricted key (`SK…`) |
| `SMS_EVENTS_API_KEY_SECRET` | owner        | the production secret store: that key's secret, shown once at creation      |
| `SMS_EVENTS_AUTH_TOKEN`     | owner        | the production secret store: the events subaccount's primary auth token     |
| `SMS_EVENTS_FROM`           | owner        | a number the events subaccount holds, in E.164                              |
| `SMS_ALPHANUMERIC_SENDERS`  | ops          | `234=Soirely` once Nigeria has approved the id, listing both subaccounts    |

"Who makes it" is whoever can, in the console: until the release that is the owner alone,
the only administrator. Ops puts each value in the secret store and deploys. No key secret or
token goes into the repository, a log, a comment or a ticket; name them by variable only. A
key's SID (`SK…`) is not a secret and may be named on the story.

Each credential has one job (sc-556, bullet 5, decided 10 Dec):

- The **restricted API key** sends. The API authenticates each send to that subaccount with
  the key's SID and secret (HTTP basic auth, `TwilioTextMessageSender`). The codes key may only
  create messages. The events key also reads Twilio's Pricing API, which prices a text to a
  country the unit costs do not list (`TwilioPriceList`, sc-148721).
- The **auth token** is full access to its subaccount, so the API uses it for one thing only:
  checking that a request from Twilio was signed by that subaccount (`TwilioSignature`), on
  both webhook routes in `SmsWebhookController`. `/api/webhooks/sms/status` takes delivery
  reports. `/api/webhooks/sms/inbound` takes the texts guests send back, where a STOP reaches
  `SmsKeywordAnswerer` and suppresses that guest. A request signed by neither subaccount's
  token is refused with **403** on either route. The token never sends and never leaves the
  API. Twilio signs with the subaccount's **primary** auth token, so the value in the secret
  store must be the primary one once a rotation ends.

The parent account's auth token is in none of the API's settings.

## Making each key

Done once per subaccount, together with the subaccounts, by the owner (or an administrator the
owner has added). Ops then shows each key's permissions on sc-556.

1. In the Twilio console, switch to the subaccount (codes or events), open **API keys &
   tokens**, and **Create API key**. Name it `soirely-api-codes` or `soirely-api-events`, and
   make it in that subaccount, never in the parent: a key made in the parent can act on both.
2. Choose **Restricted**, and grant only **Messaging → Messages → Create**. For the events
   key, also grant **Pricing → Read**: without it a text to a country the unit costs do not
   list is never sent. Nothing else: no other read, no list, no delete, no other product.
3. Copy the SID (`SK…`) and the secret. The secret is shown once; if it is lost, delete the
   key and make another.
4. Ops puts them in `SMS_…_API_KEY_SID` and `SMS_…_API_KEY_SECRET` for that subaccount and
   deploys.
5. Ops shows on sc-556 a screenshot of each key's permission page (the SID visible, the
   secret not), and that a test send from each subaccount appears in its **Messaging logs**.

## Rotating a key

The **owner**, or a Twilio administrator the owner has added, makes the new key. **Ops** puts
it in the secret store, deploys, and checks. Rotate a key when it is known or suspected to have
leaked, or when someone who has seen its secret leaves. Never on a schedule. The two
subaccounts are rotated separately, and a key rotates without touching the auth token, so
delivery reports keep being checked throughout.

1. Make a new key in that subaccount exactly as in **Making each key**. Both keys now send.
2. Replace that subaccount's `SMS_…_API_KEY_SID` and `SMS_…_API_KEY_SECRET` in the production
   secret store.
3. Deploy the api, which restarts the notification worker with them.
4. Check the send: for codes, verify a test phone from production; for events, send a test
   event's invitation by SMS. Each shows in that subaccount's **Messaging logs**, and the
   delivery's status in Soirely reaches Delivered.
5. **Delete** the old key in the console. It stops working at once.
6. Read the api's and the notification worker's logs for 401s from Twilio since step 3.

**Revoking a leaked key**: delete it in the console first (step 5), then do steps 1 to 4.
Texts from that subaccount fail until the deploy in step 3, and nothing else does: delivery
reports, the other subaccount and the auth token are untouched. A leaked key can only send
texts, which the spend triggers watch.

## Rotating an auth token

The **owner**, or a Twilio administrator the owner has added, makes the new token. **Ops**
puts it in the secret store and deploys. Rotate a subaccount's token when it is known or
suspected to have leaked, or when someone who has seen it leaves. Never on a schedule. The
two subaccounts are rotated separately; rotating one never touches the other, and never
touches either key, so sending carries on throughout.

1. In the Twilio console, switch to the subaccount, open **API keys & tokens**, and create a
   **secondary auth token**.
2. Replace that subaccount's `SMS_…_AUTH_TOKEN` with the secondary token in the production
   secret store.
3. Deploy the api.
4. At once, **promote** the secondary token to primary in the console. The old token stops
   working. Between steps 3 and 4 Twilio still signs with the old token, so in that gap both
   webhook routes refuse that subaccount's requests with a **403**: a delivery report is lost
   and that text keeps its last status, and a text a guest sends in, a STOP included, is
   neither answered nor acted on, so that guest is not suppressed. Keep the gap to a minute.
5. Send a test text from that subaccount as in the key rotation's step 4, and check its
   status in Soirely reaches Delivered: that proves the new token checks reports.
6. Read the api's access log for 403s at `/api/webhooks/sms/status` and
   `/api/webhooks/sms/inbound` since step 3. For each refused inbound text, find the sender
   in that subaccount's **Messaging logs**. If any was STOP (or another opt-out word), that
   guest is still being texted: there is no command to suppress a guest by hand, so tag
   `[dev]` on sc-556 with how many, never the numbers, before the next event text goes out.

**Revoking a leaked token**: do step 4 before checking anything else; a leaked token is worse
than a minute of refused requests, and step 6 still finds any STOP refused in it. Because
the API never sends with the token, no text sent from Soirely fails.

The parent account's own token is never put in the secret store. If it leaks, the owner
rotates it the same way in the parent account, and nothing in production needs a deploy. A
key made in the parent by mistake is deleted.

## Smoke test after the first deploy

The production bullets of sc-556 (bullet 11): verifying a Nigerian, a UK and a US number each
delivers the code within one minute, the Nigerian one from `Soirely`, and an event text to
each of the three numbers arrives from Soirely's sender for that country.
