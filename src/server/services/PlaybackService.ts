import { computePlaybackWindow, type PlaybackWindow } from '../../shared/scoring';
import { badRequest } from '../errors';
import { newId } from '../ids';

/** Decides what one Play action may show. The client enforces the window; the server prices it. */
export class PlaybackService {
  authorizeWindow(startSeconds: number, durationSeconds: number): { window: PlaybackWindow; sessionId: string } {
    const window = computePlaybackWindow(startSeconds, durationSeconds);
    if (!window) throw badRequest('That is the very end of the clip. Move the pointer back to play.');
    return { window, sessionId: newId(12) };
  }
}
