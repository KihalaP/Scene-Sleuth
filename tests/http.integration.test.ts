import { describe, expect, it } from 'vitest';
import { VideoLimits } from '../src/shared/constants';
import { call, chooseLevel, fakeMp4, MOD, PLAYER, publishedGame, SAMPLE_INPUT, setup } from './helpers/fakes';

const ANSWER = SAMPLE_INPUT.answer;

describe('HTTP: moderator authorization', () => {
  const adminCalls: [string, string, unknown?][] = [
    ['GET', '/api/admin/games'],
    ['POST', '/api/admin/games', SAMPLE_INPUT],
    ['POST', '/api/admin/videos', { mimeType: 'video/mp4', byteLength: 1000, durationSeconds: 10, width: 640, height: 360 }],
    ['POST', '/api/admin/games/abcdefgh12345678/publish'],
    ['POST', '/api/admin/games/abcdefgh12345678/unpublish'],
    ['PUT', '/api/admin/games/abcdefgh12345678', SAMPLE_INPUT],
    ['POST', '/api/admin/games/abcdefgh12345678/delete', { confirmTitle: 'x' }],
  ];

  it.each(adminCalls)('ordinary users get 403 for %s %s', async (method, path, body) => {
    const env = setup();
    env.platform.as(PLAYER);
    const res = await call(env, method, path, body);
    expect(res.status).toBe(403);
    expect(res.json).toMatchObject({ error: { code: 'forbidden' } });
  });

  it('ignores a client-supplied moderator flag', async () => {
    const env = setup();
    env.platform.as(PLAYER);
    const res = await env.app.request('/api/admin/games?moderator=true', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-moderator': 'true' },
      body: JSON.stringify({ ...SAMPLE_INPUT, isModerator: true }),
    });
    expect(res.status).toBe(403);
  });

  it('logged-out users get 401', async () => {
    const env = setup();
    env.platform.as(null);
    expect((await call(env, 'GET', '/api/admin/games')).status).toBe(401);
  });

  it('checks the moderator on the server for each admin request', async () => {
    const env = setup();
    env.platform.as(MOD);
    await call(env, 'GET', '/api/admin/games');
    await call(env, 'GET', '/api/admin/games');
    expect(env.platform.modChecks).toBe(2);
  });
});

describe('HTTP: who sees moderator tools', () => {
  it('/api/me reports moderator status from the server check only', async () => {
    const env = setup();
    env.platform.as(PLAYER);
    const player = await env.app.request('/api/me?isModerator=true', { headers: { 'x-moderator': 'true' } });
    expect(await player.json()).toMatchObject({ loggedIn: true, isModerator: false });
    env.platform.as(MOD);
    expect((await call(env, 'GET', '/api/me')).json).toMatchObject({ isModerator: true });
    env.platform.as(null);
    expect((await call(env, 'GET', '/api/me')).json).toMatchObject({ loggedIn: false, isModerator: false });
  });

  it('leaderboard is open to players and shows their own stats only after solving', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    const before = await call(env, 'GET', `/api/games/${game.id}/leaderboard`);
    expect(before.json).toEqual({ entries: [], solvedCount: 0 });
    expect(before.text).not.toContain(SAMPLE_INPUT.answer);
  });
});

describe('HTTP: answer secrecy', () => {
  it('public responses never include the answer, alternatives, or hints before they are earned', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    const responses = [
      await call(env, 'GET', '/api/current'),
      await call(env, 'GET', `/api/games/${game.id}/state`),
      await call(env, 'POST', `/api/games/${game.id}/unlock`, { section: 3 }),
      await call(env, 'POST', `/api/games/${game.id}/play`, { startSeconds: 0 }),
      await call(env, 'POST', `/api/games/${game.id}/guess`, { guess: 'Jaws' }),
    ];
    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(res.text).not.toContain(ANSWER);
      expect(res.text).not.toContain('BTTF');
      expect(res.text).not.toContain('Time travel');
    }
  });

  it('a correct guess reveals the answer', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    const res = await call(env, 'POST', `/api/games/${game.id}/guess`, { guess: '  back TO the future!! ' });
    expect(res.json).toMatchObject({ correct: true, progress: { answer: ANSWER, status: 'won' } });
    const after = await call(env, 'GET', `/api/games/${game.id}/state`);
    expect(after.text).toContain(ANSWER);
  });

  it('client-submitted scores and state are ignored', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    await call(env, 'POST', `/api/games/${game.id}/unlock`, { section: 0, score: 100000 });
    const res = await call(env, 'POST', `/api/games/${game.id}/unlock`, {
      section: 1,
      score: 100,
      unlockedSections: [],
      charged: 0,
    });
    expect(res.json).toMatchObject({ charged: 10, progress: { score: 90 } });
    const guess = await call(env, 'POST', `/api/games/${game.id}/guess`, { guess: 'nope', correct: true, status: 'won' });
    expect(guess.json).toMatchObject({ correct: false, progress: { status: 'in_progress' } });
  });

  it('rejects invalid input', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    expect((await call(env, 'POST', `/api/games/${game.id}/unlock`, { section: 9 })).status).toBe(400); // not on 3×3
    expect((await call(env, 'POST', `/api/games/${game.id}/unlock`, { section: 25 })).status).toBe(400);
    expect((await call(env, 'POST', `/api/games/${game.id}/difficulty`, { difficulty: 'impossible' })).status).toBe(400);
    expect((await call(env, 'POST', `/api/games/${game.id}/unlock`, { section: '1' })).status).toBe(400);
    expect((await call(env, 'POST', `/api/games/${game.id}/play`, { startSeconds: -1 })).status).toBe(400);
    expect((await call(env, 'POST', `/api/games/${game.id}/guess`, { guess: 'x'.repeat(500) })).status).toBe(400);
    expect((await call(env, 'GET', '/api/games/..%2Fadmin/state')).status).toBe(400);
    const malformed = await env.app.request(`/api/games/${game.id}/guess`, { method: 'POST', body: '{nope' });
    expect(malformed.status).toBe(400);
  });

  it('unpublished games are hidden from players', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    env.platform.as(MOD);
    await call(env, 'POST', `/api/admin/games/${game.id}/unpublish`);
    env.platform.as(PLAYER);
    expect((await call(env, 'GET', `/api/games/${game.id}/state`)).status).toBe(404);
    expect((await call(env, 'GET', '/api/current')).json).toMatchObject({ kind: 'none' });
  });
});

