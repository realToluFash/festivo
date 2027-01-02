# The deploy path

What every deployed environment runs, sets and alerts on (sc-1612). Ops owns it
(`soirely-ops`); a deploy happens only when the owner asks for it, and only from
merged `main`.

Nothing runs on this path yet: `demo.soirely.com` still runs the old Festivo stack,
and moving it here is a switch-over the owner schedules.

## The server

| Fact                  | Value                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| Environments          | _none yet: one row per environment as each is created_                                           |
| Checkout              | a full clone of the repository (not shallow), owned by the deploying user                        |
| Docker                | Engine with the compose plugin, v2.24 or later (`--wait`, `env_file` interpolation)              |
| Open ports            | 80 and 443 (TCP), 443 (UDP, HTTP/3). Nothing else is published                                   |
| `deploy/.env`         | filled from `deploy/env.example`, mode 600, never committed                                      |
| `deploy/backup.env`   | filled from `deploy/backup.env.example`, mode 600, never committed: the backup container's alone |
| `deploy/secrets/jwt/` | `private.pem` and `public.pem`, readable by uid 1000, never committed                            |

## Deploying

```sh
deploy/deploy.sh <sha>
```

1. Refuses a commit that is not on `origin/main`, then checks it out.
2. Runs `deploy/preflight.sh`, which prints one line per check below and stops the
   deploy on any `FAIL`. It changes nothing, so it can be run alone at any time.
3. Builds the API, web and render images from that commit, tagged with it; or, with
   `DEPLOY_REGISTRY` set in `.env`, pulls the ones the Images workflow pushed for that
   commit and builds nothing but the backup. Rolling back is `deploy/deploy.sh <previous sha>`:
   its tag is still in the registry.
4. **Runs the migrations against the new image while the old API still serves**, so the
   new code never serves a schema it does not know. A failed migration stops the deploy
   with the old containers still running.
5. Replaces the containers and waits until every health check passes.

## Runs

| Container                      | What it runs                                                                                                                                                |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `proxy`                        | Caddy: TLS for `APP_HOST`, `API_HOST` and `RP_HOST` (passkey files only), Let's Encrypt                                                                     |
| `api`                          | the API's prod image                                                                                                                                        |
| `notification-worker`          | `app:notifications:work`, the notification pipeline (sc-104)                                                                                                |
| `service-heartbeat`            | `app:service:heartbeat`, the beat a kitchen station's strip reads as connected (sc-4028)                                                                    |
| `scheduler`                    | every line of `services/api/config/crontab` through supercronic, the checks below among them, and `app:two-factor-recovery:expire` every 5 minutes (sc-509) |
| `backup`                       | the nightly database backup at 04:00 UTC and its check at 06:00 UTC (`deploy/backup/crontab`; Backups, below)                                               |
| `render`                       | the PDF service (floor plans, table lists, table cards), internal only: 1 CPU, 1g, `RENDER_CONCURRENCY` at its default of 2                                 |
| `web`                          | the web client's image                                                                                                                                      |
| `postgres`, `redis`, `mercure` | the stores and the realtime hub, on the internal network only                                                                                               |

**Render size.** `render` runs with `cpus: 1` and `mem_limit: 1g`, and `RENDER_CONCURRENCY`
is left at its default of 2 (`services/render/server.py`; sc-149889). The same size is set in
`compose.yaml` (`render`) and in CI's Render job (`--cpus 1 --memory 1g` in
`.github/workflows/pull-request.yml`); change all three together. The API finds it by
`RENDER_URL`, `http://render:8000` unless `deploy/.env` says otherwise.

**Timeouts at the proxy.** `/api/assistant/*` may take 200 s before the API answers:
seating and floor plan take up to 180 s with the fallback (sc-3987). Its routes today
are `POST /api/assistant/organisations/{id}/chat` and `/api/assistant/events/{id}/chat`,
the requests to time on the first deploy. Every other API
route is given 60 s. The realtime hub has none, as it streams.

**Client addresses.** The API believes `X-Forwarded-For` from the proxy's fixed address
(`172.30.0.2`) only, so it sees the caller's own address. The mail webhook's allowed
ranges are checked against it; a proxy in front of this one (a CDN, a load balancer)
would make every webhook a 401 until its address is trusted too.

A server set up before the network had its `ip_range` keeps the old network: Compose
replaces it under the running containers, the stores lose their service names, and the API
never turns healthy. On such a server, once, before `deploy/deploy.sh`: `docker compose --project-directory deploy
--env-file deploy/.env -f deploy/compose.yaml down`. The volumes stay.

## Sets

Every value is generated fresh for each environment. The repository is public, and its
history includes the old `services/api/.env*` files, so no value from it is ever used on
a server: the pre-flight searches the history for each secret and refuses one it finds.

### Soirely's own keys

