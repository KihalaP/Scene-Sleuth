/**
 * The subset of Redis the app relies on. Services depend on this interface,
 * not on Devvit directly, so they can be unit-tested with MemoryStore.
 */
export type SortedSetMember = { member: string; score: number };

export type AtomicResult<T> =
  | { write: string; result: T }
  | { write?: undefined; result: T };

export type KeyValueStore = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, options?: { nx?: boolean }): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hSet(key: string, values: Record<string, string>): Promise<void>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hDel(key: string, fields: string[]): Promise<void>;
  zAdd(key: string, ...members: SortedSetMember[]): Promise<void>;
  zRem(key: string, members: string[]): Promise<void>;
  zScore(key: string, member: string): Promise<number | undefined>;
  /** Highest score first when reverse is true. Inclusive rank indexes. */
  zRangeByRank(key: string, start: number, stop: number, reverse: boolean): Promise<SortedSetMember[]>;
  zRevRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  /**
   * Optimistic read-modify-write of one key (WATCH/MULTI/EXEC). `mutate` may
   * run more than once if another request wins the race, so it must be pure.
   */
  atomicUpdate<T>(key: string, mutate: (current: string | undefined) => AtomicResult<T>): Promise<T>;
};

export class ConcurrencyError extends Error {
  constructor() {
    super('Too many concurrent updates');
    this.name = 'ConcurrencyError';
  }
}

export const ATOMIC_MAX_ATTEMPTS = 6;
