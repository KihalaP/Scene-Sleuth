import { navigateTo, showToast } from '@devvit/web/client';
import { useCallback, useEffect, useState } from 'react';
import type { AdminGame } from '../../shared/types';
import { api, errorMessage } from '../api/client';
import { formatTime } from '../format';
import { GameEditor } from './GameEditor';

type Props = {
  onPreview: (gameId: string) => void;
  /** Back to the game in this post. Absent in the dedicated dashboard post. */
  onExit?: () => void;
};

const STATUS_LABEL = { draft: 'Draft', published: 'Published', unpublished: 'Unpublished' } as const;

export function AdminDashboard({ onPreview, onExit }: Props) {
  const [games, setGames] = useState<AdminGame[] | null>(null);
  const [editing, setEditing] = useState<AdminGame | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; typed: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      setGames((await api.admin.list()).games);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  // Opened via the subreddit menu's "new game"? Go straight to the form.
  useEffect(() => {
    let cancelled = false;
    api.admin
      .intent()
      .then((r) => !cancelled && r.action === 'new' && setEditing('new'))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    api.admin
      .list()
      .then((r) => !cancelled && setGames(r.games))
      .catch((e: unknown) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  const act = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(id);
    try {
      await fn();
      toast(done);
      await refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  if (editing) {
    return (
      <div className="ss-app ss-admin">
        <GameEditor
          game={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={(g) => {
            toast('Saved');
            setEditing(g);
            void refresh();
          }}
        />
      </div>
    );
  }

  return (
    <div className="ss-app ss-admin">
      <header className="ss-admin-top">
        <div>
          <span className="ss-wordmark">Scene Sleuth</span>
          <h1 className="ss-admin-heading">Manage games</h1>
        </div>
        <div className="ss-admin-top-actions">
          {onExit && (
            <button type="button" className="ss-btn ss-btn-quiet" onClick={onExit}>
              Back to game
            </button>
          )}
          <button type="button" className="ss-btn ss-btn-play" onClick={() => setEditing('new')}>
            New game
          </button>
        </div>
      </header>

      {error && (
        <p className="ss-notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      {games === null ? (
        <p className="ss-field-help">Loading games…</p>
      ) : games.length === 0 ? (
        <div className="ss-empty">
          <p>No games yet. Upload a clip and enter the movie title to create your first case.</p>
        </div>
      ) : (
        <ul className="ss-game-list">
          {games.map((g) => (
            <li key={g.id} className="ss-game-row" data-status={g.status}>
              <div className="ss-game-row-main">
                <span className="ss-status">{STATUS_LABEL[g.status]}</span>
                <h3>{g.publicTitle}</h3>
                <p className="ss-field-help">
                  Answer: {g.answer}
                  {g.videoSummary
                    ? `. Clip ${formatTime(g.videoSummary.durationSeconds)}, ${g.videoSummary.width}×${g.videoSummary.height}`
                    : '. No clip yet'}
                </p>
              </div>
              <div className="ss-game-row-actions">
                <button type="button" className="ss-btn ss-btn-quiet" onClick={() => setEditing(g)}>
                  Edit
                </button>
                <button type="button" className="ss-btn ss-btn-quiet" disabled={!g.video} onClick={() => onPreview(g.id)}>
                  Test as player
                </button>
                {g.status === 'published' ? (
                  <>
                    {g.postUrl ? (
                      <button type="button" className="ss-btn ss-btn-quiet" onClick={() => navigateTo(g.postUrl!)}>
                        View post
                      </button>
                    ) : (
                      // Only if creating the post failed when publishing: retry it.
                      <button type="button" className="ss-btn ss-btn-quiet" disabled={busy === g.id} onClick={() => void act(g.id, () => api.admin.publish(g.id), 'Posted to the subreddit')}>
                        Post to subreddit
                      </button>
                    )}
                    <button type="button" className="ss-btn ss-btn-quiet" disabled={busy === g.id} onClick={() => void act(g.id, () => api.admin.unpublish(g.id), 'Unpublished')}>
                      Unpublish
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="ss-btn ss-btn-play ss-btn-compact"
                    disabled={busy === g.id || !g.video}
                    title={g.video ? 'Publish the game and post it to the subreddit' : 'Add a clip first'}
                    onClick={() => void act(g.id, () => api.admin.publish(g.id), g.postUrl ? 'Published' : 'Published and posted to the subreddit')}
                  >
                    {busy === g.id ? 'Publishing…' : 'Publish'}
                  </button>
                )}
                <button type="button" className="ss-btn ss-btn-danger" onClick={() => setConfirmDelete({ id: g.id, typed: '' })}>
                  Delete
                </button>
              </div>
              {confirmDelete?.id === g.id && (
                <div className="ss-confirm" role="alertdialog" aria-label="Confirm delete">
                  <p>
                    Deleting removes the game, its clip and its leaderboard. Type <strong>{g.publicTitle}</strong> to confirm.
                  </p>
                  <div className="ss-guess-row">
                    <input className="ss-input" autoFocus value={confirmDelete.typed} onChange={(e) => setConfirmDelete({ id: g.id, typed: e.currentTarget.value })} />
                    <button
                      type="button"
                      className="ss-btn ss-btn-danger"
                      disabled={confirmDelete.typed.trim() !== g.publicTitle.trim()}
                      onClick={() => {
                        setConfirmDelete(null);
                        void act(g.id, () => api.admin.remove(g.id, g.publicTitle), 'Deleted');
                      }}
                    >
                      Delete game
                    </button>
                    <button type="button" className="ss-btn ss-btn-quiet" onClick={() => setConfirmDelete(null)}>
                      Keep
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="ss-field-help ss-admin-note">
        Publish puts the game live and posts it to the subreddit. Unpublishing hides it from players; publishing again reuses
        the same post.
      </p>
    </div>
  );
}

function toast(text: string) {
  try {
    showToast(text);
  } catch {
    // Outside Reddit (e.g. local preview) there's no toast host.
  }
}
