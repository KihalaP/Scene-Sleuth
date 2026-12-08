import { useMemo, useState } from 'react';
import { DIFFICULTY_LEVELS, DifficultySettings, TextLimits } from '../../shared/constants';
import type { AdminGame, AdminGameInput, AdminVideoRef } from '../../shared/types';
import { api, errorMessage } from '../api/client';
import { probeVideo } from './media';
import { VideoPreview } from './VideoPreview';
import { VideoUploader } from './VideoUploader';

type Props = {
  game: AdminGame | null;
  onSaved: (game: AdminGame) => void;
  onCancel: () => void;
};

const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

export function GameEditor({ game, onSaved, onCancel }: Props) {
  const [publicTitle, setPublicTitle] = useState(game?.publicTitle ?? '');
  const [description, setDescription] = useState(game?.description ?? '');
  const [answer, setAnswer] = useState(game?.answer ?? '');
  const [alternatives, setAlternatives] = useState((game?.alternativeAnswers ?? []).join('\n'));
  const [hints, setHints] = useState((game?.hints ?? []).join('\n'));
  const [video, setVideo] = useState<AdminVideoRef | null>(game?.video ?? null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [sourceKind, setSourceKind] = useState<'stored' | 'bundled'>(game?.video?.kind ?? 'stored');
  const [bundledPath, setBundledPath] = useState(game?.video?.kind === 'bundled' ? game.video.path : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState('');
  const [testResult, setTestResult] = useState<string | null>(null);

  const summary = game?.videoSummary;
  const savedPreview = useMemo(
    () => (video && !localUrl ? (summary ? { ref: video, summary } : { ref: video }) : null),
    [video, localUrl, summary],
  );

  const input = (): AdminGameInput => ({
    publicTitle,
    description,
    answer,
    alternativeAnswers: lines(alternatives),
    hints: lines(hints),
    video,
  });

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = game ? await api.admin.update(game.id, input()) : await api.admin.create(input());
      onSaved(res.game);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const applyBundled = async () => {
    setError(null);
    const path = bundledPath.trim().replace(/^\/+/, '');
    try {
      const probed = await probeVideo(`/${path}`);
      setVideo({ kind: 'bundled', path, mimeType: path.endsWith('.webm') ? 'video/webm' : 'video/mp4', ...probed });
    } catch (e) {
      setError(e instanceof Error ? `Could not open /${path}: ${e.message}` : 'Could not open that file.');
    }
  };

  const runTest = async () => {
    if (!game || !test.trim()) return;
    try {
      const res = await api.admin.testGuess(game.id, test);
      setTestResult(res.correct ? `Accepted (matches “${res.matchedOn}”)` : 'Rejected');
    } catch (e) {
      setTestResult(errorMessage(e));
    }
  };

  return (
    <form
      className="ss-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h2 className="ss-admin-heading">{game ? 'Edit game' : 'New game'}</h2>

      <fieldset className="ss-fieldset">
        <legend>What players see</legend>
        <p className="ss-field-help">
          Players pick their own difficulty:{' '}
          {DIFFICULTY_LEVELS.map((level) => {
            const { label, grid, startingScore } = DifficultySettings[level];
            return `${label} (${grid}×${grid}, ${startingScore} points)`;
          }).join(', ')}
          .
        </p>
        <label className="ss-field">
          <span>Public title</span>
          <input className="ss-input" required maxLength={TextLimits.publicTitle} value={publicTitle} onChange={(e) => setPublicTitle(e.currentTarget.value)} placeholder="e.g. Case #12: The Long Night" />
          <small className="ss-field-help">Shown to everyone. Don't hint at the movie.</small>
        </label>
        <label className="ss-field">
          <span>Description</span>
          <textarea className="ss-input" rows={2} maxLength={TextLimits.description} value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
        </label>
        <label className="ss-field">
          <span>Clues (one per line, optional)</span>
          <textarea className="ss-input" rows={3} value={hints} onChange={(e) => setHints(e.currentTarget.value)} />
          <small className="ss-field-help">One clue unlocks after every 3 wrong guesses.</small>
        </label>
      </fieldset>

      <fieldset className="ss-fieldset">
        <legend>Answer (kept on the server)</legend>
        <label className="ss-field">
          <span>Movie title</span>
          <input className="ss-input" required maxLength={TextLimits.answer} value={answer} onChange={(e) => setAnswer(e.currentTarget.value)} />
        </label>
        <label className="ss-field">
          <span>Other accepted titles (one per line)</span>
          <textarea className="ss-input" rows={3} value={alternatives} onChange={(e) => setAlternatives(e.currentTarget.value)} placeholder={'International titles\nAbbreviations'} />
          <small className="ss-field-help">Case, spacing, punctuation, accents and a leading “The” are ignored automatically.</small>
        </label>
        {game && (
          <div className="ss-field">
            <span>Test a guess against the saved answer</span>
            <div className="ss-guess-row">
              <input className="ss-input" value={test} onChange={(e) => setTest(e.currentTarget.value)} />
              <button type="button" className="ss-btn ss-btn-quiet" onClick={() => void runTest()}>
                Test
              </button>
            </div>
            {testResult && <small className="ss-field-help">{testResult}</small>}
          </div>
        )}
      </fieldset>

      <fieldset className="ss-fieldset">
        <legend>Clip</legend>
        <div className="ss-segmented" role="radiogroup" aria-label="Video source">
          <button type="button" role="radio" aria-checked={sourceKind === 'stored'} onClick={() => setSourceKind('stored')}>
            Upload a file
          </button>
          <button type="button" role="radio" aria-checked={sourceKind === 'bundled'} onClick={() => setSourceKind('bundled')}>
            File shipped with the app
          </button>
        </div>
        {sourceKind === 'stored' ? (
          <VideoUploader
            onUploaded={(result, url) => {
              setVideo({ kind: 'stored', videoId: result.videoId });
              setLocalUrl(url);
            }}
          />
        ) : (
          <div className="ss-field">
            <span>Path inside public/</span>
            <div className="ss-guess-row">
              <input className="ss-input" value={bundledPath} placeholder="videos/x7k2p9q4.mp4" onChange={(e) => setBundledPath(e.currentTarget.value)} />
              <button type="button" className="ss-btn ss-btn-quiet" onClick={() => void applyBundled()}>
                Use file
              </button>
            </div>
            <small className="ss-field-help">Give the file a random name: players can see this path.</small>
          </div>
        )}
        <VideoPreview localUrl={localUrl} saved={savedPreview} />
        {!video && <p className="ss-field-help">No clip yet. You can save a draft and add one later.</p>}
      </fieldset>

      {error && (
        <p className="ss-notice" data-tone="error" role="alert">
          {error}
        </p>
      )}
      <div className="ss-editor-actions">
        <button type="submit" className="ss-btn ss-btn-play" disabled={saving}>
          {saving ? 'Saving…' : game ? 'Save changes' : 'Save draft'}
        </button>
        <button type="button" className="ss-btn ss-btn-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
