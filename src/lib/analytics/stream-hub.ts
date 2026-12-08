import type { Context } from "hono";
import { type SSEStreamingApi, streamSSE } from "hono/streaming";
import {
  buildDashboardPayload,
  type LiveBusStats,
  wirePresenceWhileConnected,
} from "@/lib/analytics";
import { liveBus, writePatch, writeSignals } from "@/lib/datastar";
import { analyticsSseUpdates } from "./ssr-fragments";

const TICK_MS = Number(process.env.ANALYTICS_STREAM_INTERVAL_MS ?? 2000);

type BunServer = {
  timeout?: (req: Request, seconds: number) => void;
};

class AnalyticsStreamHub {
  private readonly clients = new Set<SSEStreamingApi>();
  private ticker: ReturnType<typeof setInterval> | null = null;

  clientCount(): number {
    return this.clients.size;
  }

  private ensureTicker() {
    if (this.ticker) return;
    this.ticker = setInterval(() => {
      void this.broadcastTick();
    }, TICK_MS);
    this.ticker.unref();
  }

  private stopTickerIfEmpty() {
    if (this.clients.size > 0 || !this.ticker) return;
    clearInterval(this.ticker);
    this.ticker = null;
  }

  private dashboardLiveStats(): LiveBusStats {
    const cart = liveBus.stats();
    return {
      sseConnections: cart.sseConnections,
      distinctPrincipals: cart.distinctPrincipals,
      analyticsStreamClients: this.clientCount(),
    };
  }

  private async broadcastTick() {
    if (this.clients.size === 0) return;

    const payload = buildDashboardPayload(this.dashboardLiveStats());
    const { signals, patches } = analyticsSseUpdates(payload);

    for (const stream of [...this.clients]) {
      try {
        await writeSignals(stream, signals);
        for (const patch of patches) {
          await writePatch(stream, patch);
        }
      } catch {
        this.clients.delete(stream);
      }
    }
    this.stopTickerIfEmpty();
  }

  attach(stream: SSEStreamingApi) {
    this.clients.add(stream);
    this.ensureTicker();
    return () => {
      this.clients.delete(stream);
      this.stopTickerIfEmpty();
    };
  }

  async sendInitial(stream: SSEStreamingApi) {
    const payload = buildDashboardPayload(this.dashboardLiveStats());
    const { signals, patches } = analyticsSseUpdates(payload);
    await writeSignals(stream, signals);
    for (const patch of patches) {
      await writePatch(stream, patch);
    }
  }
}

export const analyticsStreamHub = new AnalyticsStreamHub();

export function snapshotDashboardForSsr() {
  return buildDashboardPayload(
    {
      sseConnections: liveBus.stats().sseConnections,
      distinctPrincipals: liveBus.stats().distinctPrincipals,
      analyticsStreamClients: analyticsStreamHub.clientCount(),
    },
    { recordSample: false },
  );
}

export function openAnalyticsStream(c: Context) {
  const server = (c.env as { server?: BunServer } | undefined)?.server;
  server?.timeout?.(c.req.raw, 0);

  const tabId = c.get("tabId");

  return streamSSE(c, async (stream) => {
    const detach = analyticsStreamHub.attach(stream);
    wirePresenceWhileConnected(tabId, stream);
    await analyticsStreamHub.sendInitial(stream);

    await new Promise<void>((resolve) => {
      stream.onAbort(() => {
        detach();
        resolve();
      });
    });
  });
}
