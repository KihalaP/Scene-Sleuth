import type {
  AdminGameInput,
  AdminGameListResponse,
  AdminGameResponse,
  ApiError,
  CurrentGameResponse,
  DashboardIntentResponse,
  Difficulty,
  GameStateResponse,
  GuessResponse,
  LeaderboardResponse,
  MeResponse,
  PlayResponse,
  ProgressView,
  TestGuessResponse,
  UnlockResponse,
  VideoCompleteResponse,
  VideoUploadInit,
  VideoUploadInitResponse,
} from '../../shared/types';

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    const init: RequestInit = { method, headers: { 'content-type': 'application/json' } };
    if (body !== undefined) init.body = JSON.stringify(body);
    res = await fetch(path, init);
  } catch {
    throw new ApiRequestError(0, 'network', 'Connection lost. Check your network and try again.');
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ApiRequestError(res.status, 'bad_response', 'The server sent an unexpected response.');
  }
  if (!res.ok) {
    const err = (json as Partial<ApiError>).error;
    throw new ApiRequestError(res.status, err?.code ?? 'error', err?.message ?? 'Something went wrong.');
  }
  return json as T;
}

const q = (preview: boolean) => (preview ? '?preview=1' : '');

/** Typed client for the app's own /api routes (same-origin, so Devvit attaches auth). */
export const api = {
  me: () => request<MeResponse>('GET', '/api/me'),
  current: () => request<CurrentGameResponse>('GET', '/api/current'),
  state: (gameId: string, preview: boolean) => request<GameStateResponse>('GET', `/api/games/${gameId}/state${q(preview)}`),
  difficulty: (gameId: string, difficulty: Difficulty, preview: boolean) =>
    request<{ progress: ProgressView }>('POST', `/api/games/${gameId}/difficulty${q(preview)}`, { difficulty }),
  unlock: (gameId: string, section: number, preview: boolean) =>
    request<UnlockResponse>('POST', `/api/games/${gameId}/unlock${q(preview)}`, { section }),
  play: (gameId: string, startSeconds: number, preview: boolean) =>
    request<PlayResponse>('POST', `/api/games/${gameId}/play${q(preview)}`, { startSeconds }),
  select: (gameId: string, seconds: number, preview: boolean) =>
    request<{ progress: ProgressView }>('POST', `/api/games/${gameId}/select${q(preview)}`, { seconds }),
  guess: (gameId: string, guess: string, preview: boolean) =>
    request<GuessResponse>('POST', `/api/games/${gameId}/guess${q(preview)}`, { guess }),
  videoChunk: (gameId: string, index: number, preview: boolean) =>
    request<{ data: string }>('GET', `/api/games/${gameId}/video/${index}${q(preview)}`),
  leaderboard: (gameId: string) => request<LeaderboardResponse>('GET', `/api/games/${gameId}/leaderboard`),

  admin: {
    intent: () => request<DashboardIntentResponse>('GET', '/api/admin/intent'),
    list: () => request<AdminGameListResponse>('GET', '/api/admin/games'),
    create: (input: AdminGameInput) => request<AdminGameResponse>('POST', '/api/admin/games', input),
    update: (id: string, input: AdminGameInput) => request<AdminGameResponse>('PUT', `/api/admin/games/${id}`, input),
    publish: (id: string) => request<AdminGameResponse>('POST', `/api/admin/games/${id}/publish`),
    unpublish: (id: string) => request<AdminGameResponse>('POST', `/api/admin/games/${id}/unpublish`),
    remove: (id: string, confirmTitle: string) => request<{ deleted: true }>('POST', `/api/admin/games/${id}/delete`, { confirmTitle }),
    testGuess: (id: string, guess: string) => request<TestGuessResponse>('POST', `/api/admin/games/${id}/test-guess`, { guess }),
    resetPreview: (id: string) => request<{ reset: true }>('POST', `/api/admin/games/${id}/preview/reset`),
    beginUpload: (init: VideoUploadInit) => request<VideoUploadInitResponse>('POST', '/api/admin/videos', init),
    putChunk: (videoId: string, index: number, data: string) =>
      request<{ ok: true }>('PUT', `/api/admin/videos/${videoId}/chunks/${index}`, { data }),
    completeUpload: (videoId: string) => request<VideoCompleteResponse>('POST', `/api/admin/videos/${videoId}/complete`),
    videoChunk: (videoId: string, index: number) => request<{ data: string }>('GET', `/api/admin/videos/${videoId}/chunks/${index}`),
  },
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) return error.message;
  return 'Something went wrong. Please try again.';
}
