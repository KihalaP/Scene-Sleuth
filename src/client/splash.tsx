import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { CurrentGameResponse } from '../shared/types';
import { api } from './api/client';

/** Lightweight inline view shown in the feed. The game itself opens in expanded mode. */
export function Splash() {
  const [current, setCurrent] = useState<CurrentGameResponse | null>(null);

  useEffect(() => {
    api.current().then(setCurrent).catch(() => setCurrent({ kind: 'none', reason: 'Open the post to play.' }));
  }, []);

  const game = current?.kind === 'game' ? current.state : null;
  const won = game?.progress.status === 'won';

  return (
    <div className="ss-splash">
      <div className="ss-splash-screen" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} data-lit={i === 4 || undefined} />
        ))}
      </div>
      <div className="ss-splash-copy">
        <span className="ss-wordmark">Scene Sleuth</span>
        {current?.kind === 'dashboard' ? (
          <>
            <h1 className="ss-title">Moderator dashboard</h1>
            <p className="ss-description">Create, preview, publish and post Scene Sleuth games. Moderators only.</p>
          </>
        ) : game ? (
          <>
            <h1 className="ss-title">{game.game.title}</h1>
            <p className="ss-description">
              {current?.kind === 'game' && current.mode === 'daily' ? 'Today’s case.' : 'Featured case.'}
              {won
                ? ` Solved with ${game.progress.finalScore ?? game.progress.score} points.`
                : ' Pick easy, medium or hard, unlock squares, watch five seconds at a time, name the movie.'}
            </p>
          </>
        ) : (
          <p className="ss-description">{current?.kind === 'none' ? current.reason : 'Loading today’s case…'}</p>
        )}
        <button type="button" className="ss-btn ss-btn-play" onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}>
          {current?.kind === 'dashboard'
            ? 'Open dashboard'
            : won
              ? 'See the result'
              : game && game.progress.unlockedSections.length > 0
                ? 'Continue'
                : 'Start investigating'}
        </button>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>,
);
