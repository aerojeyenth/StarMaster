/**
 * Shared k6 environment configuration.
 * @see loadtest/README.md
 */

function parseIntEnv(name, fallback) {
  const raw = __ENV[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

function parseDurationEnv(name, fallback) {
  const raw = __ENV[name];
  if (raw === undefined || raw === "") return fallback;
  return raw;
}

export function loadConfig() {
  const baseUrl = (__ENV.BASE_URL || "https://starmaster.89.116.33.105.sslip.io").replace(
    /\/+$/,
    "",
  );

  let origin = (__ENV.ORIGIN || "").trim();
  if (!origin) {
    try {
      origin = new URL(baseUrl).origin;
    } catch {
      origin = baseUrl;
    }
  }

  const vuMax = parseIntEnv("K6_VUS_MAX", 80);

  /** Longer ramps for high VU counts (unless overridden). ~25–50 VUs/s ramp rate. */
  const stageDefaults =
    vuMax >= 3000
      ? { ramp: "10m", hold: "15m", rampDown: "5m" }
      : vuMax >= 500
        ? { ramp: "5m", hold: "10m", rampDown: "3m" }
        : { ramp: "3m", hold: "10m", rampDown: "2m" };

  const ramp = parseDurationEnv("K6_RAMP", stageDefaults.ramp);
  const hold = parseDurationEnv("K6_HOLD", stageDefaults.hold);
  const rampDown = parseDurationEnv("K6_RAMP_DOWN", stageDefaults.rampDown);

  return {
    baseUrl,
    origin,
    perfToken: (__ENV.PERF_TOKEN || "").trim(),
    vuMax,
    stages: [
      { duration: ramp, target: vuMax },
      { duration: hold, target: vuMax },
      { duration: rampDown, target: 0 },
    ],
    searchTerms: [
      "acrylic",
      "paper",
      "brush",
      "canvas",
      "pencil",
      "ink",
      "clay",
      "frame",
      "watercolor",
      "sketch",
    ],
  };
}

export function loadThresholds(vuMax) {
  const strict = (__ENV.K6_STRICT_THRESHOLDS || "").trim() !== "0";
  if (!strict) {
    return {};
  }
  if (vuMax >= 1000) {
    return {
      http_req_failed: ["rate<0.05"],
      http_req_duration: ["p(95)<10000"],
    };
  }
  return {
    http_req_failed: ["rate<0.02"],
    http_req_duration: ["p(95)<3000"],
    "http_req_duration{name:GET api search}": ["p(95)<500"],
    "http_req_duration{name:POST cart add}": ["p(95)<500"],
  };
}