import type { Platform } from '../platform/Platform';
import { Keys } from '../repositories/keys';
import type { KeyValueStore } from '../storage/KeyValueStore';

export type DashboardAction = 'new' | 'manage';

/** How long a menu click's "open the new-game form" request stays valid. */
const INTENT_TTL_MS = 10 * 60 * 1000;

/**
 * The moderators' dashboard lives in one dedicated post (Devvit web views only
 * run inside posts, and menu forms can't upload video). The subreddit menu
 * finds or creates that post and opens it; the post is removed from public
 * view so only moderators see it.
 */
export class DashboardService {
  constructor(
    private readonly store: KeyValueStore,
    private readonly platform: Platform,
  ) {}

  /** Returns the dashboard post URL, creating the post the first time (or if it was deleted). */
  async open(userId: string, action: DashboardAction): Promise<string> {
    await this.store.set(Keys.dashboardIntent(userId), JSON.stringify({ action, at: this.platform.now() }));
    const existingId = await this.store.get(Keys.dashboardPost());
    if (existingId) {
      const existing = await this.platform.findPost(existingId);
      if (existing) return existing.url;
    }
    const created = await this.platform.createDashboardPost();
    await this.store.set(Keys.dashboardPost(), created.id);
    return created.url;
  }

  /** Read-once: what the moderator clicked in the menu, if recent. */
  async takeIntent(userId: string): Promise<DashboardAction | null> {
    const key = Keys.dashboardIntent(userId);
    const raw = await this.store.get(key);
    if (!raw) return null;
    await this.store.del(key);
    try {
      const { action, at } = JSON.parse(raw) as { action: DashboardAction; at: number };
      if (this.platform.now() - at > INTENT_TTL_MS) return null;
      return action === 'new' || action === 'manage' ? action : null;
    } catch {
      return null;
    }
  }
}
