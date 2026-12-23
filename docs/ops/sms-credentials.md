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
| `SMS_ALPHANUMERIC_SENDERS`  | ops          | the countries texted from `Soirely`: see **Senders by country**             |

`PHONE_CODES_SMS_CLOSED_COUNTRIES` is also ops': see **Countries closed to codes**.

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

## Senders by country

`SMS_ALPHANUMERIC_SENDERS` lists the dialling codes texted from the name `Soirely`, by both
subaccounts. Every other country gets the sending subaccount's own number (`SMS_CODES_FROM` or
`SMS_EVENTS_FROM`). The rules are Twilio's, read on 22 Dec 2026 at
`twilio.com/en-us/guidelines/<cc>/sms`; read a country's page again before opening it.

| Country                                                                                                                  | Code                     | Sender                               | Before its geo permission is opened                                                  |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------ |
| Cyprus, France, Greece, Italy, Poland, Slovakia                                                                          | 357, 33, 30, 39, 48, 421 | `Soirely`                            | nothing to register                                                                  |
| Austria                                                                                                                  | 43                       | `Soirely`                            | registered, up to 4 weeks                                                            |
| Bulgaria                                                                                                                 | 359                      | `Soirely`                            | registered for both subaccounts, 4 weeks; for customers, the Vivacom test passed too |
| Czechia                                                                                                                  | 420                      | `Soirely`                            | registered, 3 weeks                                                                  |
| Finland                                                                                                                  | 358                      | `Soirely`                            | registered, up to 3 weeks                                                            |
| Ireland                                                                                                                  | 353                      | `Soirely`                            | registered, 2 weeks                                                                  |
| Romania                                                                                                                  | 40                       | `Soirely`                            | registered, 4 weeks, and our links allowed                                           |
| Nigeria                                                                                                                  | 234                      | `Soirely`                            | registered and tested, on sc-201496                                                  |
| United Kingdom                                                                                                           | none                     | a number                             | the UK number is held by that subaccount                                             |
| Croatia, Denmark, Estonia, Germany, Latvia, Lithuania, Luxembourg, Malta, Netherlands, Portugal, Slovenia, Spain, Sweden | none                     | a number                             | the UK number is held by that subaccount                                             |
| Belgium, Hungary                                                                                                         | none                     | a number, which the networks replace | the UK number is held by that subaccount                                             |
| United States                                                                                                            | none                     | a number                             | brand and campaigns approved, on sc-201497                                           |

- **Production starts with the first row**:
  `357=Soirely,33=Soirely,30=Soirely,39=Soirely,48=Soirely,421=Soirely`. Add a country's pair,
  deploy, and only then open its geo permission on both subaccounts. The other order texts it
  from a number. Bulgaria has one more step, below. Local and QA stacks list every country, as
  production will once all are open.
- **Bulgaria stays closed to customer SMS on both subaccounts** until `Soirely` is registered for
  both and the +359 Vivacom check in the smoke test below has passed. Vivacom replaces an
  unregistered name with a generic one, and no other sender will do. Twilio's page says the
  operators refuse to register an international brand's name as a national one, even with a local
  office, so first get Twilio's written answer on whether Soirely Ltd can register `Soirely` and
  whether the approval covers both subaccounts, and record it on sc-556. If Twilio declines, or
  approval is still pending, Bulgaria stays closed: leave `359=Soirely` out of production and its
  geo permission off. Only the owner can approve a release without Bulgaria, in writing on
  sc-127742.
- **Romania**: the operators block texts with links. Ask Twilio's support to allow
  `https://soirely.com` links, and wait for the confirmation. Registering carries a fee.
- **Belgium and Hungary**: the networks replace the number. Record what the handset shows.
- **A fee** for any registration goes to `[bm]` and the owner before ops files.
- A name takes no replies, so an event text that must offer an opt-out carries a stop link in
  place of "Reply STOP". The API does this for every country in the variable.

**Filing for two subaccounts.** Twilio's public pages do not say whether a sender registration
made in one account covers another, so check in the console's registration form, or with
Twilio's support, before the first filing. Until that is answered, plan on filing once per
subaccount. A **UK number bundle** belongs to one account. Once approved, it can be
[cloned](https://www.twilio.com/docs/phone-numbers/regulatory/api/clones-resource) to another
account in the same organisation and arrives approved. The page does not name subaccounts, so
confirm the clone on the second one before counting on it. The bundle asks for a public website
or a verified social media account.

For the release on 15 February 2027, the four-week registrations are filed by 18 January, with
no time left for a refusal. Record each filing and approval, per subaccount, on sc-556.

## Countries closed to codes

`PHONE_CODES_SMS_CLOSED_COUNTRIES` lists, as ISO codes, the countries whose geo permission is
off on the codes subaccount (sc-201615). A host whose number is there is told before a code
screen opens that we cannot text it, WhatsApp still goes where it goes first, and no text is
tried. A number's country is read from the whole number, so `US` leaves Canada open.

- **It follows the geo permission, and does not read it.** Opening a country: open its geo
  permission on the codes subaccount, then take it out of the list and deploy. Closing one:
  add it and deploy, then turn the permission off. A country closed at Twilio and missing here
  is offered a code that never comes.
- **Production starts with** `NG,US,AT,BG,CZ,FI,IE,RO`, the countries still waiting on a
  registration above, and any other country the permission is off for.
- No client update is needed either way: the apps ask the API on every send.

## Countries closed to event SMS

Set `EVENT_SMS_CLOSED_COUNTRIES` to the comma-separated ISO country codes whose geo
permission is off on the events subaccount (sc-201616). Check this subaccount's list before
deploying. An empty value means all destinations are open. The API excludes closed routes
from new checks and sends, and the notification worker checks the list again before hand-off.

- To open a country, enable its geo permission on the events subaccount, then remove its
  code from the list and deploy.
- To close a country, add its code to the list and deploy, then disable its geo permission.
- For local and QA fixtures, use `US,NG` to close those countries while leaving the UK
  open. With local Compose, apply changes to both `api` and `notification-worker`.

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

The production bullet of sc-556, with a UK (+44) and a French (+33) test number. On each:

1. Verify the number and choose **Text it to me instead**. The code arrives within one minute.
2. Send it an event invitation by SMS. It arrives, and its status in Soirely reaches Delivered.

| Handset | The code shows                | The invitation shows           |
| ------- | ----------------------------- | ------------------------------ |
| +44     | the codes subaccount's number | the events subaccount's number |
| +33     | `Soirely`                     | `Soirely`, with a stop link    |

Record on sc-556, for each text: the destination, the subaccount (from its **Messaging logs**),
the sender on the handset and the result. Nigeria's smoke test is on sc-201496 and the US one on
sc-201497.

### Bulgaria, before it is opened

Run this once `Soirely` is registered for both subaccounts, on a +359 handset on the **Vivacom**
network. A geo permission opens a country for everyone, so run it before the public release, or
keep the time it is open to the minutes the test takes.

1. Add `359=Soirely`, deploy, and open Bulgaria's geo permission on both subaccounts.
2. Send the handset a code and an event invitation, as in the two steps above. Both must show
   `Soirely`, and the invitation's stop link must open and turn that guest's texts off.
3. Close the geo permission on both subaccounts again.
4. Record on sc-556, for each text: the carrier, the subaccount, the sender on the handset and the
   outcome.

If both texts pass, open the geo permission on both subaccounts for customers. If either fails, it
stays closed, and `359=Soirely` comes out of production.
