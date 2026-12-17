-- sc-158797: bm's leak watch (memo #158847 §4, accepted by the owner 16 Dec): Tier B and C Solo and Agency subscriptions whose organisation's events are mostly held in a Tier A country.
-- Read the bar on the ALL row: if share is above 0.20 (1 in 5), bm reopens the tier rule.
-- Read only. Run at release + 30 and + 90, next to sc-131641's: psql -v release=YYYY-MM-DD -f leak-watch.sql
-- It reads subscriptions and events as they stand when it runs; the release date only names, on the ALL row, the day after release it was read on (30 or 90).
-- Counted: on Solo or Agency, active, billed by a provider (not a plan staff set by hand), with a Tier B or C billing country.
-- Mostly held: the venue country with strictly more of the organisation's events than any other (events in the bin, and events with no venue country, left out) is Tier A, that is in neither list below. An organisation with no venue country, or a tie, is not watched.
-- share is watched over every counted subscription in Tier B and C, on every row, so the country rows add up to the ALL row.
-- The tiers are copied from services/api/config/billing/countries.yaml (`tiers`); scripts/launch-figures.test.mjs fails when they differ.
-- The country is the billing account's. Soirely's own organisations (staff and test) are listed by id in `excluded`.
BEGIN READ ONLY;

WITH excluded(organisation_id) AS (
    SELECT NULL::uuid WHERE false
    -- UNION ALL SELECT '<organisation id>'::uuid
),
tiers(country_code, tier) AS (
    VALUES
        ('AL', 'B'), ('AM', 'B'), ('AR', 'B'), ('AZ', 'B'), ('BA', 'B'), ('BR', 'B'), ('BW', 'B'),
        ('BZ', 'B'), ('CN', 'B'), ('CO', 'B'), ('CV', 'B'), ('DM', 'B'), ('DO', 'B'), ('DZ', 'B'),
        ('EC', 'B'), ('FJ', 'B'), ('FM', 'B'), ('GA', 'B'), ('GD', 'B'), ('GE', 'B'), ('GQ', 'B'),
        ('GT', 'B'), ('ID', 'B'), ('JM', 'B'), ('JO', 'B'), ('KZ', 'B'), ('LC', 'B'), ('LK', 'B'),
        ('MD', 'B'), ('ME', 'B'), ('MH', 'B'), ('MK', 'B'), ('MN', 'B'), ('MU', 'B'), ('MV', 'B'),
        ('MX', 'B'), ('MY', 'B'), ('PE', 'B'), ('PH', 'B'), ('PY', 'B'), ('RS', 'B'), ('SR', 'B'),
        ('SV', 'B'), ('TH', 'B'), ('TM', 'B'), ('TO', 'B'), ('TR', 'B'), ('TV', 'B'), ('UA', 'B'),
        ('VC', 'B'), ('VN', 'B'), ('WS', 'B'), ('XK', 'B'), ('ZA', 'B'), ('AO', 'C'), ('BD', 'C'),
        ('BF', 'C'), ('BI', 'C'), ('BJ', 'C'), ('BO', 'C'), ('BT', 'C'), ('CG', 'C'), ('CI', 'C'),
        ('CM', 'C'), ('DJ', 'C'), ('EG', 'C'), ('ER', 'C'), ('ET', 'C'), ('GH', 'C'), ('GM', 'C'),
        ('GN', 'C'), ('GW', 'C'), ('HN', 'C'), ('IN', 'C'), ('KE', 'C'), ('KG', 'C'), ('KH', 'C'),
        ('KI', 'C'), ('KM', 'C'), ('LA', 'C'), ('LB', 'C'), ('LR', 'C'), ('LS', 'C'), ('MA', 'C'),
        ('MG', 'C'), ('MR', 'C'), ('MW', 'C'), ('MZ', 'C'), ('NA', 'C'), ('NE', 'C'), ('NG', 'C'),
        ('NP', 'C'), ('PG', 'C'), ('PK', 'C'), ('PS', 'C'), ('RW', 'C'), ('SB', 'C'), ('SL', 'C'),
        ('SN', 'C'), ('ST', 'C'), ('SZ', 'C'), ('TD', 'C'), ('TG', 'C'), ('TJ', 'C'), ('TL', 'C'),
        ('TN', 'C'), ('TZ', 'C'), ('UG', 'C'), ('UZ', 'C'), ('VU', 'C'), ('ZM', 'C')

),
counted AS (
    SELECT s.organisation_id, b.country_code, t.tier
    FROM subscriptions s
    JOIN billing_accounts b ON b.id = s.billing_account_id
    JOIN tiers t ON t.country_code = b.country_code
    WHERE s.plan IN ('solo', 'agency')
      AND s.status = 'active'
      AND s.source IN ('paddle', 'stripe', 'apple', 'google')
      AND s.organisation_id NOT IN (SELECT organisation_id FROM excluded)
),
venues AS (
    SELECT e.organisation_id, e.venue_country_code, count(*) AS events,
           rank() OVER (PARTITION BY e.organisation_id ORDER BY count(*) DESC) AS place,
           count(*) OVER (PARTITION BY e.organisation_id, count(*)) AS sharing
    FROM events e
    WHERE e.organisation_id IN (SELECT organisation_id FROM counted)
      AND e.venue_country_code IS NOT NULL
      AND e.deleted_at IS NULL
    GROUP BY e.organisation_id, e.venue_country_code
),
mostly_held AS (
    SELECT organisation_id, venue_country_code
    FROM venues
    WHERE place = 1 AND sharing = 1
),
per_subscription AS (
    SELECT c.country_code, c.tier,
           m.venue_country_code IS NOT NULL AND m.venue_country_code NOT IN (SELECT country_code FROM tiers) AS watched
    FROM counted c
    LEFT JOIN mostly_held m ON m.organisation_id = c.organisation_id
),
total AS (
    SELECT count(*) AS subscriptions FROM per_subscription
)
SELECT country, tier, watched, subscriptions, share, read_on_day
FROM (
    SELECT country_code AS country, tier,
           count(*) FILTER (WHERE watched) AS watched,
           count(*) AS subscriptions,
           round(count(*) FILTER (WHERE watched)::numeric / (SELECT subscriptions FROM total), 3) AS share,
           NULL::integer AS read_on_day,
           0 AS band
    FROM per_subscription
    GROUP BY country_code, tier
    UNION ALL
    SELECT 'ALL', NULL,
           count(*) FILTER (WHERE watched),
           count(*),
           round(count(*) FILTER (WHERE watched)::numeric / nullif(count(*), 0), 3),
           current_date - :'release'::date,
           1
    FROM per_subscription
) rows
ORDER BY band, watched DESC, country;

COMMIT;
