# The database

Postgres, reached through Doctrine. Entities own the schema; migrations are generated
from them and then **read before they are run** — a generated migration is a draft, not a
decision.

## Conventions

|              |                                                                   |
| ------------ | ----------------------------------------------------------------- |
| Tables       | `snake_case`, **plural** — `guests`, `events`, `org_members`      |
| Columns      | `snake_case`, derived by the underscore naming strategy           |
| Primary keys | **UUID v7**, never a sequence                                     |
| Timestamps   | `TIMESTAMP WITHOUT TIME ZONE`, always UTC                         |
| Enums        | stored as `VARCHAR` with a check constraint, mapped to a PHP enum |
| Money        | integer minor units plus a currency column. Never a float         |

**One exception to UTC: an event's start and end** (sc-1486). `events.starts_at` and
`events.ends_at` are the wall-clock times the host typed, local to `events.time_zone` (an
IANA name), and are never rewritten: an event at 19:00 stays at 19:00 when its country
changes its rules before the day (RFC 5545 stores a future time the same way). They are
read only together with the zone, through `Event::getStartsAt()` and `getEndsAt()`.
`starts_at_utc` and `ends_at_utc` are **derived** from them, written by the API's save path
and nothing else, for ordering and indexing; `closes_at` is generated from `ended_at` and
`ends_at_utc`. PHP does every conversion and SQL none, so one tzdata decides an event's
instants; when tzdata changes, the derived columns are recomputed (sc-5574). Every other
timestamp, `created_at` included, is UTC.

**Plural rather than singular.** A table holds many rows, and the plural reads correctly
in the place it is most often written: `FROM guests`, `JOIN org_members`. It also sidesteps
a trap — `user` is a reserved word in Postgres, so a singular `user` table has to be
quoted everywhere forever, including in hand-written SQL, where the query that forgets
fails at runtime rather than at boot. `users` needs no quoting.

**UUID v7 rather than v4 or a sequence.** A sequential integer leaks how many customers
you have and how fast you are growing, and makes one tenant's ids guessable from another's.
A v4 scatters inserts across the index. v7 is time-ordered, so it indexes like a sequence
and tells an outsider nothing.

## A person's addresses are rows, not columns

**Sign-up and sign-in deal with one email address and one phone number.** Later, from
account settings, a person may add alternatives — **capped at two of each** — so neither is
a column on `users`. `email_addresses` and `phone_numbers` each hold the address, when it
was verified, and whether it is the primary one.

### Primary identifies. An alternative only reaches.

This is the distinction the whole shape rests on:

|                             | Primary | Alternative |
| --------------------------- | ------- | ----------- |
| Signs you in                | yes     | **no**      |
| Receives account mail       | yes     | no          |
| Read by `isVerified()`      | yes     | no          |
| Reachable for notifications | yes     | yes         |
| Counts as claimed           | yes     | yes         |

An alternative address is a way to reach somebody, not a second way to _be_ them. Letting
one sign in would mean adding an address to your account quietly mints a second set of
credentials for it — so `UserRepository::findOneByPrimaryEmailAddress()` filters on the
flag, and that is the only query sign-in may use.

**"Is this address already taken" is a different question** and spans every address:
`EmailAddressRepository::findOneByAddress()`. Registration asks that one, so registering
with an address that is somebody else's verified alternative is refused with the same clean
409 rather than reaching the unique constraint. Collapsing the two queries is what would
turn an alternative into credentials.

**Taken means verified by the account that holds it.** An address nobody proved is released
to whoever registers with it and proves it: refusing would let a typo keep somebody else's
address hostage. Its holder loses that address alone when it has a verified mobile number or
another verified email address, and is deleted when it has neither (sc-154617).

**An account nobody can sign in to is deleted a week after it is made**, by `bin/console
app:prune-unverified-accounts` (`--dry-run` counts them), which runs daily with the other
prunes (see "Pruning spent sessions" in `sessions.md`). That is an account with no verified
email address and no verified mobile number. An old door-code account (sc-72), which has
neither an address nor a number, is kept while one of its sessions is live and goes at the
next run after.

### What is enforced, and where

- **An address is globally unique**, not unique per user — a unique index. Two accounts
  claiming one address is how a password reset reaches the wrong person.
- **Exactly one primary each**, through a partial unique index over the rows where the flag
  is true. `writing-migrations` has the Doctrine side, which is easy to get subtly wrong.
- **At most two of each per user**, enforced by the service that adds one, because a row
  count per user is not something an index can say. sc-113 owns it.
- **`getUserIdentifier()` is the user's id**, not an address. The primary flag can move and
  an address can be replaced, so an address is not a stable name for an account — and the
  identifier is what the access token carries.

The alternative shape — `email_verified_at` and `phone_verified_at` on `users` — is what
Laravel, Rails' devise and Auth0 do, and it is correct for them because one identifier is
all they promise. django-allauth and Clerk use rows for the same reason we do. The deciding
question is only ever whether a person can have more than one.

The verification _challenge_ — the code, its expiry, the attempt count, the resend cooldown
— is separate again, and belongs to whichever story builds verification rather than here.

