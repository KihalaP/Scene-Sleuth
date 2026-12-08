import type { ReactNode, RefObject } from 'react';
import { VideoSection } from './VideoSection';

type Props = {
  width: number;
  height: number;
  videoUrl: string | null;
  loadProgress: number;
  attachVideo: (video: HTMLVideoElement | null) => void;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  onVideoReady: () => void;
  onVideoError: () => void;
  /** 3, 4 or 5 squares per side; null until the player picks a level. */
  grid: number | null;
  unlocked: readonly number[];
  pending: ReadonlySet<number>;
  costFor: (index: number) => number;
  interactive: boolean;
  onUnlock: (index: number) => void;
  status: string | null;
  rolling: boolean;
  /** Content laid over the screen, e.g. the difficulty picker. */
  overlay?: ReactNode;
  /** Pixel size chosen by useFitLayout for the space available. */
  displayWidth: number;
  displayHeight: number;
};

/** Longest canvas edge. The canvas keeps the video's aspect ratio; CSS scales it. */
const MAX_CANVAS_EDGE = 1280;

/**
 * One hidden <video> + one canvas + nine button overlays.
 * The video element itself is never visible: it has opacity 0 and sits off
 * the layout, so only canvas pixels (painted per unlocked section during
 * Play) are ever shown. Its audio is the only audio track.
 */
export function VideoRevealGrid({ canvasRef, attachVideo, ...props }: Props) {
  const scale = Math.min(1, MAX_CANVAS_EDGE / Math.max(props.width, props.height));
  const canvasW = Math.max(3, Math.round(props.width * scale));
  const canvasH = Math.max(3, Math.round(props.height * scale));

  return (
    <div className="ss-screen" data-rolling={props.rolling || undefined} style={{ width: props.displayWidth, height: props.displayHeight, visibility: props.displayWidth > 0 ? 'visible' : 'hidden' }}>
      <canvas
        ref={canvasRef}
        className="ss-canvas"
        width={canvasW}
        height={canvasH}
        aria-label="Movie clip, revealed one section at a time"
        role="img"
      />
      {props.grid !== null && (
      <div
        className="ss-grid"
        role="group"
        aria-label={`Video squares, ${props.grid} by ${props.grid}`}
        data-grid={props.grid}
        style={{ gridTemplateColumns: `repeat(${props.grid}, 1fr)`, gridTemplateRows: `repeat(${props.grid}, 1fr)` }}
      >
        {Array.from({ length: props.grid * props.grid }, (_, i) => (
          <VideoSection
            key={i}
            index={i}
            grid={props.grid ?? 3}
            unlocked={props.unlocked.includes(i)}
            pending={props.pending.has(i)}
            cost={props.costFor(i)}
            disabled={!props.interactive}
            onUnlock={props.onUnlock}
          />
        ))}
      </div>
      )}
      {props.overlay}
      {props.status && (
        <div className="ss-screen-status" role="status">
          {props.status}
          {props.loadProgress > 0 && props.loadProgress < 1 && (
            <span className="ss-load-bar">
              <span style={{ width: `${Math.round(props.loadProgress * 100)}%` }} />
            </span>
          )}
        </div>
      )}
      {props.videoUrl && (
        <video
          ref={attachVideo}
          className="ss-source-video"
          src={props.videoUrl}
          preload="auto"
          playsInline
          muted
          disablePictureInPicture
          disableRemotePlayback
          controls={false}
          aria-hidden="true"
          tabIndex={-1}
          onLoadedData={props.onVideoReady}
          onError={props.onVideoError}
        />
      )}
    </div>
  );
}
