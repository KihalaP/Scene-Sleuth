import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DifficultySettings } from '../../shared/constants';
import { computePlaybackWindow, playCost, sectionUnlockCost } from '../../shared/scoring';
import type { GameStateResponse } from '../../shared/types';
import { api } from '../api/client';
import { difficultyLabel } from '../format';
import { useFitLayout } from '../hooks/useFitLayout';
import { useGameRound } from '../hooks/useGameRound';
import { useSolveClock } from '../hooks/useSolveClock';
import { useRevealPlayer } from '../hooks/useRevealPlayer';
import { loadVideo } from '../video/videoLoader';
import { Dialog } from './Dialog';
import { DifficultyPicker } from './DifficultyPicker';
import { GameInstructions } from './GameInstructions';
import { HelpIcon, IconButton, TrophyIcon } from './Icons';
import { LeaderboardPanel } from './LeaderboardPanel';
import { GameResult } from './GameResult';
import { GuessForm } from './GuessForm';
import { PlaybackControls } from './PlaybackControls';
import { ScoreDisplay } from './ScoreDisplay';
import { Timeline } from './Timeline';
import { VideoRevealGrid } from './VideoRevealGrid';

const allSections = (grid: number): ReadonlySet<number> => new Set(Array.from({ length: grid * grid }, (_, i) => i));

type Props = {
  initial: GameStateResponse;
  /** Shown above the screen in moderator preview mode. */
  banner?: ReactNode;
  /** Extra header button(s), e.g. "Manage games". Only passed for moderators. */
  moderatorAction?: ReactNode;
};

