import { describe, expect, it } from 'vitest';
import { isCash, isTuple, materialText } from './packet';

describe('packet materials', () => {
  it('reads a lone material as its own name', () => {
    expect(materialText('iron')).toBe('iron');
  });

  it('keeps a tuple in brackets', () => {
    expect(materialText(['iron', 'carbon'])).toBe('[iron, carbon]');
  });

  it('reads cash as a signed amount', () => {
    expect(materialText({ cash: 22 })).toBe('$22');
    expect(materialText({ cash: -2 })).toBe('-$2');
  });

  it('tells the three shapes apart', () => {
    expect(isTuple(['iron'])).toBe(true);
    expect(isTuple('iron')).toBe(false);
    expect(isTuple({ cash: 1 })).toBe(false);

    expect(isCash({ cash: 1 })).toBe(true);
    expect(isCash('iron')).toBe(false);
    expect(isCash(['iron'])).toBe(false);
  });
});
