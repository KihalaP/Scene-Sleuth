import type { ProgressView } from '../../shared/types';
import { formatDuration } from '../format';

type Props = { progress: ProgressView; preview: boolean; onShowLeaderboard: () => void };

export function GameResult({ progress, preview, onShowLeaderboard }: Props) {
  return (
    <section className="ss-result" aria-labelledby="ss-result-title">
      <p className="ss-result-kicker">Case closed</p>
      <h2 id="ss-result-title" className="ss-result-title">
        {progress.answer}
      </h2>
      <p className="ss-result-score">
        Solved{progress.timerMs !== null ? ` in ${formatDuration(progress.timerMs)}` : ''} with{' '}
        <strong>{progress.finalScore ?? progress.score}</strong> points
        {progress.leaderboardRank ? `, rank #${progress.leaderboardRank}.` : '.'}
      </p>
      <p className="ss-result-note">
        {preview ? 'Preview round: not ranked.' : 'The whole frame is open now. Replay any moment you like.'}
      </p>
      {!preview && (
        <button type="button" className="ss-btn ss-btn-quiet" onClick={onShowLeaderboard}>
          See the leaderboard
        </button>
      )}
    </section>
  );
}
