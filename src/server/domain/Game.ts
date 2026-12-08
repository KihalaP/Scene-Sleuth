import type { Difficulty, GameStatus, PublicGame, PublicVideo } from '../../shared/types';

export type StoredVideoRef =
  | {
      kind: 'stored';
      videoId: string;
      mimeType: string;
      chunkCount: number;
      byteLength: number;
      durationSeconds: number;
      width: number;
      height: number;
    }
  | {
      kind: 'bundled';
      path: string;
      mimeType: string;
      durationSeconds: number;
      width: number;
      height: number;
    };

/** Full server-side game record, including the secret answer. Never send as-is to players. */
export type GameRecord = {
  id: string;
  status: GameStatus;
  publicTitle: string;
  description: string;
  /** Legacy: moderators used to set a difficulty. Players now choose their own; ignored. */
  difficulty?: Difficulty;
  answer: string;
  alternativeAnswers: string[];
  hints: string[];
  video: StoredVideoRef | null;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
  publishedAt?: number;
  postId?: string;
  /** Permalink of the game's subreddit post, created when it was first published. */
  postUrl?: string;
};

export function toPublicVideo(video: StoredVideoRef): PublicVideo {
  const source: PublicVideo['source'] =
    video.kind === 'stored'
      ? {
          kind: 'stored',
          videoId: video.videoId,
          mimeType: video.mimeType,
          chunkCount: video.chunkCount,
          byteLength: video.byteLength,
        }
      : { kind: 'bundled', path: `/${video.path}`, mimeType: video.mimeType };
  return { source, durationSeconds: video.durationSeconds, width: video.width, height: video.height };
}

/**
 * The only projection of a game that is sent to players. Built field by field
 * (an allow-list) so new secret fields can never leak by accident.
 */
export function toPublicGame(game: GameRecord): PublicGame {
  if (!game.video) throw new Error('Game has no video');
  return {
    id: game.id,
    title: game.publicTitle,
    description: game.description,
    video: toPublicVideo(game.video),
  };
}

export function isPlayable(game: GameRecord): boolean {
  return game.status === 'published' && game.video !== null;
}
