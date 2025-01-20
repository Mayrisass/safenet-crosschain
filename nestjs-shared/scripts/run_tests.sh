#!/bin/bash

set -euo pipefail

SAFENET_JEST_NUM_WORKERS=${SAFENET_JEST_NUM_WORKERS:-4}

# Ensure stop() is always executed
function stop() {
  docker compose -f ./scripts/docker-compose.yml --profile test down --volumes
}
trap stop EXIT

# Start the test environment
docker compose -f ./scripts/docker-compose.yml --profile test up --build --force-recreate -d

# Get all arguments passed to the script
ARG="${@:-""}" 

# Run the tests
npx jest $ARG --maxWorkers=${SAFENET_JEST_NUM_WORKERS}

