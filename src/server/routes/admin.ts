import { Hono } from 'hono';
import type {
  AdminGameListResponse,
  DashboardIntentResponse,
  AdminGameResponse,
  TestGuessResponse,
  VideoCompleteResponse,
  VideoUploadInitResponse,
} from '../../shared/types';
import { type AppEnv, readJson } from '../http';
import { badRequest } from '../errors';
import { parseChunk, parseConfirmTitle, parseGameInput, parseGuess, parseId, parseUploadInit } from '../validation';
import { toAdminGame } from '../services/GameService';

/**
 * Moderator-only routes. The middleware below checks moderator status on the
 * server for *every* request in this router before any handler runs.
 */
export function adminRoutes() {
  const r = new Hono<AppEnv>();

  r.use('*', async (c, next) => {
    await c.get('services').auth.requireModerator();
    await next();
  });

  /** Consumes the menu click that opened the dashboard ("new game" opens the form straight away). */
  r.get('/intent', async (c) => {
    const { dashboard, auth } = c.get('services');
    const { userId } = await auth.requireModerator();
    return c.json<DashboardIntentResponse>({ action: await dashboard.takeIntent(userId) });
  });

  r.get('/games', async (c) => c.json<AdminGameListResponse>({ games: await c.get('services').games.list() }));

  r.get('/games/:id', async (c) => {
    const game = await c.get('services').games.get(parseId(c.req.param('id')));
    return c.json<AdminGameResponse>({ game: toAdminGame(game) });
  });

  r.post('/games', async (c) => {
    const { games, auth } = c.get('services');
    const { userId } = await auth.requireModerator();
    const game = await games.create(parseGameInput(await readJson(c)), userId);
    return c.json<AdminGameResponse>({ game }, 201);
  });

  r.put('/games/:id', async (c) => {
    const game = await c.get('services').games.update(parseId(c.req.param('id')), parseGameInput(await readJson(c)));
    return c.json<AdminGameResponse>({ game });
  });

  r.post('/games/:id/publish', async (c) => {
    return c.json<AdminGameResponse>({ game: await c.get('services').games.publish(parseId(c.req.param('id'))) });
  });

  r.post('/games/:id/unpublish', async (c) => {
    return c.json<AdminGameResponse>({ game: await c.get('services').games.unpublish(parseId(c.req.param('id'))) });
  });

  r.post('/games/:id/delete', async (c) => {
    await c.get('services').games.delete(parseId(c.req.param('id')), parseConfirmTitle(await readJson(c)));
    return c.json({ deleted: true });
  });

  /** Checks a candidate answer against the game without touching any progress. */
  r.post('/games/:id/test-guess', async (c) => {
    const { games, guessValidation } = c.get('services');
    const game = await games.get(parseId(c.req.param('id')));
    const matched = guessValidation.match(game, parseGuess(await readJson(c)));
    return c.json<TestGuessResponse>(matched ? { correct: true, matchedOn: matched } : { correct: false });
  });

  r.post('/games/:id/preview/reset', async (c) => {
    await c.get('services').sessions.resetPreview(parseId(c.req.param('id')));
    return c.json({ reset: true });
  });

  /* ---- Video upload (chunked) ---- */

  r.post('/videos', async (c) => {
    const { videos, auth } = c.get('services');
    const { userId } = await auth.requireModerator();
    return c.json<VideoUploadInitResponse>(await videos.beginUpload(parseUploadInit(await readJson(c)), userId), 201);
  });

  r.put('/videos/:id/chunks/:index', async (c) => {
    const index = Number(c.req.param('index'));
    if (!Number.isInteger(index)) throw badRequest('Invalid chunk index.');
    await c.get('services').videos.putChunk(parseId(c.req.param('id'), 'video id'), index, parseChunk(await readJson(c)));
    return c.json({ ok: true });
  });

  r.post('/videos/:id/complete', async (c) => {
    return c.json<VideoCompleteResponse>(await c.get('services').videos.completeUpload(parseId(c.req.param('id'), 'video id')));
  });

  /** Lets a moderator preview a freshly uploaded video before it's attached to a game. */
  r.get('/videos/:id/chunks/:index', async (c) => {
    const data = await c.get('services').videos.getChunk(parseId(c.req.param('id'), 'video id'), Number(c.req.param('index')));
    return c.json({ data });
  });

  return r;
}
