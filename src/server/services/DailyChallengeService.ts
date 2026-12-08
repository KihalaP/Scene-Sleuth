import { isPlayable } from '../domain/Game';
import type { Platform } from '../platform/Platform';
import type { DailyChallengeRepository } from '../repositories/DailyChallengeRepository';
import type { GameRepository } from '../repositories/GameRepository';

/** UTC calendar day, e.g. "2026-11-24". */
export function dateKeyFor(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function dayNumber(dateKey: string): number {
  return Math.floor(Date.parse(`${dateKey}T00:00:00Z`) / 86_400_000);
}

/**
 * Server-controlled daily rotation. The first request of the day picks a
 * published game (deterministically, by day number) and persists the choice
 * with SET NX, so every player in the subreddit gets the same game and no
 * client input can influence which one.
 */
export class DailyChallengeService {
  constructor(
    private readonly games: GameRepository,
    private readonly daily: DailyChallengeRepository,
    private readonly platform: Platform,
  ) {}

  async current(): Promise<{ gameId: string; dateKey: string } | undefined> {
    const dateKey = dateKeyFor(this.platform.now());
    const assigned = await this.daily.get(dateKey);
    if (assigned) {
      const game = await this.games.get(assigned);
      if (game && isPlayable(game)) return { gameId: assigned, dateKey };
      // The assigned game was unpublished or deleted: pick again.
      await this.daily.clear(dateKey);
    }
    const published = await this.games.listPublishedIds();
    if (published.length === 0) return undefined;
    const choice = published[dayNumber(dateKey) % published.length];
    if (!choice) return undefined;
    const gameId = await this.daily.assignIfAbsent(dateKey, choice);
    return { gameId, dateKey };
  }
}
