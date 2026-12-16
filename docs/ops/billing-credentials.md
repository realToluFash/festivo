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
