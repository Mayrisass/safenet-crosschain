#!/bin/bash

# Since we run the tests against a real database, and jest runs in parallel, that means that the tests may fail or behave inconsistently.
# Like one test run may be dropping the database and another one at the same time may be running migrations.
# To avoid this, we create a separate database to use for the each jest worker.

set -euo pipefail

# Number of Jest workers to create databases for
SAFENET_JEST_NUM_WORKERS=${SAFENET_JEST_NUM_WORKERS:-4}

for i in $(seq 1 ${SAFENET_JEST_NUM_WORKERS}); do
  db="safenet-processor-test-$i"

  echo "==> Creating database '$db' to '$POSTGRES_USER'"
  psql --username "$POSTGRES_USER" <<-SQL
    CREATE DATABASE "$db";
    GRANT ALL PRIVILEGES ON DATABASE "$db" TO "$POSTGRES_USER";
SQL
done