export function GameScreen({ initial, banner, moderatorAction }: Props) {
  const round = useGameRound(initial);
  const { game, progress } = round;
  const duration = game.video.durationSeconds;
  const won = progress.status === 'won';

  const [selected, setSelected] = useState(() => Math.min(progress.selectedSeconds, duration));
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [loadProgress, setLoadProgress] = useState(0);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [dialog, setDialog] = useState<'howto' | 'leaderboard' | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const transportRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const fitRefs = useMemo(
    () => ({ root: rootRef, stage: stageRef, transport: transportRef, header: headerRef, side: sideRef, banner: bannerRef }),
    [],
  );
  const layout = useFitLayout(fitRefs, game.video.width / game.video.height);
  const selectedRef = useRef(selected);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  const onSessionEnd = useCallback(
    (_reason: string, at: number) => {
      const t = Math.min(at, duration);
      setSelected(t);
      round.rememberTime(t);
    },
    [duration, round],
  );
  const player = useRevealPlayer({ onSessionEnd });
  const { setReady, setError, seek } = player;

  // Load the single video source once.
  useEffect(() => {
    const controller = new AbortController();
    let release = () => undefined as void;
    loadVideo(game.video.source, (i) => api.videoChunk(game.id, i, round.preview), setLoadProgress, controller.signal)
      .then((loaded) => {
        release = loaded.release;
        setVideoUrl(loaded.url);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error(error);
          setError('The clip could not be loaded. Check your connection and reopen the post.');
        }
      });
    return () => {
      controller.abort();
      release();
    };
  }, [game.id, game.video.source, round.preview, setError]);

  const onVideoReady = useCallback(() => {
    setReady(true);
    seek(selectedRef.current); // position silently; nothing is drawn
  }, [seek, setReady]);

  const unlocked = progress.unlockedSections;
  const difficulty = progress.difficulty;
  const grid = difficulty ? DifficultySettings[difficulty].grid : null;
  const started = unlocked.length > 0 || progress.viewedIntervals.length > 0 || progress.wrongGuesses > 0 || won;
  // Picker shows until a level is chosen, or when reopened via "Change" before the first move.
  const showPicker = !won && (difficulty === null || (pickerOpen && !started));
  const clockMs = useSolveClock(progress.timerMs, !won && progress.timerMs !== null);
  const playWindow = computePlaybackWindow(selected, duration);
  const nextCost =
    won || !playWindow || !difficulty ? 0 : playCost(difficulty, unlocked.length, progress.viewedIntervals, playWindow.intervals);
  const sessionOpen = player.state.kind !== 'idle';
  const activelyPlaying = player.state.kind === 'playing' || player.state.kind === 'starting';

  const onSeek = (t: number) => {
    if (activelyPlaying) return;
    player.seek(t);
    setSelected(t);
    round.rememberTime(t);
  };

  const onPlay = async () => {
    player.prime(); // must run synchronously inside the tap
    const session = await round.requestPlay(selected);
    if (!session) return;
    // Sections unlocked up to this tap become visible; later unlocks wait for the next Play.
    player.setVisibleSections(won ? allSections(grid ?? 3) : new Set(unlocked), grid ?? 3);
    setHasPlayed(true);
    await player.start(session);
  };

  const onResume = async () => {
    player.setVisibleSections(won ? allSections(grid ?? 3) : new Set(unlocked), grid ?? 3);
    await player.resume();
  };

  const sessionWindow =
    player.state.kind === 'idle' ? (playWindow ? { startSeconds: playWindow.startSeconds, endSeconds: playWindow.endSeconds } : null) : player.state.session;

  const screenStatus = useMemo(() => {
    if (player.error) return player.error;
    if (!videoUrl) return 'Loading footage…';
    if (!player.ready) return 'Preparing the projector…';
    if (showPicker) return null;
    if (!hasPlayed && unlocked.length === 0 && !won) return 'Tap a square to unlock it';
    if (!hasPlayed && !won) return 'Pick a moment, then press Play';
    return null;
  }, [player.error, videoUrl, player.ready, showPicker, hasPlayed, unlocked.length, won]);

  return (
    <div
      ref={rootRef}
      className="ss-app ss-game"
      data-layout={layout.mode}
      data-compact={layout.compact || undefined}
      data-cramped={layout.cramped || undefined}
    >
      {banner && (
        <div ref={bannerRef} className="ss-banner">
          {banner}
        </div>
      )}
      <header ref={headerRef} className="ss-header">
        <div className="ss-header-top">
          <span className="ss-wordmark">Scene Sleuth</span>
          <nav className="ss-header-actions" aria-label="Game menu">
            <IconButton label="How to play" onClick={() => setDialog('howto')}>
              <HelpIcon />
            </IconButton>
            <IconButton label="Leaderboard" onClick={() => setDialog('leaderboard')}>
              <TrophyIcon />
            </IconButton>
            {moderatorAction}
          </nav>
        </div>
        <div className="ss-header-text">
          <h1 className="ss-title">{game.title}</h1>
          <div className="ss-meta">
            {difficulty && (
              <span className="ss-difficulty" data-level={difficulty}>
                {difficultyLabel(difficulty)} {grid}×{grid}
              </span>
            )}
            {difficulty && !started && !showPicker && (
              <button type="button" className="ss-link" onClick={() => setPickerOpen(true)}>
                Change
              </button>
            )}
            {game.description && (
              <p className="ss-description" title={game.description}>
                {game.description}
              </p>
            )}
          </div>
        </div>
      </header>

      <section ref={stageRef} className="ss-stage" aria-label="Clip">
          <div className="ss-screen-wrap">
            <VideoRevealGrid
              width={game.video.width}
              height={game.video.height}
              videoUrl={videoUrl}
              loadProgress={loadProgress}
              attachVideo={player.attach}
              canvasRef={player.canvasRef}
              onVideoReady={onVideoReady}
              onVideoError={() => setError('This clip cannot play on this device.')}
              grid={showPicker ? null : grid}
              unlocked={won && grid ? [...allSections(grid)] : unlocked}
              pending={round.pendingSections}
              costFor={(i) => (difficulty ? sectionUnlockCost(difficulty, unlocked, progress.viewedIntervals.length, i) : 0)}
              interactive={!won && !activelyPlaying && !showPicker}
              overlay={
                showPicker ? (
                  <DifficultyPicker
                    current={difficulty}
                    busy={round.choosingDifficulty}
                    onChoose={(level) => {
                      void round.chooseDifficulty(level).then((ok) => ok && setPickerOpen(false));
                    }}
                    {...(difficulty ? { onCancel: () => setPickerOpen(false) } : {})}
                  />
                ) : undefined
              }
              onUnlock={(i) => void round.unlock(i)}
              status={screenStatus}
              rolling={activelyPlaying}
              displayWidth={layout.screenWidth}
              displayHeight={layout.screenHeight}
            />
          </div>
          <div ref={transportRef} className="ss-transport">
            <Timeline
              duration={duration}
              value={sessionOpen ? player.time : selected}
              viewedIntervals={progress.viewedIntervals}
              window={sessionWindow}
              locked={activelyPlaying || !player.ready}
              onSeek={onSeek}
            />
            <PlaybackControls
              state={player.state}
              requesting={round.requestingPlay}
              canPlay={player.ready && playWindow !== null && !showPicker}
              cost={nextCost}
              remaining={player.remaining()}
              onPlay={() => void onPlay()}
              onPause={player.pause}
              onResume={() => void onResume()}
            />
          </div>
        </section>

        <aside ref={sideRef} className="ss-side">
          <ScoreDisplay
            score={difficulty ? progress.score : null}
            sections={unlocked.length}
            totalSections={grid ? grid * grid : null}
            intervals={progress.viewedIntervals.length}
            final={won}
            clockMs={clockMs}
          />
          {won ? (
            <GameResult progress={progress} preview={round.preview} onShowLeaderboard={() => setDialog('leaderboard')} />
          ) : (
            <GuessForm busy={round.guessing} disabled={showPicker} onGuess={round.guess} />
          )}
          {round.notice && (
            <p className="ss-notice" data-tone={round.notice.tone} role={round.notice.tone === 'error' ? 'alert' : 'status'}>
              {round.notice.text}
            </p>
          )}
          {!won && progress.revealedHints.length > 0 && (
            <div className="ss-hints">
              <h2 className="ss-hints-title">Clues</h2>
              <ul>
                {progress.revealedHints.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
          )}
        </aside>

      <Dialog open={dialog === 'howto'} title="How to play" onClose={() => setDialog(null)}>
        <GameInstructions />
      </Dialog>
      <Dialog open={dialog === 'leaderboard'} title="Leaderboard" onClose={() => setDialog(null)}>
        <LeaderboardPanel gameId={game.id} progress={progress} preview={round.preview} />
      </Dialog>
    </div>
  );
}
