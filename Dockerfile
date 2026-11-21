FROM oven/bun:1.4.4-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl unzip \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json bun.lock .npmrc ./
RUN bun install --frozen-lockfile --production

COPY . .

RUN bun run precompress:static

RUN chmod +x docker-entrypoint.sh \
  && mkdir -p /data

ENV PORT=3000 \
    DATA_DIR=/data \
    DATABASE_PATH=/data/starmaster.db \
    ORIGINALS_DIR=/app/data/originals \
    ORIGINALS_BUNDLE_PATH=/app/data/originals.zip \
    IMAGE_CACHE_DIR=/app/data/img-cache \
    EXTRACT_ORIGINALS=auto \
    SEED_ZIP_PATH=/data/data.zip \
    SEED_MIRROR_IMAGES=true \
    WARM_IMAGE_CACHE=false \
    AUTO_SEED=true \
    NODE_ENV=production

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD curl -fsS http://127.0.0.1:3000/healthz || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
