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
  const ramp = parseDurationEnv("K6_RAMP", "3m");
  const hold = parseDurationEnv("K6_HOLD", "10m");
  const rampDown = parseDurationEnv("K6_RAMP_DOWN", "2m");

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

export const defaultThresholds = {
  http_req_failed: ["rate<0.02"],
  http_req_duration: ["p(95)<3000"],
};