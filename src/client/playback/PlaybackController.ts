/**
 * Drives the single underlying <video> element. Framework-agnostic so its
 * rules can be unit-tested with a fake media element.
 *
 * Rules enforced here:
 *  - Seeking only moves the playhead: the video stays paused and muted and no
 *    frame is drawn.
 *  - Frames are drawn (revealed) only while an authorized session is playing.
 *  - A session plays at most `endSeconds - startSeconds` of *media time*
 *    (≤ 5s): the stop check uses currentTime, not wall-clock timers, so
 *    buffering, slow devices or backgrounding can't stretch it.
 *  - Audio is unmuted only while a session is actively playing.
 */

export type MediaLike = {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  readonly ended: boolean;
  muted: boolean;
  playbackRate: number;
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
};

export type FrameScheduler = {
  request(callback: () => void): number;
  cancel(handle: number): void;
};

export type PlaybackState =
  | { kind: 'idle' }
  | { kind: 'starting'; session: ActiveWindow }
  | { kind: 'playing'; session: ActiveWindow; buffering: boolean }
  | { kind: 'paused'; session: ActiveWindow }
  | { kind: 'blocked'; session: ActiveWindow }; // browser refused play(); needs another tap

export type ActiveWindow = { id: string; startSeconds: number; endSeconds: number };

export type PlaybackEvents = {
  onFrame: () => void;
  onStateChange: (state: PlaybackState) => void;
  onTime?: (seconds: number) => void;
  onSessionEnd?: (reason: 'completed' | 'ended' | 'stopped' | 'error' | 'interrupted') => void;
};

/** Stop a hair early so the last decoded frame never comes from beyond the window. */
export const STOP_EPSILON = 0.02;

export class PlaybackController {
  private state: PlaybackState = { kind: 'idle' };
  private frameHandle: number | undefined;
  /** Media time actually advanced during the current session (belt and braces). */
  private mediaPlayed = 0;
  private lastTime = 0;
  /** Seeks we initiated ourselves; any other seek mid-session closes the window. */
  private expectedSeeks = 0;
  private primed = false;
  private readonly listeners: [string, () => void][];

  constructor(
    private readonly media: MediaLike,
    private readonly events: PlaybackEvents,
    private readonly scheduler: FrameScheduler = defaultScheduler(),
  ) {
    this.media.muted = true;
    this.listeners = [
      ['timeupdate', () => this.check()],
      ['seeking', () => this.onSeeking()],
      ['seeked', () => this.events.onTime?.(this.media.currentTime)],
      ['play', () => this.onExternalPlay()],
      ['ended', () => this.finish('ended')],
      ['error', () => this.finish('error')],
      ['waiting', () => this.setBuffering(true)],
      ['playing', () => this.setBuffering(false)],
      ['ratechange', () => this.enforceRate()],
      ['volumechange', () => this.enforceMute()],
    ];
    for (const [type, fn] of this.listeners) this.media.addEventListener(type, fn);
  }

  get current(): PlaybackState {
    return this.state;
  }

  get isPlaying() {
    return this.state.kind === 'playing' || this.state.kind === 'starting';
  }

  /** Remaining media seconds in the open window, if any. */
  get remaining(): number {
    if (this.state.kind === 'idle') return 0;
    const byPosition = this.state.session.endSeconds - this.media.currentTime;
    const byBudget = this.state.session.endSeconds - this.state.session.startSeconds - this.mediaPlayed;
    return Math.max(0, Math.min(byPosition, byBudget));
  }

  /**
   * Call synchronously inside the Play click handler, before any await. Mobile
   * browsers only allow audible playback from a user gesture; playing (muted,
   * undrawn) once inside the gesture unlocks the element for the real play.
   */
  primeFromGesture() {
    if (this.primed) return;
    this.primed = true;
    const at = this.media.currentTime;
    this.media.muted = true;
    this.media.play().then(
      () => {
        // Only undo the priming play if no real session has started meanwhile.
        if (this.state.kind === 'idle') {
          this.media.pause();
          if (Math.abs(this.media.currentTime - at) > 1e-6) {
            this.expectedSeeks += 1;
            this.media.currentTime = at;
          }
        }
      },
      () => {
        this.primed = false;
      },
    );
  }

  /** Move the playhead. Never plays, never unmutes, never draws. */
  seek(seconds: number) {
    if (this.isPlaying) return false; // must stop first
    if (this.state.kind !== 'idle') this.finish('stopped');
    this.media.pause();
    this.media.muted = true;
    const max = Number.isFinite(this.media.duration) ? this.media.duration : seconds;
    const target = Math.min(Math.max(0, seconds), max);
    if (Math.abs(target - this.media.currentTime) > 1e-6) {
      this.expectedSeeks += 1;
      this.media.currentTime = target;
    }
    return true;
  }

