import { describe, expect, it } from 'vitest';
import { call, chooseLevel, MOD, PLAYER, PLAYER_2, publishedGame, SAMPLE_INPUT, setup } from './helpers/fakes';

describe('GameSessionService', () => {
  it('persists progress across reloads (fresh service instances)', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    await env.services().sessions.unlock(game.id, 4, false);
    await env.services().sessions.unlock(game.id, 0, false);
    await env.services().sessions.select(game.id, 12.5, false);
    const state = await env.services().sessions.state(game.id, false);
    expect(state.progress.unlockedSections).toEqual([0, 4]);
    expect(state.progress.score).toBe(90);
    expect(state.progress.selectedSeconds).toBe(12.5);
  });

  it('seeking never costs points', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    for (const t of [0, 7, 19, 31, 3]) await env.services().sessions.select(game.id, t, false);
    expect((await env.services().sessions.state(game.id, false)).progress.score).toBe(100);
  });

  it('play charges only newly covered intervals and returns a ≤5s window', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    const s = env.services().sessions;
    const first = await s.play(game.id, 0, false);
    expect(first.charged).toBe(0);
    expect(first.session.endSeconds - first.session.startSeconds).toBe(5);
    const second = await s.play(game.id, 7, false); // covers intervals 1 and 2
    expect(second.charged).toBe(10);
    const replay = await s.play(game.id, 7, false);
    expect(replay.charged).toBe(0);
    expect(replay.progress.score).toBe(90);
  });

  it('play near the end is clipped to the video duration', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    const res = await env.services().sessions.play(game.id, 30, false);
    expect(res.session.endSeconds).toBe(32);
  });

  it('concurrent duplicate requests cannot double charge', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    const s = env.services().sessions;
    await s.unlock(game.id, 0, false);
    await Promise.all([s.unlock(game.id, 5, false), s.unlock(game.id, 5, false), s.unlock(game.id, 5, false)]);
    await Promise.all([s.play(game.id, 0, false), s.play(game.id, 10, false), s.play(game.id, 10, false)]);
    const state = await s.state(game.id, false);
    expect(state.progress.unlockedSections).toEqual([0, 5]);
    expect(state.progress.viewedIntervals).toEqual([0, 2]);
    expect(state.progress.score).toBe(100 - 10 - 5);
    expect(env.store.atomicRetries).toBeGreaterThan(0);
  });

  it('concurrent different unlocks are all applied', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    const s = env.services().sessions;
    await Promise.all([0, 1, 2, 3].map((i) => s.unlock(game.id, i, false)));
    expect((await s.state(game.id, false)).progress.score).toBe(70);
  });

  it('players have independent progress', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    await env.services().sessions.unlock(game.id, 0, false);
    await env.services().sessions.unlock(game.id, 1, false);
    env.platform.as(PLAYER_2);
    const other = (await env.services().sessions.state(game.id, false)).progress;
    expect(other).toMatchObject({ difficulty: null, score: 0, unlockedSections: [] });
    await chooseLevel(env, game.id, 'hard');
    expect((await env.services().sessions.state(game.id, false)).progress.score).toBe(250);
  });

  it('wins once, records the leaderboard once, and reveals the answer only then', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    const s = env.services().sessions;
    await s.unlock(game.id, 0, false);
    await s.unlock(game.id, 1, false);
    const wrong = await s.guess(game.id, 'Jaws', false);
    expect(wrong.correct).toBe(false);
    expect(JSON.stringify(wrong)).not.toContain('Back to the Future');
    const right = await s.guess(game.id, 'back to the future', false);
    expect(right.correct).toBe(true);
    expect(right.progress.answer).toBe('Back to the Future');
    expect(right.progress.finalScore).toBe(90);
    expect(right.progress.leaderboardRank).toBe(1);
    await s.guess(game.id, 'BTTF', false); // duplicate after win
    const board = await env.services().leaderboard.top(game.id);
    expect(board).toEqual([{ rank: 1, username: 'player', score: 90, difficulty: 'easy', solveMs: 0 }]);
  });

  it('equal scores: the faster solve ranks higher (both started together)', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    env.platform.as(PLAYER_2);
    await chooseLevel(env, game.id);
    await env.services().sessions.guess(game.id, 'BTTF', false);
    env.platform.clock += 60_000;
    env.platform.as(PLAYER);
    await env.services().sessions.guess(game.id, 'BTTF', false);
    const board = await env.services().leaderboard.top(game.id);
    expect(board.map((e) => e.username)).toEqual(['other', 'player']);
  });

  it('preview rounds are moderator-only, work on drafts and never hit the leaderboard', async () => {
    const env = setup();
    env.platform.as(MOD);
    const draft = await env.services().games.create(SAMPLE_INPUT, 't2_mod');
    const s = env.services().sessions;
    await chooseLevel(env, draft.id, 'easy', true);
    await s.unlock(draft.id, 0, true);
    const res = await s.guess(draft.id, 'Back to the Future', true);
    expect(res.correct).toBe(true);
    expect(await env.services().leaderboard.top(draft.id)).toEqual([]);
    await s.resetPreview(draft.id);
    expect((await s.state(draft.id, true)).progress.status).toBe('in_progress');

    env.platform.as(PLAYER);
    await expect(env.services().sessions.state(draft.id, true)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(env.services().sessions.state(draft.id, false)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('difficulty must be chosen first, is locked after the first move, and sets the grid and score', async () => {
    const env = setup();
    const game = await publishedGame(env);
    const s = env.services().sessions;
    await expect(s.unlock(game.id, 0, false)).rejects.toMatchObject({ code: 'conflict' });
    await expect(s.play(game.id, 0, false)).rejects.toMatchObject({ code: 'conflict' });
    await expect(s.guess(game.id, 'x', false)).rejects.toMatchObject({ code: 'conflict' });

    await s.chooseDifficulty(game.id, 'easy', false);
    await s.chooseDifficulty(game.id, 'hard', false); // still free to change
    const first = await s.unlock(game.id, 24, false); // bottom-right of 5×5
    expect(first.progress).toMatchObject({ difficulty: 'hard', score: 250, unlockedSections: [24] });
    await expect(s.chooseDifficulty(game.id, 'easy', false)).rejects.toMatchObject({ code: 'conflict' });
    const second = await s.unlock(game.id, 0, false);
    expect(second.progress.score).toBe(240);
  });

  it('a harder level ranks above an easier one with the same play', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id, 'easy');
    await env.services().sessions.guess(game.id, 'BTTF', false);
    env.platform.as(PLAYER_2);
    await chooseLevel(env, game.id, 'medium');
    await env.services().sessions.guess(game.id, 'BTTF', false);
    const board = await env.services().leaderboard.top(game.id);
    expect(board).toEqual([
      { rank: 1, username: 'other', score: 150, difficulty: 'medium', solveMs: 0 },
      { rank: 2, username: 'player', score: 100, difficulty: 'easy', solveMs: 0 },
    ]);
  });

  it('equal scores: a later but faster solver beats an earlier but slower one', async () => {
    const env = setup();
    const game = await publishedGame(env);
    const start = env.platform.clock;
    // Slow player: starts at 0, solves after 10 minutes.
    await chooseLevel(env, game.id, 'easy');
    env.platform.clock = start + 10 * 60_000;
    await env.services().sessions.guess(game.id, 'BTTF', false);
    // Fast player: starts an hour later, solves in 45 seconds (finishes later in real time).
    env.platform.as(PLAYER_2);
    env.platform.clock = start + 60 * 60_000;
    await chooseLevel(env, game.id, 'easy');
    env.platform.clock += 45_000;
    const res = await env.services().sessions.guess(game.id, 'BTTF', false);
    expect(res.progress.timerMs).toBe(45_000);
    const board = await env.services().leaderboard.top(game.id);
    expect(board.map((e) => [e.username, e.score, e.solveMs])).toEqual([
      ['other', 100, 45_000],
      ['player', 100, 600_000],
    ]);
  });

  it('a higher score still beats a faster time', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id, 'easy');
    await env.services().sessions.unlock(game.id, 0, false);
    await env.services().sessions.unlock(game.id, 1, false); // 90 points
    await env.services().sessions.guess(game.id, 'BTTF', false); // instant
    env.platform.as(PLAYER_2);
    await chooseLevel(env, game.id, 'easy');
    env.platform.clock += 30 * 60_000;
    await env.services().sessions.guess(game.id, 'BTTF', false); // 100 points, 30 minutes
    expect((await env.services().leaderboard.top(game.id)).map((e) => e.username)).toEqual(['other', 'player']);
  });

  it('the clock starts at the first level pick, runs while playing, and stops at the solve', async () => {
    const env = setup();
    const game = await publishedGame(env);
    const s = env.services().sessions;
    expect((await s.state(game.id, false)).progress.timerMs).toBeNull(); // just looking: not started
    await s.select(game.id, 7, false); // seeking before picking doesn't start it either
    expect((await s.state(game.id, false)).progress.timerMs).toBeNull();
    await s.chooseDifficulty(game.id, 'hard', false);
    env.platform.clock += 20_000;
    await s.chooseDifficulty(game.id, 'easy', false); // switching level doesn't reset it
    env.platform.clock += 10_000;
    expect((await s.state(game.id, false)).progress.timerMs).toBe(30_000);
    await s.guess(game.id, 'Jaws', false);
    env.platform.clock += 5_000;
    const won = await s.guess(game.id, 'BTTF', false);
    expect(won.progress.timerMs).toBe(35_000);
    env.platform.clock += 999_000; // stays frozen after the solve
    expect((await s.state(game.id, false)).progress.timerMs).toBe(35_000);
    const board = await call(env, 'GET', `/api/games/${game.id}/leaderboard`);
    expect(board.json).toMatchObject({ you: { rank: 1, score: 100, solveMs: 35_000, difficulty: 'easy' } });
  });

  it('pre-timer leaderboard entries are migrated with times recovered from saved rounds', async () => {
    const env = setup();
    const game = await publishedGame(env);
    const old = Date.parse('2026-11-20T10:00:00Z');
    const legacyRound = (startedAt: number, completedAt: number) =>
      JSON.stringify({ gameId: game.id, userId: 'x', status: 'won', difficulty: 'easy', unlocked: [0], viewed: [], selectedSeconds: 0, guesses: [], wrongGuesses: 0, startedAt, completedAt, finalScore: 100 });
    await env.store.set(`progress:${game.id}:t2_a`, legacyRound(old, old + 300_000));
    await env.store.set(`progress:${game.id}:t2_b`, legacyRound(old + 1000, old + 61_000));
    await env.store.zAdd(`lb:${game.id}`, { member: 't2_a', score: 100 * 1e13 + (1e13 - (old + 300_000)) });
    await env.store.zAdd(`lb:${game.id}`, { member: 't2_b', score: 100 * 1e13 + (1e13 - (old + 61_000)) });
    await env.store.hSet(`lb:${game.id}:names`, { t2_a: 'alice', t2_b: 'bob' });
    const board = await env.services().leaderboard.top(game.id);
    expect(board.map((e) => [e.username, e.score, e.solveMs])).toEqual([
      ['bob', 100, 60_000],
      ['alice', 100, 300_000],
    ]);
  });

  it('logged-out users cannot play', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    env.platform.as(null);
    await expect(env.services().sessions.unlock(game.id, 0, false)).rejects.toMatchObject({ code: 'unauthenticated' });
  });
});
