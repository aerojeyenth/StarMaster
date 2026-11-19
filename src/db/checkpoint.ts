import { Worker } from "node:worker_threads";

export const databasePath = process.env.DATABASE_PATH ?? "./data/starmaster.db";

const DEFAULT_INTERVAL_MS = 60_000;

export function isWalBackgroundCheckpointEnabled(): boolean {
  const raw = process.env.WAL_CHECKPOINT?.trim().toLowerCase();
  if (raw === "0" || raw === "false" || raw === "off") return false;
  return true;
}

/** PASSIVE checkpoints on a dedicated connection so commits on the main db avoid auto-checkpoint pauses. */
export function startWalCheckpointWorker(): Worker | null {
  if (!isWalBackgroundCheckpointEnabled()) return null;

  const intervalMs = Math.max(
    5_000,
    Number(process.env.WAL_CHECKPOINT_INTERVAL_MS ?? DEFAULT_INTERVAL_MS),
  );

  const worker = new Worker(new URL("./checkpoint-worker.ts", import.meta.url), {
    workerData: { databasePath, intervalMs },
  });

  worker.on("error", (error) => {
    console.error("[wal] checkpoint worker error:", error);
  });

  worker.unref();
  console.log(`[wal] background checkpoint every ${intervalMs}ms`);
  return worker;
}
