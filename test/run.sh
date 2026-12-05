#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export REAL_ORACLE_TEST_PORT="${REAL_ORACLE_TEST_PORT:-18547}"
exec node test/run-real-supply.cjs test/oracle.mjs
