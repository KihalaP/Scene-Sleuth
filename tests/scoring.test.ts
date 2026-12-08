import { describe, expect, it } from 'vitest';
import { DifficultySettings, sectionCountFor, startingScoresText } from '../src/shared/constants';
import {
  computePlaybackWindow,
  computeScore,
  intervalsCovered,
  playCost,
  sectionUnlockCost,
} from '../src/shared/scoring';
import { PlayerProgress } from '../src/server/domain/PlayerProgress';

describe('difficulty levels', () => {
  it('lists the starting scores for on-screen copy', () => {
    expect(startingScoresText()).toBe('100, 150 or 250');
  });
  it('easy is 3×3 for 100, medium 4×4 for 150, hard 5×5 for 250', () => {
    expect(DifficultySettings.easy).toMatchObject({ grid: 3, startingScore: 100 });
    expect(DifficultySettings.medium).toMatchObject({ grid: 4, startingScore: 150 });
    expect(DifficultySettings.hard).toMatchObject({ grid: 5, startingScore: 250 });
    expect([sectionCountFor('easy'), sectionCountFor('medium'), sectionCountFor('hard')]).toEqual([9, 16, 25]);
  });
  it('each level starts at its own score', () => {
    expect(computeScore('easy', 0, 0)).toBe(100);
    expect(computeScore('medium', 0, 0)).toBe(150);
    expect(computeScore('hard', 0, 0)).toBe(250);
  });
});

describe.each(['easy', 'medium', 'hard'] as const)('computeScore (%s)', (level) => {
  const start = DifficultySettings[level].startingScore;
  it('first section is free', () => expect(computeScore(level, 1, 0)).toBe(start));
  it('each additional section costs 10', () => {
    expect(computeScore(level, 2, 0)).toBe(start - 10);
    expect(computeScore(level, 5, 0)).toBe(start - 40);
  });
  it('first interval is free', () => expect(computeScore(level, 1, 1)).toBe(start));
  it('each additional unique interval costs 5', () => {
    expect(computeScore(level, 1, 2)).toBe(start - 5);
    expect(computeScore(level, 1, 4)).toBe(start - 15);
  });
  it('never falls below zero', () => {
    expect(computeScore(level, sectionCountFor(level), 200)).toBe(0);
  });
});

describe('playback windows', () => {
  it('is five seconds from the selected time', () => {
    expect(computePlaybackWindow(12.5, 60)).toEqual({ startSeconds: 12.5, endSeconds: 17.5, intervals: [2, 3] });
  });
  it('aligned windows cover one interval', () => {
    expect(computePlaybackWindow(10, 60)?.intervals).toEqual([2]);
  });
  it('clips at the end of the video', () => {
    expect(computePlaybackWindow(58, 60)).toEqual({ startSeconds: 58, endSeconds: 60, intervals: [11] });
  });
  it('refuses a sliver at the very end', () => {
    expect(computePlaybackWindow(59.9, 60)).toBeNull();
    expect(computePlaybackWindow(Number.NaN, 60)).toBeNull();
  });
  it('handles videos shorter than five seconds', () => {
    expect(computePlaybackWindow(0, 3.2)).toEqual({ startSeconds: 0, endSeconds: 3.2, intervals: [0] });
  });
  it('a window ending on a boundary does not include the next interval', () => {
    expect(intervalsCovered(5, 10)).toEqual([1]);
  });
});

describe('cost previews', () => {
  it('section previews', () => {
    expect(sectionUnlockCost('hard', [], 0, 24)).toBe(0);
    expect(sectionUnlockCost('hard', [24], 0, 24)).toBe(0);
    expect(sectionUnlockCost('hard', [24], 0, 1)).toBe(10);
  });
  it('play previews', () => {
    expect(playCost('medium', 1, [], [0])).toBe(0);
    expect(playCost('medium', 1, [0], [0])).toBe(0);
    expect(playCost('medium', 1, [0], [1, 2])).toBe(10);
  });
});

