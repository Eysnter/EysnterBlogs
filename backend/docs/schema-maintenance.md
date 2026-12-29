# Schema maintenance (phase 03)

Both production entrypoints use the same route catalogue and verify the schema
before startup. They no longer silently create or ALTER chat/analytics/core
tables. Development retains compatibility initialization.

An operator must back up the database, test restoration, then validate a clone,
before any maintenance against a deployed database. The following are
**explicit one-off commands**, not instructions to run automatically.

For a pulled release image, set RELEASE to the intended image tag and work
from the existing deployment directory with its normal compose configuration.

- New, genuinely empty database: `docker compose run --rm --no-deps api python -m app.services.schema_prepare --bootstrap-empty`. It refuses any table; builds the current ORM schema, verifies columns and primary keys, then stamps the current head.
- Existing versioned database: `docker compose run --rm --no-deps api python -m app.services.schema_prepare --upgrade`. Uses the unchanged historical Alembic chain; a missing revision is rejected, not guessed.
- Existing unversioned database: inspect and compare the restored clone. If genuinely already current and all old historical data transformations have been verified, explicitly use `--adopt-verified-existing`. This only verifies required model tables/columns/primary keys and stamps; it deliberately does not invent migration history or infer data transformations. Incomplete or already-versioned schemas are refused. If incomplete, prepare a version-specific migration on a clone or restore the prior release backup; do not use bootstrap on an existing database.
- Read-only readiness: `docker compose run --rm --no-deps api python -m app.services.schema_prepare --check`.

After readiness succeeds, use the normal release script. Its schema preflight
will stop before replacing running containers on failure. Data migration and
server restart remain separately controlled actions. The production worker
also checks schema at startup, so an improperly prepared database cannot be
silently served as if ready.

Current schema validation covers required ORM tables, columns, primary keys,
and Alembic head. Indexes, column type differences and historical data
transformations must be checked on a backup/clone before adopting an old
unversioned database. Empty bootstrap creates no user accounts; use the
existing administrator provisioning workflow separately.
