import { DifficultySettings, GameRules, sectionCountFor } from '../../shared/constants';
import { computeScore, type PlaybackWindow } from '../../shared/scoring';
import type { Difficulty, GuessRecord, ProgressView, RoundStatus } from '../../shared/types';
import { AppError, badRequest } from '../errors';

export type ActiveSession = { id: string; startSeconds: number; endSeconds: number; createdAt: number };

export type PlayerProgressData = {
  gameId: string;
  userId: string;
  status: RoundStatus;
  /** Chosen by the player before their first move; fixed afterwards. */
  difficulty?: Difficulty;
  unlocked: number[];
  viewed: number[];
  selectedSeconds: number;
  guesses: GuessRecord[];
  wrongGuesses: number;
  session?: ActiveSession;
  startedAt: number;
  /** When the solve timer started: the moment the player first picked a level. */
  timerStartedAt?: number;
  completedAt?: number;
  /** Time from timerStartedAt to the correct guess. */
  solveMs?: number;
  finalScore?: number;
};

export const chooseDifficultyFirst = () =>
  new AppError('conflict', 'Choose easy, medium or hard before you start.');

/**
 * One player's round. All state transitions live here so the rules are in one
 * place; the score is always derived, never stored as an independent value.
 */
export class PlayerProgress {
  private constructor(private data: PlayerProgressData) {}

  static start(gameId: string, userId: string, now: number) {
    return new PlayerProgress({
      gameId,
      userId,
      status: 'in_progress',
      unlocked: [],
      viewed: [],
      selectedSeconds: 0,
      guesses: [],
      wrongGuesses: 0,
      startedAt: now,
    });
  }

  static parse(raw: string): PlayerProgress {
    const data = JSON.parse(raw) as PlayerProgressData;
    const progress = new PlayerProgress({
      ...data,
      unlocked: uniqueSorted(data.unlocked ?? []),
      viewed: uniqueSorted(data.viewed ?? []),
      guesses: data.guesses ?? [],
    });
    // Rounds saved before difficulty existed were all 3×3 / 100 points.
    if (!progress.data.difficulty && progress.hasStarted) progress.data.difficulty = 'easy';
    return progress;
  }

  serialize(): string {
    return JSON.stringify(this.data);
  }

  get status() {
    return this.data.status;
  }
  get isComplete() {
    return this.data.status === 'won';
  }
  get difficulty(): Difficulty | undefined {
    return this.data.difficulty;
  }
  /** Any move made (square, clip or guess)? After that the level can't change. */
  get hasStarted() {
    return (
      this.data.unlocked.length > 0 || this.data.viewed.length > 0 || this.data.guesses.length > 0 || this.isComplete
    );
  }
  get score() {
    if (this.data.finalScore !== undefined) return this.data.finalScore;
    if (!this.data.difficulty) return 0;
    return computeScore(this.data.difficulty, this.data.unlocked.length, this.data.viewed.length);
  }
  get unlocked(): readonly number[] {
    return this.data.unlocked;
  }
  get viewed(): readonly number[] {
    return this.data.viewed;
  }
  get session() {
    return this.data.session;
  }
  get completedAt() {
    return this.data.completedAt;
  }
  get solveMs(): number | undefined {
    return this.data.solveMs;
  }
  /** Milliseconds on the solve clock: final time once solved, live time before, null if not started. */
  timerMs(now: number): number | null {
    if (this.data.solveMs !== undefined) return this.data.solveMs;
    const started = this.data.timerStartedAt ?? (this.data.difficulty ? this.data.startedAt : undefined);
    return started === undefined ? null : Math.max(0, now - started);
  }
  get wrongGuesses() {
    return this.data.wrongGuesses;
  }

