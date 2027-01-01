# Billing

**A subscription belongs to an organisation.** Everything else here follows from that.

## Why the organisation and not the person

The tempting alternative — one plan per owner, covering every organisation they own —
breaks in ways that are hard to unpick once there are live subscriptions:

- Ownership transfers, and the plan belongs to somebody who has left
- Two people co-own, and neither plan obviously applies
- A member of org A who owns org B has entitlements leaking sideways
- Limits turn ambiguous: _ten events_ across all orgs, or each?

The organisation is the thing that owns events, outlives its members, and can be handed
over or sold. That is what a subscription hangs on.

## Who pays is not what you can do

```
BillingAccount  ──pays for──▶  Subscription  ──grants──▶  Organisation
 payment method,                plan, period,              entitlements are
 invoices, tax id,              status, source             evaluated HERE
 currency
```

One billing account can pay for several organisations. **An entitlement check never looks
at the billing account.** It reads the organisation's own plan.

Keeping these apart is what lets an agency consolidate three organisations onto one
invoice without any feature check learning about invoices. Systems that conflate them end
up asking "who pays for this?" in order to answer "may I click this button?".

`BillingAccount` exists from the first migration even while it is one-to-one with an
organisation. Adding a layer above live subscriptions later is a genuinely painful
migration; adding it now is one table.

## Entitlements per org, credits pooled

- **Entitlements are per organisation.** Pooled limits create contention and arguments —
  "marketing used all our events" is not a conversation the product should cause.
- **Credits pool at the billing account.** Messages and AI requests are fungible. Buy
  credits once, spend them wherever. This is how people already think about topping up.

## Three kinds of limit

