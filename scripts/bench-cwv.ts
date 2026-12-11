/**
 * Apples-to-apples Core Web Vitals: Datastar vs Remix 3 vs Next Faster.
 *
 * Run: bun run bench:cwv
 * Browsers: bunx playwright install chromium
 */
import { type Browser, chromium } from "playwright";

interface Target {
  name: string;
  base: string;
}

interface RouteSpec {
  label: string;
  path: string;
}

interface BytesByType {
  Document: number;
  Stylesheet: number;
  Script: number;
  Image: number;
  Font: number;
  Other: number;
}

interface WarmMetrics {
  ttfb: number;
  fcp: number;
  lcp: number;
  cls: number;
  tbt: number;
}

interface LoadSample extends WarmMetrics {
  domNodes: number;
  blockingStyles: number;
  reqCount: number;
  totalBytes: number;
  bytesByType: BytesByType;
  warm: WarmMetrics | null;
}

interface ColdSummary {
  ttfb: number;
  fcp: number;
  lcp: number;
  fcpMinusTtfb: number;
  lcpMinusTtfb: number;
  cls: number;
  tbt: number;
  totalKB: number;
  htmlKB: number;
  cssKB: number;
  jsKB: number;
  imgKB: number;
  reqs: number;
  domNodes: number;
  blockingStyles: number;
}

interface WarmSummary {
  ttfb: number;
  fcp: number;
  lcp: number;
  cls: number;
}

interface InpSample {
  interactions: number;
  maxMs: number;
  medianMs: number;
}

interface InpSummary {
  medianMaxInpMs: number;
  medianInteractionMs: number;
}

interface MeasureLoadOptions {
  viewport: { width: number; height: number };
  mobile: boolean;
  cpuThrottle: number;
  measureWarm: boolean;
  network?: {
    offline: boolean;
    latency: number;
    downloadThroughput: number;
    uploadThroughput: number;
  };
}

interface CwvWindowState {
  lcp: number;
  cls: number;
  fcp: number;
  tbt: number;
  inpEvents: Array<{ name: string; duration: number }>;
}

interface BenchConfig {
  targets: Target[];
  runs: number;
  inpRuns: number;
  json: boolean;
  skipMobile: boolean;
  skipInp: boolean;
}

const DEFAULT_DATASTAR_URL = "https://starmaster.fly.dev";
const DEFAULT_REMIX_URL = "https://starmaster-remix.unpkg.workers.dev";
const DEFAULT_NEXT_FASTER_URL = "https://next-faster.vercel.app";

const PAGES: ReadonlyArray<RouteSpec> = [
  { label: "Home", path: "/" },
  { label: "Collection", path: "/art-books-and-educational-materials" },
  { label: "Category", path: "/products/anatomy-and-figure-drawing" },
  { label: "Subcategory", path: "/products/anatomy-and-figure-drawing/3d-anatomy-models" },
  {
    label: "Product",
    path: "/products/drawing-accessories/Zipper-Cases/canvas-zipper-tool-bag",
  },
];

const MOBILE_PAGES: ReadonlyArray<RouteSpec> = [PAGES[0]!, PAGES[2]!, PAGES[4]!];

