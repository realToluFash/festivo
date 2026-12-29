#!/usr/bin/env bash
# Checks deploy/.env and deploy/secrets before a deploy, one line per check, and
# exits non-zero if any failed. deploy.sh runs it first; it changes nothing.
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
env_file="${DEPLOY_ENV_FILE:-$here/.env}"
backup_env_file="${BACKUP_ENV_FILE:-$here/backup.env}"
secrets_dir="${DEPLOY_SECRETS_DIR:-$here/secrets}"
failed=0

ok() { printf 'ok    %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; failed=1; }

# Keys left empty on purpose: empty means off, no limit, or a documented fallback.
optional=" PHP_MEMORY_LIMIT PHP_BUILD_MEMORY_LIMIT EXPO_ACCESS_TOKEN MINIMUM_APP_VERSION_IOS MINIMUM_APP_VERSION_ANDROID TERMS_EFFECTIVE_DATE PHONE_CODES_SMS_CLOSED_COUNTRIES EVENT_SMS_CLOSED_COUNTRIES PADDLE_REVIEW_ACCOUNT_IDS ENTERPRISE_OFFER_LAST_START SOIRELY_SCHEME CORS_EXPO_WEB_ORIGIN RP_HOST SOIRELY_ANDROID_CERT_SHA256 SOIRELY_APPLE_APP_ID DEPLOY_KIND INBOX_HOST INBOX_PASSWORD AXIOM_TOKEN OAUTH_GOOGLE_APP_CLIENT_ID PADDLE_API_BASE PADDLE_API_KEY PADDLE_WEBHOOK_SECRET PADDLE_CLIENT_TOKEN "

# The channels a QA deploy (DEPLOY_KIND=qa) may leave off, by leaving their keys empty (sc-127942).
channels="mail provider:MAIL_SES_IDENTITY_ARN MAIL_EVENTS_TOPIC_ARN MAIL_INBOUND_TOPIC_ARN MAIL_INBOUND_BUCKET
storage:STORAGE_ENDPOINT STORAGE_PUBLIC_ENDPOINT STORAGE_KEY STORAGE_SECRET STORAGE_BUCKET_PRIVATE STORAGE_BUCKET_PUBLIC STORAGE_REGION
SMS:SMS_CODES_ACCOUNT_SID SMS_CODES_API_KEY_SID SMS_CODES_API_KEY_SECRET SMS_CODES_AUTH_TOKEN SMS_CODES_FROM SMS_EVENTS_ACCOUNT_SID SMS_EVENTS_API_KEY_SID SMS_EVENTS_API_KEY_SECRET SMS_EVENTS_AUTH_TOKEN SMS_EVENTS_FROM SMS_ALPHANUMERIC_SENDERS
WhatsApp:WHATSAPP_PHONE_NUMBER_ID WHATSAPP_ACCESS_TOKEN WHATSAPP_APP_SECRET WHATSAPP_BUSINESS_ACCOUNT_ID WHATSAPP_PORTFOLIO_NUMBERS
Google sign-in:@OAUTH_GOOGLE_
Apple sign-in:@OAUTH_APPLE_
assistant:ASSISTANT_API_KEY
billing:PADDLE_API_BASE PADDLE_API_KEY PADDLE_WEBHOOK_SECRET PADDLE_CLIENT_TOKEN
address suggestions:ADDRESS_API_KEY
the list of Soirely's own organisations:SOIRELY_OWN_ORGANISATIONS"

# Values generated per environment, which must never come from the repository.
secrets="APP_SECRET MERCURE_PUBLISHER_KEY MERCURE_SUBSCRIBER_KEY JWT_PASSPHRASE TWO_FACTOR_KEY GUEST_COMPLAINT_KEY
POSTGRES_PASSWORD REDIS_PASSWORD INBOX_PASSWORD STORAGE_SECRET SMS_CODES_API_KEY_SECRET SMS_CODES_AUTH_TOKEN SMS_EVENTS_API_KEY_SECRET SMS_EVENTS_AUTH_TOKEN
WHATSAPP_ACCESS_TOKEN WHATSAPP_WEBHOOK_VERIFY_TOKEN WHATSAPP_APP_SECRET VAPID_PRIVATE_KEY
OAUTH_GOOGLE_WEB_CLIENT_SECRET OAUTH_APPLE_WEB_PRIVATE_KEY ASSISTANT_API_KEY AXIOM_TOKEN PADDLE_API_KEY PADDLE_WEBHOOK_SECRET"

# The keys of one channel's entry in $channels: its names, and each @PREFIX expanded from env.example.
keys_of_channel() {
  local key
  for key in ${1#*:}; do
    if [[ "$key" == @* ]]; then
      sed -nE "s/^(${key#@}[A-Z0-9_]*)=[[:space:]]*(#.*)?$/\1/p" "$here/env.example"
    else
      printf '%s\n' "$key"
    fi
  done
}

keys_of() { sed -nE 's/^([A-Z0-9_]+)=.*/\1/p' "$1"; }

# Compose reads `KEY=   # note` as the value "# note", where value_of reads it as empty.
comments_as_values() {
  local key
  for key in $(sed -nE 's/^([A-Z0-9_]+)=[[:space:]]+#.*/\1/p' "$1"); do
    fail "$key holds only a comment, which compose reads as its value: move the comment to its own line in $2"
  done
}

value_of() {
  local line
  line="$(grep -E "^$1=" "$env_file" | tail -n 1)"
  line="${line#*=}"
  case "$line" in
    \"*\") line="${line#\"}"; line="${line%\"}" ;;
    \'*\') line="${line#\'}"; line="${line%\'}" ;;
    *) line="$(printf '%s' "$line" | sed -E 's/[[:space:]]+#.*$//; s/[[:space:]]+$//')" ;;
  esac
  printf '%s' "$line"
}

if [ "${1:-}" = --kind ]; then
  value_of DEPLOY_KIND
  exit 0
fi
if [ "${1:-}" = --axiom ]; then
  value_of AXIOM_ENABLED
  exit 0
fi
# A QA deploy holds test data only, so it may run without a backup: with no backup.env, the
# backup container is not started. Production always has one, and the checks below refuse it missing.
if [ "${1:-}" = --backup ]; then
  if [ "$(value_of DEPLOY_KIND)" = qa ] && [ ! -f "$backup_env_file" ]; then echo off; else echo on; fi
  exit 0
fi

if [ ! -f "$env_file" ]; then
  fail "deploy/.env exists (copy deploy/env.example)"
  exit 1
fi
mode="$(stat -c %a "$env_file")"
[ "$mode" = 600 ] && ok "deploy/.env is readable by its owner only" || fail "deploy/.env is mode $mode, not 600"

# The keys a QA deploy may leave empty, from the channels above.
qa_off=" "
while IFS= read -r line; do
  for key in $(keys_of_channel "$line"); do qa_off+="$key "; done
done <<<"$channels"

kind="$(value_of DEPLOY_KIND)"
qa=0
if [ -z "$kind" ]; then
  ok "DEPLOY_KIND is empty: a production deploy"
elif [ "$kind" = qa ]; then
  qa=1
  ok "DEPLOY_KIND is qa: the paid channels may be off, and mail is caught in the inbox"
else
  fail "DEPLOY_KIND is '$kind': it accepts only 'qa', or empty for production"
fi

missing=0
for key in $(keys_of "$here/env.example"); do
  if ! grep -qE "^$key=" "$env_file"; then
    fail "$key is set"; missing=1
  elif [ -z "$(value_of "$key")" ] && [[ "$optional" != *" $key "* ]] && { [ "$qa" = 0 ] || [[ "$qa_off" != *" $key "* ]]; }; then
    fail "$key is not empty"; missing=1
  fi
done
[ "$missing" = 0 ] && ok "every variable in env.example is set"
comments_as_values "$env_file" deploy/.env

if [ "$qa" = 1 ]; then
  for key in INBOX_HOST INBOX_PASSWORD; do
    [ -n "$(value_of "$key")" ] && ok "$key is set, for the inbox" || fail "$key is empty: a QA deploy catches its mail in the inbox"
  done
  while IFS= read -r line; do
    off=1 name="${line%%:*}"
    for key in $(keys_of_channel "$line"); do
      [ -z "$(value_of "$key")" ] || off=0
    done
    [ "$off" = 1 ] && ok "$name is off (QA)"
  done <<<"$channels"
fi

is_calendar_date() {
  [[ "$1" =~ ^([0-9]{4})-([0-9]{2})-([0-9]{2})$ ]] || return 1
  local y=$((10#${BASH_REMATCH[1]})) m=$((10#${BASH_REMATCH[2]})) d=$((10#${BASH_REMATCH[3]}))
  local days=(0 31 28 31 30 31 30 31 31 30 31 30 31)
  (( y % 4 == 0 && (y % 100 != 0 || y % 400 == 0) )) && days[2]=29
  (( m >= 1 && m <= 12 && d >= 1 && d <= days[m] ))
}

# Empty holds the Enterprise offer back; the line is required so each deploy states its choice (sc-200199).
offer="$(value_of ENTERPRISE_OFFER_LAST_START)"
for flag in PADDLE_REVIEW_PREVIEW PUBLIC_EUR_PRICES PADDLE_CHECKOUT_ENABLED; do
  case "$(value_of "$flag")" in
    0|1) ;;
    *) fail "$flag must be 0 or 1" ;;
  esac
done

if [ "$(value_of PADDLE_REVIEW_PREVIEW)" = 1 ] && [ -n "$offer" ]; then
  fail "ENTERPRISE_OFFER_LAST_START must be empty during Paddle review preview"
elif [ -z "$offer" ]; then
  ok "ENTERPRISE_OFFER_LAST_START is empty: Pricing shows no Enterprise offer"
elif is_calendar_date "$offer"; then
  ok "ENTERPRISE_OFFER_LAST_START is $offer: Pricing shows the Enterprise offer to that date"
else
  fail "ENTERPRISE_OFFER_LAST_START is '$offer': it takes a real YYYY-MM-DD date, or empty to hold the offer back"
fi

# Billing is all four or none; production never talks to Paddle's sandbox (sc-159404).
paddle_keys="PADDLE_API_BASE PADDLE_API_KEY PADDLE_WEBHOOK_SECRET PADDLE_CLIENT_TOKEN"
if [ "$qa" = 0 ]; then
  paddle_set=0 paddle_empty=()
  for key in $paddle_keys; do
    if [ -n "$(value_of "$key")" ]; then paddle_set=$(( paddle_set + 1 )); else paddle_empty+=("$key"); fi
  done
  paddle_ok=1
  if [ "$(value_of PADDLE_API_BASE)" = https://sandbox-api.paddle.com ]; then
    fail "PADDLE_API_BASE is Paddle's sandbox: production bills against https://api.paddle.com or not at all"; paddle_ok=0
  elif [ -n "$(value_of PADDLE_API_BASE)" ] && [ "$(value_of PADDLE_API_BASE)" != https://api.paddle.com ]; then
    fail "PADDLE_API_BASE is not https://api.paddle.com"; paddle_ok=0
  fi
  if [[ "$(value_of PADDLE_CLIENT_TOKEN)" == test_* ]]; then
    fail "PADDLE_CLIENT_TOKEN starts with test_, which is Paddle's sandbox: use the live client-side token"; paddle_ok=0
  fi
  if [ "$paddle_set" != 0 ] && [ "$paddle_set" != 4 ]; then
    fail "billing is half set, and the four Paddle keys are all set or all empty; empty: ${paddle_empty[*]}"; paddle_ok=0
  fi
  if [ "$paddle_ok" = 1 ] && [ "$paddle_set" = 0 ]; then
    ok "billing is off: the four Paddle keys are empty"
  elif [ "$paddle_ok" = 1 ]; then
    ok "billing is on, against https://api.paddle.com"
  fi
fi

# No variable that nothing reads (sc-1612), MERCURE_JWT_SECRET among them.
for key in $(keys_of "$env_file"); do
  grep -qE "^$key=" "$here/env.example" || fail "$key is not in env.example: nothing reads it, so remove it"
done

if [ "$(git -C "$here" rev-parse --is-shallow-repository)" = true ]; then
  fail "the checkout has its whole history, to check secrets against (git fetch --unshallow)"
else
  leaked=0
  for key in $secrets; do
    value="$(value_of "$key")"
    [ -z "$value" ] && continue
    if [ -n "$(git -C "$here" log --all -S"$value" --format=%h -1)" ]; then
      fail "$key appears in the repository's history: generate a fresh one"; leaked=1
    fi
  done
  [ "$leaked" = 0 ] && ok "no secret appears in the repository's history"
fi

[ "$(value_of MERCURE_PUBLISHER_KEY)" != "$(value_of MERCURE_SUBSCRIBER_KEY)" ] \
  && ok "the Mercure publisher and subscriber keys differ" \
  || fail "MERCURE_PUBLISHER_KEY and MERCURE_SUBSCRIBER_KEY are the same value"

# lcobucci/jwt 5.7 refuses an HMAC key under 256 bits, which makes every live-screen token a 500 (sc-197564).
for key in MERCURE_PUBLISHER_KEY MERCURE_SUBSCRIBER_KEY; do
  value="$(value_of "$key")"
  [ "${#value}" -ge 32 ] && ok "$key is at least 32 bytes" || fail "$key is ${#value} bytes, under the 32 a signing key needs"
done

bytes="$(printf '%s' "$(value_of TWO_FACTOR_KEY)" | base64 -d 2>/dev/null | wc -c)"
[ "$bytes" = 32 ] && ok "TWO_FACTOR_KEY is 32 bytes, base64" || fail "TWO_FACTOR_KEY decodes to $bytes bytes, not 32"

[[ "$(value_of DATABASE_URL)" == *":$(value_of POSTGRES_PASSWORD)@"* ]] \
  && ok "DATABASE_URL carries POSTGRES_PASSWORD" \
  || fail "DATABASE_URL does not carry POSTGRES_PASSWORD"

# Critical lines go to Sentry on its EU region (sc-86645), which an organisation cannot change once created.
dsn="$(value_of SENTRY_DSN)"
if [[ "$dsn" =~ ^https://[0-9a-f]+@o[0-9]+\.ingest\.de\.sentry\.io/[0-9]+$ ]]; then
  ok "SENTRY_DSN is a project on Sentry's EU region"
elif [ -n "$dsn" ]; then
  fail "SENTRY_DSN is not a DSN on Sentry's EU region (https://<key>@o<n>.ingest.de.sentry.io/<project>)"
fi

# The whole log to Axiom, off until the owner turns it on (sc-86645).
case "$(value_of AXIOM_ENABLED)" in
  false) ok "AXIOM_ENABLED is false: the log is shipped nowhere" ;;
  true)
    if [ -z "$(value_of AXIOM_TOKEN)" ]; then
      fail "AXIOM_TOKEN is empty: AXIOM_ENABLED is true, so the log shipper needs it"
    elif [[ "$(value_of AXIOM_URL)" != http*://* ]]; then
      fail "AXIOM_URL is not an address: AXIOM_ENABLED is true, so the log shipper needs it"
    else
      ok "AXIOM_ENABLED is true: every line is shipped to $(value_of AXIOM_URL)"
    fi
    ;;
  *) fail "AXIOM_ENABLED is '$(value_of AXIOM_ENABLED)': it accepts only true or false" ;;
esac

# Logs go to the host's journal (sc-154706), which deletes every line 30 days after it is
# written. A host on journald's defaults keeps them with no time limit and drops part of a flood,
# so each setting is read as journald merges them (every drop-in), not from one file.
# JOURNALD_CONFIG_FILE stands in for that merged text in the tests.
if [ -n "${JOURNALD_CONFIG_FILE:-}" ]; then
  journal_config="$(cat "$JOURNALD_CONFIG_FILE" 2>/dev/null)"
elif command -v systemd-analyze >/dev/null 2>&1; then
  journal_config="$(systemd-analyze cat-config systemd/journald.conf 2>/dev/null)"
else
  journal_config=""
  fail "the host has no journald (systemd-analyze is missing): the containers log to its journal, which keeps 30 days"
fi

# The last value set for a journald key, as the merged configuration reads it.
journal_value() {
  printf '%s\n' "$journal_config" | sed -nE "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*([^#;[:space:]]*).*/\1/p" | tail -n 1
}

if [ -n "$journal_config" ]; then
  journal_ok=1
  case "$(journal_value MaxRetentionSec | tr '[:upper:]' '[:lower:]')" in
    30d|30day|30days) ;;
    *) fail "the journal lacks MaxRetentionSec=30day: set it in /etc/systemd/journald.conf.d, or lines are kept with no time limit"; journal_ok=0 ;;
  esac
  case "$(journal_value Storage | tr '[:upper:]' '[:lower:]')" in
    persistent) ;;
    *) fail "the journal lacks Storage=persistent: set it in /etc/systemd/journald.conf.d, or a reboot loses the logs"; journal_ok=0 ;;
  esac
  case "$(journal_value SystemMaxUse | tr '[:lower:]' '[:upper:]')" in
    3G|3072M) ;;
    *) fail "the journal lacks SystemMaxUse=3G: set it in /etc/systemd/journald.conf.d, or it can fill the disk"; journal_ok=0 ;;
  esac
  case "$(journal_value RateLimitIntervalSec)" in
    0|0s) ;;
    *) fail "the journal lacks RateLimitIntervalSec=0: set it in /etc/systemd/journald.conf.d, or a flood loses lines"; journal_ok=0 ;;
  esac
  [ "$journal_ok" = 1 ] && ok "the journal keeps 30 days, on disk, up to 3G, with no rate limit"
