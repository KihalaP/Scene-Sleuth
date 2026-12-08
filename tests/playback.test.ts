import { describe, expect, it } from 'vitest';
import { sectionRects } from '../src/client/playback/FrameRenderer';
import { type FrameScheduler, type MediaLike, PlaybackController, type PlaybackState } from '../src/client/playback/PlaybackController';

/** A fake <video> whose clock we advance by hand. */
class FakeVideo implements MediaLike {
  private time = 0;
  duration = 32;
  paused = true;
  ended = false;
  muted = false;
  playbackRate = 1;
  rejectNextPlay: string | undefined;
  playCalls = 0;
  /** Was audio audible at any point while paused/seeking? */
  audibleWhilePaused = false;
  private handlers = new Map<string, Set<() => void>>();

  get currentTime() {
    return this.time;
  }
  set currentTime(t: number) {
    this.time = t;
    this.emit('seeking');
    this.emit('seeked');
  }

  async play() {
    this.playCalls += 1;
    if (this.rejectNextPlay) {
      const name = this.rejectNextPlay;
      this.rejectNextPlay = undefined;
      const err = new Error('blocked');
      err.name = name;
      throw err;
    }
    this.paused = false;
    this.emit('play');
    this.emit('playing');
  }
  pause() {
    this.paused = true;
  }
  addEventListener(type: string, fn: () => void) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(fn);
  }
  removeEventListener(type: string, fn: () => void) {
    this.handlers.get(type)?.delete(fn);
  }
  emit(type: string) {
    for (const fn of this.handlers.get(type) ?? []) fn();
  }
  /** Advance media time as the browser would while playing. */
  advance(seconds: number) {
    if (this.paused) return;
    this.time = Math.min(this.duration, this.time + seconds);
    if (!this.muted && this.paused) this.audibleWhilePaused = true;
    this.emit('timeupdate');
    if (this.time >= this.duration) {
      this.ended = true;
      this.paused = true;
      this.emit('ended');
    }
  }
  /** Seek that we did not initiate (media keys, devtools...). */
  externalSeek(t: number) {
    this.currentTime = t;
  }
}

class ManualScheduler implements FrameScheduler {
  queue = new Map<number, () => void>();
  next = 1;
  request(cb: () => void) {
    const id = this.next++;
    this.queue.set(id, cb);
    return id;
  }
  cancel(id: number) {
    this.queue.delete(id);
  }
  flush() {
    const cbs = [...this.queue.values()];
    this.queue.clear();
    cbs.forEach((cb) => cb());
  }
}

function harness() {
  const video = new FakeVideo();
  const scheduler = new ManualScheduler();
  const states: PlaybackState[] = [];
  const ends: string[] = [];
  let frames = 0;
  const controller = new PlaybackController(
    video,
    {
      onFrame: () => (frames += 1),
      onStateChange: (s) => states.push(s),
      onSessionEnd: (r) => ends.push(r),
    },
    scheduler,
  );
  /** Simulate playback: advance media time in steps, running frame callbacks. */
  const run = (seconds: number, step = 1 / 30) => {
    for (let t = 0; t < seconds - 1e-9; t += step) {
      video.advance(step);
      scheduler.flush();
    }
  };
  return { video, scheduler, controller, states, ends, run, frames: () => frames };
}

const session = (start: number, end = start + 5) => ({ id: 's', startSeconds: start, endSeconds: end });