function parseArgs(argv: ReadonlyArray<string>): BenchConfig {
  let datastarUrl = process.env.DATASTAR_URL ?? DEFAULT_DATASTAR_URL;
  let remixUrl = process.env.REMIX_URL ?? DEFAULT_REMIX_URL;
  let nextFasterUrl = process.env.NEXT_FASTER_URL ?? DEFAULT_NEXT_FASTER_URL;
  let nameA = process.env.BENCH_NAME_A ?? "Datastar";
  let nameB = process.env.BENCH_NAME_B ?? "Remix 3";
  let nameC = process.env.BENCH_NAME_C ?? "Next Faster";
  let runs = 5;
  let inpRuns = 3;
  let json = false;
  let skipMobile = false;
  let skipInp = false;
  let skipNextFaster = false;

  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") {
      console.log(`StarMaster apples-to-apples Core Web Vitals benchmark

Usage:
  bun run bench:cwv -- [options]

Options:
  --datastar=<url>      Origin A (default: ${DEFAULT_DATASTAR_URL})
  --remix=<url>         Origin B (default: ${DEFAULT_REMIX_URL})
  --next-faster=<url>   Origin C (default: ${DEFAULT_NEXT_FASTER_URL})
  --name-a=<label>      Label A (default: Datastar)
  --name-b=<label>      Label B (default: Remix 3)
  --name-c=<label>      Label C (default: Next Faster)
  --skip-next-faster    Compare A and B only (2-way)
  --runs=<n>            Interleaved runs per route (default: 5)
  --inp-runs=<n>        Runs per INP suite (default: 3)
  --skip-mobile         Skip 4x CPU throttled mobile suite
  --skip-inp            Skip interactive INP suite
  --json                Emit raw JSON instead of Markdown tables

Example:
  bun run bench:cwv -- --skip-mobile --skip-inp --runs=3
`);
      process.exit(0);
    } else if (arg.startsWith("--datastar=")) {
      datastarUrl = arg.slice("--datastar=".length).replace(/\/$/, "");
    } else if (arg.startsWith("--remix=")) {
      remixUrl = arg.slice("--remix=".length).replace(/\/$/, "");
    } else if (arg.startsWith("--next-faster=")) {
      nextFasterUrl = arg.slice("--next-faster=".length).replace(/\/$/, "");
    } else if (arg.startsWith("--name-a=")) {
      nameA = arg.slice("--name-a=".length) || nameA;
    } else if (arg.startsWith("--name-b=")) {
      nameB = arg.slice("--name-b=".length) || nameB;
    } else if (arg.startsWith("--name-c=")) {
      nameC = arg.slice("--name-c=".length) || nameC;
    } else if (arg.startsWith("--runs=")) {
      const parsed = Number.parseInt(arg.slice("--runs=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0) runs = parsed;
    } else if (arg.startsWith("--inp-runs=")) {
      const parsed = Number.parseInt(arg.slice("--inp-runs=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0) inpRuns = parsed;
    } else if (arg === "--json") {
      json = true;
    } else if (arg === "--skip-mobile") {
      skipMobile = true;
    } else if (arg === "--skip-inp") {
      skipInp = true;
    } else if (arg === "--skip-next-faster") {
      skipNextFaster = true;
    }
  }

  const targets: Target[] = [
    { name: nameA, base: datastarUrl },
    { name: nameB, base: remixUrl },
  ];
  if (!skipNextFaster) {
    targets.push({ name: nameC, base: nextFasterUrl });
  }

  return { targets, runs, inpRuns, json, skipMobile, skipInp };
}

function rotatedTargets(targets: readonly Target[], runIndex: number): Target[] {
  const n = targets.length;
  const offset = runIndex % n;
  return [...targets.slice(offset), ...targets.slice(0, offset)];
}

function emptySampleMap(targets: readonly Target[]): Record<string, LoadSample[]> {
  return Object.fromEntries(targets.map((t) => [t.name, []]));
}

function formatDeltaMs(baseline: number, value: number): string {
  const delta = round1(value - baseline);
  return `${delta >= 0 ? `+${delta}` : delta}ms`;
}

function median(values: ReadonlyArray<number>): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function installCwvObservers(): void {
  const state: CwvWindowState = { lcp: 0, cls: 0, fcp: 0, tbt: 0, inpEvents: [] };
  (window as unknown as { __cwv: CwvWindowState }).__cwv = state;

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === "first-contentful-paint") {
          state.fcp = entry.startTime;
        }
      }
    }).observe({ type: "paint", buffered: true });
  } catch {
    // Unsupported observer
  }

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        state.lcp = entry.startTime;
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {
    // Unsupported observer
  }

  try {
    let sessionValue = 0;
    let sessionEntries: Array<{ startTime: number; value: number }> = [];
    new PerformanceObserver((list) => {
      for (const raw of list.getEntries()) {
        const entry = raw as unknown as {
          hadRecentInput?: boolean;
          startTime: number;
          value: number;
        };
        if (entry.hadRecentInput) continue;
        const first = sessionEntries[0];
        const last = sessionEntries[sessionEntries.length - 1];
        if (
          first &&
          last &&
          entry.startTime - last.startTime < 1000 &&
          entry.startTime - first.startTime < 5000
        ) {
          sessionValue += entry.value;
          sessionEntries.push(entry);
        } else {
          sessionValue = entry.value;
          sessionEntries = [entry];
        }
        if (sessionValue > state.cls) {
          state.cls = sessionValue;
        }
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {
    // Unsupported observer
  }

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.duration > 50) {
          state.tbt += entry.duration - 50;
        }
      }
    }).observe({ type: "longtask", buffered: true });
  } catch {
    // Unsupported observer
  }

  try {
    new PerformanceObserver((list) => {
      for (const raw of list.getEntries()) {
        const entry = raw as unknown as {
          interactionId?: number;
          name: string;
          duration: number;
        };
        if (entry.interactionId) {
          state.inpEvents.push({ name: entry.name, duration: entry.duration });
        }
      }
    }).observe({
      type: "event",
      durationThreshold: 16,
      buffered: true,
    } as PerformanceObserverInit);
  } catch {
    // Unsupported observer
  }
}

