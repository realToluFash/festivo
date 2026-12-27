# Assistant credentials

The runbook for the Anthropic key the assistant calls in production (sc-80876). The local
and QA stacks and the test suite run `ASSISTANT_PROVIDER=scripted`, which calls nothing, and
never hold a real key. The one exception is the owner's test key, below.

## The account

An Anthropic organisation owned by the company, never a personal account. The owner is its
only administrator until the public release, which needs a second one (sc-127742); the owner
says on sc-80876 when the second is added.

A workspace for production only, holding one API key that only the production API uses. Any
other environment that calls the real provider has its own workspace and its own key, and
never borrows production's.

## The variables

| Variable               | Who makes it | Who may rotate it | Where it lives                                       |
| ---------------------- | ------------ | ----------------- | ---------------------------------------------------- |
| `ASSISTANT_API_KEY`    | owner        | owner             | the production secret store, and nowhere else        |
| `ASSISTANT_PROVIDER`   | ops          | –                 | `anthropic` in `deploy/.env`                         |
| `ASSISTANT_MAX_TOKENS` | ops          | –                 | `deploy/.env`, set explicitly: `16000`               |
| `ASSISTANT_ENABLED`    | ops          | –                 | `deploy/.env`: `true`, or `false` if counsel says no |

All four are listed in `deploy/env.example`. The owner hands the key to ops for the secret
store. It never goes into the repository, an image, a web or app bundle, a log, a comment or
a ticket; name it by variable only. With `ASSISTANT_ENABLED=false` or no key, the API answers
`503 assistant_unavailable` and calls nothing.

**The key was made on:** not yet. The owner writes the date here when it is.

## The test key

A second key, apart from production's, for sc-3986's evaluation run
(`just assistant-eval <context>`) and nothing else (sc-5344, decided 9 Dec).

- **Whose:** the owner's own Anthropic account, not the company organisation. It is not
  production's key, and the DPA in sc-5344's AC does not attach to it. It moves to a workspace
  of the company's once Soirely Ltd exists (sc-134204).
- **Who reads it:** only the evaluation run, and only on invented fixtures, never guest data.
- **Where it sits:** `~/.config/soirely/assistant-test.key` on the owner's machine, mode 600,
  one line. sc-3986 owns the wiring and reads the file itself; the key is never `export`ed
  in a shell, where `docker compose` would pass `ASSISTANT_API_KEY` on into a container. `just
assistant-eval` reads the file and hands the key to the API container on standard input,
  for that one command.
- **Where it never goes:** any `.env`, compose file, image, CI secret, log, comment or ticket.
  Every stack (local, QA, the demo) and every suite, CI included, stays
  `ASSISTANT_PROVIDER=scripted` with no key. QA calls nothing.
- **Spend:** drawn from the owner's API credit; the key's workspace has a monthly limit at or
  below it. One evaluation run is one context's set of at least 10 questions.
  Two caps can stop a run, and neither is retried. The workspace limit is recognised by its
  message, "You have reached your specified workspace API usage limits"; the owner raises that
  limit, then runs again. The organisation tier's cap refuses with `enforced_spend_limit_reached`;
  a higher workspace limit does not clear it, only a higher tier does (see below).

## Rotating the key

A new key goes live before the old one is revoked, so no request finds no key.

1. In Anthropic's console, in the production workspace, the owner creates a new key.
2. Ops replaces `ASSISTANT_API_KEY` in the production secret store and deploys the API.
3. Ask the assistant a question on an event in production, and see the answer in the
   production workspace's usage under the new key.
4. Only then, the owner revokes the old key in the console.
5. The owner writes the new key's date above.

Rotate at once when the key is known or suspected to have leaked, and when anyone who held it
leaves.

## The spend limit

The production workspace has a **monthly spend limit of USD 1,500**, and the owner is emailed
when the month's spend passes **USD 750**.