## Every migration states what happens to existing rows

Not in a comment — in the story's acceptance criteria and the pull request's **Risks**.

"The column is nullable" is a schema fact, not an answer. The question is what the
application does when it reads that null, and it has to be answered before the migration
lands rather than discovered by the first customer whose data predates it.

## Add the column

If the application needs a value, store it. The previous build had no width or height on
its tables, so two different modules each approximated a size from the seat count, drifted
apart, and were both wrong. The migration would have taken ten minutes.

A value computed in two places is two values.

## Soft delete, with a window

Use the `SoftDeletable` trait. `SoftDeleteFilter` is **enabled by default**, so deleted
rows are absent from every ordinary read without anybody thinking about it. Seeing them is
deliberate and visible:

```php
$em->getFilters()->disable('soft_delete');
```

That default is the whole mechanism. Excluding deleted rows at each query is a rule every
read has to remember, and the read that forgets leaks a deleted guest into a list — which
reads as the deletion not having worked.

Anything a user can destroy is soft-deleted and recoverable for a defined period. Support
cannot help with a hard delete — "it's gone" is the entire conversation — and the people
who need help most are the ones who deleted something an hour before an event.

**Soirely closes an organisation** (Terms 7.4) with `app:close-organisation <id> --agent
"<name>" --reason "<text>"` on the API server's console (sc-156089). It is the owner's
deletion from there on, through `OrganisationDeleter`: the same window, restore, purge and
replay. Only who did it and the email's first line differ. An event Happening now refuses it
without `--during-event`.

Hard deletion happens on a schedule after the window, or on an explicit erasure request.

A purge takes rows by the foreign keys' cascade, and the files the cascade cannot reach
through a `PurgedFileRemoverInterface`: the events' cover photos, and the organisation's
export files (`PurgedExportRemover`). Anything new kept in the object store for an
organisation or an event needs one. A row that holds an organisation's id with no foreign key
goes through a `PurgedRowRemoverInterface`, as the assistant's do (`UnownedRecordRemover`).

**A prepared export's file** outlives its download by a minute at most (sc-209171, sc-218116,
UK GDPR Art. 5(1)(e)). `app:prune-prepared-exports` lists `audit-exports/`,
`organisation-exports/` and `guest-data-exports/` every minute and deletes each file that is
not a live download or the latest try of an export still preparing, so what a refused deletion,
an organisation's purge included, a stopped try or a restore left behind goes too. Each run
prints a line per prefix with how many files it deleted, kept and was refused. A used archive
or guest export is in the record of deletions, so a restored database has it used, even one the
backup holds still preparing (sc-218237), and a guest's replayed erasure ends the exports
covering them. A download under way when its file is deleted finishes because the private
bucket is versioned; the old version is served by no route and expires in a day.

**A team invitation nobody accepted** goes within 30 days of its link expiring, of the
decline or of the withdrawal, or with its organisation's purge if that comes first
(sc-206888, UK GDPR Art. 5(1)(e)). `UnacceptedInvitationEraser` deletes the row 28 days
after, so one failed night still leaves a run inside the limit. An accepted one is kept.
Its stored emails go in the same transaction, and again in a restore's replay
(`InvitationMailEraser`, sc-207053). Whatever else deletes an invitation calls that eraser too.

### What outlives a purge

**Who accepted Soirely's Terms for an organisation** (sc-154600), in `terms_acceptances`:
the account's id, its name and its primary email address, or its primary phone number in
E.164 when it has no email address, as they were when taken (`taken_at`); when it accepted,
and which Terms. It holds ids and no foreign key, so it outlives the account. The purge of
the organisation writes the organisation's name and the date on it, through
`PurgedRecordKeeperInterface`, and the first purge six years after that removes it
(Limitation Act 1980 s. 5). An organisation still in use keeps its record.

No endpoint returns the contact. To answer a person's access request, look for it as it
was taken: `SELECT * FROM terms_acceptances WHERE email_address = '…'`, or `phone_number`.

### What outlives a restore

A restore from a backup would bring back whatever a host deleted after it was taken. So each
deleter calls `DeletionRecorder::deleted()`, and each way back calls `putBack()`, before its
own flush (sc-156088). The row it writes to `unsent_deletions` commits with the change and
goes once the private bucket holds the entry. `deploy/restore.sh` replays the entries through
`app:replay-deletions`, one `DeletionReplayerInterface` per kind. `deploy/README.md`,
**Restoring**, lists what the record covers.

### Erased guest details

A guest data run erases every guest of an event (sc-30194, sc-150569) and, in the transaction
that finishes it, sets `events.guest_details_erased_at` (sc-210687). A run's row in
`guest_erasures` carries `whole_events`; one on a guest's request does not, and never sets the
mark. A null `asked_by_id` does not tell the two apart, since a removed account leaves one
too. The restore record keeps the same flag, so a replay sets the mark again.

### Erased staffing

A year after an event ends, the fixed retention run erases who worked it with its guests
(sc-206777): `StaffingEraser` deletes the roster, attendance and pay, blanks the schedule's
owners and the names on its presses, clears workers' accounts from its stored staffing notices
(sc-210718), and sets `events.staffing_erased_at`. The jobs, shifts
and stations stay. `events.kept_worked_minutes` keeps the hours everyone worked together, and
is null when one person worked them all.

