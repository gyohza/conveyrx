import { describe, expect, it } from 'vitest';
import { fitFontSize, textWidthAt } from './label-fit';

describe('textWidthAt', () => {
  it('scales linearly with font size', () => {
    expect(textWidthAt('sellCarbon', 20)).toBeCloseTo(textWidthAt('sellCarbon', 10) * 2, 6);
  });

  it('charges wide glyphs more than narrow ones at the same character count', () => {
    expect(textWidthAt('WWWW', 10)).toBeGreaterThan(textWidthAt('llll', 10));
  });

  it('measures an empty string as zero', () => {
    expect(textWidthAt('', 10)).toBe(0);
  });

  it('charges an unmapped character the fallback ceiling of one em', () => {
    expect(textWidthAt('→', 10)).toBe(10);
  });
});

describe('fitFontSize', () => {
  const bounds = { min: 6, max: 10 };

  it('never returns a size that renders wider than the bound it solves for', () => {
    const unitWidth = textWidthAt('Map(?)', 1);
    const size = fitFontSize('Map(?)', unitWidth * 8, { min: 1, max: 40 });
    expect(textWidthAt('Map(?)', size)).toBeLessThanOrEqual(unitWidth * 8);
  });

  it('keeps the max size for text that already fits', () => {
    expect(fitFontSize('ab', 100, bounds)).toBe(10);
  });

  it('returns a size whose rendered width lands exactly on the budget when shrinking', () => {
    const size = fitFontSize('sellCarbon', 40, bounds);
    expect(size).toBeGreaterThan(6);
    expect(size).toBeLessThan(10);
    expect(textWidthAt('sellCarbon', size)).toBeCloseTo(40, 6);
  });

  it('never shrinks below the min, even when the text cannot fit', () => {
    expect(fitFontSize('sellSomethingAbsurdlyLongIndeed', 40, bounds)).toBe(6);
  });

  it('falls back to the max size for empty text rather than dividing by zero', () => {
    expect(fitFontSize('', 40, bounds)).toBe(10);
  });
});
