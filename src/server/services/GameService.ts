import type { AdminGame, AdminGameInput } from '../../shared/types';
import { type GameRecord, type StoredVideoRef, toPublicVideo } from '../domain/Game';
import { AppError, badRequest, notFound } from '../errors';
import { newId } from '../ids';
import type { Platform } from '../platform/Platform';
import type { GameRepository } from '../repositories/GameRepository';
import type { VideoService } from './VideoService';

/** Moderator-facing game management. Callers must have passed ModeratorAuthorizationService first. */
export class GameService {
  constructor(
    private readonly games: GameRepository,
    private readonly videos: VideoService,
    private readonly platform: Platform,
  ) {}

  async list(): Promise<AdminGame[]> {
    return (await this.games.listAll()).map(toAdminGame);
  }

  async get(id: string): Promise<GameRecord> {
    const game = await this.games.get(id);
    if (!game) throw notFound('Game not found.');
    return game;
  }

  async create(input: AdminGameInput, createdBy: string): Promise<AdminGame> {
    const now = this.platform.now();
    const game: GameRecord = {
      id: newId(),
      status: 'draft',
      publicTitle: input.publicTitle,
      description: input.description,
      answer: input.answer,
      alternativeAnswers: input.alternativeAnswers,
      hints: input.hints,
      video: await this.resolveVideo(input),
      createdAt: now,
      updatedAt: now,
      createdBy,
    };
    await this.games.create(game);
    return toAdminGame(game);
  }

  async update(id: string, input: AdminGameInput): Promise<AdminGame> {
    const video = await this.resolveVideo(input);
    const updated = await this.games.update(id, (game) => {
      if (game.status === 'published' && !video) throw badRequest('A published game must keep a video.');
      return {
        ...game,
        publicTitle: input.publicTitle,
        description: input.description,
        answer: input.answer,
        alternativeAnswers: input.alternativeAnswers,
        hints: input.hints,
        video,
        updatedAt: this.platform.now(),
      };
    });
    if (!updated) throw notFound('Game not found.');
    return toAdminGame(updated);
  }

  /**
   * Publishes the game and makes sure it has a subreddit post. The post is
   * created the first time only: re-publishing after an unpublish reuses the
   * existing post, unless it was deleted.
   */
  async publish(id: string): Promise<AdminGame> {
    const published = await this.games.update(id, (game) => {
      if (!game.video) throw badRequest('Add a video before publishing.');
      if (!game.answer.trim()) throw badRequest('Add the movie title before publishing.');
      const now = this.platform.now();
      return { ...game, status: 'published', publishedAt: game.publishedAt ?? now, updatedAt: now };
    });
    if (!published) throw notFound('Game not found.');
    return toAdminGame(await this.ensurePost(published));
  }

  private async ensurePost(game: GameRecord): Promise<GameRecord> {
    if (game.postId) {
      const existing = await this.platform.findPost(game.postId);
      if (existing) {
        if (existing.url === game.postUrl) return game;
        return (await this.games.update(game.id, (g) => ({ ...g, postUrl: existing.url }))) ?? game;
      }
    }
    if (!(await this.games.tryLockPosting(game.id))) {
      throw new AppError('conflict', 'This game is already being posted. Refresh in a moment.');
    }
    try {
      const post = await this.platform.submitGamePost({
        title: `Scene Sleuth: ${game.publicTitle}`,
        postData: { mode: 'featured', gameId: game.id },
      });
      const updated = await this.games.update(game.id, (g) => ({ ...g, postId: post.id, postUrl: post.url }));
      return updated ?? game;
    } catch (error) {
      if (error instanceof AppError) throw error;
      console.error('Publishing succeeded but creating the post failed', error);
      throw new AppError('conflict', 'The game is published, but the subreddit post could not be created. Press Post to subreddit to try again.');
    } finally {
      await this.games.unlockPosting(game.id);
    }
  }

  async unpublish(id: string): Promise<AdminGame> {
    const updated = await this.games.update(id, (game) => ({ ...game, status: 'unpublished', updatedAt: this.platform.now() }));
    if (!updated) throw notFound('Game not found.');
    return toAdminGame(updated);
  }

  /** Deletion requires the moderator to retype the public title. */
  async delete(id: string, confirmTitle: string): Promise<void> {
    const game = await this.get(id);
    if (confirmTitle.trim() !== game.publicTitle.trim()) {
      throw badRequest('Type the game title exactly to confirm deletion.');
    }
    await this.games.delete(id);
    if (game.video?.kind === 'stored') await this.videos.delete(game.video.videoId);
  }

  private async resolveVideo(input: AdminGameInput): Promise<StoredVideoRef | null> {
    const ref = input.video;
    if (!ref) return null;
    if (ref.kind === 'bundled') return { ...ref };
    const meta = await this.videos.getReadyMeta(ref.videoId);
    return {
      kind: 'stored',
      videoId: meta.id,
      mimeType: meta.mimeType,
      chunkCount: meta.chunkCount,
      byteLength: meta.byteLength,
      durationSeconds: meta.durationSeconds,
      width: meta.width,
      height: meta.height,
    };
  }
}

export function toAdminGame(game: GameRecord): AdminGame {
  const out: AdminGame = {
    id: game.id,
    status: game.status,
    publicTitle: game.publicTitle,
    description: game.description,
    answer: game.answer,
    alternativeAnswers: game.alternativeAnswers,
    hints: game.hints,
    video: game.video
      ? game.video.kind === 'stored'
        ? { kind: 'stored', videoId: game.video.videoId }
        : { ...game.video }
      : null,
    createdAt: game.createdAt,
    updatedAt: game.updatedAt,
  };
  if (game.publishedAt !== undefined) out.publishedAt = game.publishedAt;
  if (game.postId !== undefined) out.postId = game.postId;
  if (game.postUrl !== undefined) out.postUrl = game.postUrl;
  if (game.video) out.videoSummary = toPublicVideo(game.video);
  return out;
}