describe('PlayerProgress (scoring rules)', () => {
  const make = (level: 'easy' | 'medium' | 'hard' = 'easy') => {
    const p = PlayerProgress.start('g', 'u', 0);
    p.chooseDifficulty(level, 0);
    return p;
  };
  const win = (start: number) => computePlaybackWindow(start, 60)!;

  it('nothing can happen before a level is chosen', () => {
    const p = PlayerProgress.start('g', 'u', 0);
    expect(p.score).toBe(0);
    expect(() => p.unlock(0)).toThrow(/Choose easy, medium or hard/);
    expect(() => p.authorizePlay(win(0), 's', 0)).toThrow(/Choose/);
    expect(() => p.recordGuess('x', false, 0)).toThrow(/Choose/);
  });

  it('the level can change until the first move, then it is locked', () => {
    const p = PlayerProgress.start('g', 'u', 0);
    p.chooseDifficulty('hard', 0);
    p.chooseDifficulty('easy', 0);
    expect(p.score).toBe(100);
    p.unlock(4);
    expect(() => p.chooseDifficulty('hard', 0)).toThrow(/locked/);
    expect(() => p.chooseDifficulty('easy', 0)).not.toThrow(); // same choice is a harmless retry
    expect(p.difficulty).toBe('easy');
  });

  it('squares must exist on the chosen grid', () => {
    expect(() => make('easy').unlock(9)).toThrow(/3×3/);
    expect(() => make('medium').unlock(16)).toThrow(/4×4/);
    expect(make('medium').unlock(15)).toBe(0);
    expect(make('hard').unlock(24)).toBe(0);
    expect(() => make('hard').unlock(25)).toThrow(/5×5/);
  });

  it('first section free, additional 10, repeats free', () => {
    const p = make('hard');
    expect(p.unlock(12)).toBe(0);
    expect(p.unlock(0)).toBe(10);
    expect(p.unlock(12)).toBe(0);
    expect(p.unlock(0)).toBe(0);
    expect(p.score).toBe(240);
  });

  it('first interval free, new intervals 5, replays free', () => {
    const p = make('medium');
    expect(p.authorizePlay(win(0), 's1', 0)).toBe(0);
    expect(p.authorizePlay(win(0), 's2', 0)).toBe(0);
    expect(p.authorizePlay(win(5), 's3', 0)).toBe(5);
    expect(p.authorizePlay(win(2), 's4', 0)).toBe(0);
    expect(p.score).toBe(145);
  });

  it('incorrect guesses do not affect score', () => {
    const p = make();
    p.unlock(1);
    p.unlock(2);
    p.recordGuess('nope', false, 1);
    p.recordGuess('still no', false, 2);
    expect(p.score).toBe(90);
    expect(p.wrongGuesses).toBe(2);
  });

  it('score is frozen after winning', () => {
    const p = make('hard');
    p.unlock(1);
    p.unlock(2);
    p.recordGuess('yes', true, 5);
    expect(p.score).toBe(240);
    expect(p.unlock(3)).toBe(0);
    expect(p.authorizePlay(win(30), 's', 6)).toBe(0);
    expect(p.score).toBe(240);
  });

  it('survives a serialize/parse round trip (refresh), level included', () => {
    const p = make('medium');
    p.unlock(3);
    p.unlock(15);
    p.authorizePlay(win(0), 's', 0);
    p.authorizePlay(win(20), 's', 0);
    const restored = PlayerProgress.parse(p.serialize());
    expect(restored.difficulty).toBe('medium');
    expect(restored.score).toBe(p.score);
    expect(restored.unlocked).toEqual([3, 15]);
  });

  it('rounds saved before levels existed are treated as easy (3×3, 100)', () => {
    const legacy = JSON.stringify({ gameId: 'g', userId: 'u', status: 'in_progress', unlocked: [0, 1], viewed: [0], selectedSeconds: 0, guesses: [], wrongGuesses: 0, startedAt: 0 });
    const p = PlayerProgress.parse(legacy);
    expect(p.difficulty).toBe('easy');
    expect(p.score).toBe(90);
  });

  it('reveals hints every three wrong guesses', () => {
    const p = make();
    for (let i = 0; i < 4; i += 1) p.recordGuess(`x${i}`, false, i);
    expect(p.toView(['h1', 'h2'], 0).revealedHints).toEqual(['h1']);
  });
});

describe('leaderboard ordering key', () => {
  it('round-trips score and solve time exactly at the largest values', async () => {
    const { leaderboardScore, decodeLeaderboardScore } = await import('../src/server/services/LeaderboardService');
    for (const [score, ms] of [[250, 0], [250, 123_456_789], [0, 999_999], [100, 86_400_000 * 30]] as const) {
      expect(decodeLeaderboardScore(leaderboardScore(score, ms))).toEqual({ score, solveMs: ms });
    }
    expect(leaderboardScore(100, 1000)).toBeGreaterThan(leaderboardScore(100, 2000)); // faster ranks higher
    expect(leaderboardScore(101, 10 ** 9)).toBeGreaterThan(leaderboardScore(100, 0)); // score first
  });
});
