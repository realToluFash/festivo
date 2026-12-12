-- sc-127912: the launch's 90-day figure, 10 signed Enterprise contracts, and how many of them are founding.
-- Read only. Run: psql -v release=YYYY-MM-DD -f contracts-at-90-days.sql
-- A contract counts when its starts_on is on or after the release date and before the release date + 90 days.
-- Read the bar on the ALL row: 10 contracts, counting every country.
-- The country is the billing account's. Soirely's own organisations (staff and test) are listed by id in `excluded`.
BEGIN READ ONLY;

WITH excluded(organisation_id) AS (
    SELECT NULL::uuid WHERE false
    -- UNION ALL SELECT '<organisation id>'::uuid
),
counted AS (
    SELECT b.country_code, c.discount_reason
    FROM contracts c
    JOIN billing_accounts b ON b.id = c.billing_account_id
    WHERE c.starts_on >= :'release'::date
      AND c.starts_on < :'release'::date + 90
      AND c.organisation_id NOT IN (SELECT organisation_id FROM excluded)
),
per_country AS (
    SELECT country_code,
           count(*) AS contracts,
           count(*) FILTER (WHERE discount_reason = 'Founding customer') AS founding
    FROM counted
    GROUP BY country_code
)
SELECT country, contracts, founding
FROM (
    SELECT 'GB' AS country,
           coalesce((SELECT contracts FROM per_country WHERE country_code = 'GB'), 0) AS contracts,
           coalesce((SELECT founding FROM per_country WHERE country_code = 'GB'), 0) AS founding,
           0 AS band
    UNION ALL
    SELECT country_code, contracts, founding, 1 FROM per_country WHERE country_code <> 'GB'
    UNION ALL
    SELECT 'ALL', count(*), count(*) FILTER (WHERE discount_reason = 'Founding customer'), 2 FROM counted
) rows
ORDER BY band, contracts DESC, country;

COMMIT;