elif [ -n "${JOURNALD_CONFIG_FILE:-}" ] || command -v systemd-analyze >/dev/null 2>&1; then
  fail "the journal's configuration could not be read (systemd-analyze cat-config systemd/journald.conf printed nothing): the deploy cannot tell how long lines are kept"
fi

# Mail goes through Amazon SES in Ireland, and the API trusts only what SNS signs for the two topics
# named here (sc-218916). A QA deploy sends to Mailpit and may leave all four empty.
mail_ok=1 mail_set=0
mail_is() {
  local value
  value="$(value_of "$1")"
  [ -z "$value" ] && return
  mail_set=$(( mail_set + 1 ))
  [[ "$value" =~ $2 ]] || { fail "$1 is not $3"; mail_ok=0; }
}
mail_is MAIL_SES_IDENTITY_ARN '^arn:aws:ses:eu-west-1:[0-9]{12}:identity/[a-z0-9.-]+$' "an SES domain in eu-west-1 (arn:aws:ses:eu-west-1:<account>:identity/<domain>)"
mail_is MAIL_EVENTS_TOPIC_ARN '^arn:aws:sns:eu-west-1:[0-9]{12}:[A-Za-z0-9_-]+$' "an SNS topic in eu-west-1 (arn:aws:sns:eu-west-1:<account>:<topic>), so every delivery report would be refused"
mail_is MAIL_INBOUND_TOPIC_ARN '^arn:aws:sns:eu-west-1:[0-9]{12}:[A-Za-z0-9_-]+$' "an SNS topic in eu-west-1 (arn:aws:sns:eu-west-1:<account>:<topic>), so every guest's reply would be refused"
if [ "$mail_set" != 0 ] && [ "$(value_of MAIL_EVENTS_TOPIC_ARN)" = "$(value_of MAIL_INBOUND_TOPIC_ARN)" ]; then
  fail "MAIL_EVENTS_TOPIC_ARN and MAIL_INBOUND_TOPIC_ARN are the same topic"; mail_ok=0
