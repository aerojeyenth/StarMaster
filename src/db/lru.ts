import { cacheKeyBytes } from "./cache-size";

export type LruCacheOptions<V> = {
  maxEntries: number;
  maxBytes?: number;
  sizeOf?: (value: V) => number;
  sizeOfKey?: (key: unknown) => number;
};

/** Tiny LRU map: get refreshes recency; set evicts oldest when over capacity or byte budget. */
export class LruCache<K, V> {
  private readonly map = new Map<K, V>();
  private readonly entryBytes = new Map<K, number>();
  private bytes = 0;
  private readonly maxBytes?: number;
  private readonly sizeOf: (value: V) => number;
  private readonly sizeOfKey: (key: K) => number;

  constructor(maxEntries: number, options?: Omit<LruCacheOptions<V>, "maxEntries">);
  constructor(options: LruCacheOptions<V>);
  constructor(
    maxEntriesOrOptions: number | LruCacheOptions<V>,
    options?: Omit<LruCacheOptions<V>, "maxEntries">,
  ) {
    const resolved: LruCacheOptions<V> =
      typeof maxEntriesOrOptions === "number"
        ? { maxEntries: maxEntriesOrOptions, ...options }
        : maxEntriesOrOptions;

    if (resolved.maxEntries < 1) throw new Error("LruCache maxEntries must be >= 1");

    this.maxEntries = resolved.maxEntries;
    this.maxBytes = resolved.maxBytes;
    this.sizeOf = resolved.sizeOf ?? (() => 1);
    this.sizeOfKey =
      resolved.sizeOfKey ?? ((key: K) => (typeof key === "string" ? cacheKeyBytes(key) : 48));
  }

  private readonly maxEntries: number;

  get(key: K): V | undefined {
    const value = this.map.get(key);
    if (value === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.removeEntry(key);
    }

    const weight = this.sizeOfKey(key) + this.sizeOf(value);
    this.map.set(key, value);
    this.entryBytes.set(key, weight);
    this.bytes += weight;

    this.evictWhileOverLimit();
  }

  delete(key: K): void {
    this.removeEntry(key);
  }

  clear(): void {
    this.map.clear();
    this.entryBytes.clear();
    this.bytes = 0;
  }

  get size(): number {
    return this.map.size;
  }

  get estimatedBytes(): number {
    return this.bytes;
  }

  private removeEntry(key: K): void {
    if (!this.map.has(key)) return;
    const weight = this.entryBytes.get(key);
    if (weight !== undefined) this.bytes -= weight;
    this.entryBytes.delete(key);
    this.map.delete(key);
  }

  private evictWhileOverLimit(): void {
    while (
      this.map.size > this.maxEntries ||
      (this.maxBytes !== undefined && this.bytes > this.maxBytes)
    ) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.removeEntry(oldest);
    }
  }
}
