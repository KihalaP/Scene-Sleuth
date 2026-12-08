import { useCallback, useEffect, useRef, useState } from 'react';
import type { Difficulty, GameStateResponse, PlaybackSession, ProgressView } from '../../shared/types';
import { api, errorMessage } from '../api/client';

export type Notice = { tone: 'info' | 'error' | 'success'; text: string } | null;

/**
 * Server-backed round state. Every action sends an intent and adopts the
 * server's answer; nothing about the score is decided here.
 */
export function useGameRound(initial: GameStateResponse) {
  const { game, preview } = initial;
  const [progress, setProgress] = useState<ProgressView>(initial.progress);
  const [notice, setNotice] = useState<Notice>(null);
  const [pendingSections, setPendingSections] = useState<ReadonlySet<number>>(new Set());
  const [guessing, setGuessing] = useState(false);
  const [requestingPlay, setRequestingPlay] = useState(false);
  const [choosingDifficulty, setChoosingDifficulty] = useState(false);
  const selectTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef(new Set<number>());

  useEffect(() => () => clearTimeout(selectTimer.current), []);

  const chooseDifficulty = useCallback(
    async (difficulty: Difficulty) => {
      setChoosingDifficulty(true);
      try {
        const res = await api.difficulty(game.id, difficulty, preview);
        setProgress(res.progress);
        setNotice(null);
        return true;
      } catch (error) {
        setNotice({ tone: 'error', text: errorMessage(error) });
        return false;
      } finally {
        setChoosingDifficulty(false);
      }
    },
    [game.id, preview],
  );

  const unlock = useCallback(
    async (section: number) => {
      if (progress.unlockedSections.includes(section) || inFlight.current.has(section)) return;
      inFlight.current.add(section);
      setPendingSections(new Set(inFlight.current));
      try {
        const res = await api.unlock(game.id, section, preview);
        setProgress(res.progress);
        setNotice(
          res.charged > 0
            ? { tone: 'info', text: `Section unlocked (−${res.charged}). Press Play to see it.` }
            : { tone: 'info', text: 'Section unlocked. Press Play to see it.' },
        );
      } catch (error) {
        setNotice({ tone: 'error', text: errorMessage(error) });
      } finally {
        inFlight.current.delete(section);
        setPendingSections(new Set(inFlight.current));
      }
    },
    [game.id, preview, progress.unlockedSections],
  );

  /** Persist the pointer (debounced) so a refresh lands in the same place. Never costs points. */
  const rememberTime = useCallback(
    (seconds: number) => {
      clearTimeout(selectTimer.current);
      selectTimer.current = setTimeout(() => {
        api.select(game.id, seconds, preview).catch(() => undefined);
      }, 500);
    },
    [game.id, preview],
  );

  const requestPlay = useCallback(
    async (startSeconds: number): Promise<PlaybackSession | null> => {
      setRequestingPlay(true);
      try {
        const res = await api.play(game.id, startSeconds, preview);
        setProgress(res.progress);
        setNotice(res.charged > 0 ? { tone: 'info', text: `New footage (−${res.charged}).` } : null);
        return res.session;
      } catch (error) {
        setNotice({ tone: 'error', text: errorMessage(error) });
        return null;
      } finally {
        setRequestingPlay(false);
      }
    },
    [game.id, preview],
  );

  const guess = useCallback(
    async (text: string) => {
      if (guessing) return false;
      setGuessing(true);
      try {
        const res = await api.guess(game.id, text, preview);
        setProgress(res.progress);
        setNotice({ tone: res.correct ? 'success' : 'error', text: res.message });
        return res.correct;
      } catch (error) {
        setNotice({ tone: 'error', text: errorMessage(error) });
        return false;
      } finally {
        setGuessing(false);
      }
    },
    [game.id, guessing, preview],
  );

  return { game, preview, progress, setProgress, chooseDifficulty, choosingDifficulty, notice, setNotice, pendingSections, unlock, rememberTime, requestPlay, requestingPlay, guess, guessing };
}