fi
if [ "$qa" = 0 ] && ! [[ "$(value_of MAILER_DSN)" =~ ^ses\+api://[^:@/]+:[^:@/]+@default(\?region=eu-west-1)?$ ]]; then
  fail "MAILER_DSN is not SES in eu-west-1 (ses+api://<access key id>:<secret, URL-encoded>@default)"; mail_ok=0
fi
if [ "$mail_ok" = 1 ] && [ "$mail_set" = 0 ]; then
  ok "the mail provider's topics are empty: no webhook is accepted"
elif [ "$mail_ok" = 1 ]; then
  ok "mail goes through, and is reported by, Amazon SES in eu-west-1"
fi

# The backup container's own file: the bucket's write-only credentials, and the
# public half of the backup key (sc-30204).
api_env_file="$env_file"
env_file="$backup_env_file"
if [ ! -f "$env_file" ] && [ "$qa" = 1 ]; then
  ok "the backup is off (QA): there is no deploy/backup.env"
elif [ ! -f "$env_file" ]; then
  fail "deploy/backup.env exists (copy deploy/backup.env.example)"
else
  mode="$(stat -c %a "$env_file")"
  [ "$mode" = 600 ] && ok "deploy/backup.env is readable by its owner only" || fail "deploy/backup.env is mode $mode, not 600"
  missing=0
  for key in $(keys_of "$here/backup.env.example"); do
    if ! grep -qE "^$key=" "$env_file"; then
      fail "$key is set in backup.env"; missing=1
    elif [ -z "$(value_of "$key")" ] && [ "$key" != BACKUP_ENDPOINT ]; then
      fail "$key is not empty in backup.env"; missing=1
    fi
  done
  [ "$missing" = 0 ] && ok "every variable in backup.env.example is set"
  comments_as_values "$env_file" deploy/backup.env
  for key in $(keys_of "$env_file"); do
    grep -qE "^$key=" "$here/backup.env.example" || fail "$key is not in backup.env.example: nothing reads it, so remove it"
  done
  [[ "$(value_of BACKUP_RECIPIENT)" == age1* ]] \
    && ok "BACKUP_RECIPIENT is an age public key" \
    || fail "BACKUP_RECIPIENT is not an age public key (age1…): the identity never goes on the server"
  secret="$(value_of AWS_SECRET_ACCESS_KEY)"
  if [ -n "$secret" ] && [ "$(git -C "$here" rev-parse --is-shallow-repository)" != true ] \
    && [ -n "$(git -C "$here" log --all -S"$secret" --format=%h -1)" ]; then
    fail "the backup job's AWS_SECRET_ACCESS_KEY appears in the repository's history: generate a fresh one"
  fi
fi
env_file="$api_env_file"

private="$secrets_dir/jwt/private.pem"
public="$secrets_dir/jwt/public.pem"
if [ ! -f "$private" ] || [ ! -f "$public" ]; then
  fail "the session key pair is in deploy/secrets/jwt (private.pem, public.pem)"
elif ! derived="$(openssl pkey -in "$private" -passin "pass:$(value_of JWT_PASSPHRASE)" -pubout 2>/dev/null)"; then
  fail "JWT_PASSPHRASE opens deploy/secrets/jwt/private.pem"
elif [ "$derived" != "$(openssl pkey -pubin -in "$public" 2>/dev/null)" ]; then
  fail "deploy/secrets/jwt/public.pem belongs to private.pem"
else
  ok "the session key pair opens with JWT_PASSPHRASE and matches"
fi

exit "$failed"
