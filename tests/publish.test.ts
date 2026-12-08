import { describe, expect, it } from 'vitest';
import { call, MOD, PLAYER, SAMPLE_INPUT, setup } from './helpers/fakes';

async function draft(env: ReturnType<typeof setup>) {
  env.platform.as(MOD);
  return (await call(env, 'POST', '/api/admin/games', SAMPLE_INPUT)).json.game as { id: string };
}

describe('Publish = publish + post to the subreddit', () => {
  it('publishing creates exactly one post for the game', async () => {
    const env = setup();
    const { id } = await draft(env);
    const res = await call(env, 'POST', `/api/admin/games/${id}/publish`);
    expect(res.status).toBe(200);
    expect(env.platform.posts).toEqual([
      expect.objectContaining({ title: 'Scene Sleuth: Night Drive', postData: { mode: 'featured', gameId: id } }),
    ]);
    // Clicking Publish again on a published game doesn't post twice.
    await call(env, 'POST', `/api/admin/games/${id}/publish`);
    expect(env.platform.posts).toHaveLength(1);
  });

  it('a double-click (concurrent publishes) still makes one post', async () => {
    const env = setup();
    const { id } = await draft(env);
    const results = await Promise.all([
      call(env, 'POST', `/api/admin/games/${id}/publish`),
      call(env, 'POST', `/api/admin/games/${id}/publish`),
    ]);
    expect(env.platform.posts).toHaveLength(1);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('unpublish then publish reuses the same post', async () => {
    const env = setup();
    const { id } = await draft(env);
    await call(env, 'POST', `/api/admin/games/${id}/publish`);
    await call(env, 'POST', `/api/admin/games/${id}/unpublish`);
    env.platform.as(PLAYER);
    env.platform.postData = { mode: 'featured', gameId: id };
    expect((await call(env, 'GET', '/api/current')).status).toBe(404); // post shows "not available"
    env.platform.as(MOD);
    const again = await call(env, 'POST', `/api/admin/games/${id}/publish`);
    expect(env.platform.posts).toHaveLength(1);
    expect(again.json).toMatchObject({ game: { status: 'published', postId: 't3_1' } });
  });

  it('if the old post was deleted, publishing makes a new one', async () => {
    const env = setup();
    const { id } = await draft(env);
    await call(env, 'POST', `/api/admin/games/${id}/publish`);
    env.platform.posts[0]!.deleted = true;
    await call(env, 'POST', `/api/admin/games/${id}/unpublish`);
    const again = await call(env, 'POST', `/api/admin/games/${id}/publish`);
    expect(env.platform.posts).toHaveLength(2);
    expect(again.json).toMatchObject({ game: { postId: 't3_2' } });
  });

  it('if posting fails, the game stays published and Publish can be retried', async () => {
    const env = setup();
    const { id } = await draft(env);
    env.platform.failPosts = true;
    const failed = await call(env, 'POST', `/api/admin/games/${id}/publish`);
    expect(failed.status).toBe(409);
    expect(failed.text).toContain('could not be created');
    const list = (await call(env, 'GET', '/api/admin/games')).json.games as { status: string; postUrl?: string }[];
    expect(list[0]).toMatchObject({ status: 'published' });
    expect(list[0]!.postUrl).toBeUndefined();
    env.platform.failPosts = false;
    const retry = await call(env, 'POST', `/api/admin/games/${id}/publish`);
    expect(retry.json).toMatchObject({ game: { postId: 't3_1' } });
  });

  it('players cannot publish', async () => {
    const env = setup();
    const { id } = await draft(env);
    env.platform.as(PLAYER);
    expect((await call(env, 'POST', `/api/admin/games/${id}/publish`)).status).toBe(403);
    expect(env.platform.posts).toHaveLength(0);
  });

  it('the removed daily-post routes are gone', async () => {
    const env = setup();
    env.platform.as(MOD);
    expect((await call(env, 'POST', '/internal/menu/create-daily-post', {})).status).toBe(404);
    expect((await call(env, 'POST', '/api/admin/daily-post')).status).toBe(404);
  });
});
