#!/bin/bash

set -euo pipefail

for db in "homechain" "chain1" "chain2"; do
  echo "==> Creating database '$db' to '$POSTGRES_USER'"
  psql --username "$POSTGRES_USER" <<-SQL
    CREATE DATABASE $db;
    GRANT ALL PRIVILEGES ON DATABASE $db TO $POSTGRES_USER;
SQL
done
