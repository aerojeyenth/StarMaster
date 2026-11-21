#!/usr/bin/env bash
set -euo pipefail

mkdir -p /data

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
      let subcollections = 0;
      let subcategories = 0;
      let seededAt = "";
      const count = (table) => {
        try {
          return Number(db.query("SELECT COUNT(*) AS c FROM " + table).get()?.c ?? 0);
        } catch {
          return 0;
        }
      };
      products = count("products");
      categories = count("categories");
      subcollections = count("subcollections");
      subcategories = count("subcategories");
      try {
        seededAt = String(
          db.query("SELECT value FROM meta WHERE key = ?").get("seeded_at")?.value ?? "",
        );
      } catch {}
      const missingTable =
        products === 0 || categories === 0 || subcollections === 0 || subcategories === 0;
      const needsSeed = missingTable || !seededAt;
      console.log(
        [needsSeed ? "1" : "0", products, categories, subcollections, subcategories].join(" "),
      );
    '
  )"
  read -r NEEDS_SEED PRODUCTS CATEGORIES SUBCOLLECTIONS SUBCATEGORIES <<<"$SEED_STATE"

  if [ "${NEEDS_SEED}" = "1" ]; then
    echo "[entrypoint] catalog incomplete (categories=${CATEGORIES}, subcollections=${SUBCOLLECTIONS}, subcategories=${SUBCATEGORIES}, products=${PRODUCTS}) — resume seed, keep existing rows"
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

  if [ "${SEED_MIRROR_IMAGES:-true}" != "false" ] && [ "${PRODUCTS}" -gt 0 ]; then
  IMAGE_REPAIR="$(
    bun -e '
      import { existsSync, readdirSync } from "fs";
      import { join } from "path";
      import { Database } from "bun:sqlite";
      const db = new Database(process.env.DATABASE_PATH ?? "/data/starmaster.db");
      const originalsDir = process.env.ORIGINALS_DIR ?? "/app/data/originals";
      const keyRe = /^[a-f0-9]{16}\.jpg$/;
      let originals = 0;
      try {
        originals = readdirSync(originalsDir).filter((n) => keyRe.test(n)).length;
      } catch {}
      let catalogKeys = 0;
      try {
        catalogKeys =
          db
            .query(
              `SELECT COUNT(DISTINCT image_url) AS c FROM (
                SELECT image_url FROM products
                UNION SELECT image_url FROM categories
                UNION SELECT image_url FROM subcategories
              ) WHERE image_url GLOB "????????????????.jpg"`,
            )
            .get()?.c ?? 0;
      } catch {}
      const needs =
        catalogKeys > 0 && (originals === 0 || originals < Math.floor(catalogKeys * 0.9))
          ? 1
          : 0;
      console.log([needs, originals, catalogKeys].join(" "));
    '
  )"
  read -r NEEDS_IMAGE_REPAIR ORIGINALS_ON_DISK CATALOG_IMAGE_KEYS <<<"$IMAGE_REPAIR"

  if [ "${NEEDS_IMAGE_REPAIR}" = "1" ]; then
    echo "[entrypoint] originals incomplete (${ORIGINALS_ON_DISK}/${CATALOG_IMAGE_KEYS}) — run image repair seed"
    (
      set +e
      echo "[entrypoint] image repair start $(date -u +%Y-%m-%dT%H:%M:%SZ)" | tee -a /data/seed.log
      bun scripts/seed.ts >>/data/seed.log 2>&1
      code=$?
      if [ "$code" -eq 0 ]; then
        echo "[entrypoint] image repair finished" | tee -a /data/seed.log
      else
        echo "[entrypoint] image repair failed (exit ${code}) — see /data/seed.log" | tee -a /data/seed.log
      fi
    ) &
  fi
  fi
fi

wait "$APP_PID"