async function measureLoad(
  browser: Browser,
  url: string,
  options: MeasureLoadOptions,
): Promise<LoadSample> {
  const ctx = await browser.newContext({
    viewport: options.viewport,
    deviceScaleFactor: options.mobile ? 2 : 1,
    isMobile: options.mobile,
  });
  await ctx.addInitScript(installCwvObservers);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");

  if (options.cpuThrottle > 1) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.cpuThrottle });
  }
  if (options.network) {
    await cdp.send("Network.emulateNetworkConditions", options.network);
  }

  const bytesByType: BytesByType = {
    Document: 0,
    Stylesheet: 0,
    Script: 0,
    Image: 0,
    Font: 0,
    Other: 0,
  };
  let reqCount = 0;
  const typeById = new Map<string, keyof BytesByType>();

  cdp.on("Network.responseReceived", (ev: { requestId: string; type?: string }) => {
    const raw = ev.type ?? "Other";
    const key: keyof BytesByType = raw in bytesByType ? (raw as keyof BytesByType) : "Other";
    typeById.set(ev.requestId, key);
  });
  cdp.on("Network.loadingFinished", (ev: { requestId: string; encodedDataLength?: number }) => {
    reqCount++;
    const key = typeById.get(ev.requestId) ?? "Other";
    bytesByType[key] += ev.encodedDataLength ?? 0;
  });

  await page.goto(url, { waitUntil: "load", timeout: 30_000 });
  await page.waitForTimeout(800);

  const metrics = await page.evaluate(() => {
    const cwv = (window as unknown as { __cwv: CwvWindowState }).__cwv;
    const nav = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    const ttfb = nav ? nav.responseStart - nav.requestStart : 0;
    return {
      ttfb,
      fcp: cwv.fcp,
      lcp: cwv.lcp,
      cls: cwv.cls,
      tbt: cwv.tbt,
      domNodes: document.getElementsByTagName("*").length,
      blockingStyles: document.querySelectorAll('link[rel="stylesheet"]').length,
    };
  });

  let warm: WarmMetrics | null = null;
  if (options.measureWarm) {
    const page2 = await ctx.newPage();
    await page2.goto(url, { waitUntil: "load", timeout: 30_000 });
    await page2.waitForTimeout(500);
    warm = await page2.evaluate(() => {
      const cwv = (window as unknown as { __cwv: CwvWindowState }).__cwv;
      const nav = performance.getEntriesByType("navigation")[0] as
        | PerformanceNavigationTiming
        | undefined;
      return {
        ttfb: nav ? nav.responseStart - nav.requestStart : 0,
        fcp: cwv.fcp,
        lcp: cwv.lcp,
        cls: cwv.cls,
        tbt: cwv.tbt,
      };
    });
    await page2.close();
  }

  await ctx.close();

  const totalBytes =
    bytesByType.Document +
    bytesByType.Stylesheet +
    bytesByType.Script +
    bytesByType.Image +
    bytesByType.Font +
    bytesByType.Other;

  return {
    ...metrics,
    reqCount,
    totalBytes,
    bytesByType,
    warm,
  };
}

