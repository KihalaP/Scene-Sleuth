import type { GameRecord } from '../domain/Game';

const LEADING_ARTICLES = /^(the|a|an)\s+/;

/**
 * Normalises a movie title for comparison: case, accents, whitespace,
 * punctuation, "&" vs "and", and leading articles ("The Matrix" == "matrix").
 */
export function normalizeTitle(input: string): string {
  let s = input.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase();
  s = s.replace(/&/g, ' and ');
  s = s.replace(/['’`]/g, ''); // "Schindler's" -> "schindlers"
  s = s.replace(/[^\p{L}\p{N}]+/gu, ' '); // other punctuation -> space
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(LEADING_ARTICLES, '');
  return s;
}

export class GuessValidationService {
  /** Returns the accepted title that matched, or undefined. */
  match(game: Pick<GameRecord, 'answer' | 'alternativeAnswers'>, guess: string): string | undefined {
    const normalizedGuess = normalizeTitle(guess);
    if (!normalizedGuess) return undefined;
    for (const candidate of [game.answer, ...game.alternativeAnswers]) {
      if (normalizeTitle(candidate) === normalizedGuess) return candidate;
    }
    return undefined;
  }

  isCorrect(game: Pick<GameRecord, 'answer' | 'alternativeAnswers'>, guess: string): boolean {
    return this.match(game, guess) !== undefined;
  }
}
