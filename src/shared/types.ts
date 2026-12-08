/**
 * Types exchanged between client and server. Nothing in a "Public*" type may
 * ever contain the answer or other moderator-only data.
 */

import type { DifficultyLevel } from './constants';

/** Chosen by each player for their own round (grid size and starting points). */
export type Difficulty = DifficultyLevel;
export type GameStatus = 'draft' | 'published' | 'unpublished';
export type RoundStatus = 'in_progress' | 'won';

/** How the player client gets the video bytes. */
export type PublicVideoSource =
  | {
      kind: 'stored';
      /** Opaque id; chunks are fetched from the app's own /api routes. */
      videoId: string;
      mimeType: string;
      chunkCount: number;
      byteLength: number;
    }
  | {
      kind: 'bundled';
      /** Path of a static asset shipped in the app's client bundle, e.g. /videos/a1b2.mp4 */
      path: string;
      mimeType: string;
    };

export type PublicVideo = {
  source: PublicVideoSource;
  durationSeconds: number;
  width: number;
  height: number;
};

export type PublicGame = {
  id: string;
  title: string;
  description: string;
  video: PublicVideo;
};

export type PlaybackSession = {
  id: string;
  startSeconds: number;
  endSeconds: number;
};

export type GuessRecord = {
  guess: string;
  correct: boolean;
  at: number;
};

/** The player's progress as the server reports it. */
export type ProgressView = {
  status: RoundStatus;
  /** Null until the player picks a level; then fixed for the round. */
  difficulty: Difficulty | null;
  /** 0 until a difficulty is chosen. */
  score: number;
  unlockedSections: number[];
  viewedIntervals: number[];
  selectedSeconds: number;
  wrongGuesses: number;
  revealedHints: string[];
  /**
   * Solve clock in ms, measured by the server: live elapsed time while playing
   * (as of this response), the final solve time once won, null before a level is picked.
   */
  timerMs: number | null;
  /** Only present once the round has been won. */
  answer?: string;
  finalScore?: number;
  completedAt?: number;
  leaderboardRank?: number;
};

export type GameStateResponse = {
  game: PublicGame;
  progress: ProgressView;
  preview: boolean;
};

export type CurrentGameResponse =
  | { kind: 'game'; mode: 'daily' | 'featured'; state: GameStateResponse; dateKey?: string }
  | { kind: 'none'; reason: string }
  /** The moderators' dashboard post (opened from the subreddit menu). */
  | { kind: 'dashboard' };

export type MeResponse = {
  loggedIn: boolean;
  username?: string;
  isModerator: boolean;
};

export type UnlockResponse = { progress: ProgressView; charged: number };
export type PlayResponse = { progress: ProgressView; session: PlaybackSession; charged: number };
export type GuessResponse = {
  correct: boolean;
  message: string;
  progress: ProgressView;
};

export type LeaderboardEntry = { rank: number; username: string; score: number; difficulty: Difficulty; solveMs: number };
export type LeaderboardResponse = {
  entries: LeaderboardEntry[];
  /** How many players have solved this game. */
  solvedCount: number;
  /** The requesting player's own result, once they have solved it. */
  you?: { rank: number; score: number; difficulty: Difficulty; solveMs: number };
};

/* ---------------- Admin ---------------- */

export type AdminVideoRef =
  | { kind: 'stored'; videoId: string }
  | { kind: 'bundled'; path: string; mimeType: string; durationSeconds: number; width: number; height: number };

export type AdminGameInput = {
  publicTitle: string;
  description: string;
  answer: string;
  alternativeAnswers: string[];
  hints: string[];
  video: AdminVideoRef | null;
};

export type AdminGame = AdminGameInput & {
  id: string;
  status: GameStatus;
  createdAt: number;
  updatedAt: number;
  publishedAt?: number;
  postId?: string;
  postUrl?: string;
  videoSummary?: PublicVideo;
};

/** What the moderator asked for in the subreddit menu, consumed once by the dashboard. */
export type DashboardIntentResponse = { action: 'new' | 'manage' | null };

export type AdminGameListResponse = { games: AdminGame[] };
export type AdminGameResponse = { game: AdminGame };

export type VideoUploadInit = {
  mimeType: string;
  byteLength: number;
  durationSeconds: number;
  width: number;
  height: number;
  fileName: string;
};

export type VideoUploadInitResponse = { videoId: string; chunkCount: number; chunkBytes: number };
export type VideoCompleteResponse = {
  videoId: string;
  durationSeconds: number;
  width: number;
  height: number;
  verified: 'container' | 'declared';
};

export type TestGuessResponse = { correct: boolean; matchedOn?: string };

export type ApiError = { error: { code: string; message: string } };
