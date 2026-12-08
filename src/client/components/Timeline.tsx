import { GameRules } from '../../shared/constants';
import { intervalCount } from '../../shared/scoring';
import { formatTime } from '../format';

type Props = {
  duration: number;
  value: number;
  viewedIntervals: readonly number[];
  window: { startSeconds: number; endSeconds: number } | null;
  locked: boolean;
  onSeek: (seconds: number) => void;
};

/**
 * Film-strip timeline. Each frame of the strip is one five-second interval;
 * intervals already watched are lit, so players can see which footage is free
 * to replay. Moving the pointer only seeks; it never plays.
 */
export function Timeline({ duration, value, viewedIntervals, window, locked, onSeek }: Props) {
  const count = intervalCount(duration);
  const viewed = new Set(viewedIntervals);
  const pct = (s: number) => `${(Math.min(Math.max(s, 0), duration) / duration) * 100}%`;

  return (
    <div className="ss-timeline">
      <div className="ss-timeline-readout">
        <span className="ss-time" aria-live="off">
          {formatTime(value)}
        </span>
        <span className="ss-duration">of {formatTime(duration)}</span>
      </div>
      <div className="ss-strip" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <span
            key={i}
            className="ss-frame"
            data-viewed={viewed.has(i) || undefined}
            style={{ flexGrow: Math.min(GameRules.intervalSeconds, duration - i * GameRules.intervalSeconds) }}
          />
        ))}
        {window && (
          <span className="ss-window" style={{ left: pct(window.startSeconds), width: `calc(${pct(window.endSeconds)} - ${pct(window.startSeconds)})` }} />
        )}
        <span className="ss-playhead" style={{ left: pct(value) }} />
      </div>
      <input
        className="ss-range"
        type="range"
        min={0}
        max={duration}
        step={0.1}
        value={Math.min(value, duration)}
        disabled={locked}
        aria-label="Choose a moment in the clip"
        aria-valuetext={`${formatTime(value)} of ${formatTime(duration)}`}
        onChange={(e) => onSeek(Number(e.currentTarget.value))}
      />
    </div>
  );
}
