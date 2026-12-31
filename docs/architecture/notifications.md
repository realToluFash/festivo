# Notifications

One clock, one outbox and one worker carry everything the product tells anybody (sc-104,
epic 36). No story runs its own sweep, timer or queue. If a consumer needs something this
page does not offer, that is a finding about this machine, and it belongs on sc-104's epic,
not in a second path.

The code is `App\Domain\Messaging`.

## The pieces

| Piece                       | What it is                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `NotificationTypeInterface` | one registered type: audience kind, category, priority, channels, too-late rule, event rule  |
| `NotificationRegistry`      | the list of every type, and the sender for each channel                                      |
| `NotificationScheduler`     | schedules, replaces and cancels rows; re-schedules an event's rows when its times change     |
| `scheduled_notifications`   | the clock and the outbox: what is due, when, for which audience                              |
| `notification_deliveries`   | the log: one row per person per channel, with epic 36's idempotency key                      |
| `NotificationWorker`        | claims the most urgent due row, one at a time, and fans it out or sends it                   |
| `app:notifications:work`    | the worker process, one container (sc-5930)                                                  |
| `app:notifications:check`   | the alert check, every minute from `config/crontab`                                          |
| `EventActionNotices`        | who hears of each `EventAction`: a type, the story that will add one, or nothing by decision |
| `PushSender`                | push to each live device a member registered, through Web Push or Expo                       |
| `push_targets`              | the devices that take push: one row per browser subscription or Expo token                   |

## Registering a type

A type is a class implementing `NotificationTypeInterface`. Autoconfiguration registers it;
nothing else can be scheduled, and scheduling an unregistered name throws.

- **`name()`** is stored on every row, so it is never renamed once something has been sent.
- **`channels()`** may only name a channel the registry has a sender for.
  `NotificationRegistryTest` fails otherwise. Email, in-app and push each have one.
- **`eventRule()`** says how the type treats a paused, finished or deleted event
  (`NotificationEventRule`, epic 36 §9). Only `DeletionNotice` goes while an event is deleted, and
  `AfterConclusion` goes after an event that took place, never one called off.
- **`tooLateAt()`** is the moment after which the row is recorded **Not sent: too late**.
  It is computed once, when the row is scheduled, and stored.
- **`isStillDue()`** is asked at send time with the payload: once for the row before its
  fan-out, and again for each delivery with its recipient. False records the row, or the
  delivery, cancelled. A payment reminder answers false once the payment is made.
