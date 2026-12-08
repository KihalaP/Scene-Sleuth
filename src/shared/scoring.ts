import { type DifficultyLevel, DifficultySettings, GameRules } from './constants';

/**
 * Pure scoring rules. The score is *derived* from the chosen difficulty and the
 * sets of unique unlocked sections and viewed intervals, so replays, re-clicks
 * and duplicate requests can never produce an extra deduction.
 */
export function computeScore(difficulty: DifficultyLevel, uniqueSections: number, uniqueIntervals: number): number {
  const sectionPenalty = Math.max(0, uniqueSections - 1) * GameRules.sectionUnlockCost;
  const intervalPenalty = Math.max(0, uniqueIntervals - 1) * GameRules.intervalViewCost;
  return Math.max(0, DifficultySettings[difficulty].startingScore - sectionPenalty - intervalPenalty);
}

export function intervalIndexAt(seconds: number): number {
  return Math.floor(Math.max(0, seconds) / GameRules.intervalSeconds);
}

/** Total number of 5-second intervals in a video. */
export function intervalCount(durationSeconds: number): number {
  return Math.max(1, Math.ceil(durationSeconds / GameRules.intervalSeconds));
}

export type PlaybackWindow = { startSeconds: number; endSeconds: number; intervals: number[] };

/**
 * The window one Play action is allowed to show: at most five seconds of media
 * time from the selected start, clipped to the video's end. Returns null when
 * there is not enough media left to play.
 */
export function computePlaybackWindow(startSeconds: number, durationSeconds: number): PlaybackWindow | null {
  if (!Number.isFinite(startSeconds) || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;
  const start = Math.min(Math.max(0, startSeconds), durationSeconds);
  const end = Math.min(start + GameRules.intervalSeconds, durationSeconds);
  if (end - start < GameRules.minimumPlayableSeconds) return null;
  return { startSeconds: start, endSeconds: end, intervals: intervalsCovered(start, end) };
}

/** Interval indexes that a [start, end) window overlaps. */
export function intervalsCovered(startSeconds: number, endSeconds: number): number[] {
  const first = intervalIndexAt(startSeconds);
  // Subtract a hair so a window ending exactly on a boundary doesn't count the next interval.
  const last = intervalIndexAt(Math.max(startSeconds, endSeconds - 1e-6));
  const out: number[] = [];
  for (let i = first; i <= last; i += 1) out.push(i);
  return out;
}

/** Points a new unlock would cost given what's already unlocked. */
export function sectionUnlockCost(
  difficulty: DifficultyLevel,
  unlocked: readonly number[],
  viewedCount: number,
  section: number,
): number {
  const before = computeScore(difficulty, new Set(unlocked).size, viewedCount);
  const after = computeScore(difficulty, new Set([...unlocked, section]).size, viewedCount);
  return before - after;
}

/** Points a play window would cost given what's already been viewed. */
export function playCost(
  difficulty: DifficultyLevel,
  unlockedCount: number,
  viewed: readonly number[],
  windowIntervals: readonly number[],
): number {
  const before = computeScore(difficulty, unlockedCount, new Set(viewed).size);
  const after = computeScore(difficulty, unlockedCount, new Set([...viewed, ...windowIntervals]).size);
  return before - after;
}
