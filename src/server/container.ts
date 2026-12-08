import type { Platform } from './platform/Platform';
import { DailyChallengeRepository } from './repositories/DailyChallengeRepository';
import { GameRepository } from './repositories/GameRepository';
import { PlayerProgressRepository } from './repositories/PlayerProgressRepository';
import { VideoRepository } from './repositories/VideoRepository';
import { DailyChallengeService } from './services/DailyChallengeService';
import { DashboardService } from './services/DashboardService';
import { GameService } from './services/GameService';
import { GameSessionService } from './services/GameSessionService';
import { GuessValidationService } from './services/GuessValidationService';
import { LeaderboardService } from './services/LeaderboardService';
import { ModeratorAuthorizationService } from './services/ModeratorAuthorizationService';
import { PlaybackService } from './services/PlaybackService';
import { VideoService } from './services/VideoService';
import type { KeyValueStore } from './storage/KeyValueStore';

export type Infrastructure = { store: KeyValueStore; platform: Platform };

/** Composition root. Built once per request so per-request caches (e.g. the moderator check) don't leak. */
export function buildServices({ store, platform }: Infrastructure) {
  const now = () => platform.now();
  const gameRepo = new GameRepository(store);
  const videoRepo = new VideoRepository(store);
  const progressRepo = new PlayerProgressRepository(store, now);
  const dailyRepo = new DailyChallengeRepository(store);

  const auth = new ModeratorAuthorizationService(platform);
  const guessValidation = new GuessValidationService();
  const leaderboard = new LeaderboardService(store);
  const videos = new VideoService(videoRepo, now);
  const games = new GameService(gameRepo, videos, platform);
  const sessions = new GameSessionService(
    gameRepo,
    progressRepo,
    new PlaybackService(),
    guessValidation,
    leaderboard,
    auth,
    platform,
  );
  const daily = new DailyChallengeService(gameRepo, dailyRepo, platform);
  const dashboard = new DashboardService(store, platform);

  return { platform, auth, guessValidation, leaderboard, videos, games, sessions, daily, dashboard, gameRepo };
}

export type Services = ReturnType<typeof buildServices>;
