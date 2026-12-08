import { type Context, Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import type { AppEnv } from '../http';

/** Devvit subreddit menu actions (declared in devvit.json). */
export function internalRoutes() {
  const r = new Hono<AppEnv>();

  // Subreddit menu → moderator dashboard. No existing game post needed.
  const openDashboard = (action: 'new' | 'manage') =>
    async (c: Context<AppEnv>) => {
      const { auth, dashboard, platform } = c.get('services');
      // devvit.json shows these items to moderators only; verify on the server anyway.
      const { userId } = platform.identity();
      if (!userId || !(await auth.isModerator())) {
        return c.json<UiResponse>({ showToast: 'Only moderators can manage Scene Sleuth games.' }, 200);
      }
      try {
        return c.json<UiResponse>({ navigateTo: await dashboard.open(userId, action) }, 200);
      } catch (error) {
        console.error('Failed to open the dashboard', error);
        return c.json<UiResponse>({ showToast: 'Could not open the dashboard. Please try again.' }, 200);
      }
    };
  r.post('/menu/new-game', openDashboard('new'));
  r.post('/menu/manage-games', openDashboard('manage'));

  return r;
}
