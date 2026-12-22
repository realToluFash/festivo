# Billing credentials

The runbook for Paddle's settings in production (sc-159404). Paddle is the merchant of record.
Locally and on QA the API is answered by the Smocker Paddle mock (sc-117564): no account, no
key. This page holds no value.

**Production never talks to Paddle's sandbox, and billing may be off.** Taking money is not a
release gate (sc-134204), so a production deploy may leave all four settings empty. It may
not set some of them, or set sandbox ones: the pre-flight refuses both.

## The four settings

| Variable                | Who makes it                                                               | What it is                                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `PADDLE_API_BASE`       | ops                                                                        | `https://api.paddle.com` in production, or empty when billing is off                                                        |
| `PADDLE_API_KEY`        | owner, in the live Paddle seller account (Developer tools, Authentication) | a server-side API key; the API sends with it                                                                                |
| `PADDLE_WEBHOOK_SECRET` | owner, in the live Paddle seller account (Developer tools, Notifications)  | the secret of the notification destination below; the API checks each webhook's signature with it                           |
| `PADDLE_CLIENT_TOKEN`   | owner, in the live Paddle seller account (Developer tools, Authentication) | a client-side token, passed to the web as `SOIRELY_PADDLE_CLIENT_TOKEN`; a `test_` token is Paddle's sandbox and is refused |

The notification destination is a webhook destination whose URL is
`https://<API_HOST>/api/webhooks/paddle`, subscribed to the subscription, transaction and
adjustment events the API reads. Its secret is `PADDLE_WEBHOOK_SECRET`.
On production, choose **Platform** as the destination's usage type so Paddle sends only real
events. Keep simulations on a separate destination and secret.

No value goes into the repository, a log, a comment or a ticket; name them by variable only.
The live values are set in the production secret store when production exists (sc-127564).

## What the pre-flight does on production (`DEPLOY_KIND` empty)

- All four empty: passes, and prints that billing is off. The web's `Content-Security-Policy`
  then names no `paddle.com` host and the API sends no request to Paddle.
- All four set to live values: passes, and prints that billing is on, against
  `https://api.paddle.com`.
- `PADDLE_API_BASE` is the sandbox, or anything but `https://api.paddle.com`; the client
  token starts with `test_`; or one to three of the four are set: `FAIL`, and the deploy stops.

A QA deploy may leave all four empty, and the pre-flight lists billing among the channels it
found off. It is not refused sandbox values.

## First paid US subscription

The first positive, captured payment for a US organisation's paid subscription triggers an
alert to the owner's existing Sentry issue-alert destination (sc-201645). The message carries
the UTC capture date, the code US and the reference to sc-201497. The owner posts the date and
country on sc-201497 and tags Business and Ops. Business records the date and Ops starts US
SMS setup under that story.

- Before enabling this in production, set the Sentry alert for the
  `first-us-subscription-payment` issue using the [deployment runbook's issue alert rules](../../deploy/README.md#alerts-on).
- If the qualifying payment is already recorded on sc-201497, apply the migration and run
  `php bin/console app:billing:first-us-subscription-alert --handled` before starting the
  new API and scheduler. The command can be run again safely.
- A failed delivery stays pending with the original capture date. The scheduler retries
  every minute. To retry from the API container, run
  `php bin/console app:billing:first-us-subscription-alert`. It exits nonzero when an attempt
  fails.

### Verify on the QA stack

Use a fresh disposable QA database and isolated signed Paddle fixtures. The QA environment
generator sets `DEPLOY_KIND=qa`. Use the sandbox or Smocker Paddle API base. Captures are
written to the `billing_alert_capture` channel in the local stack's `services/api/var/log/dev-*.log`.
Use your tester's `--tester` value when running the harness commands below.

1. From the QA worktree, pause capture with
   `docker compose exec -T api touch /app/var/pause-billing-alert-capture`.
2. Submit a positive payment for an organisation recorded as US with
   `node scripts/qa-env.mjs paddle transaction.completed ORG=<US organisation ID> PLAN=solo`.
   Verify the webhook succeeds and the subscription payment is applied. Check there is no
   captured alert and record the pending row's UTC payment date with
   `docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT payment_date, handled FROM first_us_subscription_alerts"'`.
   The row should show `handled = false`.
3. Restore capture with `docker compose exec -T api rm /app/var/pause-billing-alert-capture`.
   Start the scheduler with `node scripts/qa-env.mjs scheduler on` if it is off. After its
   next run, verify the log has one capture with the date recorded in step 2 and the row
   shows `handled = true`.
4. Replay the same payment notification and submit another qualifying payment. Verify
   there is still one capture. On a separate fresh database, run the `--handled` command
   before submitting a qualifying payment and verify there is no capture.

## Rotating

- **`PADDLE_API_KEY`**: the owner makes a new key in Paddle, ops replaces the value in the
  secret store and deploys, then the owner revokes the old key. Rotate on a leak or when
  someone who has seen it leaves. Between the deploy and the revoke both keys work.
- **`PADDLE_WEBHOOK_SECRET`**: the secret belongs to the destination. Paddle can rotate it
  in the destination's page; the new secret takes effect at once, so webhooks fail their
  signature check until ops deploys it. Keep the gap short, and ask Paddle to resend the
  events missed in it.
- **`PADDLE_CLIENT_TOKEN`**: the owner makes a new token, ops replaces the value and
  deploys the web, then the owner revokes the old one. Not a secret, but rotated on the
  same occasions.
- **`PADDLE_API_BASE`**: never rotated.