async function measureInp(browser: Browser, target: Target, mobile: boolean): Promise<InpSample> {
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
  });
  await ctx.addInitScript(installCwvObservers);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  if (mobile) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }

  await page.goto(`${target.base}/`, { waitUntil: "load", timeout: 30_000 });
  await page.waitForTimeout(500);

  const search = page.locator('input[type="search"], input[placeholder*="Search" i]').first();
  await search.click();
  await search.pressSequentially("canvas", { delay: 40 });
  await page.waitForTimeout(500);

  const themeBtn = page
    .locator(
      'button[aria-label*="theme" i], button[title*="theme" i], button[aria-label*="dark" i], button[aria-label*="mode" i]',
    )
    .first();
  if (await themeBtn.isVisible().catch(() => false)) {
    await themeBtn.click();
    await page.waitForTimeout(200);
  }

  const homeEvents = await page.evaluate(
    () => (window as unknown as { __cwv: CwvWindowState }).__cwv.inpEvents,
  );

  await page.goto(`${target.base}${PAGES[4]!.path}`, { waitUntil: "load", timeout: 30_000 });
  await page.waitForTimeout(400);
  const addBtn = page
    .locator('button:has-text("Add to Cart"), button:has-text("Add to cart")')
    .first();
  if (await addBtn.isVisible().catch(() => false)) {
    await addBtn.click();
    await page.waitForTimeout(300);
    await addBtn.click();
    await page.waitForTimeout(300);
  }

  const prodEvents = await page.evaluate(
    () => (window as unknown as { __cwv: CwvWindowState }).__cwv.inpEvents,
  );
  await ctx.close();

  const durations = [...homeEvents, ...prodEvents].map((e) => e.duration).sort((a, b) => b - a);
  return {
    interactions: durations.length,
    maxMs: durations[0] ?? 0,
    medianMs: median(durations),
  };
}

function summarizeCold(samples: ReadonlyArray<LoadSample>): ColdSummary {
  return {
    ttfb: round1(median(samples.map((s) => s.ttfb))),
    fcp: round1(median(samples.map((s) => s.fcp))),
    lcp: round1(median(samples.map((s) => s.lcp))),
    fcpMinusTtfb: round1(median(samples.map((s) => s.fcp - s.ttfb))),
    lcpMinusTtfb: round1(median(samples.map((s) => s.lcp - s.ttfb))),
    cls: round4(median(samples.map((s) => s.cls))),
    tbt: round1(median(samples.map((s) => s.tbt))),
    totalKB: round1(median(samples.map((s) => s.totalBytes)) / 1024),
    htmlKB: round1(median(samples.map((s) => s.bytesByType.Document)) / 1024),
    cssKB: round1(median(samples.map((s) => s.bytesByType.Stylesheet)) / 1024),
    jsKB: round1(median(samples.map((s) => s.bytesByType.Script)) / 1024),
    imgKB: round1(median(samples.map((s) => s.bytesByType.Image)) / 1024),
    reqs: Math.round(median(samples.map((s) => s.reqCount))),
    domNodes: Math.round(median(samples.map((s) => s.domNodes))),
    blockingStyles: Math.round(median(samples.map((s) => s.blockingStyles))),
  };
}

function summarizeWarm(samples: ReadonlyArray<LoadSample>): WarmSummary {
  const warm = samples.map((s) => s.warm).filter((w): w is WarmMetrics => w !== null);
  return {
    ttfb: round1(median(warm.map((w) => w.ttfb))),
    fcp: round1(median(warm.map((w) => w.fcp))),
    lcp: round1(median(warm.map((w) => w.lcp))),
    cls: round4(median(warm.map((w) => w.cls))),
  };
}

