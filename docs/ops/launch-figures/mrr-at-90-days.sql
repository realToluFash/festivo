-- sc-127912: the launch's 90-day figure, USD 1,300 MRR from paying organisations on any paid plan (owner, 16 Dec, on bm's memo #158847 on sc-158797).
-- Read the bar on the ALL row: mrr_usd against 1,300, counting every country.
-- Read only. Run on release + 90, with the ECB reference rates of the day it is read, as USD per one EUR and per one GBP:
--   psql -v release=YYYY-MM-DD -v usd_per_eur=1.0800 -v usd_per_gbp=1.2500 -f mrr-at-90-days.sql
-- It reads subscriptions as they stand when it runs: a subscription counts when, on release + 90, it is on Solo, Agency or Enterprise, active (not past due or read only), billed by a provider (not a staff trial or a plan staff set by hand), and has no cancellation taking effect by then.
-- An Enterprise contract counts instead of its subscription when its term covers release + 90: its price for the term, less discount_basis_points, divided by the term's months.
-- Solo and Agency count at the price their buyer was charged (purchased_price, the tier price where it applied); Enterprise on a card at its catalogue version's price. Before tax, and a yearly plan at its yearly price / 12, rounded to the cent.
-- Credit packs and one-off payments are not subscriptions and are not counted.
-- The country is the billing account's. Soirely's own organisations (staff and test) are listed by id in `excluded`.
BEGIN READ ONLY;

WITH excluded(organisation_id) AS (
    SELECT NULL::uuid WHERE false
    -- UNION ALL SELECT '<organisation id>'::uuid
),
counted_on AS (
    SELECT (:'release'::date + 90) AS day
),
rates(currency, usd) AS (
    VALUES ('USD', 1::numeric), ('EUR', :'usd_per_eur'::numeric), ('GBP', :'usd_per_gbp'::numeric)
),
contracted AS (
    SELECT c.organisation_id,
           b.country_code,
           c.currency,
           round(
               round(c.price * (10000 - coalesce(c.discount_basis_points, 0)) / 10000.0)
               / (extract(year FROM age(c.ends_on + 1, c.starts_on)) * 12
                  + extract(month FROM age(c.ends_on + 1, c.starts_on))
                  + extract(day FROM age(c.ends_on + 1, c.starts_on)) * 12 / 365.0)
           ) AS monthly_minor
    FROM contracts c
    JOIN billing_accounts b ON b.id = c.billing_account_id
    CROSS JOIN counted_on
    WHERE c.starts_on <= counted_on.day
      AND c.ends_on >= counted_on.day
      AND (c.ended_at IS NULL OR c.ended_at >= counted_on.day + 1)
),
subscribed AS (
    SELECT s.organisation_id,
           b.country_code,
           coalesce(s.purchased_price ->> 'currency', b.currency) AS currency,
           CASE s.billing_interval
               WHEN 'year' THEN round(coalesce((s.purchased_price ->> 'year')::numeric, (v.terms -> s.plan -> 'prices' -> b.currency ->> 'year')::numeric) / 12)
               ELSE coalesce((s.purchased_price ->> 'month')::numeric, (v.terms -> s.plan -> 'prices' -> b.currency ->> 'month')::numeric)
           END AS monthly_minor
    FROM subscriptions s
    JOIN billing_accounts b ON b.id = s.billing_account_id
    JOIN catalogue_versions v ON v.id = s.catalogue_version_id
    CROSS JOIN counted_on
    WHERE s.plan IN ('solo', 'agency', 'enterprise')
      AND s.status = 'active'
      AND s.source IN ('paddle', 'stripe', 'apple', 'google')
      AND s.period_start < counted_on.day + 1
      AND NOT (s.scheduled_plan IS NOT NULL AND s.scheduled_at < counted_on.day + 1)
      AND s.organisation_id NOT IN (SELECT organisation_id FROM contracted)
),
counted AS (
    SELECT p.organisation_id, p.country_code, (round(p.monthly_minor * r.usd) / 100)::numeric(14, 2) AS mrr_usd
    FROM (SELECT * FROM contracted UNION ALL SELECT * FROM subscribed) p
    JOIN rates r ON r.currency = p.currency
    WHERE p.organisation_id NOT IN (SELECT organisation_id FROM excluded)
),
per_country AS (
    SELECT country_code, sum(mrr_usd) AS mrr_usd, count(DISTINCT organisation_id) AS organisations
    FROM counted
    GROUP BY country_code
)
SELECT country, mrr_usd, organisations, rates
FROM (
    SELECT country_code AS country, mrr_usd, organisations, NULL AS rates, 0 AS band FROM per_country
    UNION ALL
    SELECT 'ALL',
           coalesce(sum(mrr_usd), 0.00),
           count(DISTINCT organisation_id),
           format('USD per EUR %s, per GBP %s (ECB)', :'usd_per_eur', :'usd_per_gbp'),
           1
    FROM counted
) rows
ORDER BY band, mrr_usd DESC, country;

COMMIT;
