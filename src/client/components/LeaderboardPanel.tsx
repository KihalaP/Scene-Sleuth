import { useEffect, useState } from 'react';
import type { LeaderboardResponse, ProgressView } from '../../shared/types';
import { DifficultySettings, startingScoresText } from '../../shared/constants';
import { api, errorMessage } from '../api/client';
import { difficultyLabel, formatDuration } from '../format';

type Props = { gameId: string; progress: ProgressView; preview: boolean };

/** Loaded fresh each time the dialog opens, so the numbers are current. */
export function LeaderboardPanel({ gameId, progress, preview }: Props) {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    api
      .leaderboard(gameId)
      .then((r) => !cancelled && setData(r))
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [gameId, preview]);

  const solved = progress.status === 'won';
  const level = progress.difficulty;
  const grid = level ? DifficultySettings[level].grid : null;

  return (
    <div className="ss-board-panel">
      <dl className="ss-stats">
        <div>
          <dt>{solved ? 'Your final score' : 'Your score so far'}</dt>
          <dd>{level ? (progress.finalScore ?? progress.score) : '–'}</dd>
        </div>
        <div>
          <dt>{solved ? 'Your time' : 'Your time so far'}</dt>
          <dd>{progress.timerMs !== null ? formatDuration(data?.you?.solveMs ?? progress.timerMs) : 'Not started'}</dd>
        </div>
        <div>
          <dt>Your rank</dt>
          <dd>{data?.you ? `#${data.you.rank}` : solved && preview ? 'Preview' : 'Not solved yet'}</dd>
        </div>
        <div>
          <dt>Sleuths who solved it</dt>
          <dd>{preview ? '—' : (data?.solvedCount ?? '…')}</dd>
        </div>
        <div>
          <dt>Your level</dt>
          <dd>{level ? `${difficultyLabel(level)} (${grid}×${grid})` : 'Not chosen yet'}</dd>
        </div>
        <div>
          <dt>Squares and clips used</dt>
          <dd>
            {progress.unlockedSections.length}/{grid ? grid * grid : '?'} squares, {progress.viewedIntervals.length} clips
          </dd>
        </div>
      </dl>

      {preview ? (
        <p className="ss-field-help">Preview rounds aren't ranked. Publish the game to collect scores.</p>
      ) : error ? (
        <p className="ss-notice" data-tone="error">{error}</p>
      ) : !data ? (
        <p className="ss-field-help">Loading the leaderboard…</p>
      ) : data.entries.length === 0 ? (
        <p className="ss-field-help">Nobody has solved this one yet. Be the first.</p>
      ) : (
        <ol className="ss-board" aria-label="Top sleuths">
          {data.entries.map((e) => (
            <li key={e.rank} data-you={data.you?.rank === e.rank || undefined}>
              <span className="ss-board-rank">{e.rank}</span>
              <span className="ss-board-name">u/{e.username}</span>
              <span className="ss-difficulty" data-level={e.difficulty}>
                {difficultyLabel(e.difficulty)}
              </span>
              <span className="ss-board-time" aria-label={`solved in ${formatDuration(e.solveMs)}`}>
                {formatDuration(e.solveMs)}
              </span>
              <span className="ss-board-score">{e.score}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="ss-field-help">
        One board for all levels, highest score first. Harder levels start with more points ({startingScoresText()}). On equal
        scores, the faster solve ranks higher. Your clock starts when you pick a level and stops at your correct guess.
      </p>
    </div>
  );
}
