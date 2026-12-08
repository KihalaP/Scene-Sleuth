import { context, reddit } from '@devvit/web/server';
import type { Platform, RequestIdentity } from './Platform';

export class DevvitPlatform implements Platform {
  identity(): RequestIdentity {
    const postData = context.postData;
    return {
      userId: context.userId,
      username: context.username,
      subredditName: context.subredditName,
      postId: context.postId,
      postData: postData && typeof postData === 'object' ? { ...postData } : undefined,
    };
  }

  async isCurrentUserModerator(): Promise<boolean> {
    if (!context.userId) return false;
    const user = await reddit.getCurrentUser();
    if (!user) return false;
    const permissions = await user.getModPermissionsForSubreddit(context.subredditName);
    return permissions.length > 0;
  }

  async submitGamePost(options: { title: string; postData: Record<string, string> }) {
    const post = await reddit.submitCustomPost({
      subredditName: context.subredditName,
      title: options.title,
      entry: 'default',
      postData: options.postData,
      textFallback: { text: 'Scene Sleuth is an interactive movie-guessing game. Open this post on new Reddit or the app to play.' },
    });
    return { id: post.id, url: `https://www.reddit.com/r/${context.subredditName}/comments/${post.id}` };
  }

  async createDashboardPost() {
    const post = await reddit.submitCustomPost({
      subredditName: context.subredditName,
      title: 'Scene Sleuth: moderator dashboard',
      entry: 'default',
      postData: { mode: 'dashboard' },
      textFallback: { text: 'Scene Sleuth moderator dashboard. Open on new Reddit or the app.' },
    });
    try {
      // Keep it out of the public feed. Moderators can still open removed posts.
      await post.remove();
    } catch (error) {
      console.warn('Could not remove the dashboard post from public view', error);
    }
    return { id: post.id, url: urlFor(post.permalink) };
  }

  async findPost(postId: string) {
    try {
      const post = await reddit.getPostById(postId as `t3_${string}`);
      if (post.removedByCategory === 'deleted') return undefined;
      return { id: post.id, url: urlFor(post.permalink) };
    } catch {
      return undefined;
    }
  }

  now() {
    return Date.now();
  }
}

function urlFor(permalink: string) {
  return permalink.startsWith('http') ? permalink : `https://www.reddit.com${permalink}`;
}
