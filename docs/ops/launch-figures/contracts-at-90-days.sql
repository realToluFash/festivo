-- sc-127912: the launch's 90-day figure, 10 signed Enterprise contracts, and how many of them are founding.
-- Read only. Run: psql -v release=YYYY-MM-DD -f contracts-at-90-days.sql
-- A contract counts when its starts_on is on or after the release date and before the release date + 90 days.
-- The country is the billing account's. Soirely's own organisations (staff and test) are listed by id in `excluded`.
BEGIN READ ONLY;

WITH excluded(organisation_id) AS (
    SELECT NULL::uuid WHERE false
    -- UNION ALL SELECT '<organisation id>'::uuid
),
countries(position, country_code) AS (
    VALUES (1, 'GB'), (2, 'NG')
),
counted AS (
    SELECT b.country_code, c.discount_reason
    FROM contracts c
    JOIN billing_accounts b ON b.id = c.billing_account_id
    WHERE c.starts_on >= :'release'::date
      AND c.starts_on < :'release'::date + 90
      AND c.organisation_id NOT IN (SELECT organisation_id FROM excluded)
)
SELECT
    k.country_code AS country,
    count(counted.country_code) AS contracts,
    count(counted.country_code) FILTER (WHERE counted.discount_reason = 'Founding customer') AS founding
FROM countries k
LEFT JOIN counted ON counted.country_code = k.country_code
GROUP BY k.position, k.country_code
ORDER BY k.position;

COMMIT;
