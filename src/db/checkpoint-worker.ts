import { Database } from "bun:sqlite";
import { workerData } from "node:worker_threads";

type CheckpointWorkerData = {
  databasePath: string;
  intervalMs: number;
};

const data = workerData as CheckpointWorkerData;

const db = new Database(data.databasePath, { readonly: false, safeIntegers: true });
db.exec("PRAGMA busy_timeout = 10000;");

function passiveCheckpoint(): void {
  try {
    db.exec("PRAGMA wal_checkpoint(PASSIVE);");
  } catch (error) {
    console.warn("[wal] background checkpoint failed:", error);
  }
}

passiveCheckpoint();
setInterval(passiveCheckpoint, data.intervalMs).unref();
