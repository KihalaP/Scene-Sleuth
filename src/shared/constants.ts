/** Game rules. Shared so the client can preview costs; the server is authoritative. */
export const GameRules = {
  sectionUnlockCost: 10,
  intervalSeconds: 5,
  intervalViewCost: 5,
  /** Shortest window the server will authorize (avoids "free" slivers at the very end). */
  minimumPlayableSeconds: 0.25,
  /** Incorrect guesses needed before each additional hint is revealed. */
  wrongGuessesPerHint: 3,
  maxGuessHistory: 50,
  maxGuessLength: 200,
} as const;

export type DifficultyLevel = 'easy' | 'medium' | 'hard';

/**
 * The player picks a difficulty before their first move. It sets how finely
 * the same clip is cut up and how many points they start with. Costs per
 * square and per clip are the same at every level.
 */
export const DifficultySettings: Record<DifficultyLevel, { label: string; grid: number; startingScore: number }> = {
  easy: { label: 'Easy', grid: 3, startingScore: 100 },
  medium: { label: 'Medium', grid: 4, startingScore: 150 },
  hard: { label: 'Hard', grid: 5, startingScore: 250 },
};

export const DIFFICULTY_LEVELS: readonly DifficultyLevel[] = ['easy', 'medium', 'hard'];

/** Largest grid any level uses (5×5). */
export const MAX_SECTIONS = 25;

/** "100, 150 or 250", for copy that lists every level's starting points. */
export function startingScoresText(): string {
  const scores = DIFFICULTY_LEVELS.map((level) => DifficultySettings[level].startingScore);
  return `${scores.slice(0, -1).join(', ')} or ${scores.at(-1)}`;
}

export function sectionCountFor(level: DifficultyLevel): number {
  return DifficultySettings[level].grid ** 2;
}

/** Upload + video constraints. Kept below Devvit's 4 MB request / 5 MB Redis-request limits. */
export const VideoLimits = {
  /** Raw bytes per uploaded chunk. Base64 inflates this by ~33% (≈2.7 MB per request). */
  chunkBytes: 2 * 1024 * 1024,
  maxBytes: 50 * 1024 * 1024,
  minDurationSeconds: 5,
  maxDurationSeconds: 600,
  minWidth: 160,
  minHeight: 90,
  maxWidth: 3840,
  maxHeight: 2160,
  allowedMimeTypes: ['video/mp4', 'video/webm'] as readonly string[],
} as const;

export const TextLimits = {
  publicTitle: 80,
  description: 400,
  answer: 120,
  alternatives: 20,
  hints: 5,
  hint: 160,
} as const;