| Variable                                                                        | Generate                                                                                                                                                                                                                               | Who rotates it, and when                          | What rotating it ends                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_SECRET`                                                                    | `openssl rand -hex 32`                                                                                                                                                                                                                 | ops, on a leak                                    | every link the API signed with it and sent: unsubscribe, "not me" and the other emailed link tokens                                                                                                                                                                                                                                                                               |
| `MERCURE_PUBLISHER_KEY` (the hub's `MERCURE_PUBLISHER_JWT_KEY`)                 | `openssl rand -hex 32`                                                                                                                                                                                                                 | ops, on a leak                                    | nothing a person sees: the API and the hub restart together                                                                                                                                                                                                                                                                                                                       |
| `MERCURE_SUBSCRIBER_KEY` (the hub's `MERCURE_SUBSCRIBER_JWT_KEY`)               | `openssl rand -hex 32`, not the publisher's                                                                                                                                                                                            | ops, on a leak                                    | every open live connection, until each client asks for a new token                                                                                                                                                                                                                                                                                                                |
| `JWT_SECRET_KEY`, `JWT_PUBLIC_KEY` (`deploy/secrets/jwt/`) and `JWT_PASSPHRASE` | `openssl rand -hex 32`, then `openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 -aes-256-cbc -pass pass:<passphrase> -out private.pem` and `openssl pkey -in private.pem -passin pass:<passphrase> -pubout -out public.pem` | ops, on a leak                                    | every access token: people stay signed in through their refresh token                                                                                                                                                                                                                                                                                                             |
| `TWO_FACTOR_KEY`                                                                | `openssl rand -base64 32`                                                                                                                                                                                                              | **nobody. Set once, never rotated on a schedule** | every authenticator: the API opens each stored secret with this one key, so a new value leaves every account with an authenticator unable to finish signing in. Rotating it is a re-encryption no story builds; if a leak ever needs it, that is its own story. Alone it reveals nothing without the database it seals                                                            |
| `GUEST_COMPLAINT_KEY`                                                           | `openssl rand -base64 32`                                                                                                                                                                                                              | **nobody. Set once, never rotated**               | every address on the email stop list: those addresses can be emailed again, hard bounces and spam complaints alike. And every complaint an organisation kept for a removed guest: those guests can be emailed again. It keys the hash of each address on both lists (sc-93044, sc-3942, sc-93364), neither of which keeps the address to hash again, and is used for nothing else |
| `POSTGRES_PASSWORD`, and the same value in `DATABASE_URL`                       | `openssl rand -hex 32`                                                                                                                                                                                                                 | ops, on a leak                                    | nothing a person sees, if changed in Postgres (`ALTER ROLE`) and here in one deploy                                                                                                                                                                                                                                                                                               |
| `REDIS_PASSWORD`                                                                | `openssl rand -hex 32`                                                                                                                                                                                                                 | ops, on a leak                                    | rate-limit budgets and cached answers, which rebuild on their own                                                                                                                                                                                                                                                                                                                 |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN`                                                 | `openssl rand -hex 32`                                                                                                                                                                                                                 | ops, on a leak                                    | Meta's webhook, until the new token is entered in Meta's console                                                                                                                                                                                                                                                                                                                  |

The local stacks' `REDIS_URL` is read by nothing in the API, which connects by host,
port and `REDIS_PASSWORD`; this path does not set it.

### Addresses and providers

- **`SUPPORT_EMAIL`**: the address the "nobody can confirm this" screen names (sc-509),
  and the web client's own pages. Set explicitly in every environment, even when it is
  the default `support@soirely.com`.
- **`MAIL_EVENTS_TOPIC_ARN`, `MAIL_INBOUND_TOPIC_ARN` and
  `MAIL_INBOUND_BUCKET`** (sc-218916): the SNS topics Amazon SES's reports
  and guests' replies come from, and the bucket the replies wait in. None is a secret. The
  pre-flight refuses a topic outside eu-west-1, but cannot tell a wrong topic from the right one, and a
  refused bounce never reaches the rate check: **after each deploy that changes one, send to SES's
  mailbox simulator and confirm the bounce is recorded** (`docs/ops/mail-credentials.md`).
- **Billing** (`PADDLE_API_BASE`, `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`,
  `PADDLE_CLIENT_TOKEN`, sc-159404): all four or none. On production the pre-flight refuses
  Paddle's sandbox and a half-set group; `docs/ops/billing-credentials.md` says who makes each.
- **Paddle review preview** (sc-202137). With owner approval, set `PADDLE_REVIEW_PREVIEW=1` in
  `deploy/.env` and deploy. This closes account creation and guest access (provider webhooks and
  unsubscribe links keep working), restricts live API
  access to the privately prepared accounts named by comma-separated UUIDs in
  `PADDLE_REVIEW_ACCOUNT_IDS`, and adds `X-Robots-Tag: noindex` to HTML. Prepare those
  accounts in their test workspace before enabling preview. Keep `PUBLIC_EUR_PRICES=0`
  until the owner records REP27 clearance on sc-147994. Keep `PADDLE_CHECKOUT_ENABLED=0`
  until the separate checkout gates on sc-127742 are met. With owner authorization, set
  `PADDLE_REVIEW_PREVIEW=0` and deploy to reopen registration and remove the preview
  indexing directive. Restore `1` and deploy to withdraw public access again.
