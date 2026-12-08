import { useCallback, useEffect, useRef, useState } from 'react';
import { FrameRenderer } from '../playback/FrameRenderer';
import { type ActiveWindow, PlaybackController, type PlaybackState } from '../playback/PlaybackController';

type Options = {
  onSessionEnd?: (reason: string, atSeconds: number) => void;
};

/**
 * Owns the single <video> element, the canvas it's painted into, and the
 * PlaybackController that decides when painting is allowed.
 */
export function useRevealPlayer({ onSessionEnd }: Options) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<PlaybackController | null>(null);
  /** Sections whose pixels may be painted; read on every frame. Set when Play/Resume is pressed. */
  const visibleRef = useRef<ReadonlySet<number>>(new Set());
  /** Grid size (3, 4 or 5) the visible sections refer to. */
  const gridRef = useRef(3);
  const endRef = useRef(onSessionEnd);
  const [state, setState] = useState<PlaybackState>({ kind: 'idle' });
  const [time, setTime] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    endRef.current = onSessionEnd;
  }, [onSessionEnd]);

  const attach = useCallback((video: HTMLVideoElement | null) => {
    controllerRef.current?.dispose();
    controllerRef.current = null;
    videoRef.current = video;
    if (!video) return;
    const renderer = () => (canvasRef.current ? new FrameRenderer(canvasRef.current) : null);
    controllerRef.current = new PlaybackController(video, {
      onFrame: () => renderer()?.draw(video, visibleRef.current, gridRef.current),
      onStateChange: setState,
      onTime: setTime,
      onSessionEnd: (reason) => endRef.current?.(reason, video.currentTime),
    });
  }, []);

  // Pause when the post scrolls away / the app is backgrounded.
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') controllerRef.current?.interrupt();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', onHidden);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onHidden);
      controllerRef.current?.dispose();
    };
  }, []);

  const seek = useCallback((seconds: number) => controllerRef.current?.seek(seconds) ?? false, []);
  const prime = useCallback(() => controllerRef.current?.primeFromGesture(), []);
  const start = useCallback(async (session: ActiveWindow) => controllerRef.current?.start(session), []);
  const pause = useCallback(() => controllerRef.current?.pause(), []);
  const resume = useCallback(async () => controllerRef.current?.resume(), []);
  const stop = useCallback(() => controllerRef.current?.stop(), []);
  const setVisibleSections = useCallback((sections: ReadonlySet<number>, grid: number) => {
    visibleRef.current = sections;
    gridRef.current = grid;
  }, []);
  const remaining = () => controllerRef.current?.remaining ?? 0;

  return {
    attach,
    canvasRef,
    videoRef,
    state,
    time,
    ready,
    setReady,
    error,
    setError,
    seek,
    prime,
    start,
    pause,
    resume,
    stop,
    remaining,
    setVisibleSections,
  };
}
