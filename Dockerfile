FROM oven/bun:1.4.4-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json bun.lock .npmrc ./
RUN bun install --frozen-lockfile --production

COPY . .

RUN bun run precompress:static

RUN chmod +x docker-entrypoint.sh \
  && mkdir -p /data

# Defaults match docker-compose.yml — override in Coolify / compose `environment`.
ENV NODE_ENV=production \
    PORT=3000 \
    HTTP_IDLE_TIMEOUT_SECONDS=120 \
    APP_ORIGIN="" \
    DATA_DIR=/data \
    DATABASE_PATH=/data/starmaster.db \
    ORIGINALS_DIR=/app/data/originals \
    ORIGINALS_BUNDLE_PATH=/app/data/originals.zip \
    ORIGINALS_BUNDLE_URL="" \
    EXTRACT_ORIGINALS=auto \
    IMAGE_CACHE_DIR=/app/data/img-cache \
    IMAGE_CACHE_BUNDLE_PATH=/app/data/img-cache.zip \
    IMAGE_CACHE_BUNDLE_URL="" \
    EXTRACT_IMAGE_CACHE=auto \
    IMAGE_CDN_BASE_URL="" \
    AUTO_SEED=true \
    SEED_ZIP_PATH=/data/data.zip \
    SEED_ZIP_URL=https://media.githubusercontent.com/media/ethanniser/NextFaster/main/data/data.zip \
    SEED_SQL_PATH="" \
    SEED_PRODUCT_LIMIT="" \
    SEED_MIRROR_IMAGES=true \
    WARM_IMAGE_CACHE=false \
    FORCE_RESEED="" \
    FORCE_SEED_INDEX="" \
    FORCE_IMAGE_WARM="" \
    FORCE_EXTRACT_ORIGINALS="" \
    FORCE_EXTRACT_IMAGE_CACHE="" \
    PERF_SLOW_MS=100 \
    PERF_SAMPLE_MAX=500000 \
    PERF_SUMMARY_INTERVAL_MS=300000 \
    PERF_TOKEN="" \
    WAL_CHECKPOINT="" \
    WAL_CHECKPOINT_INTERVAL_MS=60000 \
    STYLES_MINIFY=""

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD curl -fsS http://127.0.0.1:3000/healthz || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]