BEGIN;
SET LOCAL TIME ZONE 'UTC';

CREATE TEMP TABLE fixture_accounts ON COMMIT DROP AS
SELECT ('19241001-0000-4000-8000-' || lpad(number::text, 12, '0'))::uuid AS id,
       'change-guest-' || account || '@soirely.test' AS email,
       'Change Guest QA ' || upper(account) AS name,
       locale
FROM (VALUES
    (1, 'es', 'es'), (2, 'fr', 'fr'), (3, 'pt', 'pt'), (4, 'owner', 'en'), (5, 'reader', 'en')
) AS accounts(number, account, locale);

INSERT INTO users (id, password_hash, name, country_code, locale, timezone, origin, details_saved_at, created_at, updated_at)
SELECT id, '$2y$12$VQMZiqM2YgEgERsW9pk2YOngnYpo.DpZNou.Yt0RS4isaqsqlbwVi', name,
       'GB', locale, 'Europe/London', 'self_registered', now(), now(), now()
FROM fixture_accounts
ON CONFLICT (id) DO UPDATE SET locale = excluded.locale, password_hash = excluded.password_hash;

INSERT INTO email_addresses (id, user_id, address, verified_at, is_primary, created_at, updated_at)
SELECT gen_random_uuid(), id, email, now(), true, now(), now()
FROM fixture_accounts
ON CONFLICT (user_id) WHERE is_primary DO NOTHING;

INSERT INTO organisations (id, name, country_code, currency, timezone, contact_address, locale, created_at, updated_at)
VALUES ('19241002-0000-4000-8000-000000000001', 'Change Guest QA', 'GB', 'GBP', 'Europe/London',
        'change-guest-owner@soirely.test', 'en', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO billing_accounts (id, contact_email, currency, country_code, created_at, updated_at)
VALUES ('19241003-0000-4000-8000-000000000001', 'change-guest-owner@soirely.test', 'GBP', 'GB', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO subscriptions (id, organisation_id, billing_account_id, plan, catalogue_version_id, period_start, status, source, created_at, updated_at)
VALUES ('19241003-0000-4000-8000-000000000002', '19241002-0000-4000-8000-000000000001',
        '19241003-0000-4000-8000-000000000001', 'free',
        (SELECT id FROM catalogue_versions WHERE part = 'plans' AND effective_from <= now() ORDER BY effective_from DESC, published_at DESC, id DESC LIMIT 1),
        now(), 'active', 'manual', now(), now())
ON CONFLICT DO NOTHING;

INSERT INTO roles (id, organisation_id, seeded_as, created_at, updated_at)
SELECT gen_random_uuid(), '19241002-0000-4000-8000-000000000001', seeded_as, now(), now()
FROM (VALUES ('owner'), ('member'), ('administrator')) AS roles_to_seed(seeded_as)
ON CONFLICT (organisation_id, seeded_as) DO NOTHING;

INSERT INTO memberships (id, organisation_id, user_id, role_id, status, joined_at, created_at, updated_at)
SELECT gen_random_uuid(), roles.organisation_id, accounts.id, roles.id, 'active', now(), now(), now()
FROM fixture_accounts accounts
JOIN roles ON roles.organisation_id = '19241002-0000-4000-8000-000000000001'
          AND roles.seeded_as = CASE WHEN accounts.email = 'change-guest-owner@soirely.test'
                                     THEN 'owner' ELSE 'member' END
ON CONFLICT (organisation_id, user_id) DO NOTHING;

DELETE FROM events WHERE id = '19241004-0000-4000-8000-000000000001'
                     AND organisation_id = '19241002-0000-4000-8000-000000000001';

INSERT INTO events (id, organisation_id, name, status, type, time_zone, starts_at, starts_at_utc,
                    ends_at, ends_at_utc, made_live_at, currency, created_at, updated_at)
VALUES ('19241004-0000-4000-8000-000000000001', '19241002-0000-4000-8000-000000000001',
        'Sender Picker QA', 'live', 'other', 'UTC', current_date + 7, current_date + 7,
        current_date + 8, current_date + 8, now(), 'GBP', now(), now());

INSERT INTO event_people (id, event_id, membership_id, role, created_at, updated_at)
SELECT gen_random_uuid(), '19241004-0000-4000-8000-000000000001', memberships.id,
       CASE WHEN accounts.locale = 'en' THEN 'can_view' ELSE 'can_edit' END, now(), now()
FROM memberships
JOIN fixture_accounts accounts ON accounts.id = memberships.user_id
WHERE memberships.organisation_id = '19241002-0000-4000-8000-000000000001'
  AND accounts.email <> 'change-guest-owner@soirely.test';

INSERT INTO guests (id, event_id, full_name, name_key, reply, mobile, link_token, check_in_code, created_at, updated_at)
SELECT ('19241005-0000-4000-8000-' || lpad(number::text, 12, '0'))::uuid,
       '19241004-0000-4000-8000-000000000001', name, lower(name), 'noReply', mobile,
       gen_random_uuid()::text, gen_random_uuid()::text, now(), now()
FROM (VALUES
    (1, 'Alba Silva', '+447700900101'),
    (2, 'Benoît Martin', NULL),
    (3, 'Célia Costa', NULL),
    (4, 'Inês Élodie Núñez de Sá', NULL),
    (5, 'Duarte Alves', '+447700900101')
) AS guests_to_seed(number, name, mobile);

CREATE TEMP TABLE fixture_senders ON COMMIT DROP AS
SELECT ('19241006-0000-4000-8000-' || lpad(number::text, 12, '0'))::uuid AS id,
       ('19241005-0000-4000-8000-' || lpad(guest::text, 12, '0'))::uuid AS guest_id,
       '19241004-0000-4000-8000-000000000001'::uuid AS event_id,
       address, channel, shared_by, (current_date - 1) + message_time AS received_at
FROM (VALUES
    (1, 1, 'alba-replies@example.test', 'email', 0, time '08:52'),
    (2, 1, '+447700900101', 'sms', 2, time '09:14'),
    (3, 2, 'benoit-first@example.test', 'email', 0, time '08:52'),
    (4, 2, 'benoit-second@example.test', 'email', 0, time '09:14'),
    (5, 3, '+447700900102', 'sms', 0, time '08:52'),
    (6, 3, '+447700900103', 'sms', 0, time '09:14')
) AS senders(number, guest, address, channel, shared_by, message_time);

INSERT INTO conversation_senders (id, event_id, sender, guest_id, matched_by_id, matched_by_name, matched_at)
SELECT gen_random_uuid(), event_id, address, guest_id, '19241001-0000-4000-8000-000000000004',
       'Change Guest QA OWNER', received_at
FROM fixture_senders
WHERE shared_by = 0;

INSERT INTO inbound_messages (id, event_id, guest_id, channel, kind, sender, body, shared_by, received_at)
SELECT id, event_id, guest_id, channel, 'message', address, 'QA fixture reply', shared_by, received_at
FROM fixture_senders;

COMMIT;
