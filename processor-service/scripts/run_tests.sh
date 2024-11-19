#!/bin/bash

set -euo pipefail

docker compose -f docker-compose.yml up --build --force-recreate -d processor-db-test

ARG=${1:-""}

if [ "$ARG" == "e2e" ]; then
  NODE_ENV=test npx jest --config ./test/jest-e2e.json
else
  npx jest "$ARG"
fi

docker compose down