**The rule for changing it.** Each month the owner reads the previous month's spend on the
production workspace's **Cost** page in Anthropic's console, and sets the limit to three
times that, never below USD 1,500, with the email at half the limit. The console figure is
the one the limit is enforced against, so this rule reads it and not Soirely's own
`assistant_interactions` log.

The owner writes each month's reading here, dated:

| Date | Previous month's spend (USD) | New limit (USD) | Email at (USD) |
| ---- | ---------------------------- | --------------- | -------------- |
|      |                              | 1,500           | 750            |

**A day far above normal is caught the same day** (sc-80909). Every hour
`app:assistant-spend:check` adds up the current UTC day's spend from `assistant_interactions`,
cached prompt tokens included, at the rates in `App\AI\Evaluation\Price`. When the day is above
both **USD 100** and **three times the mean of the seven days before** (those with any use), it
writes the `critical` line `The assistant's spend today is far above normal.`, and Sentry
emails the owner (`deploy/README.md`). The line repeats every hour until the UTC day ends, also
after the fault is fixed or the assistant is switched off, because the day's total does not go
down (sc-215115). The check stops nothing and changes no limit. When the
email comes, the owner compares the day on the production workspace's **Cost** page. If it is a
fault, the owner has ops set `ASSISTANT_ENABLED=false` until it is fixed.

**At the limit** Anthropic refuses every request until the month ends or the limit is
raised. The API answers `503 assistant_unavailable`, the switched-off answer, never
`assistant_busy`, and writes one `critical` line,
`Anthropic refused an assistant request: the workspace's monthly spend limit is reached.`
(the alert is listed in `deploy/README.md`). Raising the limit in the console brings the
assistant back at once; nothing needs deploying.

**The tier's cap comes first if it is lower.** Anthropic also caps each organisation's
monthly spend by its usage tier (Start USD 500, Build USD 1,000, per
<https://platform.claude.com/docs/en/api/rate-limits>). The organisation must be on a tier
whose cap is above the workspace limit, or the workspace limit never fires. Every rise of
the workspace limit checks the tier in the console's **Limits** page first. If the tier's
cap is reached anyway, the API answers the same `503 assistant_unavailable` and writes the
`critical` line
`Anthropic refused an assistant request: the organisation's monthly usage cap for its tier is reached.`
The fix is a higher tier, not a higher workspace limit.

## The data terms

Under Anthropic's Commercial Terms, Anthropic may not train its models on what the API sends
and receives. Anthropic deletes API requests and responses from its systems within 30 days,
unless a zero-data-retention agreement says otherwise, the law requires longer, or a request
is flagged under its Usage Policy, when it may be kept for up to 2 years. Requests are
processed under Anthropic's Data Processing Addendum, outside Nigeria; whether that is lawful
under the NDPA 2023, ss. 41–43, is counsel's answer on sc-80876. If counsel says no,
production keeps `ASSISTANT_ENABLED=false`.

Zero data retention is enabled per organisation and is not inherited by a new one. When Soirely
Ltd's organisation exists, the owner asks Anthropic sales for it, and checks the status under
Console → Settings → Privacy Controls → Data retention before the gate on sc-5344 opens. It
does not cover the Batch API, the Files API, message threads, code execution, Managed Agents,
dynamic-filtering web tools or the Console's Workbench, so the assistant calls none of them
with guest data, and nobody pastes a real guest list into the Workbench.

Sources: <https://www.anthropic.com/legal/commercial-terms>,
<https://platform.claude.com/docs/en/manage-claude/api-and-data-retention>,
<https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-your-organizations-data>.

## Smoke test after the first deploy

1. As an organiser, ask the assistant a question on an event. The answer is the model's own,
   not one of `ScriptedAssistant`'s canned replies, and the owner sees the request in the
   production workspace's usage in the console.
2. The key's value is in none of: the repository (`git grep`), the API image
   (`docker run --rm <image> grep -r` over `/app`), the web bundle, the app bundle.
