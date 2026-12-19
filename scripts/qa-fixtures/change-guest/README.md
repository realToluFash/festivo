# Change guest picker fixture

Use your own local QA stack with the story branch checked out, the database migrated,
and the web and app pointed at that stack. Run from the checkout root.

```sh
git apply scripts/qa-fixtures/change-guest/local-api.patch
node scripts/qa-fixtures/change-guest/seed.mjs
docker compose restart api
```

The patch applies only to the fixture event in the development API. It gives the three
locale accounts `events.read`, `guests.read`, `messages.read` and `messages.manage` on
that event. The owner and read-only control use the regular grants. The patch also omits
one synthetic thread item from the redacted response, keeping its sender row. The clients
look up times by matching each sender's latest inbound ID to an item, so this exercises the
missing-time fallback with the normal clients and catalogues. The fixture creates its data
directly and requires no inbound or outbound delivery.

Use the password `Fixture192410!qa` for each of these synthetic accounts.

| Sign-in                            | Event access                           |
| ---------------------------------- | -------------------------------------- |
| `change-guest-es@soirely.test`     | Redacted · Spain Spanish               |
| `change-guest-fr@soirely.test`     | Redacted · France French               |
| `change-guest-pt@soirely.test`     | Redacted · European Portuguese         |
| `change-guest-owner@soirely.test`  | Owner · messages and guests management |
| `change-guest-reader@soirely.test` | Read-only event member                 |

The three locale accounts have the corresponding account language preset. Confirm the
language in Settings after signing in, especially if the signed-out language was changed
on this browser or device.

Open **Change Guest QA** → **Sender Picker QA** → **Messages** and use these conversations.

| Conversation      | Sender rows in order                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Alba Silva**    | Email, matched by hand, `alba-replies@example.test` at 08:52. SMS, shared by two guests, `+447700900101` at 09:14. Both labels are unnumbered.                     |
| **Benoît Martin** | Two emails matched by hand, `benoit-first@example.test` at 08:52 and `benoit-second@example.test` at 09:14. Redacted labels are numbered 1 and 2.                  |
| **Célia Costa**   | Two SMS senders matched by hand, `+447700900102` at 08:52 and `+447700900103` at 09:14. Redacted labels are numbered 1 and 2. The second redacted row has no time. |

On each locale account and client, open **Change guest**, find and choose **Inês Élodie
Núñez de Sá** in **Who is this?**, then inspect **Which sender?**. In Alba's conversation,
select each row in turn and inspect the hint before confirmation. Verify the full name and
the translated wording about existing and future messages moving in this event and
contact details staying the same. Compare timestamps to the conversation's displayed
format. The fixture event uses UTC.

Check the 1280 × 800 desktop web and a 375 × 667 pt iPhone SE or supported Android with
an equivalent or smaller logical viewport. Dismiss the keyboard and inspect the rows and
complete hints visually and in the platform's accessibility inspector. Check for clipping,
raw addresses or numbers, English fallback, keys and placeholders. Sign in as the owner
and confirm the raw synthetic email and number appear in Alba's picker. Sign in as the
read-only member and confirm the conversation opens without a **Change guest** action.

To reset the fixture conversations after a confirmed move, rerun `seed.mjs`. It recreates
the named fixture event and its data. When the QA pass is over, reverse the local patch
and restart the API.

```sh
git apply -R scripts/qa-fixtures/change-guest/local-api.patch
docker compose restart api
```
