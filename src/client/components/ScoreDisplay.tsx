import { startingScoresText } from '../../shared/constants';
import { formatDuration } from '../format';
import { ClockIcon } from './Icons';

type Props = {
  score: number | null;
  sections: number;
  totalSections: number | null;
  intervals: number;
  final: boolean;
  /** Solve clock in ms (live or final); null before the player picks a level. */
  clockMs: number | null;
};

export function ScoreDisplay({ score, sections, totalSections, intervals, final, clockMs }: Props) {
  if (score === null) {
    return (
      <div className="ss-score" aria-live="polite">
        <span className="ss-score-value" aria-hidden="true">
          –
        </span>
        <span className="ss-score-meta">
          Pick a difficulty to start
          <br />
          {startingScoresText()} points
        </span>
      </div>
    );
  }
  return (
    <div className="ss-score" aria-live="polite">
      <span className="ss-score-value">{score}</span>
      <span className="ss-score-meta">
        {final ? 'final score' : 'points left'}
        <br />
        {sections}/{totalSections ?? '?'} squares, {intervals} {intervals === 1 ? 'clip' : 'clips'} watched
      </span>
      {clockMs !== null && (
        <span className="ss-clock" data-final={final || undefined} aria-label={`${final ? 'Solved in' : 'Time'} ${formatDuration(clockMs)}`} role="timer">
          <ClockIcon />
          <span aria-hidden="true">{formatDuration(clockMs)}</span>
        </span>
      )}
    </div>
  );
}