The stored **Run of show** cards name whoever pressed on a track, on the roster or not, so
`RunOfShowCardEraser` clears them in the same transaction (sc-210734): each card's audience is
emptied, its deliveries are deleted, and one still to go is cancelled, since an audience naming
nobody reaches everybody with the permission. A link left on a card is enough to put an event in
the run. `app:erase-run-of-show-card-links` does the same every night for events whose
staffing was already erased, and a restore runs it before the API serves.

Nothing named may come back. A route that would write a name, an hour or a rate carries
`#[StaffingWrite]`, which answers 409 `staffing_erased`, and `ErasedStaffingListener` refuses
the row itself. The staff cost is unknown from then on, never 0: a figure that covers it says
`staffPayExcluded`, or is null when nothing else is in it.

The same run erases who did what during service (sc-207713). `ServiceAttributionEraser` clears
every link to a person on the event's service records, and every one inside their JSON, the
copies `service_steps.before` keeps included. It deletes the event's `service_plates_per_trip`
rows and sets `events.service_attribution_erased_at`. Times, reasons, outcomes and totals stay.
Each erasure has its own mark, since an event can lose its staffing in one run and this in a
later one.

A late write is kept here, not refused: `ErasedServiceAttributionListener` clears who did it
from the row before it is saved, so the action keeps its outcome and time and names nobody. An
answer `ServiceTaps` kept before the run is replayed with the same names cleared.

A new service table, or a new column on one, that says who did something joins this by hand,
and nothing fails if it does not:

- its entity implements `ServiceAttributionInterface`, so a late write is cleared;
- its column joins `LINKS`, or `COPIES` and `cleared()` when the person is inside JSON;
- it joins `LEFT_TO_ERASE`, so an event with only that left is still due;
- a statement for it joins `SOURCES` in `ServiceAttributionErasureTest`;
- a new field naming a person in a service answer joins `ACTORS` or `ROSTERED` in `ServiceTaps`.

It also erases who recorded each arrival and who added each walk-in (sc-210692).
`DoorAttributionEraser` clears `guests.arrived_by_id`, and `guests.added_by_id` on a walk-in
alone, and sets `events.door_attribution_erased_at`. The arrival, its time and the walk-in mark
stay, and so does who added a guest to the list. `ErasedDoorAttributionListener` keeps a late
arrival or walk-in with nobody on it. No archive holds these names, so a run of them alone
never mentions **Export all data**.

## Audit

One call, through `Auditor::record()`. It picks up the request's correlation id and IP
itself, so an entry is never missing them because somebody did not know they existed.

`Auditor::diff()` builds the changes map and keeps only what differs. Record **before and
after** — "role changed" is not an answer to "changed from what?", and the before is the
half nothing can reconstruct later.

The actor's name is stored as text, as it was at the time. Resolving it at read time
answers who that id belongs to _now_, which is a different question, and after the account
is deleted it answers nothing.

`AuditEntry` has no setters, and nobody, support included, can edit or delete one. A trail the
application can edit answers "who changed this" with "somebody who could also change the answer".

There are two exceptions. The first is age (sc-206776, UK GDPR Art. 5(1)(e)).
`app:prune-audit-entries` runs at 03:45 UTC, before the 04:00 backup, and deletes every entry recorded more than 365 × 24 hours
before the run started, on every plan and for account entries with no organisation. The Audit
log reads the same cutoff, `AuditRetention::cutoff()`. The run logs its start, its cutoff and its
count. `deploy/restore.sh` runs it with the other prunes, so a restored backup serves no expired
entry. Whatever has to outlive a year is kept in a table of its own, as Terms acceptance is, and
never only here.

The second is a refund Paddle refused. `PaymentRefunds` writes the entry for the request or its
approval before it asks Paddle, removes that entry, whatever its age, if Paddle refuses, and
records the refusal as an entry of its own.

A prepared export holds exactly the entries it counted (sc-211662). One statement counts them and
keeps their ids in `audit_export_pages`, because entries are stamped to the second and one can be
saved after a later one, so no instant says which were counted. The ids go once the file is ready
or the export has failed. An export makes no file when either exception has deleted an entry it
counted: its tries fail, and the person asks again.

Every state change records who, what, when and from where — **including changes made by a
support agent**. An agent action that is not audited is indistinguishable from a breach.

## Extensions

Created by `infra/postgres/init`, not by a migration: they need superuser and the
application's user is not one. That script runs only on an empty volume, so
`docker compose down -v` is the only thing that re-runs it.

`uuid-ossp`, `citext`, `pg_trgm`.

## The test database

The same database with `_test` appended — a suffix rather than a different name, so nobody
points the suite at the development one by editing a single word.

```bash
npm run test:db     # drop, create, migrate
npm test            # run the suite
```

Each test runs inside a transaction that is rolled back, so nothing a test writes survives
into the next one. Without that, tests pass in isolation and fail in a suite — or worse,
pass in a suite because of something an earlier test left behind.
