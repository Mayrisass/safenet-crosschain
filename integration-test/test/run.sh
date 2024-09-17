#!/usr/bin/env bash

set -euo pipefail

root="$(dirname $0)/../.."

pushd "$root/paymaster-service" 2>/dev/null
    npm start & paymaster_service_pid=$!
    trap "kill -- $paymaster_service_pid" SIGINT SIGTERM EXIT
    echo "running paymaster service ($paymaster_service_pid)"
popd

npm run test:start
