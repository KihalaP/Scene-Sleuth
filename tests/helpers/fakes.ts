import { createApp } from '../../src/server/app';
import { buildServices } from '../../src/server/container';
import type { Platform, RequestIdentity } from '../../src/server/platform/Platform';
import { MemoryStore } from '../../src/server/storage/MemoryStore';
import type { AdminGameInput } from '../../src/shared/types';

export type FakeUser = { userId: string; username: string; moderator: boolean } | null;

export class FakePlatform implements Platform {
  user: FakeUser = { userId: 't2_player', username: 'player', moderator: false };
  postData: Record<string, unknown> | undefined = { mode: 'daily' };
  clock = Date.parse('2026-11-24T12:00:00Z');
  posts: { id: string; url: string; title: string; postData: Record<string, string>; deleted?: boolean }[] = [];
  /** Make the next submitGamePost calls throw (simulates a Reddit API failure). */
  failPosts = false;
  modChecks = 0;

  identity(): RequestIdentity {
    return {
      userId: this.user?.userId,
      username: this.user?.username,
      subredditName: 'scenesleuth_test',
      postId: 't3_post',
      postData: this.postData,
    };
  }

  async isCurrentUserModerator() {
    this.modChecks += 1;
    return Boolean(this.user?.moderator);
  }

  async submitGamePost(options: { title: string; postData: Record<string, string> }) {
    await new Promise((r) => setImmediate(r));
    if (this.failPosts) throw new Error('Reddit API unavailable');
    const id = `t3_${this.posts.length + 1}`;
    const url = `https://reddit.com/r/scenesleuth_test/comments/${id}`;
    this.posts.push({ id, url, ...options });
    return { id, url };
  }

  dashboardPosts: { id: string; url: string; removed: boolean; deleted: boolean }[] = [];

  async createDashboardPost() {
    const post = { id: `t3_dash${this.dashboardPosts.length + 1}`, url: '', removed: true, deleted: false };
    post.url = `https://reddit.com/r/scenesleuth_test/comments/${post.id}`;
    this.dashboardPosts.push(post);
    return { id: post.id, url: post.url };
  }

  async findPost(postId: string) {
    const post = [...this.dashboardPosts, ...this.posts].find((p) => p.id === postId && !p.deleted);
    return post ? { id: post.id, url: post.url } : undefined;
  }

  now() {
    return this.clock;
  }

  as(user: FakeUser) {
    this.user = user;
    return this;
  }
}

export const MOD: FakeUser = { userId: 't2_mod', username: 'mod', moderator: true };
export const PLAYER: FakeUser = { userId: 't2_player', username: 'player', moderator: false };
export const PLAYER_2: FakeUser = { userId: 't2_other', username: 'other', moderator: false };

export function setup() {
  const store = new MemoryStore();
  const platform = new FakePlatform();
  const services = () => buildServices({ store, platform });
  const app = createApp(() => ({ store, platform }));
  return { store, platform, services, app };
}

export const SAMPLE_INPUT: AdminGameInput = {
  publicTitle: 'Night Drive',
  description: 'A tense ride through the city.',
  answer: 'Back to the Future',
  alternativeAnswers: ['BTTF'],
  hints: ['1985', 'Time travel'],
  video: {
    kind: 'bundled',
    path: 'videos/k3j9x2m1.mp4',
    mimeType: 'video/mp4',
    durationSeconds: 32,
    width: 1280,
    height: 720,
  },
};

/** Creates + publishes a game as a moderator, then switches back to the player. */
export async function publishedGame(env: ReturnType<typeof setup>, input: AdminGameInput = SAMPLE_INPUT) {
  env.platform.as(MOD);
  const game = await env.services().games.create(input, 't2_mod');
  await env.services().games.publish(game.id);
  env.platform.as(PLAYER);
  return game;
}

/** The current player picks a level (default easy = 3×3, 100 points). */
export async function chooseLevel(env: ReturnType<typeof setup>, gameId: string, difficulty: 'easy' | 'medium' | 'hard' = 'easy', preview = false) {
  await env.services().sessions.chooseDifficulty(gameId, difficulty, preview);
}

/** Calls the Hono app like the Devvit web view would. */
export async function call(env: ReturnType<typeof setup>, method: string, path: string, body?: unknown) {
  const init: RequestInit = { method, headers: { 'content-type': 'application/json' } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await env.app.request(path, init);
  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json, text: JSON.stringify(json) };
}

/** Minimal valid MP4 (ftyp + moov/mvhd/trak/tkhd) of the given duration and size. */
export function fakeMp4(durationSeconds: number, width = 640, height = 360, padTo = 0): Uint8Array {
  const box = (type: string, payload: Uint8Array) => {
    const out = new Uint8Array(8 + payload.length);
    new DataView(out.buffer).setUint32(0, out.length);
    out.set([...type].map((ch) => ch.charCodeAt(0)), 4);
    out.set(payload, 8);
    return out;
  };
  const concat = (...parts: Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  };
  const ftyp = box('ftyp', new Uint8Array([105, 115, 111, 109, 0, 0, 2, 0]));
  const mvhd = new Uint8Array(100);
  const mv = new DataView(mvhd.buffer);
  mv.setUint32(12, 1000); // timescale
  mv.setUint32(16, Math.round(durationSeconds * 1000)); // duration
  const tkhd = new Uint8Array(84);
  const tk = new DataView(tkhd.buffer);
  tk.setUint32(76, width * 65536);
  tk.setUint32(80, height * 65536);
  const moov = box('moov', concat(box('mvhd', mvhd), box('trak', box('tkhd', tkhd))));
  const core = concat(ftyp, moov);
  if (padTo <= core.length) return core;
  const free = box('free', new Uint8Array(padTo - core.length - 8));
  return concat(core, free);
}
