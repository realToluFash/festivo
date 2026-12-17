-- sc-127912: the launch's 30-day figure, 20 organisations with an event of 50 or more people that has been invited.
-- Read the bar on the ALL row: 20 organisations, counting every country.
-- Read only. Run: psql -v release=YYYY-MM-DD -f organisations-at-30-days.sql
-- People are counted as the People per event limit counts them: every guest row not removed, companions included.
-- It reads the guest list as it stands when it runs, not as it stood at release + 30: only the invitation is bounded by the date. Run it on release + 30 (sc-127742's date) and do not rerun it later expecting the same number.
-- Invited: at least one guest has invited_at, by any channel, before the release date + 30 days.
-- The country is the billing account's of the organisation's subscription. Soirely's own organisations are listed by id in `excluded`.
BEGIN READ ONLY;

WITH excluded(organisation_id) AS (
    SELECT NULL::uuid WHERE false
    -- UNION ALL SELECT '<organisation id>'::uuid
),
qualifying AS (
    SELECT e.organisation_id
    FROM events e
    JOIN guests g ON g.event_id = e.id AND g.removed_at IS NULL
    WHERE e.organisation_id NOT IN (SELECT organisation_id FROM excluded)
    GROUP BY e.id, e.organisation_id
    HAVING count(*) >= 50
       AND count(*) FILTER (WHERE g.invited_at < :'release'::date + 30) > 0
),
located AS (
    SELECT DISTINCT q.organisation_id, b.country_code
    FROM qualifying q
    JOIN subscriptions s ON s.organisation_id = q.organisation_id
    JOIN billing_accounts b ON b.id = s.billing_account_id
),
per_country AS (
    SELECT country_code, count(*) AS organisations
    FROM located
    GROUP BY country_code
)
SELECT country, organisations
FROM (
    SELECT 'GB' AS country, coalesce((SELECT organisations FROM per_country WHERE country_code = 'GB'), 0) AS organisations, 0 AS band
    UNION ALL
    SELECT country_code, organisations, 1 FROM per_country WHERE country_code <> 'GB'
    UNION ALL
    SELECT 'ALL', count(DISTINCT organisation_id), 2 FROM located
) rows
ORDER BY band, organisations DESC, country;

COMMIT;
