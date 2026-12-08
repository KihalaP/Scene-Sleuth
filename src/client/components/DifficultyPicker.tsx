import { DIFFICULTY_LEVELS, DifficultySettings } from '../../shared/constants';
import type { Difficulty } from '../../shared/types';

type Props = {
  current: Difficulty | null;
  busy: boolean;
  onChoose: (difficulty: Difficulty) => void;
  onCancel?: () => void;
};

/**
 * Shown over the (still black) screen before the first move. The same clip is
 * used at every level; only how finely it's cut up and the starting points change.
 */
export function DifficultyPicker({ current, busy, onChoose, onCancel }: Props) {
  return (
    <div className="ss-picker" role="dialog" aria-modal="false" aria-labelledby="ss-picker-title">
      <h2 id="ss-picker-title" className="ss-picker-title">
        Choose your difficulty
      </h2>
      <div className="ss-picker-options">
        {DIFFICULTY_LEVELS.map((level) => {
          const { label, grid, startingScore } = DifficultySettings[level];
          return (
            <button
              key={level}
              type="button"
              className="ss-picker-option"
              data-level={level}
              aria-pressed={current === level}
              disabled={busy}
              onClick={() => onChoose(level)}
            >
              <span className="ss-picker-grid" style={{ gridTemplateColumns: `repeat(${grid}, 1fr)` }} aria-hidden="true">
                {Array.from({ length: grid * grid }, (_, i) => (
                  <span key={i} />
                ))}
              </span>
              <span className="ss-picker-label">{label}</span>
              <span className="ss-picker-detail">
                {grid}×{grid} squares, {startingScore} points
              </span>
            </button>
          );
        })}
      </div>
      <p className="ss-picker-note">
        Smaller squares, bigger reward. Your clock starts when you pick. You can't switch once you've made your first move.
        {onCancel && (
          <>
            {' '}
            <button type="button" className="ss-link" onClick={onCancel}>
              Keep {current ? DifficultySettings[current].label.toLowerCase() : 'current'}
            </button>
          </>
        )}
      </p>
    </div>
  );
}
