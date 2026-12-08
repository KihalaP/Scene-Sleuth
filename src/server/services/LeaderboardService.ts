import type { Difficulty, LeaderboardEntry } from '../../shared/types';
import { Keys } from '../repositories/keys';
import type { KeyValueStore } from '../storage/KeyValueStore';

/**
 * Sorted-set leaderboard per game, shared by all three levels. Harder levels
 * start with more points, so they naturally rank higher.
 *
 * Ordering: higher score first; among equal scores, the faster solve wins.
 * Both are packed into one sorted-set score:
 *   score * SPAN + (SPAN - 1 - solveMs)
 * SPAN is 1e12 ms (~31 years), so the largest value (250 * 1e12) stays far
 * below 2^53 and decodes exactly.
 */
const SPAN = 1e12;

export function leaderboardScore(score: number, solveMs: number): number {
  const ms = Math.min(Math.max(0, Math.round(solveMs)), SPAN - 1);
  return score * SPAN + (SPAN - 1 - ms);
}

export function decodeLeaderboardScore(raw: number): { score: number; solveMs: number } {
  const score = Math.floor(raw / SPAN);
  return { score, solveMs: SPAN - 1 - (raw - score * SPAN) };
}

/** Entries saved before the timer existed used score * 1e13 + (1e13 - completedAt). */
const LEGACY_SPAN = 1e13;

export class LeaderboardService {
  constructor(private readonly store: KeyValueStore) {}

  /** Idempotent: a user has one entry per game; resubmitting never changes or duplicates it. */
  async record(
    gameId: string,
    userId: string,
    username: string,
    difficulty: Difficulty,
    score: number,
    solveMs: number,
  ): Promise<void> {
    await this.migrateLegacy(gameId);
    const existing = await this.store.zScore(Keys.leaderboard(gameId), userId);
    if (existing !== undefined) return;
    await this.store.zAdd(Keys.leaderboard(gameId), { member: userId, score: leaderboardScore(score, solveMs) });
    await this.store.hSet(Keys.leaderboardNames(gameId), { [userId]: username });
    await this.store.hSet(Keys.leaderboardLevels(gameId), { [userId]: difficulty });
  }

  async rankOf(gameId: string, userId: string): Promise<number | undefined> {
    await this.migrateLegacy(gameId);
    const rank = await this.store.zRevRank(Keys.leaderboard(gameId), userId);
    return rank === undefined ? undefined : rank + 1;
  }

  async top(gameId: string, limit = 10): Promise<LeaderboardEntry[]> {
    await this.migrateLegacy(gameId);
    const rows = await this.store.zRangeByRank(Keys.leaderboard(gameId), 0, limit - 1, true);
    const [names, levels] = await Promise.all([
      this.store.hGetAll(Keys.leaderboardNames(gameId)),
      this.store.hGetAll(Keys.leaderboardLevels(gameId)),
    ]);
    return rows.map((row, index) => ({
      rank: index + 1,
      username: names[row.member] ?? 'redditor',
      ...decodeLeaderboardScore(row.score),
      difficulty: asDifficulty(levels[row.member]),
    }));
  }

  async solvedCount(gameId: string): Promise<number> {
    await this.migrateLegacy(gameId);
    return await this.store.zCard(Keys.leaderboard(gameId));
  }

  async resultOf(gameId: string, userId: string): Promise<{ score: number; solveMs: number } | undefined> {
    await this.migrateLegacy(gameId);
    const raw = await this.store.zScore(Keys.leaderboard(gameId), userId);
    return raw === undefined ? undefined : decodeLeaderboardScore(raw);
  }

  async difficultyOf(gameId: string, userId: string): Promise<Difficulty> {
    return asDifficulty(await this.store.hGet(Keys.leaderboardLevels(gameId), userId));
  }

  async clear(gameId: string): Promise<void> {
    await this.store.del(
      Keys.leaderboard(gameId),
      Keys.leaderboardLegacy(gameId),
      Keys.leaderboardMigrated(gameId),
      Keys.leaderboardNames(gameId),
      Keys.leaderboardLevels(gameId),
    );
  }

  /**
   * One-time, per-game move of pre-timer entries into the new ordering. Solve
   * times are recovered from each player's saved round (completedAt − start).
   * Safe to run concurrently: every write is idempotent.
   */
  private async migrateLegacy(gameId: string): Promise<void> {
    if (await this.store.get(Keys.leaderboardMigrated(gameId))) return;
    const legacy = await this.store.zRangeByRank(Keys.leaderboardLegacy(gameId), 0, -1, true);
    for (const row of legacy) {
      const score = Math.floor(row.score / LEGACY_SPAN);
      let solveMs = SPAN - 1;
      const raw = await this.store.get(Keys.progress(gameId, row.member));
      if (raw) {
        const p = JSON.parse(raw) as { startedAt?: number; timerStartedAt?: number; completedAt?: number };
        const start = p.timerStartedAt ?? p.startedAt;
        if (p.completedAt !== undefined && start !== undefined) solveMs = Math.max(0, p.completedAt - start);
      }
      await this.store.zAdd(Keys.leaderboard(gameId), { member: row.member, score: leaderboardScore(score, solveMs) });
    }
    await this.store.set(Keys.leaderboardMigrated(gameId), '1');
  }
}

/** Entries saved before levels existed were all 3×3 ("easy"). */
function asDifficulty(value: string | undefined): Difficulty {
  return value === 'medium' || value === 'hard' ? value : 'easy';
}
