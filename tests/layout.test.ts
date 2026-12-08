import { describe, expect, it } from 'vitest';
import { chooseMode, fitScreen, MIN_SCREEN_HEIGHT } from '../src/client/hooks/useFitLayout';

describe('chooseMode', () => {
  it('uses the side-by-side layout only for wide, landscape boxes', () => {
    expect(chooseMode(1280, 720).mode).toBe('wide');
    expect(chooseMode(800, 450).mode).toBe('wide');
    expect(chooseMode(760, 900).mode).toBe('stacked'); // portrait tablet / tall modal
    expect(chooseMode(390, 844).mode).toBe('stacked');
    expect(chooseMode(650, 400).mode).toBe('stacked'); // too narrow for two columns
  });
  it('goes compact for short or narrow boxes', () => {
    expect(chooseMode(1280, 720).compact).toBe(false);
    expect(chooseMode(1024, 600).compact).toBe(true);
    expect(chooseMode(420, 900).compact).toBe(true);
  });
});

describe('fitScreen', () => {
  it('is limited by width when the space is tall', () => {
    expect(fitScreen(400, 900, 16 / 9)).toEqual({ width: 400, height: 225, cramped: false });
  });
  it('is limited by height when the space is wide', () => {
    expect(fitScreen(2000, 450, 16 / 9)).toEqual({ width: 800, height: 450, cramped: false });
  });
  it('keeps the aspect ratio for portrait clips', () => {
    const fit = fitScreen(600, 400, 9 / 16);
    expect(fit.width).toBe(225);
    expect(fit.height).toBe(400);
  });
  it('falls back to a minimum size (and scrolling) when nothing fits', () => {
    const fit = fitScreen(500, 60, 16 / 9);
    expect(fit.cramped).toBe(true);
    expect(fit.height).toBeGreaterThanOrEqual(MIN_SCREEN_HEIGHT - 1);
  });
  it('never returns negative sizes or NaN', () => {
    expect(fitScreen(-10, -10, Number.NaN)).toEqual({ width: 0, height: 0, cramped: true });
  });
});
