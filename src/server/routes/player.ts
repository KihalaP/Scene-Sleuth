import { Hono } from 'hono';
import type {
  CurrentGameResponse,
  GameStateResponse,
  GuessResponse,
  LeaderboardResponse,
  MeResponse,
  PlayResponse,
  ProgressView,
  UnlockResponse,
} from '../../shared/types';
import { type AppEnv, isPreview, readJson } from '../http';
import { notFound } from '../errors';
import { parseDifficulty, parseGuess, parseId, parseSeconds, parseSection } from '../validation';

export function playerRoutes() {
  const r = new Hono<AppEnv>();

  r.get('/me', async (c) => {
    const { platform, auth } = c.get('services');
    const { userId, username } = platform.identity();
    const body: MeResponse = { loggedIn: Boolean(userId), isModerator: userId ? await auth.isModerator() : false };
    if (username) body.username = username;
    return c.json(body);
  });

  /** Resolves which game this post plays: a featured game bound to the post, or today's daily game. */
  r.get('/current', async (c) => {
    const { platform, daily, sessions } = c.get('services');
    const { postData } = platform.identity();
    if (postData?.mode === 'dashboard') {
      return c.json<CurrentGameResponse>({ kind: 'dashboard' });
    }
    if (postData?.mode === 'featured' && typeof postData.gameId === 'string') {
      const state = await sessions.state(parseId(postData.gameId, 'game'), false);
      return c.json<CurrentGameResponse>({ kind: 'game', mode: 'featured', state });
    }
    const today = await daily.current();
    if (!today) {
      return c.json<CurrentGameResponse>({ kind: 'none', reason: 'No games have been published yet. Check back soon!' });
    }
    const state = await sessions.state(today.gameId, false);
    return c.json<CurrentGameResponse>({ kind: 'game', mode: 'daily', state, dateKey: today.dateKey });
  });

  r.get('/games/:gameId/state', async (c) => {
    const state = await c.get('services').sessions.state(parseId(c.req.param('gameId')), isPreview(c));
    return c.json<GameStateResponse>(state);
  });

  r.post('/games/:gameId/difficulty', async (c) => {
    const difficulty = parseDifficulty(await readJson(c));
    const progress = await c.get('services').sessions.chooseDifficulty(parseId(c.req.param('gameId')), difficulty, isPreview(c));
    return c.json<{ progress: ProgressView }>({ progress });
  });

  r.post('/games/:gameId/unlock', async (c) => {
    const section = parseSection(await readJson(c));
    const result = await c.get('services').sessions.unlock(parseId(c.req.param('gameId')), section, isPreview(c));
    return c.json<UnlockResponse>(result);
  });

  r.post('/games/:gameId/play', async (c) => {
    const start = parseSeconds(await readJson(c), 'startSeconds');
    const result = await c.get('services').sessions.play(parseId(c.req.param('gameId')), start, isPreview(c));
    return c.json<PlayResponse>(result);
  });

  r.post('/games/:gameId/select', async (c) => {
    const seconds = parseSeconds(await readJson(c), 'seconds');
    const progress = await c.get('services').sessions.select(parseId(c.req.param('gameId')), seconds, isPreview(c));
    return c.json<{ progress: ProgressView }>({ progress });
  });

  r.post('/games/:gameId/guess', async (c) => {
    const guess = parseGuess(await readJson(c));
    const result = await c.get('services').sessions.guess(parseId(c.req.param('gameId')), guess, isPreview(c));
    return c.json<GuessResponse>(result);
  });

  /** Video bytes for a game the caller may play. Players never address videos by id directly. */
  r.get('/games/:gameId/video/:index', async (c) => {
    const { sessions, videos } = c.get('services');
    const { game } = await sessions.open(parseId(c.req.param('gameId')), isPreview(c));
    if (game.video?.kind !== 'stored') throw notFound('This game has no stored video.');
    const index = Number(c.req.param('index'));
    const data = await videos.getChunk(game.video.videoId, index);
    c.header('Cache-Control', 'private, max-age=3600');
    return c.json({ index, data });
  });

  r.get('/games/:gameId/leaderboard', async (c) => {
    const { sessions, leaderboard } = c.get('services');
    const { game, scope } = await sessions.open(parseId(c.req.param('gameId')), false);
    const [entries, solvedCount, rank, result, difficulty] = await Promise.all([
      leaderboard.top(game.id, 10),
      leaderboard.solvedCount(game.id),
      leaderboard.rankOf(game.id, scope.userId),
      leaderboard.resultOf(game.id, scope.userId),
      leaderboard.difficultyOf(game.id, scope.userId),
    ]);
    const body: LeaderboardResponse = { entries, solvedCount };
    if (rank !== undefined && result !== undefined) body.you = { rank, ...result, difficulty };
    return c.json<LeaderboardResponse>(body);
  });

  return r;
}
