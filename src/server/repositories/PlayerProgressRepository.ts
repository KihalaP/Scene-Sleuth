import { PlayerProgress } from '../domain/PlayerProgress';
import type { KeyValueStore } from '../storage/KeyValueStore';
import { Keys } from './keys';

export type ProgressScope = { gameId: string; userId: string; preview: boolean };

export class PlayerProgressRepository {
  constructor(
    private readonly store: KeyValueStore,
    private readonly now: () => number,
  ) {}

  private key(scope: ProgressScope) {
    return scope.preview ? Keys.previewProgress(scope.gameId, scope.userId) : Keys.progress(scope.gameId, scope.userId);
  }

  async getOrStart(scope: ProgressScope): Promise<PlayerProgress> {
    const raw = await this.store.get(this.key(scope));
    return raw ? PlayerProgress.parse(raw) : PlayerProgress.start(scope.gameId, scope.userId, this.now());
  }

  /**
   * Atomically applies `mutate` to the player's progress. Concurrent requests
   * retry against fresh state, so a deduction is applied at most once.
   */
  async update<T>(scope: ProgressScope, mutate: (progress: PlayerProgress) => T): Promise<{ progress: PlayerProgress; result: T }> {
    return await this.store.atomicUpdate(this.key(scope), (raw) => {
      const progress = raw ? PlayerProgress.parse(raw) : PlayerProgress.start(scope.gameId, scope.userId, this.now());
      const result = mutate(progress);
      return { write: progress.serialize(), result: { progress, result } };
    });
  }

  async reset(scope: ProgressScope): Promise<void> {
    await this.store.del(this.key(scope));
  }
}
