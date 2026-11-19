import http from "k6/http";
import { check, sleep } from "k6";
import { discoverPaths, pickRandom, slugFromProductPath } from "./lib/discover.js";
import { loadConfig, loadThresholds } from "./lib/env.js";

const config = loadConfig();
const thresholds = loadThresholds(config.vuMax);

function scenarioDuration() {
  // Rough total for the perf poller scenario (ramp + hold + rampDown).
  const parts = config.stages;
  const holdStage = parts[1];
  const rampStage = parts[0];
  const rampDownStage = parts[2];
  const toSeconds = (d) => {
    const m = /^(\d+)([smh])$/.exec(d);
    if (!m) return 0;
    const n = Number.parseInt(m[1], 10);
    if (m[2] === "s") return n;
    if (m[2] === "m") return n * 60;
    if (m[2] === "h") return n * 3600;
    return 0;
  };
  return (
    toSeconds(rampStage.duration) +
    toSeconds(holdStage.duration) +
    toSeconds(rampDownStage.duration)
  );
}

const scenarios = {
  realistic_browse: {
    executor: "ramping-vus",
    startVUs: 0,
    stages: config.stages,
    exec: "browse",
  },
};

if (config.perfToken) {
  scenarios.perf_snapshot = {
    executor: "constant-vus",
    vus: 1,
    duration: `${scenarioDuration()}s`,
    gracefulStop: "10s",
    exec: "pollPerf",
  };
}

export const options = {
  scenarios,
  thresholds,
  tags: { test: "realistic-stress" },
  gracefulRampDown: config.vuMax >= 1000 ? "2m" : "30s",
};

export function setup() {
  const health = http.get(`${config.baseUrl}/healthz`, {
    tags: { name: "setup:healthz" },
    timeout: "30s",
  });
  if (health.status !== 200) {
    throw new Error(`/healthz returned ${health.status}, aborting load test`);
  }

  const paths = discoverPaths(config.baseUrl);
  console.log(
    `discovered collections=${paths.collections.length} categories=${paths.categories.length} products=${paths.products.length}`,
  );

  return {
    baseUrl: config.baseUrl,
    origin: config.origin,
    perfToken: config.perfToken,
    searchTerms: config.searchTerms,
    paths,
  };
}

function pageHeaders(origin, referer) {
  return {
    Accept: "text/html,application/xhtml+xml",
    Origin: origin,
    Referer: referer,
  };
}

export function browse(data) {
  const jar = http.cookieJar();
  const { baseUrl, origin, searchTerms, paths } = data;
  const referer = `${baseUrl}/`;

  const roll = Math.random() * 100;

  if (roll < 35) {
    const path =
      Math.random() < 0.4
        ? pickRandom(paths.collections)
        : pickRandom(paths.categories);
    if (path) {
      const res = http.get(`${baseUrl}${path}`, {
        jar,
        headers: pageHeaders(origin, referer),
        tags: { name: "GET catalog page" },
        timeout: "60s",
      });
      check(res, { "catalog 200": (r) => r.status === 200 });
    }
  } else if (roll < 60) {
    const path = pickRandom(paths.products) || pickRandom(paths.categories);
    if (path) {
      const res = http.get(`${baseUrl}${path}`, {
        jar,
        headers: pageHeaders(origin, `${baseUrl}${path}`),
        tags: { name: "GET product page" },
        timeout: "60s",
      });
      check(res, { "product 200": (r) => r.status === 200 });
    }
  } else if (roll < 80) {
    const q = pickRandom(searchTerms);
    const res = http.get(`${baseUrl}/api/search?q=${encodeURIComponent(q)}`, {
      jar,
      headers: {
        Accept: "text/html",
        Origin: origin,
        Referer: referer,
      },
      tags: { name: "GET api search" },
      timeout: "30s",
    });
    check(res, { "search 200": (r) => r.status === 200 });
  } else if (roll < 90) {
    const css = http.get(`${baseUrl}/styles.css`, {
      tags: { name: "GET styles.css" },
      timeout: "30s",
    });
    const js = http.get(`${baseUrl}/datastar.js`, {
      tags: { name: "GET datastar.js" },
      timeout: "30s",
    });
    check(css, { "styles 200": (r) => r.status === 200 });
    check(js, { "datastar 200": (r) => r.status === 200 });
  } else {
    const productPath = pickRandom(paths.products);
    if (!productPath) {
      sleep(0.1);
      return;
    }

    const productUrl = `${baseUrl}${productPath}`;
    const pageRes = http.get(productUrl, {
      jar,
      headers: pageHeaders(origin, referer),
      tags: { name: "GET product before cart" },
      timeout: "60s",
    });
    if (pageRes.status !== 200) {
      return;
    }

    const slug = slugFromProductPath(productPath);
    if (!slug) {
      return;
    }

    const cartRes = http.post(
      `${baseUrl}/api/cart/add?productSlug=${encodeURIComponent(slug)}`,
      null,
      {
        jar,
        headers: {
          Accept: "text/html",
          Origin: origin,
          Referer: productUrl,
        },
        tags: { name: "POST cart add" },
        timeout: "30s",
      },
    );
    check(cartRes, {
      "cart add ok": (r) => r.status === 200 || r.status === 204,
    });
  }

  sleep(Math.random() * 0.5 + 0.1);
}

export function pollPerf(data) {
  if (!data.perfToken) {
    sleep(15);
    return;
  }

  const res = http.get(`${data.baseUrl}/healthz/perf`, {
    headers: {
      Authorization: `Bearer ${data.perfToken}`,
      Accept: "application/json",
    },
    tags: { name: "GET healthz perf" },
    timeout: "30s",
  });

  if (res.status === 200) {
    try {
      const body = JSON.parse(res.body);
      const page = body["http.page"];
      const db = body["db.query"];
      if (page?.n) {
        console.log(
          `[perf] http.page n=${page.n} p50=${page.p50} p90=${page.p90} p99=${page.p99}`,
        );
      }
      if (db?.n) {
        console.log(
          `[perf] db.query n=${db.n} p50=${db.p50} p90=${db.p90} p99=${db.p99}`,
        );
      }
    } catch {
      console.log("[perf] snapshot received (parse skipped)");
    }
  } else {
    console.warn(`[perf] /healthz/perf status=${res.status}`);
  }

  sleep(15);
}