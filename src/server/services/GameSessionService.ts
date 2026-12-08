import type {
  Difficulty,
  GameStateResponse,
  GuessResponse,
  PlayResponse,
  ProgressView,
  UnlockResponse,
} from '../../shared/types';
import { type GameRecord, isPlayable, toPublicGame } from '../domain/Game';
import type { PlayerProgress } from '../domain/PlayerProgress';
import { notFound, unauthenticated } from '../errors';
import type { Platform } from '../platform/Platform';
import type { GameRepository } from '../repositories/GameRepository';
import type { PlayerProgressRepository, ProgressScope } from '../repositories/PlayerProgressRepository';
import type { GuessValidationService } from './GuessValidationService';
import type { LeaderboardService } from './LeaderboardService';
import type { ModeratorAuthorizationService } from './ModeratorAuthorizationService';
import type { PlaybackService } from './PlaybackService';

const UNAVAILABLE = 'This game is not available.';

/**
 * Everything a player can do in a round. The server is the source of truth:
 * the client only ever sends *intents* (unlock section 4, play from 12.3s,
 * guess "Alien"), never scores or state.
 *
 * `preview` rounds are moderator-only test runs: they work on drafts, use a
 * separate progress key, and never touch the leaderboard.
 */
export class GameSessionService {
  constructor(
    private readonly games: GameRepository,
    private readonly progress: PlayerProgressRepository,
    private readonly playback: PlaybackService,
    private readonly guesses: GuessValidationService,
    private readonly leaderboard: LeaderboardService,
    private readonly auth: ModeratorAuthorizationService,
    private readonly platform: Platform,
  ) {}

  async state(gameId: string, preview: boolean): Promise<GameStateResponse> {
    const { game, scope } = await this.open(gameId, preview);
    const progress = await this.progress.getOrStart(scope);
    return { game: toPublicGame(game), progress: await this.view(game, progress, scope), preview };
  }

  /** Pick easy / medium / hard. Allowed until the player's first move. */
  async chooseDifficulty(gameId: string, difficulty: Difficulty, preview: boolean): Promise<ProgressView> {
    const { game, scope } = await this.open(gameId, preview);
    const { progress } = await this.progress.update(scope, (p) => p.chooseDifficulty(difficulty, this.platform.now()));
    return await this.view(game, progress, scope);
  }

  async unlock(gameId: string, section: number, preview: boolean): Promise<UnlockResponse> {
    const { game, scope } = await this.open(gameId, preview);
    const { progress, result: charged } = await this.progress.update(scope, (p) => p.unlock(section));
    return { progress: await this.view(game, progress, scope), charged };
  }

  async play(gameId: string, startSeconds: number, preview: boolean): Promise<PlayResponse> {
    const { game, scope } = await this.open(gameId, preview);
    const duration = game.video?.durationSeconds ?? 0;
    const { window, sessionId } = this.playback.authorizeWindow(startSeconds, duration);
    const now = this.platform.now();
    const { progress, result: charged } = await this.progress.update(scope, (p) => p.authorizePlay(window, sessionId, now));
    return {
      progress: await this.view(game, progress, scope),
      session: { id: sessionId, startSeconds: window.startSeconds, endSeconds: window.endSeconds },
      charged,
    };
  }

  async select(gameId: string, seconds: number, preview: boolean): Promise<ProgressView> {
    const { game, scope } = await this.open(gameId, preview);
    const clamped = Math.min(Math.max(0, seconds), game.video?.durationSeconds ?? 0);
    const { progress } = await this.progress.update(scope, (p) => p.select(clamped));
    return await this.view(game, progress, scope);
  }

  async guess(gameId: string, guess: string, preview: boolean): Promise<GuessResponse> {
    const { game, scope } = await this.open(gameId, preview);
    const correct = this.guesses.isCorrect(game, guess);
    const now = this.platform.now();
    const { progress, result: newlyWon } = await this.progress.update(scope, (p) => {
      // Duplicate/late submissions after a win change nothing.
      if (p.isComplete) return false;
      p.recordGuess(guess, correct, now);
      return correct;
    });

    if (newlyWon && !preview) {
      const { userId, username } = this.platform.identity();
      if (userId) {
        await this.leaderboard.record(
          game.id,
          userId,
          username ?? 'redditor',
          progress.difficulty ?? 'easy',
          progress.score,
          progress.solveMs ?? 0,
        );
      }
    }

    const view = await this.view(game, progress, scope);
    if (progress.isComplete) {
      return { correct: true, message: `Correct! It was ${game.answer}.`, progress: view };
    }
    return { correct: false, message: 'Not quite. Keep investigating!', progress: view };
  }

  async resetPreview(gameId: string): Promise<void> {
    await this.auth.requireModerator();
    const { userId } = this.platform.identity();
    if (userId) await this.progress.reset({ gameId, userId, preview: true });
  }

  /** Loads a game a player may access, plus the progress scope for the current user. */
  async open(gameId: string, preview: boolean): Promise<{ game: GameRecord; scope: ProgressScope }> {
    const { userId } = this.platform.identity();
    if (!userId) throw unauthenticated();
    if (preview) await this.auth.requireModerator();
    const game = await this.games.get(gameId);
    if (!game || !game.video) throw notFound(UNAVAILABLE);
    if (!preview && !isPlayable(game)) throw notFound(UNAVAILABLE);
    return { game, scope: { gameId, userId, preview } };
  }

  private async view(game: GameRecord, progress: PlayerProgress, scope: ProgressScope): Promise<ProgressView> {
    const now = this.platform.now();
    if (!progress.isComplete) return progress.toView(game.hints, now);
    const rank = scope.preview ? undefined : await this.leaderboard.rankOf(game.id, scope.userId);
    return progress.toView(game.hints, now, rank === undefined ? { answer: game.answer } : { answer: game.answer, leaderboardRank: rank });
  }
}