- **`ENTERPRISE_OFFER_LAST_START`** (sc-197107, sc-200199): the last start date of the
  Enterprise founding offer, shared by Pricing and the staff contract form. **Leave it empty
  in production until the owner says Soirely is released**, and set it to R + 90
  (`YYYY-MM-DD`) on release day: once the date is public it cannot move (legal, #200198).
  Empty must be written: the pre-flight refuses a missing line and says which of the two a
  deploy will show. The API treats a missing value and an empty one alike, as no offer;
  the explicit line stays required so the choice is written down.
- Every other provider's credentials are in `deploy/env.example`, one per line. A
  variable that `env.example` does not list is read by nothing, and the pre-flight
  refuses it: `MERCURE_JWT_SECRET` is gone from the repository for that reason.

## A QA deploy

`DEPLOY_KIND=qa` in `deploy/.env` marks a deploy as QA (sc-127942); empty, the default, is
production, and `deploy/preflight.sh` refuses any other value. A QA deploy:

- **may leave these empty, which turns them off**: the mail provider
  (both `MAIL_…_TOPIC_ARN` and `MAIL_INBOUND_BUCKET`), storage, SMS, WhatsApp, Google
  sign-in, Apple sign-in, the assistant and billing (the four `PADDLE_` keys; the
  all-or-none rule is production's, and QA may hold sandbox values). The pre-flight names each one it found off.
  It also may leave `ADDRESS_API_KEY` (no address suggestions) and
  `SOIRELY_OWN_ORGANISATIONS` (nobody left out of the launch counts) empty. It still
  refuses every other empty key, `APP_HOST`, `API_HOST`, `ACME_EMAIL`, `MAILER_DSN`,
  `SENTRY_DSN` and the generated secrets among them.
- **may run without a backup**: it holds test data only, so with no `deploy/backup.env`
  the pre-flight says the backup is off and `deploy.sh` starts no backup container (the
  `backup` profile). With one, it is checked and run as on production, which always needs it.
- **catches every email in Mailpit** on the server, which relays nothing. Set
  `MAILER_DSN=smtp://mailpit:1025`. The inbox is at `https://$INBOX_HOST`, which for
  `qa.soirely.com` is `https://inbox.qa.soirely.com` (its DNS record points at the
  server like the others), with the user `inbox` and the password `INBOX_PASSWORD` from
  that server's `deploy/.env`, generated with `openssl rand -hex 32`. Without the
  password its page and API answer 401.

A deploy without the mark starts no Mailpit and serves no inbox address.

To register an account on QA:
`SOIRELY_API_URL=https://<API_HOST> MAILPIT_URL=https://inbox.qa.soirely.com MAILPIT_PASSWORD=<INBOX_PASSWORD> node scripts/qa-account.mjs`.
The local stack is untouched: with none of these set, the script uses `localhost`.

## Alerts on

**Every `critical` line goes to Sentry**, on its EU region (Frankfurt, `de.sentry.io`),
which emails the owner an alert for each kind of line (sc-86645). Every container still
writes each line to stderr, where the host's journal keeps it (30 days, Logs, below): if Sentry is
down or its month is used up, the journal has every line.

- **Who sends.** The API's production log sends each `critical` line from `api`,
  `notification-worker`, `service-heartbeat` and `scheduler`
  (`App\Integrations\Sentry\SentryHandler`); `deploy/backup/lib.sh` sends the backup's.
  Lines below `critical` stay in Docker's log only. A local stack has no `SENTRY_DSN` and
  sends nothing.
- **What Sentry receives.** The line's message, its context, the environment (`API_HOST`),
  the container (the `container` tag) and the time. Nothing about the request it came
  from, no user, and no traces or profiles.
- **One kind, one issue.** Lines that differ only in their figures, dates, times and ids
  are one kind: `Notifications are behind: 12 waiting, …` and `… 40 waiting, …` are one
  issue in Sentry, `Notifications are behind: …` and `Notifications have stopped: …` two.
- **At most one event of a kind every 10 minutes from each container.** The rest stay in
  Docker's log, so one flood cannot use up the month or silence another kind. One kind
  from one container, written nonstop for a month, sends 4,320 events; the Developer
  plan's 5,000 are shared by every kind, container and environment, so **ops reads
  Sentry's usage page each month**.
- **Sentry not answering** delays the request that writes the line by under a
  second: the handler gives up connecting after 0.4 s, and sending after another 0.4 s.
- **The plan.** The organisation is on the free Developer plan, within USD 30 a month.
  On a paid plan its pay-as-you-go budget is USD 0. Seer and every other paid add-on stay
  off. Its one user is the owner's alert address (sc-86645).

**How each kind alerts.** For the daily and hourly rules, the first email comes within
5 minutes of the first line. While lines of that kind keep coming, it repeats at most
once per action interval. After that interval, the next line emails within 5 minutes.
Ops sets three issue alert rules, each emailing the owner.

- **Daily** fires on any event for the two daily lines below, with an action interval of one day.
- **Hourly** fires on any event for the remaining lines, with an action interval of one hour.
  Exclude the daily lines and add a **message does not start with** filter for
  `First paid subscription from a US organisation on`.
- **First paid US subscription** uses the **A new issue is created** trigger, the
  production `API_HOST` as its environment, and a **message starts with** filter for
  `First paid subscription from a US organisation on`. Set the action to email the owner.
  Events with the `first-us-subscription-payment` fingerprint share one issue, including retries.

Before enabling production payments (sc-127564), inspect the saved rule settings and
verify email delivery with a different message and fingerprint. Keep the first paid US
subscription event out of the production project during testing. A test event with its
fixed fingerprint would create the issue early, so the real payment could join that issue
without triggering an email.

| Story     | The line's message                                                                                                                                                                                                                                                                                                                                             | Alert                         |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| sc-117    | `The revoked-session list is unreachable; ended sessions last until their access tokens expire` (`RevokedSessions::UNREACHABLE`), on every signed-in request while Redis is down                                                                                                                                                                               | within 5 minutes, then hourly |
| sc-4332   | `Email bounces are at …` / `Email complaints are at …`, from the hourly `app:mail:check-rates` (over 2% bounces or 0.08% complaints in 24 hours)                                                                                                                                                                                                               | within 5 minutes, then hourly |
| sc-104    | `Notifications have stopped: …`, `Notifications are behind: …`, `Notifications are failing: …`, from `app:notifications:check` every minute                                                                                                                                                                                                                    | within 5 minutes, then hourly |
| sc-45470  | `Meta refused a WhatsApp message for the account's payment (131042).`                                                                                                                                                                                                                                                                                          | within 5 minutes, then daily  |
| sc-46367  | `WhatsAppSubsidy::CAP_REACHED`, with the month and its USD total in its context, once in a month                                                                                                                                                                                                                                                               | within 5 minutes, then hourly |
| sc-30204  | `The database backup of <date> failed: …`, `The database backup of <date> is … bytes, less than half of the previous one (…)`, `No database backup for <date> is in the bucket by 06:00 UTC` and `No database backup could be found for <date> by 06:00 UTC: …`, from the `backup` container                                                                   | within 5 minutes, then hourly |
| sc-80876  | `Anthropic refused an assistant request: the workspace's monthly spend limit is reached.`                                                                                                                                                                                                                                                                      | within 5 minutes, then daily  |
| sc-80876  | `Anthropic refused an assistant request: the organisation's monthly usage cap for its tier is reached.`                                                                                                                                                                                                                                                        | within 5 minutes, then hourly |
| sc-80909  | `The assistant's spend today is far above normal.`, with the UTC day, its total and the seven-day mean in USD in its context, on every hourly run of `app:assistant-spend:check` while the day is above both figures (USD 100, and three times the mean of the seven days before)                                                                              | within 5 minutes, then hourly |
| sc-150600 | `People in Nigeria on guest lists are at <count>; at 200 Soirely Ltd is of major importance to the NDPC (sc-127912).`, from `app:people-in-nigeria:count` every Monday at 08:00 UTC, at 150 or more distinct `+234` guest mobiles                                                                                                                              | within 5 minutes, then hourly |
| sc-158866 | `Soirely has <organisations> organisations and <contracts> contracts in <country code>; [legal] reads its law before more are sold there (sc-127912).`, from `app:organisations-by-country:count` every Monday at 08:00 UTC, for a billing country outside `services/api/config/legal/countries-read.yaml` with 5 or more organisations or 1 or more contracts | within 5 minutes, then hourly |
| sc-201645 | `First paid subscription from a US organisation on <YYYY-MM-DD> (UTC). See sc-201497.`                                                                                                                                                                                                                                                                         | Once on issue creation        |
| —         | every other `critical` line, such as `Billing reconciliation: …` and `An organisation's storage is above twice its included amount: …`                                                                                                                                                                                                                         | within 5 minutes, then hourly |

### How long a log line is kept

**30 days, or sooner when the journal reaches 3 GB for all containers together, and no line is
dropped when it arrives.** Every container logs through Docker's `journald` driver
(`x-logging` in `deploy/compose.yaml`), into the host's journal, which deletes a line
`MaxRetentionSec=30day` after it was written. The host's journal must hold four settings,
in `/etc/systemd/journald.conf.d/soirely.conf`:

```ini
[Journal]
Storage=persistent
MaxRetentionSec=30day
SystemMaxUse=3G
RateLimitIntervalSec=0
```

`deploy/preflight.sh` reads the merged configuration (`systemd-analyze cat-config
systemd/journald.conf`) and refuses to deploy on a host with no journald, or without any of
the four, naming the one missing. Without the last, journald would drop part of a flood;
a flood from one container can still push another's older lines out before their 30 days,
which the 3 GB cap allows. `docker compose logs <service>` reads the journal, so it shows
the last 30 days. Caddy keeps no access log. The Privacy notice's "Server logs" row says
"30 days" and nothing else; change both together. Local stacks (`compose.yaml`) keep Docker's
own log files: they are not deployed.

To prove it on a QA stack (it deletes the host's other old lines too), with the step journald
runs itself, `journalctl --vacuum-time=30d`, at a shorter age, since a line cannot be dated 31
days back: log a marker from a container, `sudo journalctl --rotate` (vacuum deletes only
archived files), wait five seconds, log a second marker, then `sudo journalctl --vacuum-time=3s`.
`docker compose -p soirely logs api` then lacks the first marker and shows the second. The
four settings check is covered in CI by `scripts/deploy-preflight.test.mjs`.

### The whole log, to Axiom

**Off.** `AXIOM_ENABLED=false` in every environment today: nothing is shipped, and the
journal is the only copy of the lines below `critical`. Turned on, the `log-shipper` container
(Vector, `deploy/log-shipper/vector.yaml`) sends every line that `api`,
`notification-worker`, `service-heartbeat`, `scheduler` and `backup` (of project `soirely`)
write, at every level, to `AXIOM_URL` with `AXIOM_TOKEN`. It reads the host's journal,
mounted read-only (`/var/log/journal`, `/run/log/journal`), filtered to those five containers
by the labels `x-logging` writes into each entry: it runs only while Axiom is on, and keeps
no access to Docker itself, nor to any container's environment.

To turn it on, once the owner approves the spend, a professional has signed off
Axiom's processor terms, **and the Privacy notice has Axiom's row back, with its region
(EU Central 1) and its retention**: do not start the shipper before all three. **The first start sends what is already logged**: the shipper
reads the journal from its oldest line, across every boot of the host, so it sends every line of the five containers
still in the journal, written before the approval (up to 30 days of them), on top of the
month's own lines. Its checkpoints stay in the `log-shipper-data` volume, so turning it off
and on again sends every line written while it was off, as long as the journal still holds it.

1. Create the Axiom organisation with **EU Central 1** as its default edge, then a dataset
   named `soirely` and an API token that may ingest into it.
2. In `deploy/.env`: `AXIOM_ENABLED=true`, `AXIOM_TOKEN=<the token>`, and `AXIOM_URL` left
   at `https://eu-central-1.aws.edge.axiom.co/v1/ingest/soirely`.
3. `deploy/deploy.sh <sha>`. The pre-flight refuses `true` without a token, and the deploy
   starts the shipper.
4. Force a `critical` line (stop `redis` and make one signed-in request, then start it)
   and find it in the dataset in Axiom.

Setting `AXIOM_ENABLED=false` and deploying again removes the shipper.

#### Proving the shipper

On a QA server, without Axiom, against the stand-in that records what it is sent:

```sh
c=(docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yaml)
# deploy/.env: AXIOM_ENABLED=true, AXIOM_TOKEN=<any value>, AXIOM_URL=http://axiom-stand-in:8080/v1/ingest/soirely
"${c[@]}" --profile axiom-stand-in up -d axiom-stand-in
DEPLOY_SHA=<deployed sha> "${c[@]}" --profile axiom up -d log-shipper
start=$(date -u +%FT%TZ)
# five minutes or more, forcing a critical line from api on the way; then, a minute later:
end=$(date -u -d '-1 minute' +%FT%TZ)
for s in api notification-worker service-heartbeat scheduler backup; do
  id=$(DEPLOY_SHA=<deployed sha> "${c[@]}" ps -aq "$s")
  { docker logs --since "$start" --until "$end" "$id" 2>/dev/null
    docker logs --since "$start" --until "$end" "$id" 2>&1 >/dev/null; } \
    | "${c[@]}" --profile axiom-stand-in exec -T axiom-stand-in python /stand-in.py check "$s"
done
```

Each stream is read on its own: in a merged view a line over 16 KiB, written while the other
stream writes, shows in two pieces, though the shipper sent it whole. Each `check` prints the
lines the record lacks and `<container>: N of N lines received; 0 without the token`, and exits
non-zero otherwise. `backup` writes nothing between its nightly runs, so run
`"${c[@]}" restart backup` within the window: supercronic's start lines are its lines. Then set
`AXIOM_ENABLED=false` again, deploy, and
`"${c[@]}" --profile axiom-stand-in rm --stop --force axiom-stand-in`.

## Backups

The whole database, every night at **04:00 UTC**, after the last nightly prune in
`services/api/config/crontab` (sc-30204). A backup is beyond use: nothing reads one but
a restore of the environment it was taken from. No report, export or test is made from
one, and none is restored to the QA stack or a local stack.

- **Encrypted on the server** with [age](https://age-encryption.org) to `BACKUP_RECIPIENT`,
  the public half of the backup key, before it leaves. The identity that opens it is in
  the production secret store and never on the server or in the bucket.
- **Its own bucket**, in sc-558's account and region, made by `deploy/backup/bucket.sh`
  with all four block-public-access settings, encryption at rest, and the one lifecycle
  rule in `deploy/backup/lifecycle.json`: each backup is deleted 35 days after it was
  taken. Versioning is never on, and an old version or an unfinished upload goes in a day.
  Run it once per environment, with credentials that may administer the bucket:

  ```sh
  docker run --rm --env-file <admin env> -e BACKUP_BUCKET=… -e BACKUP_REGION=… soirely-backup:<sha> /backup/bucket.sh
  ```

- **Named `<YYYY-MM-DD>.dump.age`**, written once: the upload refuses a key already there.
- **Credentials.** The backup job's list the bucket and write a new backup; they cannot
  read, overwrite or delete one. They are kept in the production secret store, and in
  `deploy/backup.env` on the server (mode 600). The API's cannot reach the bucket.
  The restore credentials and the backup identity are in the production secret store,
  held by the owner and ops; they are brought to the server for a restore and taken away
  after it. sc-558 creates all three and shows the refusals in production.

### Restoring

```sh
RESTORE_KEY=… RESTORE_SECRET=… deploy/restore.sh <YYYY-MM-DD> <identity file>
```

1. Fetches that night's backup and checks it opens with the identity. Nothing has
   closed yet, so a missing or unreadable backup changes nothing.
2. Stops `proxy`, `api`, `notification-worker`, `service-heartbeat`, `scheduler` and `backup`: no request is
   served from here until the last step.
3. Drops the database and restores the backup into a new one.
4. Runs the migrations, then `app:replay-deletions`, then every `app:prune-*` and `app:erase-*` in
   `services/api/config/crontab`, read from the API image about to serve, so nothing whose window has closed
   (sc-3592, sc-68), no guest or staff contact whose erasure is due and no audit entry past its 365 days
   (sc-206776) is served again. Then
   `app:replay-guest-erasures` and `app:replay-staffing-erasures`.
5. Starts what it stopped and waits for every health check.

A step that fails stops the script with the API still closed, and says so. An entry under
`deletions/`, `guest-erasures/` or `staffing-erasures/` that its replay
cannot read (not JSON, or a field missing or of the wrong kind) stops step 4: the replay reads
its whole record first, logs every such entry by its full key, replays nothing from that record,
and exits non-zero, so the API stays closed until a person has looked at each named entry and
the restore is run again (sc-159352).

The record of deletions and erasures is kept in the private bucket, outside the database. It
holds ids and times, and each event's total hours worked where the run kept it, never a name
or a contact. Only a restore replays it; the scheduler
does not. An entry under `deletions/` is kept 40 days, so none goes before the last backup it
covers, and `app:prune-deletion-records` discards it then, every night. One under
`guest-erasures/` is kept 40 days too, and `app:prune-erasure-records` discards it, every
night, as `app:prune-staffing-records` does one under `staffing-erasures/`. An entry either discard cannot read cannot be dated, so it is left where it is and
logged by its key at error level, and the rest are discarded as usual. It covers:

| What                                                               | Under                | Step 4 replays it with         |
| ------------------------------------------------------------------ | -------------------- | ------------------------------ |
| An organisation deleted in **Settings** > **Organisation** (sc-68) | `deletions/`         | `app:replay-deletions`         |
| An organisation Soirely closed (sc-156089)                         | `deletions/`         | `app:replay-deletions`         |
| An event deleted with **Delete event…** (sc-3592)                  | `deletions/`         | `app:replay-deletions`         |
| An enquiry an Owner or Admin deleted (sc-31235)                    | `deletions/`         | `app:replay-deletions`         |
| A guest taken off a list (sc-3774)                                 | `deletions/`         | `app:replay-deletions`         |
| A companion removed by editing their guest (sc-156285)             | `deletions/`         | `app:replay-deletions`         |
| A team invitation erased unaccepted, with its emails (sc-206888)   | `deletions/`         | `app:replay-deletions`         |
| A worker taken off an event's staff list (sc-207430)               | `deletions/`         | `app:replay-deletions`         |
| An **Export all data** archive once downloaded (sc-209171)         | `deletions/`         | `app:replay-deletions`         |
| A guest's **Export their data** ZIP once downloaded (sc-218116)    | `deletions/`         | `app:replay-deletions`         |
| A guest erased on request or by retention (sc-30193, sc-30194)     | `guest-erasures/`    | `app:replay-guest-erasures`    |
| An event's staffing, service or door names (sc-210692)             | `staffing-erasures/` | `app:replay-staffing-erasures` |

`app:replay-deletions` (sc-156088) leaves each thing as its latest entry says it stood. An
organisation, an event or a guest is deleted again at its original time, so its restore
deadline, its purge and its erasure are the ones it had. One that support restored, or a host
put back with Undo, stays put back, which is why the replay runs before any prune. An entry
for something the backup does not hold is skipped.

`app:replay-guest-erasures` also ends every **Export their data** ZIP covering a guest it erases
(sc-218116), so its link is refused before the API reopens. Its file goes at the next
`app:prune-prepared-exports`.

A deletion reaches the bucket as soon as it has been answered. One the bucket refused waits in
`unsent_deletions`, and the scheduler tries it again every five minutes
(`app:deletions:send-unsent`).

### Rehearsed

| Date        | Stack                                                                       | Backup            | Restore took                     |
| ----------- | --------------------------------------------------------------------------- | ----------------- | -------------------------------- |
| 23 Nov 2026 | the QA stack (`soirely-qa`) at main 44f2772, its localstack                 | 286 kB, encrypted | 312 s                            |
| 23 Nov 2026 | the ops stack (`soirely-ops`) at 20561c5, its localstack                    | 284 kB, encrypted | 152 s                            |
| 23 Nov 2026 | the QA stack (`soirely-qa3`) at main 9069ada (with 97b11b1), its localstack | 288 kB, encrypted | 44 s (41 s, 41 s on two re-runs) |

Each taken from that stack's own backup. At 20561c5 the script reads the services to close
once, and the API answered nothing from close to open; at 9069ada `/api/health` answered 000 on every half-second poll from closing to opening, on all three runs. A guest renamed after the backup came back with the
name the backup held, and a guest added after it was gone. Every `app:prune-*` and
`app:erase-*` in the crontab ran before the API opened, and it answered `/api/health`.

To rehearse again, use the same commands with the stack named. Make a throwaway key
with `age-keygen` (it is in the backup image), then:

```sh
docker build -t soirely-backup:rehearsal deploy/backup
# backup.env for the stack: its localstack (http://storage:4566) and keys, PGHOST=postgres and its database user,
# with the password the API connects with (its DATABASE_URL), which can differ from the stack's .env
docker run --rm --network soirely-qa_default --env-file backup.env soirely-backup:rehearsal /backup/bucket.sh
docker run --rm --network soirely-qa_default --env-file backup.env soirely-backup:rehearsal /backup/backup.sh
RESTORE_KEY=… RESTORE_SECRET=… RESTORE_PROJECT=soirely-qa RESTORE_COMPOSE_FILE=../soirely-qa/compose.yaml \
  RESTORE_IMAGE=soirely-backup:rehearsal BACKUP_BUCKET=… BACKUP_REGION=… BACKUP_ENDPOINT=http://storage:4566 \
  deploy/restore.sh <today> <identity file>
```

The identity file must be under a path Docker can mount (on Docker Desktop, not `/tmp`).

A QA stack on the shared Postgres (`soirely-shared`) has no `postgres` service of its own, so
the commands above do not fit it: `deploy/restore.sh` closes the API and then fails at
"Replacing the database", where it runs `compose exec postgres`, and the API stays closed.
Nothing is restored into the shared database. Rehearse on such a stack with a rendered
compose file that gives the project a throwaway `postgres`, and name it in `RESTORE_COMPOSE_FILE`:

1. Render from the base file only, `docker compose -p <project> -f compose.yaml config`. Without
   `-f compose.yaml` the stack's `.env` adds the shared-stack file, which keeps the services on
   the `soirely-shared-testers` network, where the shared server also answers to `postgres`.
2. In the rendered file change `DATABASE_URL` on every service that has one (`api`,
   `notification-worker`, `service-heartbeat`, and `scheduler` if its profile is on): the restore
   starts each it finds again at the end. The host stays `postgres`; the user, password and
   database become the rendered `postgres` service's `POSTGRES_USER`, `POSTGRES_PASSWORD` and
   `POSTGRES_DB` (the throwaway is made with those, `soirely` by default), not the shared
   stack's `soirely_<name>` ones, or the migrations cannot sign in. Give the `postgres` volume a throwaway name too.
3. Take the backup from the shared server first: run `backup.sh` as
   usual with a second network, `--network soirely-shared-testers`, added to the project's own
   (which reaches `storage`), and with PGUSER, PGPASSWORD and PGDATABASE from the stack's
   `DATABASE_URL`. `bucket.sh` keeps the one network. Then start the throwaway with
   `docker compose -p <project> -f <rendered file> up -d --wait postgres`; `restore.sh` does not.
4. Afterwards remove the throwaway `postgres` container first, so the name `postgres` has one
   server behind it, then put the stack back with a plain `docker compose up -d`, then remove the
   throwaway volume.

## Writing the scripts

- Never pipe a command into `grep -q` under `set -o pipefail`. `grep -q` exits at its
  first match, the command writing into it dies of a broken pipe, and the pipeline
  fails though the line was there, on some runs and not others. Read the output once
  into a variable and match it in bash (`deploy/restore.sh`, the services it closes).
- Under `set -u`, bash 3.2 (macOS) treats `"${list[*]}"` of an empty array as unbound.
  Refuse the empty case before using the list.

## The first deploy's pre-flight

Each line of sc-1612, ticked on the first deploy:

- [ ] `deploy/preflight.sh` passes, every line `ok`.
- [ ] The migrations ran in the deploy's output before the containers were replaced.
- [ ] `docker compose -p soirely logs scheduler` shows `app:two-factor-recovery:expire`
      running every 5 minutes.
- [ ] An assistant seating request (`POST /api/assistant/events/{id}/chat`) that takes over 60 s
      comes back, and a slow request on any other route ends at 60 s.
- [ ] The "nobody can confirm this" screen names this environment's `SUPPORT_EMAIL`.
- [ ] A test webhook from the mail provider is recorded.
- [x] Each alert above fires on a forced failure in a non-production environment
      (sc-86645, each result recorded on the story).
- [ ] `deploy/storage/buckets.sh` has made the private and the public bucket, `api-user.sh` the
      API's user, and `budget.sh` the spend alarm, each printing its settings back
      (`docs/ops/storage-credentials.md`).
- [ ] The storage smoke test in `docs/ops/storage-credentials.md` passes.
- [ ] `deploy/backup/bucket.sh` has made the backup bucket, and its settings print back as above.
- [ ] After the first night, `docker compose -p soirely logs backup` shows the backup and the 06:00 check finding it.

## Image retention (sc-219422)

The registry keeps, per image (soirely-api, soirely-web, soirely-render), the tags of:

1. the three newest main commits whose api, web and render are all published (a complete set);
2. every environment's running SHA, read from the image tag of the running api container (`docker inspect`). The checkout's `HEAD` is not proof: a failed pull can leave the checkout on the attempted SHA while the old containers keep serving;
3. every environment's previous SHA from its deploy record (below), the healthy SHA that the running one replaced.

### The deploy record

Each server keeps `deploy/.healthy-shas` (git-ignored, beside `.env`; `deploy/healthy.sh show` prints it): `current=<full sha>` and `previous=<full sha>`. `deploy/deploy.sh` writes it as its last step, only after the final `up -d --wait` has passed, so a deploy that fails at the pull, the migrations or a health check leaves it untouched. A rollback is a deploy, so it records the restored SHA as `current` and the SHA it replaced as `previous`. Redeploying `current` changes nothing, so `previous` stays the last distinct healthy SHA. The file is replaced atomically.

**Verifying before a prune**, on each server: the running SHA is the tag of the running api container (`docker inspect --format '{{.Config.Image}}' $(docker compose -p soirely ps -q api)`); it must equal `current` in the record, and `previous` must be present. If either is missing or they disagree, that environment's protected SHAs are unknown: **defer pruning**.

**A host with no record** (first deploy after this change): confirm the stack is healthy (`docker compose -p soirely ps` all healthy) and that the running api tag is the SHA to record, then `deploy/healthy.sh record <that full sha>`. That sets `current` only; `previous` exists after the next successful deploy of a different SHA, and until then pruning is deferred for that environment.

A deploy with `DEPLOY_REGISTRY` set that cannot pull an image exits naming the image and changes nothing; it never falls back to a host build. Rollback is `deploy/deploy.sh <older published sha>`.

### Publishing images

The Images workflow runs only by hand: **Actions → Images → Run workflow**, or `gh workflow run images.yml -f sha=<full 40-character sha>`. A push, merge or schedule publishes nothing. Its first job rejects, before anything is built or pushed, a `sha` that is not 40 lowercase hex characters, is not a commit, or is not an ancestor of `origin/main`. Then it builds the api, web and render images from that commit and pushes them tagged with it; the digests are in the run summary. GitHub only lists a manually run workflow once its file is on the default branch, so it cannot be run from this PR's branch. **Publishing stays off until the account allowances and revised forecast are on sc-219422 and any projected new paid cost has the owner's approval.**

### Usage forecast (30 Dec 2026, estimated; nothing published)

Assumptions, from the repository and a local image listing, not from a publish:

- **Pushes to main**: 4,008 first-parent commits in the last 30 days (1,384 in the last 14), about 100 a day, so about 3,000 a month. The workflow does not run on them: it runs only when Ops starts it for a chosen SHA, so this is the volume it would have had on every push.
- **CI time per push**: three parallel jobs. Warm layer cache (gha): about 3 to 4 job-minutes in all; cold (a composer.lock or Dockerfile change, where PHP extensions compile for about 2 minutes): about 9. Taking 4 as typical, **about 12,000 job-minutes a month**, up to about 27,000 if every push were cold. These are guesses from the PR workflow's comments; no timing of this workflow exists yet.
- **Compressed size per set**: local uncompressed sizes are api 1.86 GB, render 1.07 GB, web 94 MB (the api figure is the `latest` tag, which may be the dev target). Compressed at about 0.4 of that: api about 0.75 GB, render about 0.45 GB, web about 0.04 GB, so **about 1.2 GB a set**.
- **Retained storage**: 3 newest complete sets plus a running and a previous SHA per environment. With 3 environments that is up to 9 sets: **about 11 GB with no layer sharing, 3 to 5 GB with it** (base and vendor layers repeat between SHAs).
- **Churn (superseded push model, not the plan)**: had every push been built, about 3,000 sets a month would need a daily prune, or storage would grow by up to about 3.6 TB a month before sharing. Under manual dispatch the expected churn is about 5 sets a month.

Expected use: about 5 manually selected builds a month (one per deploy Ops is asked for), so **about 25 to 50 CI job-minutes a month**: 4 warm to 9 cold job-minutes per build, plus 1 billed minute for the SHA validation job per run, and the same 3 to 5 GB retained. For comparison, at 100 pushes a day, building on every main push would need about 12,000 minutes a month, several times the 2,000 to 3,000 a private repository usually includes (to be confirmed against the account). Decided (pm, 30 Dec 2026): manual dispatch for a chosen SHA, no push or schedule trigger.

Still to add: the account's included CI minutes and registry storage (owner to supply or grant billing read access), then measured minutes, compressed sizes and the revised estimate after the approved QA publish.

Before enabling publishing: record the account's CI minutes and GHCR storage allowances and the expected monthly usage (including retained images) on sc-219422, and get the owner's approval for any new paid cost. The QA deploy needs the owner's go-ahead noted in the PR.
