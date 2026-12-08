import { DIFFICULTY_LEVELS, DifficultySettings, GameRules } from '../../shared/constants';

export function GameInstructions() {
  return (
    <ol className="ss-howto">
      <li>
        Pick a difficulty. The clip is the same; only the squares change:
        <ul className="ss-howto-levels">
          {DIFFICULTY_LEVELS.map((level) => {
            const { label, grid, startingScore } = DifficultySettings[level];
            return (
              <li key={level}>
                <strong>{label}</strong>: {grid}×{grid} squares, start with {startingScore} points
              </li>
            );
          })}
        </ul>
        You can't switch once you've made your first move.
      </li>
      <li>
        Tap any black square to unlock it. Your first square is free, each extra one costs {GameRules.sectionUnlockCost} points.
      </li>
      <li>Drag the timeline to pick a moment. Moving it never plays anything.</li>
      <li>
        Press Play to watch five seconds through your unlocked squares, with sound. Your first five-second stretch is free,
        each new one costs {GameRules.intervalViewCost}. Rewatching is free.
      </li>
      <li>
        Your clock starts when you pick a level and stops when you name the movie. On the leaderboard, equal scores are ranked by
        the faster time.
      </li>
      <li>Guess the movie whenever you're ready. Wrong guesses cost nothing, and every third one earns a clue if the game has any.</li>
    </ol>
  );
}