  /**
   * Picks the level. Free to change until the first move; afterwards only a
   * repeat of the same choice is accepted (so retries are harmless).
   */
  chooseDifficulty(difficulty: Difficulty, now: number) {
    // The solve clock starts at the first pick and isn't reset by switching level before the first move.
    this.data.timerStartedAt ??= now;
    if (this.data.difficulty === difficulty) return;
    if (this.hasStarted) {
      throw new AppError('conflict', 'Difficulty is locked once you start playing.');
    }
    this.data.difficulty = difficulty;
  }

  private requireDifficulty(): Difficulty {
    if (!this.data.difficulty) throw chooseDifficultyFirst();
    return this.data.difficulty;
  }

  /** Returns the points deducted (0 for the first or an already-unlocked section). */
  unlock(section: number): number {
    const difficulty = this.requireDifficulty();
    if (!Number.isInteger(section) || section < 0 || section >= sectionCountFor(difficulty)) {
      const grid = DifficultySettings[difficulty].grid;
      throw badRequest(`That square isn't on the ${grid}×${grid} grid.`);
    }
    if (this.isComplete || this.data.unlocked.includes(section)) return 0;
    const before = this.score;
    this.data.unlocked = uniqueSorted([...this.data.unlocked, section]);
    return before - this.score;
  }

  /** Authorizes one five-second viewing window and charges for newly covered intervals. */
  authorizePlay(window: PlaybackWindow, sessionId: string, now: number): number {
    this.requireDifficulty();
    const before = this.score;
    if (!this.isComplete) this.data.viewed = uniqueSorted([...this.data.viewed, ...window.intervals]);
    this.data.session = { id: sessionId, startSeconds: window.startSeconds, endSeconds: window.endSeconds, createdAt: now };
    this.data.selectedSeconds = window.startSeconds;
    return before - this.score;
  }

  /** Seeking (while paused) ends any open session. Never costs points. */
  select(seconds: number) {
    this.data.selectedSeconds = seconds;
    delete this.data.session;
  }

  recordGuess(guess: string, correct: boolean, now: number) {
    const difficulty = this.requireDifficulty();
    this.data.guesses = [...this.data.guesses, { guess, correct, at: now }].slice(-GameRules.maxGuessHistory);
    if (correct) {
      this.data.status = 'won';
      this.data.completedAt = now;
      this.data.solveMs = Math.max(0, now - (this.data.timerStartedAt ?? this.data.startedAt));
      this.data.finalScore = computeScore(difficulty, this.data.unlocked.length, this.data.viewed.length);
      delete this.data.session;
    } else {
      this.data.wrongGuesses += 1;
    }
  }

  revealedHintCount(totalHints: number): number {
    if (this.isComplete) return totalHints;
    return Math.min(totalHints, Math.floor(this.data.wrongGuesses / GameRules.wrongGuessesPerHint));
  }

  toView(hints: readonly string[], now: number, extras: { answer?: string; leaderboardRank?: number } = {}): ProgressView {
    const view: ProgressView = {
      status: this.data.status,
      difficulty: this.data.difficulty ?? null,
      score: this.score,
      unlockedSections: [...this.data.unlocked],
      viewedIntervals: [...this.data.viewed],
      selectedSeconds: this.data.selectedSeconds,
      wrongGuesses: this.data.wrongGuesses,
      revealedHints: hints.slice(0, this.revealedHintCount(hints.length)),
      timerMs: this.timerMs(now),
    };
    if (this.isComplete) {
      // The answer is attached only after the server recorded a correct guess.
      if (extras.answer !== undefined) view.answer = extras.answer;
      if (this.data.finalScore !== undefined) view.finalScore = this.data.finalScore;
      if (this.data.completedAt !== undefined) view.completedAt = this.data.completedAt;
      if (extras.leaderboardRank !== undefined) view.leaderboardRank = extras.leaderboardRank;
    }
    return view;
  }
}

function uniqueSorted(values: readonly number[]): number[] {
  return [...new Set(values.filter((v) => Number.isInteger(v) && v >= 0))].sort((a, b) => a - b);
}
