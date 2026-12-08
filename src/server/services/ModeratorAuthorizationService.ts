import { forbidden, unauthenticated } from '../errors';
import type { Platform } from '../platform/Platform';

/**
 * Server-side moderator checks. Called by every privileged operation; nothing
 * the client sends (flags, headers, hidden buttons) is ever trusted.
 */
export class ModeratorAuthorizationService {
  private cached: Promise<boolean> | undefined;

  constructor(private readonly platform: Platform) {}

  /** Cached for the lifetime of one request (services are built per request). */
  isModerator(): Promise<boolean> {
    this.cached ??= this.platform.isCurrentUserModerator().catch((error: unknown) => {
      console.error('Moderator lookup failed', error);
      return false;
    });
    return this.cached;
  }

  async requireModerator(): Promise<{ userId: string; username: string }> {
    const { userId, username } = this.platform.identity();
    if (!userId) throw unauthenticated('Log in with a moderator account to manage games.');
    if (!(await this.isModerator())) throw forbidden('Only moderators of this subreddit can manage Scene Sleuth games.');
    return { userId, username: username ?? 'moderator' };
  }
}
