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
  sleep 2

  SEED_STATE="$(
    bun -e '
      import { Database } from "bun:sqlite";
      const db = new Database(process.env.DATABASE_PATH ?? "/data/starmaster.db");
      let products = 0;
      let categories = 0;
      let seededAt = "";
      try {
        products = Number(db.query("SELECT COUNT(*) AS c FROM products").get()?.c ?? 0);
      } catch {}
      try {
        categories = Number(db.query("SELECT COUNT(*) AS c FROM categories").get()?.c ?? 0);
      } catch {}
      try {
        seededAt = String(
          db.query("SELECT value FROM meta WHERE key = ?").get("seeded_at")?.value ?? "",
        );
      } catch {}
      // incomplete: no finished seed marker, or taxonomy without products
      const incomplete = !seededAt || products === 0;
      // Force clear half-imported DBs so importSql does not skip on existing rows.
      const needsForce = incomplete && (categories > 0 || products > 0);
      console.log([incomplete ? "1" : "0", needsForce ? "1" : "0", products, categories].join(" "));
    '
  )"
  read -r NEEDS_SEED FORCE_PARTIAL PRODUCTS CATEGORIES <<<"$SEED_STATE"

  if [ "${NEEDS_SEED}" = "1" ]; then
    if [ "${FORCE_PARTIAL}" = "1" ]; then
      echo "[entrypoint] incomplete catalog (categories=${CATEGORIES}, products=${PRODUCTS}) — FORCE_RESEED=1"
      export FORCE_RESEED=1
    else
      echo "[entrypoint] catalog empty — starting background seed"
    fi
    (
      set +e
      echo "[entrypoint] seed start $(date -u +%Y-%m-%dT%H:%M:%SZ)" | tee -a /data/seed.log
      bun scripts/seed.ts >>/data/seed.log 2>&1
      code=$?
      if [ "$code" -eq 0 ]; then
        echo "[entrypoint] seed finished" | tee -a /data/seed.log
      else
        echo "[entrypoint] seed failed (exit ${code}) — see /data/seed.log" | tee -a /data/seed.log
      fi
    ) &
  else
    echo "[entrypoint] catalog already seeded (${PRODUCTS} products)"
  fi
fi

wait "$APP_PID"
