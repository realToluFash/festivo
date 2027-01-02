-- Runs once, on an empty data directory only. Each stack's database is created from template1
-- by a role that is not a superuser, so the extensions infra/postgres/init adds are put there.
\connect template1
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "citext";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