describe('HTTP: full moderator workflow', () => {
  it('uploads a chunked video, creates, previews, publishes, posts and plays a game', async () => {
    const env = setup();
    env.platform.as(MOD);
    const file = fakeMp4(20, 1280, 720, VideoLimits.chunkBytes + 1234);
    const init = await call(env, 'POST', '/api/admin/videos', {
      mimeType: 'video/mp4',
      byteLength: file.byteLength,
      durationSeconds: 20.02,
      width: 1280,
      height: 720,
      fileName: 'clip.mp4',
    });
    expect(init.status).toBe(201);
    const { videoId, chunkCount, chunkBytes } = init.json as { videoId: string; chunkCount: number; chunkBytes: number };
    expect(chunkCount).toBe(2);
    for (let i = 0; i < chunkCount; i += 1) {
      const slice = file.subarray(i * chunkBytes, (i + 1) * chunkBytes);
      const put = await call(env, 'PUT', `/api/admin/videos/${videoId}/chunks/${i}`, {
        data: Buffer.from(slice).toString('base64'),
      });
      expect(put.status).toBe(200);
    }
    const done = await call(env, 'POST', `/api/admin/videos/${videoId}/complete`);
    expect(done.json).toMatchObject({ verified: 'container', durationSeconds: 20, width: 1280, height: 720 });

    const created = await call(env, 'POST', '/api/admin/games', { ...SAMPLE_INPUT, video: { kind: 'stored', videoId } });
    expect(created.status).toBe(201);
    const gameId = (created.json.game as { id: string }).id;

    // Draft is invisible to players, testable by mods.
    expect((await call(env, 'POST', `/api/admin/games/${gameId}/test-guess`, { guess: 'bttf' })).json).toMatchObject({
      correct: true,
      matchedOn: 'BTTF',
    });
    expect((await call(env, 'GET', `/api/games/${gameId}/state?preview=1`)).status).toBe(200);
    env.platform.as(PLAYER);
    expect((await call(env, 'GET', `/api/games/${gameId}/state`)).status).toBe(404);
    expect((await call(env, 'GET', `/api/games/${gameId}/video/0`)).status).toBe(404);

    env.platform.as(MOD);
    const published = await call(env, 'POST', `/api/admin/games/${gameId}/publish`);
    expect(published.json).toMatchObject({ game: { status: 'published', postId: 't3_1', postUrl: env.platform.posts[0]!.url } });
    expect(env.platform.posts).toHaveLength(1);
    expect(env.platform.posts[0]!.postData).toEqual({ mode: 'featured', gameId });
    // postData is visible to clients, so it must not carry the answer.
    expect(JSON.stringify(env.platform.posts)).not.toContain(ANSWER);

    env.platform.as(PLAYER);
    env.platform.postData = { mode: 'featured', gameId };
    const current = await call(env, 'GET', '/api/current');
    expect(current.json).toMatchObject({ kind: 'game', mode: 'featured', state: { game: { id: gameId } } });
    const chunk0 = await call(env, 'GET', `/api/games/${gameId}/video/0`);
    const chunk1 = await call(env, 'GET', `/api/games/${gameId}/video/1`);
    const bytes = Buffer.concat([
      Buffer.from(chunk0.json.data as string, 'base64'),
      Buffer.from(chunk1.json.data as string, 'base64'),
    ]);
    expect(bytes.equals(Buffer.from(file))).toBe(true);

    await call(env, 'POST', `/api/games/${gameId}/difficulty`, { difficulty: 'easy' });
    const win = await call(env, 'POST', `/api/games/${gameId}/guess`, { guess: 'Back to the Future' });
    expect(win.json).toMatchObject({ correct: true });
    const board = await call(env, 'GET', `/api/games/${gameId}/leaderboard`);
    expect(board.json).toEqual({
      entries: [{ rank: 1, username: 'player', score: 100, difficulty: 'easy', solveMs: 0 }],
      solvedCount: 1,
      you: { rank: 1, score: 100, difficulty: 'easy', solveMs: 0 },
    });
  });

  it('rejects non-video content and mismatched durations', async () => {
    const env = setup();
    env.platform.as(MOD);
    const badType = await call(env, 'POST', '/api/admin/videos', {
      mimeType: 'application/x-msdownload',
      byteLength: 100,
      durationSeconds: 10,
      width: 640,
      height: 360,
    });
    expect(badType.status).toBe(400);
    const tooBig = await call(env, 'POST', '/api/admin/videos', {
      mimeType: 'video/mp4',
      byteLength: VideoLimits.maxBytes + 1,
      durationSeconds: 10,
      width: 640,
      height: 360,
    });
    expect(tooBig.status).toBe(400);
    const tooShort = await call(env, 'POST', '/api/admin/videos', {
      mimeType: 'video/mp4',
      byteLength: 1000,
      durationSeconds: 3,
      width: 640,
      height: 360,
    });
    expect(tooShort.status).toBe(400);

    const notVideo = Buffer.from('MZ this is not a video at all, definitely not.');
    const init = await call(env, 'POST', '/api/admin/videos', {
      mimeType: 'video/mp4',
      byteLength: notVideo.byteLength,
      durationSeconds: 10,
      width: 640,
      height: 360,
    });
    const { videoId } = init.json as { videoId: string };
    const put = await call(env, 'PUT', `/api/admin/videos/${videoId}/chunks/0`, { data: notVideo.toString('base64') });
    expect(put.status).toBe(415);

    const lying = fakeMp4(60);
    const init2 = await call(env, 'POST', '/api/admin/videos', {
      mimeType: 'video/mp4',
      byteLength: lying.byteLength,
      durationSeconds: 10,
      width: 640,
      height: 360,
    });
    const id2 = (init2.json as { videoId: string }).videoId;
    await call(env, 'PUT', `/api/admin/videos/${id2}/chunks/0`, { data: Buffer.from(lying).toString('base64') });
    expect((await call(env, 'POST', `/api/admin/videos/${id2}/complete`)).status).toBe(400);
  });

  it('cannot publish without a video and delete needs the exact title', async () => {
    const env = setup();
    env.platform.as(MOD);
    const created = await call(env, 'POST', '/api/admin/games', { ...SAMPLE_INPUT, video: null });
    const gameId = (created.json.game as { id: string }).id;
    expect((await call(env, 'POST', `/api/admin/games/${gameId}/publish`)).status).toBe(400);
    expect((await call(env, 'POST', `/api/admin/games/${gameId}/delete`, { confirmTitle: 'wrong' })).status).toBe(400);
    expect((await call(env, 'POST', `/api/admin/games/${gameId}/delete`, { confirmTitle: SAMPLE_INPUT.publicTitle })).status).toBe(200);
    expect((await call(env, 'GET', '/api/admin/games')).json).toEqual({ games: [] });
  });

  it('rejects spoiler-prone bundled video paths', async () => {
    const env = setup();
    env.platform.as(MOD);
    const res = await call(env, 'POST', '/api/admin/games', {
      ...SAMPLE_INPUT,
      video: { ...SAMPLE_INPUT.video, path: '../secret/Back To The Future.mp4' },
    });
    expect(res.status).toBe(400);
  });
});

describe('Daily challenge', () => {
  it('assigns one persistent game per day for everyone and rotates daily', async () => {
    const env = setup();
    const a = await publishedGame(env, { ...SAMPLE_INPUT, publicTitle: 'A' });
    env.platform.clock += 1000;
    const b = await publishedGame(env, { ...SAMPLE_INPUT, publicTitle: 'B' });

    const first = await env.services().daily.current();
    env.platform.as({ userId: 't2_x', username: 'x', moderator: false });
    const second = await env.services().daily.current();
    expect(second).toEqual(first);
    expect([a.id, b.id]).toContain(first?.gameId);

    env.platform.clock += 86_400_000;
    const tomorrow = await env.services().daily.current();
    expect(tomorrow?.gameId).not.toBe(first?.gameId);
    expect(tomorrow?.dateKey).toBe('2026-11-25');
  });

  it('client input cannot change the daily game', async () => {
    const env = setup();
    const game = await publishedGame(env);
    await chooseLevel(env, game.id);
    const res = await env.app.request('/api/current?gameId=evil&date=2030-01-01', {
      headers: { 'x-date': '2030-01-01' },
    });
    const json = (await res.json()) as { state: { game: { id: string } } };
    expect(json.state.game.id).toBe(game.id);
  });
});