| Kind        | Examples                                                                                                                               | At the boundary                                           |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **Hard**    | people per event, Free 100, companion places counted, Enterprise unlimited (owner, 19 Oct, reversing #3835); team seats, active events | refuse **at creation**, name the limit, offer the upgrade |
| **Metered** | messages (SMS and WhatsApp, in credits), AI requests, storage                                                                          | allow, record, warn on approach                           |
| **Feature** | service floor, branding, API                                                                                                           | present but gated — never half-working                    |

**One meter.** Anything consumable reports to it. The previous build billed AI requests
twice because the first meter was called "usage", and whoever needed metering later
searched for "credit", found nothing, and wrote a second one. If you are about to write a
counter, it already exists.

## A paywall must never ruin somebody's wedding

This outranks everything above. It is also commercially correct: the moment the product
fails somebody in front of two hundred guests, the account and its word of mouth are gone.

- Limits are enforced **at creation** — when the event is made, the guest added, the member
  invited. Never at runtime.
- A live event stays live regardless of billing state. A card that expires on Saturday
  afternoon does not stop the service floor.
- Running out of credits degrades a **channel**, not the event. Email still goes; SMS waits.
- Downgrade or non-payment makes things **read-only**. Never deleted, never inaccessible.

## Payment rails

The rail is a detail stored beside the subscription, never something a feature check reads:

```
Subscription
  ├─ plan, period, status        ← entitlement checks read this
  └─ source: paddle | stripe | apple | google | invoice | manual
     └─ external_ref
```

Each rail gets an adapter normalising into that one shape. Apple's receipt model and
Stripe's webhook model are genuinely different work; **nothing downstream branches on
source**. Get this wrong and every feature check grows an `if (apple)` arm.

### Selling on the web, not in the app

Apple and Google require in-app purchase for digital goods consumed in the app — 15–30%.
A product whose customer subscribes on the web and signs in on mobile is the standard
multiplatform-service pattern, and keeps that margin.

This also fits what the product is: planning happens on the web, where billing already
lives. Mobile is for the night.

Two consequences of a store-purchased subscription, worth stating in the UI at the point
of purchase rather than discovering later:

- It belongs to an Apple or Google account, **not** to a billing account, so it cannot be
  consolidated with other organisations
- It **cannot be transferred** when that person leaves

### Starting rail

A **merchant of record** — the MoR is the legal seller, takes the payment, and pays out as
a vendor. Two reasons, in this order:

1. **It absorbs global sales tax and VAT.** Selling digital services into the EU makes you
   liable for VAT across twenty-seven jurisdictions. That is worth more than the fee
   difference.
2. It brings local payment methods — SEPA, iDEAL, PayPal, Boleto — that would otherwise be
   an integration each.

A direct Stripe account becomes attractive on EU incorporation: lower fees, Link included,
more control, and EU VAT handled through OSS as a single quarterly return. That is a
**second `source`**, not a rewrite. The abstraction above is what makes it so.

## What support needs

Every one of these is a ticket somebody will raise:

- The subscription, its rail, and its full payment history
- Current meter usage against the plan
- **A temporary entitlement override** — unblock a customer mid-event without a deploy
- Refund and credit, both audited

A failed charge during an event is a support problem, never a product failure the guest
can see.

## Changed, 19 Oct: owner decisions on epic 37

The owner approved the prices and limits recorded in epic 37, "Decided, 19 Oct: prices and
limits" (memo sc-3928 #4131). Two lines above changed with them, and one rule is new:

- **People per event is a Hard limit: Free 100, companion places counted, Enterprise
  unlimited** (owner, 19 Oct, reversing #3835, which had taken it off every plan). The cap
  refuses only the next guest the host adds to their own list. It never removes a guest,
  never stops a companion or an RSVP from a guest already invited, and never touches a live
  event.
- **WhatsApp is on every plan, Free included, paid per message in credits** (#4152, #4169).
  The Feature row read "service floor, WhatsApp channel, branding, API", and the Metered row
  read "messages, AI requests, storage". The credit is the only gate, so a plan never
  carries a WhatsApp flag.
- **SMS and WhatsApp are priced by destination**: credits per message = ⌈provider cost ÷
  0.0063⌉, about a 30% margin in the smallest pack, with the table by country in #4131. SMS
  is charged per segment, and WhatsApp by the category Meta charged for the message. An SMS to
  a country the table leaves out takes the same formula on Twilio's published list price, read
  at most once in 24 hours (sc-148721); with no published price it is not sent. A read that
  fails leaves the country's last price in use and is not tried again for 60 seconds. A
  WhatsApp message to a country its category leaves out takes the formula on Meta's rate card
  in force (sc-149052); with no card in force it is not sent. AI is
  13 credits per delivered proposal on the model in force (claude-opus-5-5); questions about
  the host's own event cost 0 (sc-3928 #4278). Guest email takes no credits and has no quota.
- **Payment rails** (epic 37, bm #5168): Enterprise is USD 249 a month or 2,490 a year, sold
  by contract. There are no price zones. Billing is in EUR, GBP and USD, through Paddle. NGN
  (G1) and the country of incorporation are still open.

## Built, sc-3927: the records and the one answer

- `Subscription` (one per organisation, a unique index on `organisation_id`), its history in
  `SubscriptionChange`, and the `BillingAccount` that pays for it. Founding an organisation
  makes all of it in the same flush: Free, `manual`, `active`, no period end, the founder
  the billing contact, the currency and country copied from the organisation.
- `App\Domain\Billing\Entitlements::of()` is the one entitlement answer. It reads the
  current subscription's plan and nothing else, cached for 60 seconds in `cache.entitlements`;
  any write to a subscription clears it (`EntitlementForgetter`). sc-581's Enterprise
  settings and its `plan_required` check ask it; the hard limits (sc-3930) and the meter
  (sc-3929) ask it too.
- `SubscriptionChanger` is the only writer of a subscription; the entity offers named
  transitions rather than setters, and only the changer calls them. It opens the
  transaction itself and forgets the cached entitlement after the commit, so a request
  in between cannot re-cache the old plan. Staff's `app:set-plan` is the `manual` adapter;
  each provider's adapter (sc-3933) turns its events into the same calls.
- The plan and status are any member's to read on the organisation; the billing account,
  `GET /api/orgs/{id}/billing-account`, needs **billing.read**.

## Built, sc-3928: the plan catalogue

- Every number above lives in `catalogue_versions`, never in feature code; a test fails the
  build when one is written into `src/` (`CatalogueNumbersTest`). Two parts are versioned
  apart. **Plans** hold each plan's limits (each with its kind: hard, metered, included or
  credits), list prices in minor units by currency, sales channel and features; a
  subscription keeps the plans version it was sold on (`subscriptions.catalogue_version_id`).
  **Unit costs** hold credits per unit and apply to everyone from `effective_from`: a rise is
  published 14 days ahead, a fall applies at once, and a reservation keeps the version it was
  priced at. "Unlimited" is a value of its own.
- `App\Domain\Billing\Catalogue\Catalogue` is the one read: `inForce()`, `soldTo()`,
  `unitCosts()`, served from `cache.catalogue`, which a publication clears. `Entitlements`
  answers from the plans version the subscription is on, so sc-581's settings ask the
  catalogue rather than `Plan`.
- Staff act through `app:catalogue:show`, `app:catalogue:publish`,
  `app:catalogue:move-subscribers` (says how many moved) and `app:catalogue:withdraw` (only a
  version nothing uses), each audited. A version is never updated: a trigger refuses it.

## Built, sc-149052: Meta's WhatsApp rate cards

- `whatsapp_rate_cards` holds each of Meta's cards as dated data: its markets, each with a USD
  price for `utility` and `marketing` (kept in micro-dollars) and its countries, and **Other**
  for every country no market names. `WhatsAppPriceBook` reads the card in force, and
  `UnitPricer` applies the formula to it only where the unit costs list no figure. A service
  message takes the utility price.
- A card applies from 00:00 UTC on its effective date, or from its load when that is later,
  until the next card applies. With no later card it stays in force. A reservation keeps its
  price; a message Meta bills in another category is priced from the card in force at its
  reserve.
- Staff load a card with `app:whatsapp-rates:load <file> <date> --agent --note`, checked first
  with `--dry-run`, and take back one not yet in force with
  `app:whatsapp-rates:withdraw <date> --agent --reason`. Both are audited.
  `docs/ops/whatsapp-rate-cards.md` is the runbook.
- The local and QA stacks put `config/billing/whatsapp-rates/stand-in.json` in force from
  2026-10-01 (`app:dev:whatsapp-rates`, run when the notification worker starts). The command
  does not exist in production.

## Built, sc-149077: Message rates

- `GET /api/orgs/{id}/billing/message-rates`, for **billing.read**, answers every country's
  three rates (SMS per part, WhatsApp per message, per marketing message) in credits now, and
  each change a pending unit-cost version or a loaded card makes to them, earliest first.
  `MessageRates` works each figure out as `UnitPricer` charges it: the version's cell, else for
  WhatsApp the card in force by the formula (`WhatsAppPriceBook::onCard`), else none, which
  the screen shows as the rule. An SMS cell is never read from Twilio here.
- The Credits card's `whatsAppRise` is the earliest day a loaded card raises a WhatsApp rate a
  send would be charged: a figure to a higher figure, coming from the card. A cell the version
  lists, a fall, and a cell that had no figure are not rises.
- `config/billing/whatsapp-rates/qa-rise.json` is the stand-in with Rest of Asia Pacific's
  marketing at USD 0.0968, for QA to load two days ahead and withdraw.

## Built, sc-3933: Paddle, the first rail

- `PaymentProviderInterface` is the port; `App\Integrations\Paddle` is the only code that knows
  it is Paddle. Checkout (`POST /api/orgs/{id}/billing/checkout`) and a new payment method
  (`POST /api/orgs/{id}/billing/payment-method`) need **billing.manage** and answer only a
  transaction id for Paddle's hosted pages; the price is the catalogue's, sent as a
  non-catalogue item, and the account's country goes as the customer's address, so Paddle
  taxes the country Soirely holds. Each refusal is a 409 of its own type:
  `plan_sold_by_contract`, `plan_not_priced` (no price in the account's currency) and
  `nothing_paid_through_provider` (a payment method before anything is paid through Paddle).
- `POST /api/webhooks/paddle` is the only writer from Paddle. It checks `Paddle-Signature`
  (HMAC-SHA256 of `ts:body`, five minutes' window) and answers 401 otherwise. Each event id is
  stored in `provider_events` in the same transaction as what it changes, so a repeat answers
  200 and changes nothing. `SubscriptionChanger::apply()` takes the provider's state and time:
  older than the subscription's `provider_updated_at`, it changes nothing; otherwise each kind
  that changes writes one history line with the event id as who and the provider's time as
  when, and a partial unique index on (`actor_label`, `kind`) holds that to once per event.
  A renewal moves only the period end. The period start moves with `subscription.created`, or with
  whichever event first starts a paid plan from Free, as Paddle delivers in any order (sc-220349).
- A completed transaction finds its account by its own subscription, or the organisation in
  its `custom_data`, never by Paddle customer: one founder's email is the customer of every
  organisation they found. A refund (`adjustment.*`) changes no subscription; a
  cancellation that follows arrives as `subscription.canceled`. Since sc-3940 an approved
  refund reads its transaction again for the invoice list.
- The payment method is what Paddle returns on a completed transaction and no more: a card's
  brand (null for `unknown`), last four and expiry month and year, a wallet's type alone, or
  `other`.
- `app:billing:reconcile` runs nightly: each paying subscription against Paddle, and the
  events Paddle gave up delivering, each logged at critical for ops once, the night after
  Paddle's last attempt (every page of failed notifications from the last three days, kept
  when their last attempt was in the past day). It never corrects. A subscription staff put
  on a term (source `manual` or `invoice`) over one Paddle cancelled is not a difference
  (sc-147457); one Paddle still bills is.
- Credit packs (sc-3932) and the Plan and billing page (sc-3934) are not built yet, so there is
  no pack checkout or ledger line, and no screen opens these endpoints.

## Built, sc-3935: changing plan

- `App\Domain\Billing\PlanChange` and Plan and billing's **Compare plans**, for **billing.manage**.
  `GET /billing/plans` gives each plan's terms (the organisation's own as sold, the others as in
  force) and what would change in the organisation's numbers; the web words those facts, and the
  Talk to us email to `SUPPORT_EMAIL` words the same ones in English. Talk to us sends once in 24
  hours (`subscriptions.enquiry_sent_at`, under a row lock).
- Checkout starts a paid plan and Switch to yearly charges the saved payment method. The webhook
  applies both. A switch from monthly to yearly moves the period start to the new billing period's.
  Solo to Agency can preview Paddle's prorated charge in the current interval. Confirmation refreshes
  the quote and leaves the subscription on Solo until the provider can guarantee the confirmed charge.
- Moving to Free is Paddle's scheduled cancellation. The subscription holds `scheduled_plan` and
  `scheduled_at` until `subscription.canceled` moves it to Free with no period end or interval.
- Agency to Solo replaces the recurring item with Solo's price using `do_not_bill`. Paddle's
  `custom_data.solo_at` identifies the renewal at which Soirely switches the plan. Before then
  Soirely grants Agency, even though Paddle already has the new item for renewal. Keep Agency
  restores the Agency item with `do_not_bill`. Paid-plan moves, Keep Agency and requests to cancel
  to Free stop 30 minutes before renewal. Paid-plan moves resume once the subscription is active
  in its next billing period.
- A provider's plan change is audited, and switching settings off emails the administrators, as
  staff's `app:set-plan` does (`ProviderStates`).
- A contract organisation (invoiced, or put by hand on a plan sold by contract) never opens
  Compare plans. A contract plan's "From … a month" line follows `list_price_published` in the
  plans catalogue; a version without it reads as published.
- The catalogue's features that are not built yet (`branding`, `api`) are left out of Pricing and
  Compare plans, and of the lines that say what a move changes: `NOT_BUILT` in the web's
  `planFeatures.ts` (sc-215001). The **Adds** line of Talk to us' email to staff leaves out the
  same ones: `PlanFeature::NOT_BUILT` in the API (sc-218501). The story that ships one takes it
  off both lists, and the web's `pricing.test.ts` fails while they differ.
- The "Confirming your payment…" line is the paying tab's own (`sessionStorage`).

## Built, sc-3940: tax, currency and invoices by country

- **The per-country table** is `services/api/config/billing/countries.yaml`, read by
  `App\Domain\Billing\Tax\CountryTable`: per country the currency (one the catalogue prices),
  the tax's name (`vat`, `gst`, `iva`, `sales_tax`, worded by each client), whether prices are
  shown with tax, whether a tax ID is offered, and whether plans are sold there. A country with
  no row takes `default` (USD, with tax, no tax ID, sold). A row is configuration ops review. A
  country sold to with a tax other than `sales_tax`, or shown prices before tax, is also listed in
  `apps/web/src/routes/public/pricing.ts`, which a loading Pricing page reads and
  `pricing.test.ts` checks against the table. A malformed table fails the container's boot. A new billing account takes its currency from the
  table, not from the organisation.
- **The tax ID** is the billing account's one (`tax_id`, `tax_id_country_code`,
  `provider_tax_ref`), saved only once Paddle accepts it as a business of the customer's, which
  every later invoice of the subscription carries (`business_id`). `PUT /billing/tax-id` answers
  a number Paddle refuses 422 (a `number` violation coded `tax_id_rejected`), one it cannot check
  in 10 seconds 503 with `reason: tax_id_unchecked`, and any other failure a plain 503; nothing is
  saved in any of them. `DELETE` archives the business and answers 204 when there is none, so a
  retry after a lost answer ends as removed. Both need **billing.manage**; the read,
  **billing.read**.
- **Invoices** are Paddle's transactions as its `transaction.*` webhooks last described them
  (`invoices`), listed once billed: `billed` is Due, `past_due` Failed, `paid` and `completed`
  Paid, or Refunded once the adjusted total is nothing. Drafts are not listed, and any other
  status is not listed and logged as a warning naming it. `GET /billing/invoices` pages them
  newest first with `filter`, `offset` and `limit`; `/pdf` gives Paddle's PDF (billing.read) and
  `/pay` the transaction for its hosted payment (billing.manage, Due or Failed only, never a
  contract's).
- **What for** (`whatFor`) is stored as the first that fits any of the transaction's items: a
  contract's (`custom_data.contract_id`, sc-613), a plan (the price's description starting with
  the plan, its `billing_cycle` the interval), a credits pack (the price's
  `custom_data.credits`, which sc-3932's pack prices must carry), else the first line item's
  product name, as Paddle's PDF prints it.
- **A contract's invoice** is listed here too, as Plan and billing's one list (the contract
  card has none of its own). It reads Due while `past_due`, since no payment of it failed, and
  `contract_invoices` still follows it for the contract's standing. One issued before this list
  existed is listed by `bin/console app:invoices:list-contract-invoices`, which reads each from
  Paddle once; run it once on a stack that has contracts, and again changes only what Paddle did.
- **Prices follow the buyer** on Compare plans: `tax.shown` is `plus` (before tax, "plus" its
  name) with a tax ID or where the table shows prices before tax, and `included` otherwise, the
  prices then previewed by Paddle with its tax; a preview that fails falls back to `plus`.
- **Where plans are not sold**, the plan read says `sold: false`, checkout is refused
  `plan_change_unavailable`, and Talk to us sends the account's country where it would send what
  changes.

## Built, sc-3932: credits by ledger, included monthly, sold in packs

- **The ledger** is `credit_ledger_entries`, one line per change of a billing account's credits:
  `bought`, `included`, `lapsed`, `used`, `refunded`, and `granted` for the opening balance each
  account had before it. `billing_accounts.credit_balance` is their sum, added by a trigger on
  insert; another trigger refuses any update or delete, so a wrong line is answered by a new one.
  The lines go only with their account, when the last organisation it paid for is purged
  (`UnpaidForAccountRemover`), as its grants and purchases do. A line keeps the id of the
  organisation it was for with no key on it, so purging one organisation of a pooled account
  leaves the account's ledger, and its balance, as they were.
  `(kind, reference)` is unique, and `App\Domain\Billing\Credits\CreditLedger` is the one writer:
  a second write for the same reference (a webhook told twice, a send retried) changes nothing.
- **Included credits** are a grant per organisation and subscription month
  (`included_credit_grants`), the plan's `credits` allowance for that month, with an `included`
  line unless the allowance is 0.
  `app:credits:renew-included`, every minute, ends a month that is over and begins the next.
  The account's balance is one, used by all its organisations: a send spends whichever of the
  account's grants are still open first, whichever organisation sent and the one ending soonest
  first, then what was bought. What a month left unused
  lapses when it ends, never more than the account has free beyond what pending sends hold, so a
  send already set aside is never left short.
- **A plan that ends before its month does** (a cancellation at once, days without payment, an
  Enterprise trial running out, or a contract's term ending with none to take over) cuts that month to what
  Free includes, less what the month already used: `IncludedCredits::planEnded`, in the transaction
  that moves the subscription to Free, writes the difference as a `lapsed` line
  (`lapsed/<grant>/<id>`). Unlike a month that runs out, it also takes the credits of messages not
  yet handed over, which wait for credits as they do after a pack's refund (sc-201663).
- **What an ended month keeps for a hold** (sc-222309) is an `included_credit_holds` row per hold and
  month, written when the plan ends, when a paid plan's own month replaces it, or when it runs out
  with its last credits held. It pays for that hold only: other sends spend past it. When the hold is
  settled for less or given back, `CreditLedger::letGo` lapses, in the same transaction, whatever the
  month no longer allows: `included_credit_grants.kept_amount`, Free's allowance for a plan that
  ended and 0 for a month that did. With 100 of 3,000 spent and four held, a release leaves nothing;
  with 48 spent, it leaves two. A month whose hold a pack covers when it runs out keeps nothing.
  A forecast that counts holds as given back first (a crew member changing number) leaves out what
  would lapse with them.
- **A paid plan that starts from Free** (a checkout Paddle confirms, or a contract's first day) starts
  a month of its own then: `IncludedCredits::planStarted`, in the transaction that starts the plan,
  lapses what the open month had free, gives the plan's whole monthly allowance from the
  subscription's plans version and releases what waits for credits (sc-220349). What pending sends
  hold stays in the old month, which pays for them. A trial, a renewal and a change between paid
  plans start none. A contract signed after another ended can start at the moment Free's month did:
  it takes that month's row over, so its `included` line is `included/<grant>/<id>`.
- **Packs** are the catalogue's `unit_costs.packs`, smallest first, each priced in every
  currency the catalogue sells in. `GET /billing/credits` gives them with the account's currency
  (none where plans are not sold and the plan is Free). `POST /billing/credit-packs` opens
  Paddle's checkout for one (billing.manage), the transaction carrying the organisation and the
  credits in its `custom_data`, which the invoice's What for reads.
  `transaction.paid` or `transaction.completed` writes the `bought` line once
  (`bought/<transaction>`), for the credits and the account of the purchase Soirely wrote at
  checkout, never the count the event carries; a transaction with no purchase adds nothing.
  `transaction.payment_failed` marks the purchase failed;
  `GET /billing/credit-packs/{transaction}` is what the web's buying line waits on.
- **What waits for credits** is one queue per account: texts and WhatsApp messages held for
  credits are tried in the order they were held, which is the order their guests were added, a
  guest's text before their WhatsApp message. Credits arriving bring every held message's next
  attempt forward to when it was held, so the worker, which takes the oldest attempt first,
  sends them in that order. `GET /api/events/{event}/messages/waiting` lists an event's, and a
  send's answer counts what it held (`held`: texts, WhatsApp messages and guests).

## Built, sc-201663: a pack's payment refunded, reversed or reinstated

- **Every adjustment Paddle confirms on a pack's transaction** is a `credit_pack_adjustments` row
  with its outcome: approved refunds, whoever asked, chargebacks and their early warnings (Paddle
  returns the money for both), and the reinstatement of either. The transaction is read for the
  price paid; both totals include tax. Pending and declined ones, and a plan's, leave no row.
- **What they cover** (`PackCover`) is worked out again over all of them each time: the share of the
  price returned, of the pack's credits, rounded down once and never more than the pack. A refund
  and a reversal can return the same money, so they add up only when Paddle's record puts them on
  different lines of the payment (`items.item_id`, kept as `line_refs`). Otherwise the larger counts
  and `credit_pack_purchases.overlap_unclear` marks the pack for reconciliation. A pack is sold as one
  line, so today that is every pack with both, unless one of them returns it all. The transaction's
  `details.adjusted_totals` proves nothing: it can count the same money twice. A later delivery that
  names separate lines takes the rest, once. An adjustment's `type` counts for nothing: Paddle's
  `full` can mean what was left. Paddle undoes a reversal twice, by the original's status and by a
  new adjustment that names no original, so the larger of the two counts.
- **What is unspent of a pack** (`PackReplay`) is read off the account's ledger from its first
  line: a send spends included credits, then the oldest pack, then what support gave. Only the
  increase in what is covered is taken, never more than is unspent, so nothing is owed later.
- **The lines** are `refunded` or `reversed` (`pack/<transaction>/<adjustment>`), and `restored`
  for a reinstated payment: what its reversal took, less what a refund still covers.
- **Holds.** A message handed to its channel, and an assistant draft under way, keep their credits.
  A message not yet handed over loses its hold when the balance no longer covers it, the last set
  aside first (`usage_reservations.unfunded_at`), and waits for credits like any other; a type that
  never waits, such as a clock-out reminder, is Not sent at once. The hand-off and the taking back
  both hold the account's row, so one goes first.
- **A cue text** has its credits set aside when its owner turns texts on, days before it goes. One
  that loses them goes by its cue, not by the event (`SetAsideBeforeInterface`): it keeps up with a
  start that moves or runs late, and is too late once the cue has started, been skipped or changed
  hands. `CueTextRun`, every minute, sets it aside again as soon as the balance covers it, the
  soonest cue first, and it then goes at its usual time.
  The cue page says `waiting` meanwhile. From its usual time it is in `messages/waiting` and the
  event's count too, by the cue owner's name and the cue's title. The guest replies email counts
  guests only.
- **Reconciliation.** `outcome` is `unmatched` for a transaction with no purchase, `incomparable`
  for another currency, and `account_closed` where the original account closed, with `unrecovered`
  the credits out of reach. Each is logged as an error, and no other account is touched.

## Built, sc-3944: one account pays for several organisations

- **A move waits for the renewal.** Add an organisation and Pay separately write a
  `billing_account_moves` row (one per subscription): the kind (`join`, `leave`), the account it
  joins or leaves, the organisation it was chosen from (the side that asked) and `due_at`, the
  subscription's renewal. `App\Domain\Billing\Account\BillingAccountMoves` is the one writer;
  `/api/orgs/{id}/billing/account/…` reads and changes it, and `app:billing:carry-out-moves`,
  every minute after the ended months of included credits lapse, carries out what is due.
- **Joining** needs billing.manage on both sides and refuses a contract, an organisation already on
  or joining an account, and an account with no payment method or an open payment. On Free (or
  with no renewal) it joins at once. A paid subscription is moved at the provider when chosen —
  customer, address, business and currency, the account's currency at that currency's list price,
  `do_not_bill` — so the renewal is its first charge on the new account; a cancelled join moves it
  back. A past-due or read-only one waits (`due_at` null) until it is paid, then is moved at the
  provider and falls due at its next renewal. A provider's invoice for a join due by now is listed
  on the joining account even before the move is carried out.
- **Carried out**, the subscription changes account through `SubscriptionChanger::moveToAccount`
  (a `billing_account` history line), its open months of included credits go with it as `moved`
  ledger lines, and an account left paying for nobody closes (`closed_at`), its free credits
  carried to the joined account as one `moved` line on each side, never as money.
- **Pay separately** works from billing.manage in the leaving organisation or in any organisation on
  the account, and schedules sc-3935's downgrade to Free at the renewal (unless one was already
  scheduled); at the renewal the organisation gets a billing account of its own, as founding one
  makes it, and no credits move. Keep it on this account removes the move and undoes that
  downgrade, for billing.manage on the side that asked only.
- Each choice and each move is audited in the moving organisation and the one it was chosen from,
  and each choice emails every owner on the account (`mail.billing_account`). A subscription
  invoice records its organisation (`invoices.organisation_id`), named on a list that holds
  several organisations' invoices. Entitlements still read only the organisation's own plan.

## Built, sc-170199: a contract's term takes over from a card

- A term that starts over a card subscription (source `paddle`) keeps its ref in
  `contract_card_cancels`, and from then that subscription no longer says how the organisation
  pays: its `subscription.*` events change nothing, and only its transactions and adjustments
  still list, as payments and refunds.
- The hourly `app:billing:contracts` run settles it: it asks Paddle to cancel the subscription at
  once until Paddle confirms, emailing staff once, with Paddle's reason, if that has not happened
  24 hours after the term started. A cancel is asked only of the subscription it was kept for; if
  the organisation pays through another one since, nothing is cancelled and staff are told.
- Once confirmed, and for 40 days after the confirmation, each paid payment of that subscription is
  refunded once the share of what is left of it, by the days of its billing period the term covers.
  A refund Paddle refuses when asked adds no line to the organisation's Audit log and is audited as
  `support.refund_refused`; one refused then, or rejected later by `adjustment.updated`, emails
  staff once to refund it by hand.
- `app:billing:reconcile` passes it as any term over a subscription Paddle cancelled (sc-147457);
  until Paddle confirms the cancel, it is still a difference.

## Built, sc-202823: a consumer's immediate cancellation

- A case in `support_cancellations` follows one Solo or Agency payment whose buyer cancelled by
  message, to Soirely or to Paddle. Its `record` holds what staff entered; whether it is open, its
  dates and what is still outstanding are worked out on every read by `CancellationBook`. The web
  shows that answer and holds none of the rules.
- Recording, correcting or closing a case asks Paddle for nothing. The refund is still the one on
  the payment, and on a payment with an open case it must say whether it is for that case
  (`payment_refunds.cancellation_id`).
- `payment_adjustments` and `subscription_ends` keep what Paddle's webhooks say as it arrives,
  because either can come before the case. When they contradict a closed case, it opens again. An
  end is kept from the first event that says `canceled`, before it is applied, because applying it
  clears the scheduled plan that tells a move to Free from an end made for the request.
- `notice_evidence` holds what shows when the buyer got the cancellation notice, per payment and
  with or without a case. An entry is corrected by a later one and never changed. From it
  `NoticeReading` answers the last day to cancel, which decides whether a case may close as late.
- What Paddle may keep of a payment is nothing unless it was taken on or after
  `app.retained_share_from`, the first day Paddle's written confirmation covers. That is empty
  until Legal records it on sc-134204, so until then every refund is due in full.
- An organisation's cases change one writer at a time, under a lock taken after the payment's.

## Built, sc-201662: how long the immediate cancellation route shows

- `CancellationRouteResolver` answers the plan card's `immediateCancellation`: a last day with its
  zone, `undated`, or null once it has passed. `QualifyingPayments` picks what it counts from: the
  payment that started the subscription, a move to yearly, and each UK yearly renewal. Each has a
  window of its own, from the country and zone kept on that payment and its `notice_evidence`, so a
  buyer who started in France and renews yearly in the UK gets the UK window. In the EU and EEA a
  move to yearly takes the first purchase's place.
- Anything not established keeps the route undated: a payment recorded before those were kept, a
  first payment never received, a report of a later day, a notice not shown to be on time outside
  the UK, EU and EEA, or a move to yearly outside the EU and EEA with no UK yearly renewal since.
  So does a UK yearly plan whose current period no payment held covers, since its renewal has not
  reached us. The last day shows only when the newest window is the last to end.
- In the UK a notice not shown to be on time keeps the route, undated, to the last London day of the
  12 months beginning on the 14th day. A late notice counts its own day as day 1. Support's
  `NoticeReading` keeps the same calendar.
- In a country with several time zones the end is worked out in each and the last one stands, since
  one purchase can fall on two dates.
- An EU or EEA purchase never gives a date. When its window ends, `invoices.cancellation_window` keeps
  what the end was worked out from.
- `app.notice_coverage` is empty until Legal records Paddle's general process on sc-134204, so an
  EU or EEA purchase with no evidence of its own runs to the outside limit.

## Built, sc-220506: a plan bought while read-only

- An organisation on Free can still be read-only from an ended contract's overdue invoice. A plan
  it buys is active once Soirely holds both the subscription and a payment of that same
  subscription, in either order: `ProviderStates::apply()` reads the invoice list for a payment
  taken since `read_only_since`, and `paid()` covers the payment arriving second. A completed
  payment holds the subscription's row, so the two handled at once never miss each other.
- Once Paddle bills the organisation, the old contract's invoices no longer set its standing or
  its banner (`ContractStanding`). The invoice stays owed and listed, and its emails still go
  every 7 days, without the read-only words or the day-31 email (sc-220552). A contract still to
  start keeps the warning: its invoice restricts from its first day, or day 31 if later.
- A plan whose first payment is unconfirmed leaves the organisation read-only and the emails
  saying so (sc-220799, below).
- `app:billing:end-read-only` asks Paddle for a payment since `read_only_since` before anything
  else, on any day of the 30. With one, the organisation takes the standing Paddle holds and
  nothing is cancelled; when Paddle cannot be read, nothing is cancelled that night.

## Built, sc-220799: a purchase waits beside Free for its payment

- A plan bought while Free is read-only does not start with Paddle's subscription event. The
  subscription links to it (`external_ref`) and keeps what Paddle said in `unconfirmed_purchase`;
  its plan, source, status, period and credits stay Free's. The contract's invoices therefore still
  set the standing, and paying the last overdue one restores access on Free.
- The purchase's own payment starts it: plan, price, period and the month of credits, in one
  transaction. That holds whether or not the invoice was paid first.
- When Paddle ends it, the purchase is forgotten and the organisation stays as its invoices leave
  it. `app:billing:end-read-only` asks Paddle about each held purchase nightly, starts one that was
  paid, and cancels one unpaid for the plan's read-only days counted from the day it was bought.
- While one is held, a second checkout, a trial, Pay separately and `app:set-plan` are refused. A
  join waits (`due_at` null) as a past-due one does, and is carried out at the next run if the
  purchase ends unpaid. `app:billing:reconcile` passes a held purchase unless Paddle has ended it,
  which it reports and `app:billing:end-read-only` then forgets.
  A contract's term that starts over it cancels it as it would a card subscription (sc-170199).
