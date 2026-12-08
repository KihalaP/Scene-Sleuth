import type { GameRecord } from '../domain/Game';
import type { KeyValueStore } from '../storage/KeyValueStore';
import { Keys } from './keys';

export class GameRepository {
  constructor(private readonly store: KeyValueStore) {}

  async get(id: string): Promise<GameRecord | undefined> {
    const raw = await this.store.get(Keys.game(id));
    return raw ? (JSON.parse(raw) as GameRecord) : undefined;
  }

  async create(game: GameRecord): Promise<void> {
    const created = await this.store.set(Keys.game(game.id), JSON.stringify(game), { nx: true });
    if (!created) throw new Error('Game id collision');
    await this.store.zAdd(Keys.gamesIndex(), { member: game.id, score: game.createdAt });
  }

  /** Atomic read-modify-write; `mutate` returns the updated record (or throws). */
  async update(id: string, mutate: (game: GameRecord) => GameRecord): Promise<GameRecord | undefined> {
    const updated = await this.store.atomicUpdate<GameRecord | undefined>(Keys.game(id), (raw) => {
      if (!raw) return { result: undefined };
      const next = mutate(JSON.parse(raw) as GameRecord);
      return { write: JSON.stringify(next), result: next };
    });
    if (updated) await this.syncPublishedIndex(updated);
    return updated;
  }

  /** Short-lived lock so a double-clicked Publish creates only one post. */
  async tryLockPosting(id: string): Promise<boolean> {
    return await this.store.set(Keys.gamePostLock(id), String(Date.now()), { nx: true });
  }

  async unlockPosting(id: string): Promise<void> {
    await this.store.del(Keys.gamePostLock(id));
  }

  async delete(id: string): Promise<void> {
    await this.store.del(Keys.game(id));
    await this.store.zRem(Keys.gamesIndex(), [id]);
    await this.store.zRem(Keys.gamesPublished(), [id]);
  }

  async listAll(): Promise<GameRecord[]> {
    const ids = await this.store.zRangeByRank(Keys.gamesIndex(), 0, -1, true);
    const games = await Promise.all(ids.map(({ member }) => this.get(member)));
    return games.filter((g): g is GameRecord => g !== undefined);
  }

  /** Published game ids, oldest publication first (stable order for daily rotation). */
  async listPublishedIds(): Promise<string[]> {
    const entries = await this.store.zRangeByRank(Keys.gamesPublished(), 0, -1, false);
    return entries.map((e) => e.member);
  }

  private async syncPublishedIndex(game: GameRecord) {
    if (game.status === 'published') {
      await this.store.zAdd(Keys.gamesPublished(), { member: game.id, score: game.publishedAt ?? game.updatedAt });
    } else {
      await this.store.zRem(Keys.gamesPublished(), [game.id]);
    }
  }
}
