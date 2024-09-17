#!/usr/bin/env bash

if [ -d ./deadbeef ]; then echo "Found deadbeef"; 
  else git clone git@github.com:nlordell/deadbeef.git;
fi

cd deadbeef

git checkout f5362e47164249f029e85e642ece3127f3b46484
cargo build --release

./target/release/deadbeef \
  --owner 0x02270bd144e70cE6963bA02F575776A16184E1E6 \
  --singleton 0x29fcB43b46531BcA003ddC8FCB67FFE91900C762 \
  --prefix 0x54fe