function printMarkdownTables(
  targets: readonly Target[],
  runs: number,
  desktop: Record<string, Record<string, { cold: ColdSummary; warm: WarmSummary }>>,
  mobile: Record<string, Record<string, ColdSummary>>,
  inp: Record<string, Record<string, InpSummary>>,
): void {
  if (targets.length === 0) return;

  const baseline = targets[0]!;
  const competitors = targets.slice(1);

  console.log(`\n## Desktop Cold Cache (1440x900, median of ${runs} interleaved runs)\n`);

  const coldHeaders = [
    "Route",
    ...targets.map((t) => `${t.name} TTFB / LCP`),
    ...targets.map((t) => `${t.name} LCP−TTFB`),
    ...targets.map((t) => `${t.name} JS KB`),
    `CLS (${targets.map((t) => t.name.charAt(0)).join("/")})`,
  ];
  console.log(`| ${coldHeaders.join(" | ")} |`);
  console.log(`| ${coldHeaders.map((h, i) => (i === 0 ? ":---" : "---:")).join(" | ")} |`);

  for (const page of PAGES) {
    const cells = [page.label];
    for (const t of targets) {
      const s = desktop[page.label]![t.name]!.cold;
      cells.push(`${s.ttfb}ms / ${s.lcp}ms`);
    }
    for (const t of targets) {
      const s = desktop[page.label]![t.name]!.cold;
      cells.push(`${s.lcpMinusTtfb}ms`);
    }
    for (const t of targets) {
      const s = desktop[page.label]![t.name]!.cold;
      cells.push(String(s.jsKB));
    }
    cells.push(targets.map((t) => desktop[page.label]![t.name]!.cold.cls).join(" / "));
    console.log(`| ${cells.join(" | ")} |`);
  }

  console.log(`\n## Desktop Warm Cache (repeat visit, median of ${runs} runs)\n`);
  const warmDeltaHeaders = competitors.map((t) => `${t.name} LCP Δ`);
  console.log(
    `| Route | ${targets.map((t) => `${t.name} TTFB / LCP`).join(" | ")} | ${warmDeltaHeaders.join(" | ")} |`,
  );
  console.log(
    `| :--- | ${targets.map(() => "---:").join(" | ")} | ${competitors.map(() => "---:").join(" | ")} |`,
  );
  for (const page of PAGES) {
    const baseWarm = desktop[page.label]![baseline.name]!.warm;
    const cells = [
      page.label,
      ...targets.map((t) => {
        const w = desktop[page.label]![t.name]!.warm;
        return `${w.ttfb}ms / ${w.lcp}ms`;
      }),
      ...competitors.map((t) => {
        const w = desktop[page.label]![t.name]!.warm;
        return formatDeltaMs(baseWarm.lcp, w.lcp);
      }),
    ];
    console.log(`| ${cells.join(" | ")} |`);
  }

  if (Object.keys(mobile).length > 0) {
    console.log(
      `\n## Mobile Throttled (390x844, 4x CPU, Fast 4G 10Mbps/40ms RTT, median of ${runs} runs)\n`,
    );
    console.log(
      `| Route | ${targets.map((t) => `${t.name} TTFB / LCP (LCP−TTFB)`).join(" | ")} | TBT (${targets.map((t) => t.name.charAt(0)).join("/")}) | CLS (${targets.map((t) => t.name.charAt(0)).join("/")}) |`,
    );
    console.log(
      `| :--- | ${targets.map(() => "---:").join(" | ")} | :---: | :---: |`,
    );
    for (const page of MOBILE_PAGES) {
      const row = targets.map((t) => {
        const m = mobile[page.label]?.[t.name];
        if (!m) return "—";
        return `${m.ttfb}ms / ${m.lcp}ms (${m.lcpMinusTtfb}ms)`;
      });
      const tbt = targets.map((t) => mobile[page.label]?.[t.name]?.tbt ?? 0).join("ms / ");
      const cls = targets.map((t) => mobile[page.label]?.[t.name]?.cls ?? 0).join(" / ");
      console.log(`| ${page.label} | ${row.join(" | ")} | ${tbt}ms | ${cls} |`);
    }
  }

  if (Object.keys(inp).length > 0) {
    console.log("\n## Interactive INP (Search + Theme Toggle + Add to Cart)\n");
    console.log(`| Device | ${targets.map((t) => `${t.name} max / median`).join(" | ")} |`);
    console.log(`| :--- | ${targets.map(() => "---:").join(" | ")} |`);
    for (const [mode, label] of [
      ["desktop", "Desktop"],
      ["mobile4x", "Mobile (4x CPU)"],
    ] as const) {
      const cells = targets.map((t) => {
        const ia = inp[mode]?.[t.name];
        return ia ? `${ia.medianMaxInpMs}ms / ${ia.medianInteractionMs}ms` : "—";
      });
      console.log(`| ${label} | ${cells.join(" | ")} |`);
    }
  }
}

