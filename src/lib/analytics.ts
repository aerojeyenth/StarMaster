import os from "node:os";
import type { PercentileSummary, PerfMetric } from "./perf";
import { snapshot } from "./perf";

const PAGE_VIEWS_META_KEY = "page_views_total";
const LIFETIME_FLUSH_MS = 5_000;

const PRESENCE_MAX_AGE_MS = 45_000;
const SERIES_LEN = 60;

export type MockViewer = {
  tabId: string;
  label: string;
  lat: number;
  lng: number;
};

type PresenceEntry = MockViewer & { lastSeen: number };

const MOCK_HUBS = [
  { label: "Dublin", lat: 53.3498, lng: -6.2603 },
  { label: "London", lat: 51.5074, lng: -0.1278 },
  { label: "Paris", lat: 48.8566, lng: 2.3522 },
  { label: "New York", lat: 40.7128, lng: -74.006 },
  { label: "Tokyo", lat: 35.6762, lng: 139.6503 },
  { label: "Singapore", lat: 1.3521, lng: 103.8198 },
  { label: "Sydney", lat: -33.8688, lng: 151.2093 },
  { label: "Mumbai", lat: 19.076, lng: 72.8777 },
  { label: "São Paulo", lat: -23.5505, lng: -46.6333 },
  { label: "Berlin", lat: 52.52, lng: 13.405 },
  { label: "Dubai", lat: 25.2048, lng: 55.2708 },
] as const;

