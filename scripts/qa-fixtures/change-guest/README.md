# Change guest picker fixture

Use your own local QA stack, migrated, with the web and app pointed at it. The checkout
stays as it is: no patch is applied. Run from the checkout root.

```sh
node scripts/qa-fixtures/change-guest/seed.mjs
```

The script runs only against a local QA stack (`soirely-qa` to `soirely-qa8`) and writes
synthetic data alone. Run it again at any time: it keeps the same accounts and recreates
the **Sender Picker QA** event and its conversations, with no duplicates. That also resets
the conversations after a confirmed move.

The three locale accounts are members with **Can view** on the event. The development
API alone adds `messages.manage` for them on this event (`FixtureMembershipDirectory`,
wired under `when@dev`), so they hold `messages.read` and `messages.manage` without
`guests.manage`: the redacted holder no production role makes. Production roles and
grants are unchanged. The owner and the read-only control use the regular grants. The
fixture creates its data directly and requires no inbound or outbound delivery.

Use the password `Fixture192410!qa` for each of these synthetic accounts.

| Sign-in                            | Event access                                      |
| ---------------------------------- | ------------------------------------------------- |
| `change-guest-es@soirely.test`     | Redacted, reads and manages messages · Spanish    |
| `change-guest-fr@soirely.test`     | Redacted, reads and manages messages · French     |
| `change-guest-pt@soirely.test`     | Redacted, reads and manages messages · Portuguese |
| `change-guest-owner@soirely.test`  | Owner · messages and guests management            |
| `change-guest-reader@soirely.test` | Read-only event member · no **Change guest**      |

The three locale accounts have the corresponding account language preset. Confirm the
language in Settings after signing in, especially if the signed-out language was changed
on this browser or device.

Open **Change Guest QA** → **Sender Picker QA** → **Messages** and use these conversations.

| Conversation      | Sender rows in order                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Alba Silva**    | Email, matched by hand, `alba-replies@example.test` at 08:52. SMS, shared by two guests, `+447700900101` at 09:14. Both labels are unnumbered.    |
| **Benoît Martin** | Two emails matched by hand, `benoit-first@example.test` at 08:52 and `benoit-second@example.test` at 09:14. Redacted labels are numbered 1 and 2. |
| **Célia Costa**   | Two SMS senders matched by hand, `+447700900102` at 08:52 and `+447700900103` at 09:14. Redacted labels are numbered 1 and 2.                     |

On a redacted account, open **Change guest**, find and choose **Inês Élodie Núñez de Sá**
in **Who is this?**, then inspect **Which sender?**. In Alba's conversation the email and
SMS rows read the account language's **Email address** and **Phone number**, with no
synthetic address or number in the row text or the accessibility labels. Select each row
in turn and inspect the hint before confirmation. The fixture event uses UTC.

Sign in as the owner and confirm `alba-replies@example.test` and `+44 7700 900101` appear
in Alba's picker. Sign in as the read-only member and confirm Alba's conversation opens
without a **Change guest** action.