async function probeRoutes(targets: readonly Target[]): Promise<void> {
  const failures: string[] = [];
  for (const target of targets) {
    for (const page of PAGES) {
      const url = `${target.base}${page.path}`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: "follow" });
        if (!res.ok) {
          failures.push(`${target.name} ${page.label}: HTTP ${res.status} ${url}`);
        }
      } catch (err) {
        failures.push(`${target.name} ${page.label}: ${String(err)} (${url})`);
      }
    }
  }
  if (failures.length > 0) {
    console.warn("Route probe warnings:\n" + failures.map((f) => `  - ${f}`).join("\n"));
  }
}

async function main(): Promise<void> {
  const config = parseArgs(process.argv.slice(2));
  const { targets } = config;

  if (!config.json) {
    console.log("Comparing:");
    for (const t of targets) {
      console.log(`  - ${t.name}: ${t.base}`);
    }
    console.log(`Warming up origins across ${PAGES.length} shared routes...`);
  }

  await probeRoutes(targets);

  for (const target of targets) {
    for (const page of PAGES) {
      await fetch(`${target.base}${page.path}`, { signal: AbortSignal.timeout(15_000) }).catch(
        () => {},
      );
    }
  }

  const browser = await chromium.launch();
  try {
    const desktop: Record<string, Record<string, { cold: ColdSummary; warm: WarmSummary }>> = {};
    for (const page of PAGES) {
      desktop[page.label] = {};
      const samples = emptySampleMap(targets);
      for (let run = 0; run < config.runs; run++) {
        for (const target of rotatedTargets(targets, run)) {
          samples[target.name]!.push(
            await measureLoad(browser, `${target.base}${page.path}`, {
              viewport: { width: 1440, height: 900 },
              mobile: false,
              cpuThrottle: 1,
              measureWarm: true,
            }),
          );
        }
      }
      for (const target of targets) {
        desktop[page.label]![target.name] = {
          cold: summarizeCold(samples[target.name]!),
          warm: summarizeWarm(samples[target.name]!),
        };
      }
    }

    const mobile: Record<string, Record<string, ColdSummary>> = {};
    if (!config.skipMobile) {
      for (const page of MOBILE_PAGES) {
        mobile[page.label] = {};
        const samples = emptySampleMap(targets);
        for (let run = 0; run < config.runs; run++) {
          for (const target of rotatedTargets(targets, run)) {
            samples[target.name]!.push(
              await measureLoad(browser, `${target.base}${page.path}`, {
                viewport: { width: 390, height: 844 },
                mobile: true,
                cpuThrottle: 4,
                measureWarm: false,
                network: {
                  offline: false,
                  latency: 40,
                  downloadThroughput: (10 * 1024 * 1024) / 8,
                  uploadThroughput: (3 * 1024 * 1024) / 8,
                },
              }),
            );
          }
        }
        for (const target of targets) {
          mobile[page.label]![target.name] = summarizeCold(samples[target.name]!);
        }
      }
    }

    const inp: Record<string, Record<string, InpSummary>> = {};
    if (!config.skipInp) {
      for (const mode of ["desktop", "mobile4x"] as const) {
        inp[mode] = {};
        for (const target of targets) {
          const runs: InpSample[] = [];
          for (let i = 0; i < config.inpRuns; i++) {
            runs.push(await measureInp(browser, target, mode === "mobile4x"));
          }
          inp[mode]![target.name] = {
            medianMaxInpMs: round1(median(runs.map((r) => r.maxMs))),
            medianInteractionMs: round1(median(runs.map((r) => r.medianMs))),
          };
        }
      }
    }

    if (config.json) {
      console.log(JSON.stringify({ targets, runs: config.runs, desktop, mobile, inp }, null, 2));
    } else {
      printMarkdownTables(targets, config.runs, desktop, mobile, inp);
    }
  } finally {
    await browser.close();
  }
}

await main();