#!/bin/bash

set -euo pipefail

PORT=${PORT:-8545}
CHAIN_ID=${CHAIN_ID:-31337}
BLOCK_TIME=${BLOCK_TIME:-10}

# In PoS Ethereum, the block timestamp is calculated as
# Block Timestamp = Genesis Time + (Block Number×Seconds Per Slot)
# Therefore we need to set the genesis timestamp correctly. Luckily, CLI args take precedence over the genesis.json file.

genesis_timestamp=$(date +%s)

anvil --host 0.0.0.0 --port $PORT --no-cors --block-time $BLOCK_TIME --chain-id $CHAIN_ID --init /usr/local/share/safe-contracts/genesis.json --timestamp $genesis_timestamp