function hashTabId(tabId: string): number {
  let h = 2166136261;
  for (let i = 0; i < tabId.length; i++) {
    h ^= tabId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mockGeo(tabId: string): Omit<MockViewer, "tabId"> {
  const h = hashTabId(tabId);
  const hub = MOCK_HUBS[h % MOCK_HUBS.length]!;
  const jitterLat = ((h % 1000) - 500) / 5000;
  const jitterLng = (((h >>> 10) % 1000) - 500) / 5000;
  return {
    label: hub.label,
    lat: hub.lat + jitterLat,
    lng: hub.lng + jitterLng,
  };
}

let pageViews = 0;
const presence = new Map<string, PresenceEntry>();

function parseMetaPageViews(raw: string | null): number {
  if (raw == null) return 0;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

let lifetimePageViews = 0;
let lifetimePageViewsHydrated = false;
let lifetimePageViewsDirty = false;
let flushTimer: ReturnType<typeof setInterval> | null = null;

/** Load meta counter after db/client is initialized (avoids client → timing → analytics cycle). */
function hydrateLifetimePageViews(): void {
  if (lifetimePageViewsHydrated) return;
  lifetimePageViewsHydrated = true;
  const { getMeta } = require("../db/client") as typeof import("../db/client");
  lifetimePageViews = parseMetaPageViews(getMeta(PAGE_VIEWS_META_KEY));
}

function registeredUserCount(): number {
  const { countRegisteredUsers } = require("../db/queries") as typeof import("../db/queries");
  return countRegisteredUsers();
}

function flushLifetimePageViews(): void {
  if (!lifetimePageViewsDirty) return;
  hydrateLifetimePageViews();
  const { setMeta } = require("../db/client") as typeof import("../db/client");
  setMeta(PAGE_VIEWS_META_KEY, String(lifetimePageViews));
  lifetimePageViewsDirty = false;
}

function ensureLifetimeFlushTimer(): void {
  if (flushTimer) return;
  flushTimer = setInterval(flushLifetimePageViews, LIFETIME_FLUSH_MS);
  flushTimer.unref();
}

/** Start flush timer at boot (outside request ALS) so Bun does not sticky-retain request context. */
export function startLifetimePageViewsFlush(): void {
  hydrateLifetimePageViews();
  ensureLifetimeFlushTimer();
}

export function incrementPageViews(): void {
  hydrateLifetimePageViews();
  pageViews += 1;
  lifetimePageViews += 1;
  lifetimePageViewsDirty = true;
}

export function touchPresence(tabId: string): void {
  const geo = mockGeo(tabId);
  presence.set(tabId, {
    tabId,
    ...geo,
    lastSeen: Date.now(),
  });
}

export function prunePresence(maxAgeMs = PRESENCE_MAX_AGE_MS): void {
  const cutoff = Date.now() - maxAgeMs;
  for (const [key, entry] of presence) {
    if (entry.lastSeen < cutoff) presence.delete(key);
  }
}

export function activeViewers(): MockViewer[] {
  prunePresence();
  return [...presence.values()].map(({ tabId, label, lat, lng }) => ({
    tabId,
    label,
    lat,
    lng,
  }));
}

export type LiveBusStats = {
  sseConnections: number;
  distinctPrincipals: number;
  analyticsStreamClients: number;
};

export type MemorySnapshot = {
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  externalMb: number;
  machineFreeMb: number;
  machineTotalMb: number;
  machineUsedMb: number;
  machineUsedPercent: number;
};

export type AnalyticsSeries = {
  httpPageP50: number[];
  machineUsedPercent: number[];
  sseConnections: number[];
};

let lastCpu = process.cpuUsage();
let lastCpuAt = performance.now();

function sampleProcessCpuPercent(): number {
  const now = performance.now();
  const elapsedMs = now - lastCpuAt;
  if (elapsedMs < 1) return 0;

  const current = process.cpuUsage(lastCpu);
  lastCpu = process.cpuUsage();
  lastCpuAt = now;

  const micros = current.user + current.system;
  const pct = (micros / 1000 / elapsedMs) * 100;
  return Math.round(pct * 10) / 10;
}

function memorySnapshot(): MemorySnapshot {
  const mem = process.memoryUsage();
  const toMb = (n: number) => Math.round((n / 1024 / 1024) * 10) / 10;
  const machineTotalMb = toMb(os.totalmem());
  const machineFreeMb = toMb(os.freemem());
  const machineUsedMb = Math.max(0, Math.round((machineTotalMb - machineFreeMb) * 10) / 10);
  const machineUsedPercent =
    machineTotalMb > 0 ? Math.round((machineUsedMb / machineTotalMb) * 1000) / 10 : 0;
  return {
    rssMb: toMb(mem.rss),
    heapUsedMb: toMb(mem.heapUsed),
    heapTotalMb: toMb(mem.heapTotal),
    externalMb: toMb(mem.external),
    machineFreeMb,
    machineTotalMb,
    machineUsedMb,
    machineUsedPercent,
  };
}

const series: AnalyticsSeries = {
  httpPageP50: [],
  machineUsedPercent: [],
  sseConnections: [],
};

function pushSeries(metric: keyof AnalyticsSeries, value: number) {
  const buf = series[metric];
  buf.push(value);
  if (buf.length > SERIES_LEN) buf.splice(0, buf.length - SERIES_LEN);
}

export type DashboardPayload = {
  /** Successful HTML responses since this process started (ops/debug). */
  pageViews: number;
  /** All-time successful HTML views (persisted in meta). */
  lifetimePageViews: number;
  registeredUserCount: number;
  activeViewerCount: number;
  viewers: MockViewer[];
  perf: Record<PerfMetric, PercentileSummary>;
  memory: MemorySnapshot;
  processCpuPercent: number;
  live: LiveBusStats;
  series: AnalyticsSeries;
};

export function buildDashboardPayload(
  live: LiveBusStats,
  options?: { recordSample?: boolean },
): DashboardPayload {
  const recordSample = options?.recordSample !== false;
  hydrateLifetimePageViews();
  prunePresence();
  const viewers = activeViewers();
  const perf = snapshot();
  const memory = memorySnapshot();
  const cpu = sampleProcessCpuPercent();
  const sseTotal = live.sseConnections + live.analyticsStreamClients;

  if (recordSample) {
    pushSeries("httpPageP50", perf["http.page"].p50);
    pushSeries("machineUsedPercent", memory.machineUsedPercent);
    pushSeries("sseConnections", sseTotal);
  }

  return {
    pageViews,
    lifetimePageViews,
    registeredUserCount: registeredUserCount(),
    activeViewerCount: viewers.length,
    viewers,
    perf,
    memory,
    processCpuPercent: cpu,
    live,
    series: {
      httpPageP50: [...series.httpPageP50],
      machineUsedPercent: [...series.machineUsedPercent],
      sseConnections: [...series.sseConnections],
    },
  };
}
