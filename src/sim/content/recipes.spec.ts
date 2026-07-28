import { describe, expect, it } from 'vitest';
import { JOIN_RECIPES, joinProduct } from './recipes';

describe('join recipes', () => {
  it('turns the paired inputs into the product', () => {
    expect(joinProduct(JOIN_RECIPES.makeSteel, ['iron', 'carbon'])).toBe('steel');
  });

  it('ignores which input side each half arrived on', () => {
    expect(joinProduct(JOIN_RECIPES.makeSteel, ['carbon', 'iron'])).toBe('steel');
  });

  it('throws on a pair it cannot consume, rather than holding out for a better one', () => {
    expect(() => joinProduct(JOIN_RECIPES.makeSteel, ['slag', 'carbon'])).toThrowError(
      /makeSteel cannot join slag and carbon/,
    );
  });

  it('throws when one input is a duplicate of the other', () => {
    expect(() => joinProduct(JOIN_RECIPES.makeSteel, ['iron', 'iron'])).toThrowError(
      /makeSteel cannot join iron and iron/,
    );
  });
});