  /** Begin an authorized window (from the server's /play response). */
  async start(session: ActiveWindow) {
    this.cancelFrames();
    this.mediaPlayed = 0;
    this.setState({ kind: 'starting', session });
    if (Math.abs(this.media.currentTime - session.startSeconds) > 0.01) {
      this.expectedSeeks += 1;
      this.media.currentTime = session.startSeconds;
    }
    this.lastTime = session.startSeconds;
    await this.playNow(session);
  }

  pause() {
    if (this.state.kind !== 'playing' && this.state.kind !== 'starting') return;
    const session = this.state.session;
    this.haltMedia();
    this.setState({ kind: 'paused', session });
  }

  /** Continue the open window. Free: it's the same authorized session. */
  async resume() {
    if (this.state.kind !== 'paused' && this.state.kind !== 'blocked') return;
    if (this.remaining <= STOP_EPSILON) {
      this.finish('completed');
      return;
    }
    const session = this.state.session;
    this.lastTime = this.media.currentTime;
    this.setState({ kind: 'starting', session });
    await this.playNow(session);
  }

  /** Close the open window (e.g. before seeking elsewhere). */
  stop() {
    if (this.state.kind !== 'idle') this.finish('stopped');
  }

  /** Called when the tab/app goes to the background. */
  interrupt() {
    if (this.isPlaying) this.pause();
  }

  dispose() {
    this.cancelFrames();
    for (const [type, fn] of this.listeners) this.media.removeEventListener(type, fn);
    this.haltMedia();
  }

  /* ---------------- internals ---------------- */

  private async playNow(session: ActiveWindow) {
    this.media.playbackRate = 1;
    this.media.muted = false;
    try {
      await this.media.play();
    } catch (error) {
      this.haltMedia();
      const blocked = error instanceof Error && error.name === 'NotAllowedError';
      if (blocked) this.setState({ kind: 'blocked', session });
      else this.finish('error');
      return;
    }
    if (this.state.kind !== 'starting' || this.state.session.id !== session.id) return; // paused meanwhile
    this.setState({ kind: 'playing', session, buffering: false });
    this.loop();
  }

  private loop = () => {
    this.frameHandle = undefined;
    if (this.state.kind !== 'playing') return;
    if (!this.check()) return;
    this.events.onFrame();
    this.frameHandle = this.scheduler.request(this.loop);
  };

  /** Returns false (and stops) once the window is used up. */
  private check(): boolean {
    if (this.state.kind !== 'playing' && this.state.kind !== 'starting') return false;
    const now = this.media.currentTime;
    const delta = now - this.lastTime;
    if (delta > 0 && delta < 1) this.mediaPlayed += delta;
    this.lastTime = now;
    this.events.onTime?.(now);
    const { endSeconds, startSeconds } = this.state.session;
    const budget = endSeconds - startSeconds;
    if (now >= endSeconds - STOP_EPSILON || this.mediaPlayed >= budget - STOP_EPSILON) {
      this.finish('completed');
      return false;
    }
    return true;
  }

  private onSeeking() {
    if (this.expectedSeeks > 0) {
      this.expectedSeeks -= 1;
      return;
    }
    // Something other than us moved the playhead mid-session (media keys,
    // devtools, ...): close the window rather than let it be stretched.
    if (this.state.kind !== 'idle') this.finish('interrupted');
  }

  private onExternalPlay() {
    // Hardware/media-session play while no session is authorized: refuse.
    if (this.state.kind === 'idle' && !this.primedPending()) {
      this.media.pause();
      this.media.muted = true;
    }
  }

  private primedPending() {
    return this.primed && this.media.muted;
  }

  private setBuffering(buffering: boolean) {
    if (this.state.kind === 'playing') this.setState({ ...this.state, buffering });
  }

  private enforceRate() {
    if (this.media.playbackRate !== 1) this.media.playbackRate = 1;
  }

  private enforceMute() {
    if (this.state.kind !== 'playing' && this.state.kind !== 'starting' && !this.media.muted) this.media.muted = true;
  }

  private finish(reason: 'completed' | 'ended' | 'stopped' | 'error' | 'interrupted') {
    const hadSession = this.state.kind !== 'idle';
    this.haltMedia();
    this.setState({ kind: 'idle' });
    if (hadSession) this.events.onSessionEnd?.(reason);
  }

  private haltMedia() {
    this.cancelFrames();
    this.media.pause();
    this.media.muted = true;
  }

  private cancelFrames() {
    if (this.frameHandle !== undefined) this.scheduler.cancel(this.frameHandle);
    this.frameHandle = undefined;
  }

  private setState(state: PlaybackState) {
    this.state = state;
    this.events.onStateChange(state);
  }
}

function defaultScheduler(): FrameScheduler {
  return {
    request: (cb) => globalThis.requestAnimationFrame(() => cb()),
    cancel: (h) => globalThis.cancelAnimationFrame(h),
  };
}