- **`thread()`** names the bell item a type's messages share, or null for an item of its
  own. See [Threads](#threads).
- **`collapseKey($payload)`**: rows due together for one person on one channel that share a key go
  out as one message, rendered from every payload at once, and a push replaces the one shown
  under the same key.
- **`render()`** writes the message in the recipient's language.

A type that answers an event action also replaces its `Notice::awaiting('sc-N')` entry in
`EventActionNotices` with `Notice::type(...)`. A new `EventAction` case cannot merge without
an entry: the match there is exhaustive and the registry test walks `cases()`.

## Scheduling and cancelling

```php
$scheduler->schedule(
    'payment.reminder',                         // the registered type
    "payment-reminder:{$payment->getId()}",     // the cancellation key
    "payment:{$payment->getId()}:due",          // the source id, part of the idempotency key
    Trigger::relativeTo($payment->getDueDate()->format('Y-m-d'), '-P3D', '10:00'),
    Audience::membersWithPermission($organisationId, Permission::BudgetManage),
    ['paymentId' => $payment->getId()->toRfc4122()],
    $event,
);

$scheduler->cancel("payment-reminder:{$payment->getId()}");
```

- **Call it inside the change's own transaction.** The scheduler writes through the open
  connection, so the change and its row commit together or not at all. Nothing is ever sent
  inside a request: an immediate notification is a row due now.
- **A trigger** counts from an exact moment (`Trigger::at`), from a calendar day the caller
  supplies (`Trigger::relativeTo('2026-11-20', '-P3D', '10:00')`), or from the event's start
  or end (`Trigger::relativeToEvent`). Offsets are ISO 8601 durations; days and the time of
  day count on the event's clock (sc-98), and the due time is stored in UTC. A day is never
  a moment: it is the same day on any clock.
- **An event's new date, time or zone** re-schedules every pending row that counts from the
  event (`EventEditor`, `EventTimesRecomputer`). A new zone, or new rules for the zone after
  a tzdata update, also re-schedules a row from a caller's day, with its same day, offset and time of day on the new clock (sc-17127); a new
  date or time leaves it, and an exact moment follows no change. A caller's own date is
  still the caller's to move: schedule again with the same key.
- **The same key again** replaces the pending row. There is never more than one pending row
  per key.
- **A window is not collapsing.** "Changes within 10 minutes send one email" is one row
  under one key, due at the window's end, which each change schedules again.
- **Cancelling a key** removes its pending rows and every delivery of them not yet sent,
  except a call already under way: it is recorded Sent if the provider accepts it, and
  otherwise deleted with the rest, never retried or held for a resume.
- **The source id** is the thing that caused the notification. A retry or a doubled trigger
  with the same source id sends once; a second, deliberate send needs a new one.

## Audiences

An audience is a rule, resolved when the row is sent, so somebody who joined or left in
between is handled as they are then.

- **Members**: `Audience::membersWithPermission`, `membersWithRole` or `members` (named),
  each with an optional `except`, the person who acted. The fan-out reads roles; each
  delivery then asks the member's grants again, as narrowed by sign-in rules, and cancels
  when they no longer hold it.
- **Members as of a moment**: `Audience::membersJoinedBy` leaves out whoever joined after it,
  so a change told to every member is not told to somebody who joined under it. A change of
  sign-in rules goes this way (`SignInRulesNotice`, sc-18317): one row per save, fanned out
  by the worker, never one email per member written inside the request. It is not urgent,
  so a code queued behind a million of them still goes first.
- **Guests**: `Audience::guests($eventId, $conditions)` is accepted and stored. sc-3942
  adds its resolver with All guests and Choose guests, and sc-3957 adds the conditions to
  it; until sc-3942 merges such a row is recorded Failed.
- **Event changes** are the exception. The push and email notices keep one window per
  member, so a member's own change never moves the settle on what somebody else changed
  (sc-13214). `EventChangeRecorder` resolves the members when it records the change and
  writes two `scheduled_notifications` rows each, inside the request; `memberWithPermission`
  still asks again when the row goes. So somebody who joins mid-window hears nothing from
  before they joined, and every change costs about a dozen statements per member before
  the request returns. The in-app items are still one row per change, resolved when sent.
- **One person** (`Audience::person`) is the other exception: every account and security
  email (`AccountMail`, sc-4332) goes to the address it was written to when it was queued.
  `UserMailer::send` writes the scheduled row and its one email delivery together, in the
  caller's transaction, with the subject and body already in the person's language, so the
  organisation deletion email still reaches every member after the organisation has gone.
  The scheduler refuses a send with no transaction open: the change it tells of is written
  in the same one, so a queue write that fails takes the change back with it. Each type is
  urgent and cannot be switched off. A code's delivery carries the code's expiry as
  `send_by`: past it, it is recorded Failed with `code expired`, and a newer code to the
  same address records the older pending one Superseded. Its scheduled row's payload, which
  holds the code or the link's token, is emptied once its delivery is over, sent or not.
  The idempotency key's source is the code's issue for a code, so the same code queued
  twice sends once and a resend is a new send. The sign-up's "you already have an account"
  email is queued on every sign-up for a taken address, superseding like a code, and the
  worker records it Cancelled when one went to the address in the last hour, so a taken
  address costs the request exactly what a fresh one does. An account email can be due
  later instead (`MailTiming`): its row and delivery are written due at that moment under
  the caller's cancellation key, one row per person, with a `send_by` past which it is
  recorded too late, and `UserMailer::cancel` takes back every one still waiting. To
  schedule under the key again, the caller cancels it first. A trial's ending-soon email
  goes this way (sc-147457).
- **Channels** come from `ChannelSelector`, the one place that applies a member's
  preferences (sc-3980's store; epic 36's product defaults until then). In-app always goes;
  push only rides along with another channel and is never the only way somebody hears,
  except for a type that offers push alone: what it says is told nowhere else, so missing it
  loses nothing. The run-of-show card (sc-66580) is the one such type.

## The worker

- **One row per claim, most urgent first.** The worker claims an urgent row first, and
  otherwise the oldest due, whatever the type's priority, with `FOR UPDATE SKIP LOCKED`; it
  commits a lease before any provider is called. A row is urgent when its type is, or when
  it is an in-app item. A batch claim would keep an urgent row waiting behind the batch.
- **One bad row never stops the worker.** A type's check, an audience or a resolver that
  throws records that row Failed with the exception's class, and the worker claims the next.
- **A cancel wins over a fan-out in progress.** Each chunk locks its scheduled row and is
  written only while that row is still pending; a cancel locks the row before it deletes
  the pending deliveries, so it either stops the chunk or removes what it wrote.
  A chunk for an event locks the event before its row, the order the staffing erasure takes
  them in, so the two never deadlock (sc-210734).
- **A large send goes out as one row per recipient**, never as one provider call for many.
  The fan-out writes deliveries in chunks of 250 and claims again between chunks, so an
  urgent row is never stuck behind a 1,500-guest send.
- **Every provider call takes the worker's per-call limit**, on every channel. The worker
  sets `default_socket_timeout` to 3 seconds for its own process only, which bounds each SMTP
  read (Symfony Mailer's `SocketStream`). That setting does not reach a client that sets its
  own timeout: `TwilioTextMessageSender` and `WhatsAppCloudSender` set 10 s for the
  request path, so the sender sc-3946 or sc-3950 adds for this worker must pass the
  worker's limit explicitly, as push's two providers are given
  `WorkNotificationsCommand::PROVIDER_CALL_LIMIT`. A call that times out is a failed attempt.
- **Retries**: five attempts, 4, 8, 16 and 32 minutes apart with ±25% jitter, then
  **Failed** with the provider's reason.
- **At least once, said honestly.** The unique idempotency key stops a second delivery row.
  A worker that dies between the provider accepting and the row being marked can send
  twice; the delivery id is passed as the provider's idempotency key where it takes one.
  Email has none: SMTP carries the id as the `Message-ID`, and SES writes its own over that,
  so a double send reaches the reader as two emails. Neither push provider takes one, so
  the type's `collapseKey()` goes as theirs (below): a retry replaces the message it
  repeats, and a double send stays possible.
- **A push steps aside for an earlier one in its thread.** For a type with a `thread()`, a
  push delivery is cancelled when an earlier push to the same member in the same thread is
  still waiting (held for the morning, say) or went after this one was written: that one
  carries the item as it then reads, so this one would repeat it (sc-13214).
- **Paused events** hold automatic rows (`held = 'paused'`) and recheck them every minute;
  they go on resume unless too late.
- **Deleted events** hold their rows (`held = 'deleted'`) until a restore; see
  [Deleted events](#deleted-events).
- **It exits** after `--time-limit` or `--memory-limit`, on SIGTERM (finishing the row in
  hand), and when the database connection or the entity manager goes. Its container's
  restart is the reconnect. `--once` handles what is due and exits.
- **Heartbeat**: `var/notifications-worker.heartbeat` (`--heartbeat` overrides it; tests
  use their own file), touched on every poll. The container is unhealthy when it is older
  than the health window.

## Push

Push rides along with another channel and never goes to a guest (`ChannelSelector`). It has
one sender, `PushSender`, and two providers behind `PushServiceInterface`:

| Kind   | Provider                                          | Adapter                             |
| ------ | ------------------------------------------------- | ----------------------------------- |
| `web`  | Web Push with VAPID (minishlink/web-push, bcmath) | `Integrations\WebPush\VapidWebPush` |
| `expo` | the Expo push service, over `symfony/http-client` | `Integrations\Expo\ExpoPushService` |

- **The store** is `push_targets`: one row per member and device, unique on its address
  (the Web Push endpoint or the Expo token), with the session that registered it. A device
  registers with `PUT /api/auth/push-targets`; registering an address again moves it to
  whoever did. A Web Push endpoint is taken only on the browsers' push services, since the
  worker posts to it.
- **It is forgotten** when the provider says the device has gone (Web Push 404 or 410, an
  Expo ticket's `DeviceNotRegistered`), when its session ends (`SessionsEnded`, from every
  way a session ends), and with the account, by the foreign key. A session that runs out
  unused is never sent to. Expo's receipts are not polled: no story runs its own sweep.
- **Collapse**: `collapseKey()` is the Web Push `Topic` (hashed to its 32 characters) and
  Expo's `collapseId`, `threadId` and `tag`. iOS takes 64 bytes of it.
- **Silent** (`RenderedNotification::$silent`): the app alone, passive on iOS and on the app's
  `run_of_show` Android channel, which makes no sound and no pop-up. The run-of-show card
  (sc-66580), which the app also writes itself under the same key, so either replaces the other.
- **One attempt** sends to every live device. It succeeds if any took it, and fails to be
  retried only when none did; a member with no live device is **Failed** at once, as email
  is with no address.
- **An address is a bearer credential**: it is never logged, and no recorded reason quotes
  one.

## Threads

A type with a `thread()` keeps one unread bell item per member and thread
(`notification_items.thread`, unique while unread). An in-app send on a thread rewrites that
item in place and moves it to the top, keeping its id; a send whose subject is empty takes
the unread item away, and the member's clients are told `{removedId, unreadCount}`. Once
read, the item stays as it was, and the next send starts a new one. `thread_from` is the
point the item began, for a type that renders everything since. A push on a thread goes
only while the member's item is there, and carries it.

## The bell's count

Every unread count the API hands a bell, live or in an answer, comes from `UnreadCounter`
with an `unreadVersion` (sc-21805): a number from the `notification_unread_versions`
sequence, drawn under the member's advisory lock just before the count is read. So a count
worked out later has the higher version and saw every write the earlier one did. The hub
may deliver two events in the other order, so a bell keeps the highest version it has seen
(`feedCounted` in `@soirely/domain`, `setUnread` in the app) and sets an older count aside;
the rest of a late event (a row arriving, rising or going) still applies. A count the member
moves here, by reading an item, keeps the version it had, and the item waits in the feed's
`reading` until the server answers: every count taken meanwhile leaves it out, since a count
worked out before the read landed still has it unread. The read's answer, or its live echo,
settles it; one older than the count held means that count already left the item out, so it
goes back in.

Event changes (sc-13214, `Domain\Messaging\EventChanges`) are the first: one thread per
event, `event-changes:{eventId}`. `EventChangeRecorder` writes each change told to members
to `event_changes`, from the editor, the lifecycle, the deleter and the restore command, and
schedules four types:

| Type                   | Channels            | When                                                    |
| ---------------------- | ------------------- | ------------------------------------------------------- |
| `event_changes.item`   | in-app              | at once, for each change                                |
| `event_day.item`       | in-app              | at once, for each change on Event day                   |
| `event_changes.notice` | in-app, email, push | 15 minutes after the last edit, or at once on an action |
| `event_day.notice`     | in-app, email, push | the same; its email is off by default                   |

Each pair splits by the member's summary: a change on Event day (from 24 hours before the
earlier start to the later end) goes as `event_day`, which a mute does not silence. Each
window keys on its start, `{type}:{eventId}:{memberId}:{since}`: a further edit while the
window is still pending moves it on and carries `since` over, and an edit after it has fanned
out opens a new window with a key of its own. Never fold the windows back onto one key per
event and member: a later window's schedule would cancel an earlier one's push held for the
morning (sc-13214). `EventChangeSummariser` reads what an item or a
notice says: each field from its first value to its last, credited to its last setter,
dropped when it reads the same on both sides or the member set it themselves, and every
action by somebody else. A notice whose summary for a member comes to nothing is cancelled
for that member, and their unread item is taken away.

## The alert

`app:notifications:check` runs every minute outside the worker and writes a `critical` log
line on each of three symptoms. A row is waiting once it is due and nothing holds it: not a
pause or a delete, not a retry's backoff, not a claim in progress.

- **Stopped**: a row has waited more than 5 minutes and nothing was claimed in the last 5.
- **Behind**: the oldest waiting row has waited more than 30 minutes.
- **Failing**: more than 5% of the last hour's sends ended Failed, in an hour of at least 20.

The local stack runs no scheduler, so run it by hand there. sc-1612 routes the lines.

`app:mail:check-rates` does the same for email over 24 hours: a `critical` line when hard
bounces exceed 2% or complaints 0.08% of the emails sent, both from the provider's reports.
The prod crontab runs it hourly, at a quarter past.

## The mail provider's webhook

`POST /api/webhooks/mail` takes the reports of Amazon SES (sc-4332, sc-218916), which publishes them
to an SNS topic. The API takes a message only when SNS signed it, with a certificate of its own, for
the topic in `MAIL_EVENTS_TOPIC_ARN` (`SnsGate`); anything else, or an unset topic, is a 401 and
changes nothing. Each email goes on one of three configuration sets, Account, Notifications or Guests
(`MailStream`, sc-557, `docs/ops/mail-credentials.md`), with its delivery id as its one SES
tag. SES returns the tag on every event, and the delivery says whose it is and which organisation's. A
report that names no delivery Soirely has, or another address than the one it kept, changes nothing.

Delivered, Bounced (hard bounces, or the third soft one in a row) and Complained go on the delivery's
`provider_report`, whose status stays Sent, and a milder report never replaces a worse one. The same
report again changes nothing: a soft bounce is counted once per delivery (`soft_bounced_at`).

A hard bounce, or a complaint about a member's email, adds the address to `email_suppressions`: from
then on a non-security email to it is recorded Cancelled with `address suppressed` and never handed
to the provider, while security mail (codes, recovery, new device, two-factor) still goes. The list
keeps no address, only its keyed hash (`EmailAddressHash`: HMAC-SHA256 of the address lowercased and
trimmed, under `GUEST_COMPLAINT_KEY`, sc-93044, sc-93364). That key is never rotated, because a new
value un-stops every address on the list and nothing holds the addresses to hash again; a new
`APP_SECRET` leaves the list as it was. **A guest's complaint stops the one organisation only**
(`guest_suppressions`, sc-3942): another organisation may still write to that address.

These lists are the only ones Soirely uses: SES's own account-level list is off on every route, and no
SES tenant is used. Amazon's global list cannot be turned off. When it holds the address, SES takes the
email and reports a bounce saying so: that delivery becomes Failed with `provider_blocked`, Not sent
for a guest, is not retried, and adds nothing to Soirely's lists.

A guest's reply waits in a bucket until `POST /api/webhooks/mail/inbound` has recorded it, then its raw
mail is deleted. `app:mail:erase-raw-replies` deletes, every hour, whatever is six days old, so no raw
copy outlives seven days (`docs/ops/mail-credentials.md`).

Locally, `node .qa/bin/qa-env.mjs mail-delivered` stands in for SES, signing with a key that only the
`dev` and `test` environments trust.

## How long an account email is kept

The stored copy of an account or security email is its scheduled row, which holds the words and,
for an `AccountMail`, the address, and the delivery beneath it. Every type in the Account & security
category is covered, so the sign-in rule and support override notices are too (sc-207391). `app:erase-account-mail` deletes both, every
night, 28 days after the send ended: sent, failed, cancelled, superseded or too late (sc-207053,
UK GDPR Art. 5(1)(e)). That is two days inside the 30-day limit, so one failed night still leaves
a run in time. The count is from `finished_at`, which a provider's report never moves, and one
still waiting or being retried is kept. A report that arrives after the erasure finds no delivery
and changes nothing, the address's suppression included. An invitation's copies go with the
invitation if that is sooner (`docs/architecture/database.md`).

A caller that must send something once, ever, cannot rely on the idempotency key past those 28
days: it keeps its own mark, as `Contract::renewalRemindedAt` does.

Guests' messages are not covered: they stay with their event.

## What a notice to a member keeps

A notice's scheduled row outlives its send, because enquiry cleanup finds bell items by its
consultation id and payment reminders find what was sent by its key. `app:erase-member-notices`
takes the personal part out every night, on the same 28 days and the same clock (sc-207391):

- **Names.** A type whose payload holds a person's name implements `NamesPeopleInterface` and lists
  the keys; they are removed and the rest stays. A new notice that stores a name must do the same.
  Better, store the id and read the name when it goes. A consultation notice loses the id of who
  acted with the name (sc-210718); list an id after the name it finds.
- **Delivery records.** A type implementing `ForgetsRecipientsInterface` (billing status and usage
  warnings) loses its deliveries and keeps its scheduled row. What stops a second warning is
  `usage_warnings` and the subscription's status, not the deliveries. A payment reminder does read
  its own deliveries, so it must never implement it.

A bell item has no foreign key to its delivery, and stays for the bell's 90 days.

Event updates and guest replies go whole, on a longer clock (sc-207432). Every type extending
`EventChangeType` or `GuestRepliesType` implements `ForgetsSendsInterface`, and
`app:erase-member-deliveries` erases each delivery 88 days after its own outcome, two days inside
the 90-day limit. The scheduled row goes once none of its deliveries is left, because its key and
audience can name the member too. A delivery still waiting or being retried is kept, and still goes.
The morning summary finds where it left off from its own last delivery, so with none left it
reaches back those 88 days and no further.

**Why an email failed.** A provider's error text can name an address, so neither a member's email
(sc-217316) nor an account email (sc-220698) keeps it. `last_error` holds one of
`EmailFailureReason::all()` or nothing: the worker's own words, `provider <code>` for a code listed
there, or `delivery failed`. A new reason for either is added to that list, or it is saved as
`delivery failed`. `app:erase-email-failure-reasons` puts any older record right, every night and on a restore,
and changes nothing else on it.

## What a text to an event's staff keeps

A worker's number is on the delivery, never in a link text's audience, and it leaves the stored
copy when the staff list lets it go (sc-207430). `StaffTextEraser` owns the rule:

- **Taken off the roster**: at once, in the removal's own transaction, from every text at that
  event. Waiting ones are cancelled.
- **Still on it**: 30 days after the event finishes, with the staff list's own purge or before it.
  An event never published keeps them until it is permanently deleted.
- **The text telling them they were taken off** is the one exception. Only its own records hold the
  number, until it is sent, fails, is cancelled or reaches nobody, and never past 48 hours. Both
  the send and the sweep stop 15 minutes short of that (`ShiftNotices::REMOVAL_KEPT_FOR`), so a
  missed run still leaves one in time. One queued before the rule has no stored limit, so the worker
  counts it from when it was queued (`LapsesAfterQueuedInterface`). It stores no name, and no number
  that stopped texts.

`app:erase-staff-texts` runs every five minutes for what those miss, and clears what was stored
before the rule. An SMS to staff whose delivery has lost its address is cancelled, not sent to the
number the roster may still hold. A new type of text to staff must be added to
`StaffTextEraser::TYPES`, and `StaffTextErasureTest` fails until it is.

A cue text and its correction lose the person's name with the member notices, on the same 28 days
(`NamesPeopleInterface`). `CueTextRun` clears their numbers.

With the history gone, the next text to that number carries its opt-out line again.

## Whose account a staffing notice links to

An account id identifies a worker once their name has gone, so the staffing erasure clears it too
(sc-210718, `docs/architecture/database.md`, **Erased staffing**). `StaffNoticeLinkEraser` owns the
rule, and finds the rows by the event, since a removed worker has no roster entry:

- **Can't make this shift** loses `payload.accountId`, `audience.except` and any name left.
- **You were taken off** loses `audience.conditions.account`.
- **Every push to staff** has its delivery's `recipient_id`, the worker's account, replaced by the
  delivery's own id. A text's recipient is the roster entry, which the erasure deletes.

What is still to go is cancelled. The worker checks the event under a lock before it writes a
delivery to staff, so one resolved before the erasure is not written back after it. A new notice to
staff is covered by its `staff` audience; one that stores a worker's account anywhere else must join
`StaffNoticeLinkEraser`, its `LEFT_TO_ERASE` included.

`app:erase-staff-notice-links` runs every night for events whose staffing was erased before this,
and a restore runs it before the API serves.

## A WhatsApp sender with no number

Meta leaves the number out for some people with a username and sends a WhatsApp ID (sc-206510).
`WhatsAppIdentities` turns the ID into a number, from one kind of evidence only: a signed sent,
delivered or read receipt for a message to a guest, whose `recipient_id` is the number it went to.
From there the message is handled as if the number had come with it.

- A receipt that contradicts the link replaces it only when its message was sent later than the one
  that verified the link. Meta's `system` notice of a changed ID retires the old link at once, and
  the new one waits for a receipt of a message sent after the change.
- An answer button also has to have reached that ID: a message sent before the number changed hands
  answers for nobody.
- A STOP with no link is kept as a keyed hash and answered once (`UnmatchedStopAnswerer`). The first
  receipt to name the number applies it, dated when it was sent, so what the guest agreed to since
  then stands.

A cue owner is often on no guest list (sc-206843), so the receipts on their cue texts teach an ID
too, kept apart from the guests' in `cue_text_whatsapp_ids` by `CueWhatsAppIds`. Such an ID can only
stop messages: it applies the same STOP as one that came with the number, and never reaches a
conversation or an answer. It is held per sign-up and goes with the sign-up's number, so a receipt
for an old text links nothing. A receipt on the verification code teaches nothing.
The newer message wins across both tables: a guest receipt is refused while a cue link verified as late
or later gives the ID or the number to someone else.

Stopping cue texts erases the link that matched the STOP, and Meta can send the same STOP again. So
each numberless STOP is acted on once, by a keyed hash of its message (`whatsapp_handled_stops`).

Another scope that messages numbers outside the guest lists implements `NumberWhatsAppIdsInterface`.

Which numbers share IDs is configuration: `docs/ops/whatsapp-portfolios.md`.

## Deleted events

An event is soft-deleted (sc-3592) and purged 30 days later; its rows go with it under the
foreign key's cascade. The worker reads the event past the soft-delete filter, so a
deletion notice can still go after the delete. An event whose organisation is deleted
counts as deleted too. Its deletion notice still goes. Every other row it would still take
if it were not deleted waits for a restore (`held = 'deleted'`), rechecked every minute; a
row it would not take anyway, such as an automatic row once the event has finished, is
cancelled. A due row is held before fan-out, because a deleted organisation's members are
no longer an audience and a deleted event's guests are read through a live event, so a
fan-out would reach nobody. A held row past its too-late moment is recorded **Not sent:
too late**. Once the event or its organisation is restored, the held rows go within a
minute, each to its audience as it resolves then.

An organisation's rows with no event, scheduled for its members, wait for its restore in
the same way (sc-17126): while the organisation is deleted, a due row is held before
fan-out and a delivery already written is held, and both go within a minute of
`app:restore-organisation`. A row not yet due at the restore goes at its due time. Each row
names its audience's organisation (`organisation_id`), so at the organisation's purge
(`app:prune-deleted`) every row with no event goes with it, deliveries and all, whatever its
state, as an event's rows go with the event. This hold does not read the type's event rule, so a
deletion notice scheduled with no event would wait like any other row and go at the purge
unsent; an organisation-level deletion notice sent through the scheduler needs its own
exception here first.
