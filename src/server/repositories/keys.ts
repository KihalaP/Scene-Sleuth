/** Every Redis key the app uses, in one place. Redis is already scoped per installation (subreddit). */
export const Keys = {
  game: (id: string) => `game:${id}`,
  gamePostLock: (id: string) => `game:${id}:posting`,
  gamesIndex: () => 'games:index',
  gamesPublished: () => 'games:published',
  videoMeta: (id: string) => `video:${id}:meta`,
  videoChunk: (id: string, index: number) => `video:${id}:chunk:${index}`,
  progress: (gameId: string, userId: string) => `progress:${gameId}:${userId}`,
  previewProgress: (gameId: string, userId: string) => `preview:${gameId}:${userId}`,
  daily: (dateKey: string) => `daily:${dateKey}`,
  dashboardPost: () => 'dashboard:post',
  dashboardIntent: (userId: string) => `dashboard:intent:${userId}`,
  /** Score + solve-time ordering (v2). */
  leaderboard: (gameId: string) => `lb2:${gameId}`,
  /** Pre-timer ordering (score + finish time); migrated into v2 on first read. */
  leaderboardLegacy: (gameId: string) => `lb:${gameId}`,
  leaderboardMigrated: (gameId: string) => `lb2:${gameId}:migrated`,
  leaderboardNames: (gameId: string) => `lb:${gameId}:names`,
  leaderboardLevels: (gameId: string) => `lb:${gameId}:levels`,
} as const;