describe('PlaybackController', () => {
  it('starts muted and paused', () => {
    const { video } = harness();
    expect(video.muted).toBe(true);
    expect(video.paused).toBe(true);
  });

  it('seeking never starts playback, never unmutes, never draws', () => {
    const { video, controller, frames, scheduler } = harness();
    for (const t of [3, 17.5, 0, 31.9, 32]) {
      expect(controller.seek(t)).toBe(true);
      scheduler.flush();
    }
    expect(video.playCalls).toBe(0);
    expect(video.paused).toBe(true);
    expect(video.muted).toBe(true);
    expect(frames()).toBe(0);
    expect(video.currentTime).toBe(32);
  });

  it('play reveals frames with audio and stops after five seconds of media time', async () => {
    const { video, controller, run, frames, ends } = harness();
    controller.seek(10);
    await controller.start(session(10));
    expect(video.paused).toBe(false);
    expect(video.muted).toBe(false); // audio starts with video
    run(8);
    expect(video.paused).toBe(true);
    expect(video.muted).toBe(true);
    expect(video.currentTime).toBeLessThanOrEqual(15 + 1 / 30);
    expect(video.currentTime).toBeGreaterThan(14.9);
    expect(frames()).toBeGreaterThan(100);
    expect(ends).toEqual(['completed']);
  });

  it('pausing stops video and audio; resuming continues only the remaining window', async () => {
    const { video, controller, run, ends } = harness();
    await controller.start(session(0));
    run(2);
    controller.pause();
    expect(video.paused).toBe(true);
    expect(video.muted).toBe(true);
    const at = video.currentTime;
    run(3); // time passes while paused: media doesn't advance
    expect(video.currentTime).toBe(at);
    expect(controller.remaining).toBeCloseTo(3, 1);
    await controller.resume();
    expect(video.muted).toBe(false);
    run(10);
    expect(video.currentTime).toBeLessThanOrEqual(5 + 1 / 30);
    expect(ends).toEqual(['completed']);
  });

  it('cannot seek while playing (must stop first)', async () => {
    const { controller, video } = harness();
    await controller.start(session(0));
    expect(controller.seek(20)).toBe(false);
    expect(video.currentTime).toBe(0);
  });

  it('seeking while paused closes the window so it cannot be reused elsewhere', async () => {
    const { controller, run, ends } = harness();
    await controller.start(session(0));
    run(1);
    controller.pause();
    controller.seek(20);
    expect(controller.current.kind).toBe('idle');
    expect(ends).toEqual(['stopped']);
    await controller.resume(); // nothing to resume
    expect(controller.current.kind).toBe('idle');
  });

  it('an external seek during a session ends it', async () => {
    const { controller, video, ends } = harness();
    await controller.start(session(0));
    video.externalSeek(25);
    expect(controller.current.kind).toBe('idle');
    expect(video.paused).toBe(true);
    expect(ends).toEqual(['interrupted']);
  });

  it('playback rate changes cannot stretch the window', async () => {
    const { controller, video } = harness();
    await controller.start(session(0));
    video.playbackRate = 0.25;
    video.emit('ratechange');
    expect(video.playbackRate).toBe(1);
  });

  it('buffering does not extend the window (media-time based)', async () => {
    const { controller, video, run } = harness();
    await controller.start(session(0));
    run(2);
    video.emit('waiting');
    expect(controller.current).toMatchObject({ kind: 'playing', buffering: true });
    // Wall clock passes, no media progress.
    for (let i = 0; i < 100; i += 1) {
      video.emit('timeupdate');
    }
    video.emit('playing');
    run(10);
    expect(video.currentTime).toBeLessThanOrEqual(5 + 1 / 30);
  });

  it('stops when the video ends before five seconds', async () => {
    const { controller, video, run, ends } = harness();
    controller.seek(30);
    await controller.start(session(30, 32));
    run(5);
    expect(video.paused).toBe(true);
    expect(ends.length).toBe(1);
  });

  it('a blocked autoplay keeps the window open for another tap', async () => {
    const { controller, video, run } = harness();
    video.rejectNextPlay = 'NotAllowedError';
    await controller.start(session(0));
    expect(controller.current.kind).toBe('blocked');
    expect(video.muted).toBe(true);
    await controller.resume();
    expect(controller.current.kind).toBe('playing');
    run(6);
    expect(video.paused).toBe(true);
  });

  it('playback errors end the session silently', async () => {
    const { controller, video, ends } = harness();
    video.rejectNextPlay = 'NotSupportedError';
    await controller.start(session(0));
    expect(controller.current.kind).toBe('idle');
    expect(video.muted).toBe(true);
    expect(ends).toEqual(['error']);
  });

  it('refuses a hardware/media-key play with no authorized session', () => {
    const { video } = harness();
    video.paused = false;
    video.emit('play');
    expect(video.paused).toBe(true);
    expect(video.muted).toBe(true);
  });

  it('backgrounding pauses', async () => {
    const { controller, video } = harness();
    await controller.start(session(0));
    controller.interrupt();
    expect(video.paused).toBe(true);
    expect(controller.current.kind).toBe('paused');
  });
});

describe('sectionRects', () => {
  it('splits 3×3 into nine equal, seamless regions that preserve position', () => {
    const rects = sectionRects(1920, 1080, 960, 540, 3);
    expect(rects).toHaveLength(9);
    expect(rects[0]).toEqual({ sx: 0, sy: 0, sw: 640, sh: 360, dx: 0, dy: 0, dw: 320, dh: 180 });
    expect(rects[8]).toEqual({ sx: 1280, sy: 720, sw: 640, sh: 360, dx: 640, dy: 360, dw: 320, dh: 180 });
  });

  it.each([3, 4, 5])('%i×%i covers the whole frame exactly, with no gaps or overlap', (grid) => {
    const rects = sectionRects(1000, 562, 777, 437, grid);
    expect(rects).toHaveLength(grid * grid);
    expect(rects.reduce((n, r) => n + r.sw * r.sh, 0)).toBe(1000 * 562);
    expect(rects.reduce((n, r) => n + r.dw * r.dh, 0)).toBe(777 * 437);
    for (let i = 1; i < grid; i += 1) expect(rects[i]!.sx).toBe(rects[i - 1]!.sx + rects[i - 1]!.sw);
    expect(rects[grid * grid - 1]!.sx + rects[grid * grid - 1]!.sw).toBe(1000);
  });

  it('5×5 sections keep their position in the frame', () => {
    const rects = sectionRects(1280, 720, 1280, 720, 5);
    expect(rects[12]).toEqual({ sx: 512, sy: 288, sw: 256, sh: 144, dx: 512, dy: 288, dw: 256, dh: 144 });
  });
});
