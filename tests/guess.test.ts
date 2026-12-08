import { describe, expect, it } from 'vitest';
import { GuessValidationService, normalizeTitle } from '../src/server/services/GuessValidationService';

describe('normalizeTitle', () => {
  it.each([
    ['  The Matrix  ', 'matrix'],
    ['BACK   to the future', 'back to the future'],
    ["Schindler's List", 'schindlers list'],
    ['Amélie', 'amelie'],
    ['Fast & Furious', 'fast and furious'],
    ['Spider-Man: No Way Home', 'spider man no way home'],
    ['WALL·E', 'wall e'],
  ])('%s -> %s', (input, expected) => expect(normalizeTitle(input)).toBe(expected));
});

describe('GuessValidationService', () => {
  const svc = new GuessValidationService();
  const game = { answer: 'Star Wars: Episode IV – A New Hope', alternativeAnswers: ['Star Wars', 'A New Hope'] };

  it('accepts the answer with punctuation and case differences', () => {
    expect(svc.isCorrect(game, 'star wars episode iv a new hope')).toBe(true);
  });
  it('accepts alternative titles', () => {
    expect(svc.match(game, 'new hope')).toBe('A New Hope');
    expect(svc.isCorrect(game, 'STAR WARS')).toBe(true);
  });
  it('rejects wrong and empty guesses', () => {
    expect(svc.isCorrect(game, 'Star Trek')).toBe(false);
    expect(svc.isCorrect(game, '   !!! ')).toBe(false);
  });
});
