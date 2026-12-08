/**
 * Offline UI harness: serves the built client and the real Hono app backed
 * by MemoryStore and a fake Reddit identity. Not used on Reddit; for fast UI
 * iteration and browser testing without `devvit playtest`.
 *
 *   npm run build && npm run preview:local -- path/to/clip.mp4 "Movie Title"
 *   open http://localhost:5174/game.html   (add ?as=mod or ?as=guest)
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { createApp } from '../src/server/app';
import { buildServices } from '../src/server/container';
import type { Platform, RequestIdentity } from '../src/server/platform/Platform';
import { MemoryStore } from '../src/server/storage/MemoryStore';
import { VideoLimits } from '../src/shared/constants';

/** 'mod', 'guest', or any other name = a regular player with that name (fresh progress per name). */
type Who = string;
/** Identity is per request (AsyncLocalStorage), so concurrent tabs never see each other's role. */
const requestWho = new AsyncLocalStorage<Who>();
/** ?post=dashboard opens the moderators' dashboard post; anything else is the daily-game post. */
const requestPost = new AsyncLocalStorage<'dashboard' | 'daily'>();
let seedingAs: Who | undefined;
const current = (): Who => seedingAs ?? requestWho.getStore() ?? 'player';

const platform: Platform = {
  identity(): RequestIdentity {
    const who = current();
    return {
      userId: who === 'guest' ? undefined : who === 'mod' ? 't2_localmod' : who === 'player' ? 't2_localplayer' : `t2_${who}`,
      username: who === 'guest' ? undefined : who === 'mod' ? 'local_mod' : who === 'player' ? 'local_player' : who,
      subredditName: 'local',
      postId: 't3_local',
      postData: { mode: requestPost.getStore() ?? 'daily' },
    };
  },
  isCurrentUserModerator: async () => current() === 'mod',
  submitGamePost: async () => ({ id: 't3_new', url: 'http://localhost:5174/game.html' }),
  createDashboardPost: async () => ({ id: 't3_dashboard', url: 'http://localhost:5174/game.html?as=mod&post=dashboard' }),
  findPost: async (id: string) => (id === 't3_dashboard' ? { id, url: 'http://localhost:5174/game.html?as=mod&post=dashboard' } : undefined),
  now: () => Date.now(),
};

const store = new MemoryStore();
const api = createApp(() => ({ store, platform }));
const root = new Hono();

root.use('*', async (c, next) => {
  const as = new URL(c.req.url).searchParams.get('as') ?? c.req.header('x-local-as');
  const referer = c.req.header('referer');
  const fromReferer = referer ? new URL(referer).searchParams.get('as') : null;
  const pick = as ?? fromReferer ?? 'player';
  const postParam = new URL(c.req.url).searchParams.get('post') ?? (referer ? new URL(referer).searchParams.get('post') : null);
  await requestPost.run(postParam === 'dashboard' ? 'dashboard' : 'daily', () =>
    requestWho.run(/^[a-z0-9_]{1,30}$/.test(pick) ? pick : 'player', next),
  );
});
root.route('/', api);

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.png': 'image/png',
  '.map': 'application/json',
};
const dirs = [resolve('dist/client'), resolve('public')];
root.get('*', (c) => {
  const path = decodeURIComponent(new URL(c.req.url).pathname);
  for (const dir of dirs) {
    const file = join(dir, path === '/' ? 'game.html' : path);
    if (file.startsWith(dir) && existsSync(file) && statSync(file).isFile()) {
      return c.body(readFileSync(file), 200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    }
  }
  return c.text('not found', 404);
});

async function seed(videoPath: string, answer: string) {
  seedingAs = 'mod';
  const services = buildServices({ store, platform });
  const bytes = readFileSync(videoPath);
  const duration = Number(process.env.CLIP_SECONDS ?? 30);
  const init = await services.videos.beginUpload(
    { mimeType: 'video/mp4', byteLength: bytes.byteLength, durationSeconds: duration, width: 640, height: 360, fileName: 'clip.mp4' },
    't2_localmod',
  );
  for (let i = 0; i < init.chunkCount; i += 1) {
    const slice = bytes.subarray(i * VideoLimits.chunkBytes, (i + 1) * VideoLimits.chunkBytes);
    await services.videos.putChunk(init.videoId, i, slice.toString('base64'));
  }
  const done = await services.videos.completeUpload(init.videoId);
  const game = await services.games.create(
    {
      publicTitle: 'The Long Night',
      description: 'A test pattern with something to hide.',
      answer,
      alternativeAnswers: [],
      hints: ['It hums at 440 Hz', 'Colour bars are involved'],
      video: { kind: 'stored', videoId: init.videoId },
    },
    't2_localmod',
  );
  await services.games.publish(game.id);
  console.log(`Seeded game ${game.id} (${done.durationSeconds.toFixed(2)}s, verified: ${done.verified}). Answer: ${answer}`);
  seedingAs = undefined;
}

const [videoArg, answerArg] = process.argv.slice(2);
if (videoArg) await seed(videoArg, answerArg ?? 'Test Pattern');

serve({ fetch: root.fetch, port: 5174 });
console.log('Scene Sleuth local preview on http://localhost:5174/game.html');
