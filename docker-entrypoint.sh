#!/usr/bin/env bash
set -euo pipefail

mkdir -p /data /data/originals /data/img-cache

# Start the app immediately so Coolify healthchecks pass.
bun src/index.ts &
APP_PID=$!

cleanup() {
  kill "$APP_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

if [ "${AUTO_SEED:-false}" = "true" ]; then
  # Wait briefly for DB file / schema init from the app process.
  sleep 1
  PRODUCT_COUNT="$(bun -e '
    import { Database } from "bun:sqlite";
    const db = new Database(process.env.DATABASE_PATH ?? "/data/starmaster.db");
    try {
      const row = db.query("SELECT COUNT(*) AS c FROM products").get();
      console.log(row?.c ?? 0);
    } catch {
      console.log(0);
    }
  ')"
  if [ "${PRODUCT_COUNT}" = "0" ]; then
    echo "[entrypoint] catalog empty — starting background seed"
    (
      bun scripts/seed.ts && echo "[entrypoint] seed finished"
    ) &
  else
    echo "[entrypoint] catalog already seeded (${PRODUCT_COUNT} products)"
  fi
fi

wait "$APP_PID"
