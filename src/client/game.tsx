import './index.css';

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { CurrentGameResponse, GameStateResponse, MeResponse } from '../shared/types';
import { AdminDashboard } from './admin/AdminDashboard';
import { api, errorMessage } from './api/client';
import { GameScreen } from './components/GameScreen';
import { GearIcon, IconButton } from './components/Icons';

type View = { kind: 'play' } | { kind: 'admin' } | { kind: 'preview'; state: GameStateResponse };

export function App() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [current, setCurrent] = useState<CurrentGameResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ kind: 'play' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.me(), api.current()])
      .then(([meRes, currentRes]) => {
        if (cancelled) return;
        setMe(meRes);
        setCurrent(currentRes);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const openPreview = async (gameId: string) => {
    try {
      setView({ kind: 'preview', state: await api.state(gameId, true) });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const inDashboardPost = current?.kind === 'dashboard';

  if (view.kind === 'admin') {
    return (
      <AdminDashboard
        onPreview={(id) => void openPreview(id)}
        {...(inDashboardPost ? {} : { onExit: () => { setView({ kind: 'play' }); setReloadKey((k) => k + 1); } })}
      />
    );
  }

  if (view.kind === 'preview') {
    const gameId = view.state.game.id;
    return (
      <GameScreen
        key={`preview-${gameId}-${reloadKey}`}
        initial={view.state}
        banner={
          <div className="ss-preview-bar" role="note">
            <span>Preview round. Drafts work here, scores aren't saved to the leaderboard.</span>
            <button type="button" className="ss-btn ss-btn-quiet" onClick={async () => { await api.admin.resetPreview(gameId); setReloadKey((k) => k + 1); await openPreview(gameId); }}>
              Start over
            </button>
            <button type="button" className="ss-btn ss-btn-quiet" onClick={() => setView({ kind: 'admin' })}>
              Back to dashboard
            </button>
          </div>
        }
      />
    );
  }

  // Shown only when the server says this user moderates the subreddit. The
  // admin API re-checks on every request, so hiding the button isn't the guard.
  const isModerator = me?.loggedIn === true && me.isModerator === true;
  const openAdmin = () => setView({ kind: 'admin' });
  const manageButton = isModerator ? (
    <IconButton label="Manage games (moderators)" variant="mod" onClick={openAdmin}>
      <GearIcon />
    </IconButton>
  ) : null;
  const modBar = isModerator ? (
    <div className="ss-mod-bar">
      <button type="button" className="ss-btn ss-btn-quiet ss-btn-mod" onClick={openAdmin}>
        <GearIcon /> Manage games
      </button>
    </div>
  ) : null;

  if (error) {
    return (
      <div className="ss-app ss-centered">
        {modBar}
        <p className="ss-notice" data-tone="error" role="alert">{error}</p>
        <button type="button" className="ss-btn ss-btn-play" onClick={() => { setError(null); setReloadKey((k) => k + 1); }}>
          Try again
        </button>
      </div>
    );
  }

  if (!me || !current) {
    return <div className="ss-app ss-centered"><p className="ss-field-help">Rolling film…</p></div>;
  }

  if (!me.loggedIn) {
    return (
      <div className="ss-app ss-centered">
        <span className="ss-wordmark">Scene Sleuth</span>
        <p>Log in to Reddit to play. Your progress and score are saved to your account.</p>
      </div>
    );
  }

  // The moderators' dashboard post, opened from the subreddit menu.
  if (current.kind === 'dashboard') {
    if (isModerator) return <AdminDashboard onPreview={(id) => void openPreview(id)} />;
    return (
      <div className="ss-app ss-centered">
        <span className="ss-wordmark">Scene Sleuth</span>
        <p>This post is the moderators' dashboard. Look for today's Scene Sleuth post in the subreddit to play.</p>
      </div>
    );
  }

  if (current.kind === 'none') {
    return (
      <div className="ss-app ss-centered">
        {modBar}
        <span className="ss-wordmark">Scene Sleuth</span>
        <p>{current.reason}</p>
      </div>
    );
  }

  return <GameScreen key={`${current.state.game.id}-${reloadKey}`} initial={current.state} moderatorAction={manageButton} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
