# How an account is deleted

Anybody can ask for their account to go, from inside Soirely or signed out at
`/delete-account` (sc-206806). It happens in two moments: **accepting** the request, which
ends access at once and cannot be undone, and **removal**, which erases the account.

## Accepting

`AccountDeleter::accept()` does all of this in one transaction, or none of it:

- **A fresh proof**, five minutes old at most, with the second factor where the account has
  one. The public page's session reaches the deletion and nothing else, and never becomes a
  sign-in. A Google or Apple account counts only if it is already linked, on that page as
  when signed in.
- **No organisation left without an owner.** The only owner of one transfers or deletes it
  first. The organisations are locked while this is checked, so two owners leaving together
  cannot both pass.
- **Apple.** An account linked to Apple confirms with Apple, which gives a token Soirely can
  revoke, or says that it cannot use that Apple Account and is given Apple's own steps.
- **Leaving everywhere.** Memberships end, the remaining owners take over the events the
  person led, sessions are revoked, and what was waiting to be sent to them is cancelled.

The receipt promises 30 days (`AccountDeletion::PROMISED_WITHIN`), counted once from the
acceptance in the person's own time zone. The same request sent again gets the same receipt.
Until removal, a sign-in that passes every factor is told the day, and one that does not is
refused like any other.

## Removal

`app:remove-deleted-accounts` runs daily and `AccountRemover` erases each account in a
transaction of its own; one that fails is tried again the next day and holds up nobody
behind it. An account whose Apple
authorisation is still to be revoked waits, for 27 days at most, because the token goes with
the account. After that it is removed anyway and the message carries Apple's steps.

One message says the account is gone, sent after the commit straight to the mailer or the
text sender. The notification path would store the address of an account just erased. If it
cannot be sent, it is not tried again.

## What is kept, and why

| Kept                                                           | How                                                                  | Until                                              |
| -------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------- |
| Work shared with an organisation                               | The link and the name are cleared, and readers see "Former member"   | The organisation or the event goes                 |
| The host's staff records                                       | The name the host recorded stays; the link to the account is cleared | The event's own schedule                           |
| Proof that the Terms were accepted (sc-154600)                 | Whole                                                                | Six years after the organisation is purged         |
| The audit trail (sc-73)                                        | Whole                                                                | 365 days from each entry                           |
| Stops and suppressions                                         | Coded, never lifted by a deletion                                    | Their own periods                                  |
| An email or push to a colleague that names them                | The account's id is cleared; the words stay as sent                  | 28 days after it was sent, or 90 in the bell       |
| What a device was answered on the day's service screens        | The account's id is cleared; the name stays as it was answered       | 24 hours                                           |
| An invitation still open, sent to them by another organisation | As it was, because it is the organisation's to withdraw              | Its own expiry and clean-up (sc-207053, sc-206888) |

A service record with no waiter is a former member's until the retention run erases the event's
service names (`events.service_attribution_erased_at`, sc-207713). From then on it names nobody.
`TrayRead::waiter()` tells the two apart.

A new table that names a person needs a decision here. A foreign key to `users` says what
becomes of the link; a copied name has to be added to `AccountRemover::NAMED`, and an id
inside JSON to `AccountRemover::INSIDE`, because no constraint covers either.
`AccountRemovalTest` fails on a JSON column nobody has decided about.

Only an address or a number the account **verified** is matched outside the account
(`VerifiedContacts`). Anybody can type a stranger's address into their own account, and
deleting it must not touch that stranger's invitations, mail or billing contact.

## After a restore

Both moments are recorded outside the backups, as ids and times only (sc-30204).
`AccountDeletionReplayer` closes the account again from the original moment, so its day does
not move, or erases it again. It sends nothing. A replayed closing has no Apple token, so an
Apple-linked account is treated as one to be disconnected by hand.
