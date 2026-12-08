import { describe, expect, it } from 'vitest';
import { call, MOD, PLAYER, setup } from './helpers/fakes';

describe('Subreddit menu → moderator dashboard', () => {
  it('non-moderators are refused, even calling the endpoint directly', async () => {
    const env = setup();
    env.platform.as(PLAYER);
    const res = await call(env, 'POST', '/internal/menu/new-game', {});
    expect(res.json).toEqual({ showToast: 'Only moderators can manage Scene Sleuth games.' });
    env.platform.as(null);
    expect((await call(env, 'POST', '/internal/menu/manage-games', {})).json).toHaveProperty('showToast');
    expect(env.platform.dashboardPosts).toHaveLength(0);
  });

  it('creates one hidden dashboard post and reuses it on later clicks', async () => {
    const env = setup();
    env.platform.as(MOD);
    const first = await call(env, 'POST', '/internal/menu/new-game', {});
    const second = await call(env, 'POST', '/internal/menu/manage-games', {});
    expect(first.json).toEqual({ navigateTo: env.platform.dashboardPosts[0]!.url });
    expect(second.json).toEqual(first.json);
    expect(env.platform.dashboardPosts).toHaveLength(1);
    expect(env.platform.dashboardPosts[0]!.removed).toBe(true);
  });

  it('recreates the dashboard post if it was deleted', async () => {
    const env = setup();
    env.platform.as(MOD);
    await call(env, 'POST', '/internal/menu/manage-games', {});
    env.platform.dashboardPosts[0]!.deleted = true;
    const again = await call(env, 'POST', '/internal/menu/manage-games', {});
    expect(env.platform.dashboardPosts).toHaveLength(2);
    expect(again.json).toEqual({ navigateTo: env.platform.dashboardPosts[1]!.url });
  });

  it('"new game" opens the form once; "manage games" opens the list', async () => {
    const env = setup();
    env.platform.as(MOD);
    await call(env, 'POST', '/internal/menu/new-game', {});
    expect((await call(env, 'GET', '/api/admin/intent')).json).toEqual({ action: 'new' });
    expect((await call(env, 'GET', '/api/admin/intent')).json).toEqual({ action: null }); // consumed
    await call(env, 'POST', '/internal/menu/manage-games', {});
    expect((await call(env, 'GET', '/api/admin/intent')).json).toEqual({ action: 'manage' });
  });

  it('a stale "new game" click is ignored after 10 minutes', async () => {
    const env = setup();
    env.platform.as(MOD);
    await call(env, 'POST', '/internal/menu/new-game', {});
    env.platform.clock += 11 * 60 * 1000;
    expect((await call(env, 'GET', '/api/admin/intent')).json).toEqual({ action: null });
  });

  it('the dashboard post identifies itself and players cannot read the intent', async () => {
    const env = setup();
    env.platform.postData = { mode: 'dashboard' };
    env.platform.as(PLAYER);
    expect((await call(env, 'GET', '/api/current')).json).toEqual({ kind: 'dashboard' });
    expect((await call(env, 'GET', '/api/admin/intent')).status).toBe(403);
  });
});
