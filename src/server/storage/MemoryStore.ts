import {
  ATOMIC_MAX_ATTEMPTS,
  type AtomicResult,
  ConcurrencyError,
  type KeyValueStore,
  type SortedSetMember,
} from './KeyValueStore';

/**
 * In-memory KeyValueStore with real optimistic-concurrency semantics. Every
 * operation yields to the event loop, so concurrent requests interleave the
 * way they would against Redis. Used by unit and integration tests.
 */
export class MemoryStore implements KeyValueStore {
  private strings = new Map<string, string>();
  private hashes = new Map<string, Map<string, string>>();
  private zsets = new Map<string, Map<string, number>>();
  private versions = new Map<string, number>();
  /** Lets tests observe how many optimistic retries happened. */
  public atomicRetries = 0;

  private bump(key: string) {
    this.versions.set(key, (this.versions.get(key) ?? 0) + 1);
  }

  async get(key: string) {
    await tick();
    return this.strings.get(key);
  }

  async set(key: string, value: string, options?: { nx?: boolean }) {
    await tick();
    if (options?.nx && this.strings.has(key)) return false;
    this.strings.set(key, value);
    this.bump(key);
    return true;
  }

  async del(...keys: string[]) {
    await tick();
    for (const key of keys) {
      this.strings.delete(key);
      this.hashes.delete(key);
      this.zsets.delete(key);
      this.bump(key);
    }
  }

  async hGet(key: string, field: string) {
    await tick();
    return this.hashes.get(key)?.get(field);
  }

  async hSet(key: string, values: Record<string, string>) {
    await tick();
    const hash = this.hashes.get(key) ?? new Map<string, string>();
    for (const [field, value] of Object.entries(values)) hash.set(field, value);
    this.hashes.set(key, hash);
    this.bump(key);
  }

  async hGetAll(key: string) {
    await tick();
    return Object.fromEntries(this.hashes.get(key) ?? []);
  }

  async hDel(key: string, fields: string[]) {
    await tick();
    const hash = this.hashes.get(key);
    for (const field of fields) hash?.delete(field);
    this.bump(key);
  }

  async zAdd(key: string, ...members: SortedSetMember[]) {
    await tick();
    const zset = this.zsets.get(key) ?? new Map<string, number>();
    for (const { member, score } of members) zset.set(member, score);
    this.zsets.set(key, zset);
    this.bump(key);
  }

  async zRem(key: string, members: string[]) {
    await tick();
    const zset = this.zsets.get(key);
    for (const member of members) zset?.delete(member);
    this.bump(key);
  }

  async zScore(key: string, member: string) {
    await tick();
    return this.zsets.get(key)?.get(member);
  }

  private sorted(key: string, reverse: boolean): SortedSetMember[] {
    const entries = [...(this.zsets.get(key) ?? new Map<string, number>()).entries()].map(([member, score]) => ({
      member,
      score,
    }));
    entries.sort((a, b) => a.score - b.score || a.member.localeCompare(b.member));
    return reverse ? entries.reverse() : entries;
  }

  async zRangeByRank(key: string, start: number, stop: number, reverse: boolean) {
    await tick();
    const all = this.sorted(key, reverse);
    const end = stop < 0 ? all.length + stop : stop;
    return all.slice(start, end + 1);
  }

  async zRevRank(key: string, member: string) {
    await tick();
    const index = this.sorted(key, true).findIndex((entry) => entry.member === member);
    return index === -1 ? undefined : index;
  }

  async zCard(key: string) {
    await tick();
    return this.zsets.get(key)?.size ?? 0;
  }

  async atomicUpdate<T>(key: string, mutate: (current: string | undefined) => AtomicResult<T>): Promise<T> {
    for (let attempt = 0; attempt < ATOMIC_MAX_ATTEMPTS; attempt += 1) {
      const watchedVersion = this.versions.get(key) ?? 0;
      const current = await this.get(key);
      const outcome = mutate(current);
      if (outcome.write === undefined) return outcome.result;
      await tick();
      if ((this.versions.get(key) ?? 0) === watchedVersion) {
        this.strings.set(key, outcome.write);
        this.bump(key);
        return outcome.result;
      }
      this.atomicRetries += 1;
    }
    throw new ConcurrencyError();
  }

  /** Test helper. */
  keys(): string[] {
    return [...this.strings.keys(), ...this.hashes.keys(), ...this.zsets.keys()];
  }
}

function tick() {
  return new Promise<void>((resolve) => setImmediate(resolve));
}
