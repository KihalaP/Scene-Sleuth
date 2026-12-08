import { redis } from '@devvit/web/server';
import {
  ATOMIC_MAX_ATTEMPTS,
  type AtomicResult,
  ConcurrencyError,
  type KeyValueStore,
  type SortedSetMember,
} from './KeyValueStore';

/** KeyValueStore backed by Devvit's installation-scoped Redis. */
export class DevvitRedisStore implements KeyValueStore {
  async get(key: string) {
    return (await redis.get(key)) ?? undefined;
  }

  async set(key: string, value: string, options?: { nx?: boolean }) {
    if (options?.nx) {
      // SET NX returns an empty/falsy reply when the key already exists.
      const reply = await redis.set(key, value, { nx: true });
      return Boolean(reply);
    }
    await redis.set(key, value);
    return true;
  }

  async del(...keys: string[]) {
    if (keys.length > 0) await redis.del(...keys);
  }

  async hGet(key: string, field: string) {
    return (await redis.hGet(key, field)) ?? undefined;
  }

  async hSet(key: string, values: Record<string, string>) {
    if (Object.keys(values).length > 0) await redis.hSet(key, values);
  }

  async hGetAll(key: string) {
    return (await redis.hGetAll(key)) ?? {};
  }

  async hDel(key: string, fields: string[]) {
    if (fields.length > 0) await redis.hDel(key, fields);
  }

  async zAdd(key: string, ...members: SortedSetMember[]) {
    if (members.length > 0) await redis.zAdd(key, ...members);
  }

  async zRem(key: string, members: string[]) {
    if (members.length > 0) await redis.zRem(key, members);
  }

  async zScore(key: string, member: string) {
    return (await redis.zScore(key, member)) ?? undefined;
  }

  async zRangeByRank(key: string, start: number, stop: number, reverse: boolean) {
    return await redis.zRange(key, start, stop, { by: 'rank', reverse });
  }

  async zRevRank(key: string, member: string) {
    const [rank, total] = await Promise.all([redis.zRank(key, member), redis.zCard(key)]);
    if (rank === undefined || rank === null) return undefined;
    return total - 1 - rank;
  }

  async zCard(key: string) {
    return await redis.zCard(key);
  }

  async atomicUpdate<T>(key: string, mutate: (current: string | undefined) => AtomicResult<T>): Promise<T> {
    for (let attempt = 0; attempt < ATOMIC_MAX_ATTEMPTS; attempt += 1) {
      const txn = await redis.watch(key);
      let outcome: AtomicResult<T>;
      try {
        const current = (await redis.get(key)) ?? undefined;
        outcome = mutate(current);
      } catch (error) {
        await txn.unwatch();
        throw error;
      }
      if (outcome.write === undefined) {
        await txn.unwatch();
        return outcome.result;
      }
      await txn.multi();
      await txn.set(key, outcome.write);
      try {
        const committed = await txn.exec();
        // A null/empty reply means a watched key changed: retry with fresh data.
        if (committed !== null && committed !== undefined) return outcome.result;
      } catch (error) {
        if (attempt === ATOMIC_MAX_ATTEMPTS - 1) throw error;
      }
      await sleep(15 * (attempt + 1) + Math.random() * 20);
    }
    throw new ConcurrencyError();
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
