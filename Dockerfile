# syntax=docker/dockerfile:1.7

FROM debian:trixie AS build

ARG BLOOD_VERSION=0.0.28
ARG TARGETARCH=

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates clang lld curl git libsodium-dev libsqlite3-dev pkg-config \
  && rm -rf /var/lib/apt/lists/*

RUN set -eu; \
  arch="${TARGETARCH:-}"; \
  if [ -z "$arch" ]; then \
    case "$(uname -m)" in \
      x86_64) arch=amd64 ;; \
      aarch64|arm64) arch=arm64 ;; \
      *) echo "unsupported uname $(uname -m)" >&2; exit 1 ;; \
    esac; \
  fi; \
  case "$arch" in \
    amd64) host=linux-x86_64 ;; \
    arm64) host=linux-arm64 ;; \
    *) echo "unsupported arch $arch" >&2; exit 1 ;; \
  esac; \
  tmp=$(mktemp -d); \
  curl -fsSL "https://github.com/anomalyco/blood/releases/download/v${BLOOD_VERSION}/blood-${BLOOD_VERSION}-${host}.tar.gz" -o "$tmp/blood.tgz"; \
  curl -fsSL "https://github.com/anomalyco/blood/releases/download/v${BLOOD_VERSION}/SHA256SUMS.txt" -o "$tmp/SHA256SUMS.txt"; \
  (cd "$tmp" && grep "  blood-${BLOOD_VERSION}-${host}.tar.gz\$" SHA256SUMS.txt | sed "s/blood-${BLOOD_VERSION}-${host}.tar.gz/blood.tgz/" | sha256sum -c -); \
  mkdir -p /opt/blood; \
  tar -xzf "$tmp/blood.tgz" -C /opt/blood; \
  rm -rf "$tmp"

ENV PATH="/opt/blood:$PATH"

WORKDIR /src
COPY package.blood package.lock ./
COPY native ./native
COPY *.blood schema.sql ./
RUN blood build --release -o /out/starmaster

FROM debian:trixie-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates curl libsodium23 libsqlite3-0 libvips-tools sqlite3 unzip util-linux \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --system --home /app --shell /usr/sbin/nologin starmaster \
  && mkdir -p /data /app/data/originals \
  && chown -R starmaster:starmaster /data /app

WORKDIR /app
COPY --from=build /out/starmaster /app/starmaster
COPY schema.sql /app/schema.sql
COPY public /app/public
COPY docker-entrypoint.sh /app/docker-entrypoint.sh
RUN chmod +x /app/docker-entrypoint.sh /app/starmaster \
  && chown -R starmaster:starmaster /app

ENV PORT=3000 \
    APP_ORIGIN="" \
    DATA_DIR=/data \
    DATABASE_PATH=/data/starmaster.db \
    ORIGINALS_DIR=/data/originals \
    IMAGE_CACHE_DIR=/data/img-cache \
    STATIC_CDN_BASE_URL="https://cdn.starmaster.online/static" \
    IMAGE_CDN_BASE_URL="https://cdn.starmaster.online/img" \
    AUTO_SEED=true \
    SEED_ZIP_PATH=/data/data.zip \
    SEED_ZIP_URL=https://media.githubusercontent.com/media/ethanniser/NextFaster/main/data/data.zip \
    SEED_MIRROR_IMAGES=true \
    WARM_IMAGE_CACHE=false \
    NODE_ENV=production

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD curl -fsS http://127.0.0.1:3000/healthz || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
