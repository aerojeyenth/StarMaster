import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import os from "node:os";
import { isValidTabId } from "@/lib/auth/cart-principal";
import type { PercentileSummary, PerfMetric } from "./perf";
import { snapshot } from "./perf";

/** Ignore CPU samples shorter than this (avoids SSR + SSE double-samples and spikes). */
const MIN_CPU_SAMPLE_MS = 500;

const PAGE_VIEWS_META_KEY = "page_views_total";
/** Persist page_views_total at most this often; counter stays correct in memory between flushes. */
const LIFETIME_FLUSH_MS = 60_000;

const PRESENCE_MAX_AGE_MS = 45_000;
/** Refresh presence while `/live` or `/analytics/stream` is connected (must stay below max age). */
export const PRESENCE_HEARTBEAT_MS = 30_000;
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
  if (!isValidTabId(tabId)) return;
  const geo = mockGeo(tabId);
  presence.set(tabId, {
    tabId,
    ...geo,
    lastSeen: Date.now(),
  });
}

type AbortableStream = { onAbort: (handler: () => void) => void };

/** Count the tab as active while its long-lived SSE connection stays open. */
export function wirePresenceWhileConnected(tabId: string, stream: AbortableStream): void {
  if (!isValidTabId(tabId)) return;
  touchPresence(tabId);
  const timer = setInterval(() => touchPresence(tabId), PRESENCE_HEARTBEAT_MS);
  timer.unref?.();
  stream.onAbort(() => clearInterval(timer));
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
let lastCpuPercent = 0;

function sampleProcessCpuPercent(shouldSample: boolean): number {
  if (!shouldSample) return lastCpuPercent;

  const now = performance.now();
  const elapsedMs = now - lastCpuAt;
  if (elapsedMs < MIN_CPU_SAMPLE_MS) return lastCpuPercent;

  const current = process.cpuUsage(lastCpu);
  lastCpu = process.cpuUsage();
  lastCpuAt = now;

  const micros = current.user + current.system;
  const pct = (micros / 1000 / elapsedMs) * 100;
  const cores = Math.max(1, os.cpus().length);
  lastCpuPercent = Math.min(100, Math.round((pct / cores) * 10) / 10);
  return lastCpuPercent;
}

let darwinHostUsedCache: { used: number; at: number } | null = null;
const DARWIN_MEM_TTL_MS = 10_000;

/** macOS `os.freemem()` is mostly “available,” not Activity Monitor–style used RAM. */
function darwinHostUsedBytes(): number | null {
  const now = Date.now();
  if (darwinHostUsedCache && now - darwinHostUsedCache.at < DARWIN_MEM_TTL_MS) {
    return darwinHostUsedCache.used;
  }
  try {
    const out = execSync("vm_stat", { encoding: "utf8" });
    const pageSizeMatch = out.match(/page size of (\d+) bytes/);
    const pageSize = pageSizeMatch ? Number(pageSizeMatch[1]) : 4096;
    const pages = (label: string) => {
      const m = out.match(new RegExp(`${label}:\\s+([\\d.]+)`));
      return m ? Number(m[1]!.replace(/\./g, "")) : 0;
    };
    const usedPages =
      pages("Pages wired down") +
      pages("Pages active") +
      pages("Pages occupied by compressor");
    const used = usedPages * pageSize;
    darwinHostUsedCache = { used, at: now };
    return used;
  } catch {
    return null;
  }
}

function readCgroupMemoryBytes(): { used: number; total: number } | null {
  try {
    const current = Number(readFileSync("/sys/fs/cgroup/memory.current", "utf8").trim());
    const maxRaw = readFileSync("/sys/fs/cgroup/memory.max", "utf8").trim();
    const total = maxRaw === "max" ? os.totalmem() : Number(maxRaw);
    if (!Number.isFinite(current) || !Number.isFinite(total) || total <= 0) return null;
    return { used: current, total };
  } catch {
    return null;
  }
}

function hostMemoryBytes(): { used: number; total: number } {
  const cgroup = readCgroupMemoryBytes();
  if (cgroup) return cgroup;

  const total = os.totalmem();
  if (process.platform === "darwin") {
    const used = darwinHostUsedBytes() ?? total - os.freemem();
    return { used: Math.min(Math.max(0, used), total), total };
  }
  const used = total - os.freemem();
  return { used: Math.max(0, used), total };
}

function memorySnapshot(): MemorySnapshot {
  const mem = process.memoryUsage();
  const toMb = (n: number) => Math.round((n / 1024 / 1024) * 10) / 10;
  const host = hostMemoryBytes();
  const machineTotalMb = toMb(host.total);
  const machineUsedMb = toMb(host.used);
  const machineFreeMb = Math.max(0, Math.round((machineTotalMb - machineUsedMb) * 10) / 10);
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
  const cpu = sampleProcessCpuPercent(recordSample);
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
