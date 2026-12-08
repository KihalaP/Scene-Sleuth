import type { KeyValueStore } from '../storage/KeyValueStore';
import { Keys } from './keys';

export class DailyChallengeRepository {
  constructor(private readonly store: KeyValueStore) {}

  async get(dateKey: string): Promise<string | undefined> {
    return await this.store.get(Keys.daily(dateKey));
  }

  /** First writer wins (SET NX), so every player in the subreddit gets the same game for the day. */
  async assignIfAbsent(dateKey: string, gameId: string): Promise<string> {
    await this.store.set(Keys.daily(dateKey), gameId, { nx: true });
    return (await this.store.get(Keys.daily(dateKey))) ?? gameId;
  }

  async clear(dateKey: string): Promise<void> {
    await this.store.del(Keys.daily(dateKey));
  }
}
