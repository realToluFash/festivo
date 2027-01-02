# WhatsApp numbers and their Meta business portfolio

A person with a WhatsApp username can write to Soirely without Meta giving us their number. Meta
gives a WhatsApp ID instead, such as `NG.13491208655302741918`, which names that person only within
the Meta business portfolio it was issued in (sc-206510). Meta's webhooks carry the ID of our phone
number and never the portfolio's, so we say which portfolio each number is in:

```sh
WHATSAPP_PORTFOLIO_NUMBERS=<phone number id>=<business portfolio id>,<phone number id>=<business portfolio id>
```

- Numbers listed under one portfolio share WhatsApp IDs, so a STOP to either stops both.
- A number that is not listed shares nothing. Its IDs and its STOPs are its own.
- Receipts link an ID to a guest only when they come through the portfolio of
  `WHATSAPP_PHONE_NUMBER_ID`, the number guest messages go from.

Set it before the first message goes. The portfolio is part of every stored ID and STOP, so
changing a number's portfolio later leaves what it already holds behind.

## Before a second number joins a portfolio

Meta's page says an ID belongs to the portfolio, and one line of it reads as if it were the phone
number. On Meta's test account, message one person from both numbers and compare
`recipient_user_id` in the two receipts. List the second number only if they are the same, and
before it takes any traffic. Record the outcome on sc-751 without the IDs.

## Before cue texts go to real people by WhatsApp

Keep production WhatsApp cues closed until this has passed on the launch number (sc-751), with
**Contact book** off and a test person who is on no guest list (sc-206843):

1. Turn on **Text me** for them, let one cue text go, and check that its receipt adds a row to
   `cue_text_whatsapp_ids`.
2. Send STOP from their WhatsApp. Check that the webhook has `from_user_id` and no `from`.
3. Check that their next queued cue text is cancelled and their page says texts have stopped.

Record the outcome on sc-206843 without numbers, IDs or message bodies.

## What is kept, and until when

| Table                       | Holds                                            | Goes                                                          |
| --------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| `whatsapp_identities`       | the WhatsApp ID and the guest's number           | when no guest holds the number, by a trigger on `guests`      |
| `whatsapp_identity_changes` | keyed hashes of replaced IDs, and the number     | the number as above; the hashes with the portfolio, below     |
| `whatsapp_pending_stops`    | the keyed hash of an ID that sent STOP, and when | when a receipt names its number, or with the portfolio, below |
| `cue_text_whatsapp_ids`     | the WhatsApp ID of a cue owner's number          | when the number is erased, by its foreign key                 |
| `whatsapp_handled_stops`    | the keyed hash of a STOP message, and when       | 30 days later, at the next STOP                               |

The hashes use `GUEST_COMPLAINT_KEY`, which is never rotated.

## When Soirely stops sending guest WhatsApp from a portfolio for good

Only then, and only on the owner's word, delete what is kept for it:

```sql
DELETE FROM whatsapp_pending_stops WHERE portfolio = 'portfolio:<business portfolio id>';
DELETE FROM whatsapp_identity_changes WHERE portfolio = 'portfolio:<business portfolio id>';
DELETE FROM whatsapp_identities WHERE portfolio = 'portfolio:<business portfolio id>';
DELETE FROM cue_text_whatsapp_ids WHERE portfolio = 'portfolio:<business portfolio id>';
```

A number that was never listed is `number:<phone number id>` in place of `portfolio:…`.
