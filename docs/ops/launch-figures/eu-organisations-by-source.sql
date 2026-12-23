-- sc-197185: how many EU organisations each of Soirely's own links brought, how many of those qualify, and how many signed a contract, in three groups: EU total, IE, EU excluding IE.
-- Read only. Two modes:
--   The 30-day launch read on sc-197128 (#197202): psql -v release=YYYY-MM-DD -f eu-organisations-by-source.sql
--     Counts organisations founded from 00:00 UTC on the release date (day 0) up to, not including, 00:00 UTC on day 31 (release + 31; release=2027-02-15 ends at 18 March). One UTC window for every country.
--     Read `EU total` → `organisations`; the unpaid count is the `ALL` row less the `meta (all)` row.
--   The Ireland paid read: psql -f eu-organisations-by-source.sql, with `release` left out. Counts organisations of every date.
--   A release that is blank, not YYYY-MM-DD, or not a real date stops the report with an error before any totals.
-- The Ireland read is `IE` → `meta (all)` → `organisations`. Business divides the EUR spent by it, reads `qualifying` beside it as the quality flag, and records no CAC when it is 0.
-- `none` includes every organisation founded before the source was recorded, and any visit that lost its tag: the report cannot tell whether that visit came from an ad.
-- `ALL` adds every row except `meta (all)`. In every row, EU total is IE plus EU excluding IE.
-- Qualifying and contracted are counted as organisations-by-source.sql (sc-173295) counts them.
-- The country is the billing account's of the organisation's subscription, one of the 27 EU member states below; an organisation with an IE billing account is IE.
-- Soirely's own organisations are listed by id in `excluded`.
\set ON_ERROR_STOP on

\if :{?release}
SELECT (CASE WHEN :'release' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN :'release' ELSE 'release must be YYYY-MM-DD' END)::date::timestamp AS window_from,
       (CASE WHEN :'release' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN :'release' ELSE 'release must be YYYY-MM-DD' END)::date::timestamp + interval '31 days' AS window_until
\gset
\else
\set window_from '-infinity'
\set window_until 'infinity'
\endif

BEGIN READ ONLY;

WITH excluded(organisation_id) AS (
    SELECT NULL::uuid WHERE false
    -- UNION ALL SELECT '<organisation id>'::uuid
),
eu_countries(country_code) AS (
    VALUES ('AT'), ('BE'), ('BG'), ('CY'), ('CZ'), ('DE'), ('DK'), ('EE'), ('ES'), ('FI'), ('FR'), ('GR'), ('HR'), ('HU'),
           ('IE'), ('IT'), ('LT'), ('LU'), ('LV'), ('MT'), ('NL'), ('PL'), ('PT'), ('RO'), ('SE'), ('SI'), ('SK')
),
billed AS (
    SELECT s.organisation_id, bool_or(b.country_code = 'IE') AS ie
    FROM subscriptions s
    JOIN billing_accounts b ON b.id = s.billing_account_id
    WHERE b.country_code IN (SELECT country_code FROM eu_countries)
    GROUP BY s.organisation_id
),
eu AS (
    SELECT o.id, coalesce(o.first_source, 'none') AS source, billed.ie
    FROM organisations o
    JOIN billed ON billed.organisation_id = o.id
    WHERE o.id NOT IN (SELECT organisation_id FROM excluded)
      AND o.created_at >= :'window_from'::timestamp
      AND o.created_at < :'window_until'::timestamp
),
qualifying AS (
    SELECT DISTINCT e.organisation_id
    FROM events e
    JOIN guests g ON g.event_id = e.id AND g.removed_at IS NULL
    GROUP BY e.id, e.organisation_id
    HAVING count(*) >= 50
       AND count(*) FILTER (WHERE g.invited_at IS NOT NULL) > 0
),
grouped AS (
    SELECT 'EU total' AS area, 1 AS area_position, eu.* FROM eu
    UNION ALL
    SELECT 'IE', 2, eu.* FROM eu WHERE eu.ie
    UNION ALL
    SELECT 'EU excluding IE', 3, eu.* FROM eu WHERE NOT eu.ie
),
counted AS (
    SELECT g.area, g.source,
           count(*) AS organisations,
           count(*) FILTER (WHERE g.id IN (SELECT organisation_id FROM qualifying)) AS qualifying,
           count(*) FILTER (WHERE EXISTS (SELECT 1 FROM contracts c WHERE c.organisation_id = g.id)) AS contracted
    FROM grouped g
    GROUP BY g.area, g.source
),
areas(area, area_position) AS (
    VALUES ('EU total', 1), ('IE', 2), ('EU excluding IE', 3)
),
sources(source, position) AS (
    VALUES ('meta-a', 1), ('meta-b', 2), ('meta-c', 3), ('meta', 4), ('referral', 6), ('email', 7), ('email-co', 8), ('none', 9)
),
per_source AS (
    SELECT a.area, a.area_position, s.source, s.position,
           coalesce(c.organisations, 0) AS organisations,
           coalesce(c.qualifying, 0) AS qualifying,
           coalesce(c.contracted, 0) AS contracted
    FROM areas a
    CROSS JOIN sources s
    LEFT JOIN counted c ON c.area = a.area AND c.source = s.source
)
SELECT area, source, organisations, qualifying, contracted
FROM (
    SELECT area, area_position, source, organisations, qualifying, contracted, position FROM per_source
    UNION ALL
    SELECT area, area_position, 'meta (all)', sum(organisations), sum(qualifying), sum(contracted), 5
    FROM per_source WHERE source IN ('meta-a', 'meta-b', 'meta-c', 'meta')
    GROUP BY area, area_position
    UNION ALL
    SELECT area, area_position, 'ALL', sum(organisations), sum(qualifying), sum(contracted), 10
    FROM per_source
    GROUP BY area, area_position
) rows
ORDER BY area_position, position;

COMMIT;
