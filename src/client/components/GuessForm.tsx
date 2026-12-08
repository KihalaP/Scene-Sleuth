import { useState } from 'react';
import { GameRules } from '../../shared/constants';
import { EnterIcon } from './Icons';

type Props = { busy: boolean; disabled?: boolean; onGuess: (text: string) => Promise<boolean> };

export function GuessForm({ busy, disabled = false, onGuess }: Props) {
  const [text, setText] = useState('');
  const trimmed = text.trim();
  return (
    <form
      className="ss-guess"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!trimmed || busy) return;
        const correct = await onGuess(trimmed);
        if (!correct) setText('');
      }}
    >
      <h2 className="ss-section-title">
        <label htmlFor="ss-guess-input">Guess the title</label>
      </h2>
      <div className="ss-guess-field" data-busy={busy || undefined}>
        <input
          id="ss-guess-input"
          className="ss-input"
          value={text}
          maxLength={GameRules.maxGuessLength}
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="send"
          placeholder={disabled ? 'Pick a difficulty first' : 'Movie title'}
          disabled={disabled}
          onChange={(e) => setText(e.currentTarget.value)}
        />
        <button type="submit" className="ss-guess-submit" aria-label={busy ? 'Checking guess' : 'Submit guess'} title="Submit guess" disabled={!trimmed || busy || disabled}>
          {busy ? <span className="ss-spinner" aria-hidden="true" /> : <EnterIcon />}
        </button>
      </div>
      <p className="ss-guess-help">Wrong guesses are free. Guess as often as you like.</p>
    </form>
  );
}
