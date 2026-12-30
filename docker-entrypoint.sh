#!/usr/bin/env bash
set -euo pipefail

DATA_DIR="${DATA_DIR:-/data}"
ORIGINALS_DIR="${ORIGINALS_DIR:-/data/originals}"
IMAGE_CACHE_DIR="${IMAGE_CACHE_DIR:-/data/img-cache}"

if [ "$(id -u)" -eq 0 ]; then
  mkdir -p "$DATA_DIR" "$ORIGINALS_DIR" "$IMAGE_CACHE_DIR"
  chown -R starmaster:starmaster "$DATA_DIR"
  exec runuser -u starmaster -- "$0" "$@"
fi

mkdir -p "$DATA_DIR" "$ORIGINALS_DIR" "$IMAGE_CACHE_DIR"

/app/starmaster &
APP_PID=$!

cleanup() {
  kill "$APP_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

if [ "${AUTO_SEED:-false}" = "true" ]; then
  sleep 2
  PRODUCTS="$(sqlite3 -readonly "${DATABASE_PATH:-/data/starmaster.db}" "SELECT COUNT(*) FROM products" 2>/dev/null || echo 0)"
  SEEDED="$(sqlite3 -readonly "${DATABASE_PATH:-/data/starmaster.db}" "SELECT value FROM meta WHERE key='seeded_at'" 2>/dev/null || true)"
  if [ "${PRODUCTS}" = "0" ] || [ -z "${SEEDED}" ]; then
    echo "[entrypoint] catalog incomplete (products=${PRODUCTS}) — seed in background"
    (
      set +e
      echo "[entrypoint] seed start $(date -u +%Y-%m-%dT%H:%M:%SZ)" | tee -a /data/seed.log
      /app/starmaster seed >>/data/seed.log 2>&1
      code=$?
      if [ "$code" -eq 0 ]; then
        echo "[entrypoint] seed finished" | tee -a /data/seed.log
        if [ "${SEED_MIRROR_IMAGES:-true}" != "false" ]; then
          /app/starmaster mirror >>/data/seed.log 2>&1 || true
        fi
        if [ "${WARM_IMAGE_CACHE:-false}" = "true" ]; then
          /app/starmaster warm >>/data/seed.log 2>&1 || true
        fi
      else
        echo "[entrypoint] seed failed (exit ${code}) — see /data/seed.log" | tee -a /data/seed.log
      fi
    ) &
  else
    echo "[entrypoint] catalog already seeded (${PRODUCTS} products)"
  fi
fi

wait "$APP_PID"
