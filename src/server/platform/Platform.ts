/**
 * Everything the app needs from Reddit/Devvit about the current request,
 * behind an interface so business logic stays testable.
 */
export type RequestIdentity = {
  userId: string | undefined;
  username: string | undefined;
  subredditName: string;
  postId: string | undefined;
  postData: Record<string, unknown> | undefined;
};

export type Platform = {
  identity(): RequestIdentity;
  /** Server-side moderator check for the current user in the current subreddit. */
  isCurrentUserModerator(): Promise<boolean>;
  submitGamePost(options: { title: string; postData: Record<string, string> }): Promise<{ id: string; url: string }>;
  /**
   * Creates the moderators' dashboard post and removes it from public view
   * (removed posts stay openable by moderators).
   */
  createDashboardPost(): Promise<{ id: string; url: string }>;
  /** URL of an existing, not-deleted post, or undefined if it's gone. */
  findPost(postId: string): Promise<{ id: string; url: string } | undefined>;
  now(): number;
};
