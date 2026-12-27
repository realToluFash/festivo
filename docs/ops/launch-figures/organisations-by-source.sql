-- sc-173295: how many GB organisations each of Soirely's own links brought, how many of those qualify, and how many signed a contract.
-- Read only. Run: psql -f organisations-by-source.sql
-- The Meta test's stop line is read on the `meta (all)` row's `organisations` count: GBP spent ÷ `organisations` against GBP 60 (#173282, #173317).
--   `qualifying` beside it is the quality read: 5 or more organisations with none qualifying is flagged at the read.
-- `none` includes every GB organisation founded before the source was recorded.
-- `meta (all)` is a floor: a visitor who came back without the tag is counted in `none`.
-- `ALL` adds every row except `meta (all)`, so it is the count of GB organisations.
-- Qualifying: an event of 50 or more people where at least one guest has invited_at. People are counted as organisations-at-30-days.sql counts them:
--   every guest row not removed, companions included. No date bound: it reads the guest lists as they stand when it runs.
-- Contracted: at least one contract, of any date.
-- The country is the billing account's of the organisation's subscription. Soirely's own organisations are listed by id in `excluded`.
BEGIN READ ONLY;

WITH excluded(organisation_id) AS (
    SELECT NULL::uuid WHERE false
    -- UNION ALL SELECT '<organisation id>'::uuid
),
gb AS (
    SELECT o.id, coalesce(o.first_source, 'none') AS source
    FROM organisations o
    WHERE o.id NOT IN (SELECT organisation_id FROM excluded)
      AND EXISTS (
          SELECT 1
          FROM subscriptions s
          JOIN billing_accounts b ON b.id = s.billing_account_id
          WHERE s.organisation_id = o.id AND b.country_code = 'GB'
      )
),
qualifying AS (
    SELECT DISTINCT e.organisation_id
    FROM events e
    JOIN guests g ON g.event_id = e.id AND g.removed_at IS NULL
    GROUP BY e.id, e.organisation_id
    HAVING count(*) >= 50
       AND count(*) FILTER (WHERE g.invited_at IS NOT NULL) > 0
),
counted AS (
    SELECT gb.source,
           count(*) AS organisations,
           count(*) FILTER (WHERE gb.id IN (SELECT organisation_id FROM qualifying)) AS qualifying,
           count(*) FILTER (WHERE EXISTS (SELECT 1 FROM contracts c WHERE c.organisation_id = gb.id)) AS contracted
    FROM gb
    GROUP BY gb.source
),
sources(source, position) AS (
    VALUES ('meta-a', 1), ('meta-b', 2), ('meta-c', 3), ('meta', 4), ('referral', 6), ('email', 7), ('email-co', 8), ('none', 9)
),
per_source AS (
    SELECT s.source, s.position,
           coalesce(c.organisations, 0) AS organisations,
           coalesce(c.qualifying, 0) AS qualifying,
           coalesce(c.contracted, 0) AS contracted
    FROM sources s
    LEFT JOIN counted c ON c.source = s.source
)
SELECT source, organisations, qualifying, contracted
FROM (
    SELECT source, organisations, qualifying, contracted, position FROM per_source
    UNION ALL
    SELECT 'meta (all)', sum(organisations), sum(qualifying), sum(contracted), 5
    FROM per_source WHERE source IN ('meta-a', 'meta-b', 'meta-c', 'meta')
    UNION ALL
    SELECT 'ALL', sum(organisations), sum(qualifying), sum(contracted), 10 FROM per_source
) rows
ORDER BY position;

COMMIT;
