#!/bin/bash

set -euo pipefail

SAFENET_JEST_NUM_WORKERS=${SAFENET_JEST_NUM_WORKERS:-4}

# Ensure stop() is always executed
function stop() {
  docker compose -f docker-compose.yml --profile test down --volumes
}
trap stop EXIT

docker compose -f docker-compose.yml --profile test up --build --force-recreate -d

ARG="${@:-""}" # Get all arguments passed to the script

if [ "$ARG" == "e2e" ]; then
  # Since we run the tests against a real database, and jest runs in parallel, that means that the tests may fail or behave inconsistently.
  # Like one test run may be dropping the database and another one at the same time may be running migrations.
  # To avoid this, we create a separate database to use for the each jest worker.
  # See: /scripts/postgres-create-test-databases.sh
  # Please edit that script if you need to increase the number of workers.
  NODE_ENV=test npx jest --config ./test/jest-e2e.json --maxWorkers=${SAFENET_JEST_NUM_WORKERS}
else
  npx jest $ARG --maxWorkers=${SAFENET_JEST_NUM_WORKERS}
fi
