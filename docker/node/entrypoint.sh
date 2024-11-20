#!/bin/sh

set -euo pipefail

PORT=${PORT:-8545}
CHAIN_ID=${CHAIN_ID:-31337}
BLOCK_TIME=${BLOCK_TIME:-10}

anvil --host 0.0.0.0 --port $PORT --no-cors --block-time $BLOCK_TIME --load-state /etc/anvil/state.json --chain-id $CHAIN_ID
