import type { PlaybackState } from '../playback/PlaybackController';

type Props = {
  state: PlaybackState;
  requesting: boolean;
  canPlay: boolean;
  cost: number;
  remaining: number;
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
};

export function PlaybackControls({ state, requesting, canPlay, cost, remaining, onPlay, onPause, onResume }: Props) {
  if (state.kind === 'playing' || state.kind === 'starting') {
    return (
      <div className="ss-controls">
        <button type="button" className="ss-btn ss-btn-play" data-active onClick={onPause}>
          <PauseIcon /> Pause
        </button>
        <span className="ss-controls-note">{state.kind === 'playing' && state.buffering ? 'Buffering…' : 'Rolling'}</span>
      </div>
    );
  }
  if (state.kind === 'paused' || state.kind === 'blocked') {
    return (
      <div className="ss-controls">
        <button type="button" className="ss-btn ss-btn-play" onClick={onResume}>
          <PlayIcon /> Resume
        </button>
        <span className="ss-controls-note">
          {state.kind === 'blocked' ? 'Tap Resume to start sound and picture.' : `${remaining.toFixed(1)}s left in this viewing. Moving the pointer ends it.`}
        </span>
      </div>
    );
  }
  return (
    <div className="ss-controls">
      <button type="button" className="ss-btn ss-btn-play" disabled={!canPlay || requesting} onClick={onPlay}>
        <PlayIcon /> {requesting ? 'Loading…' : 'Play 5 seconds'}
      </button>
      <span className="ss-controls-note">{cost > 0 ? `New footage costs ${cost} points` : 'Free to watch'}</span>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M4 2.5v11l9-5.5z" fill="currentColor" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" fill="currentColor" />
    </svg>
  );
}
