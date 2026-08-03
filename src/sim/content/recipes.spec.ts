import { describe, expect, it } from 'vitest';
import { PLANNED_RECIPES, RECIPES, isTupleRecipe, recipeAccepts } from './recipes';
import { gainPerPacket } from '../testing/pricing';

describe('recipes', () => {
  it('marks the recipes whose callback destructures a tuple', () => {
    expect(isTupleRecipe(RECIPES.makeSteel)).toBe(true);
    expect(isTupleRecipe(RECIPES.makeGlass)).toBe(false);
  });

  it('accepts the lone material a single-input recipe converts', () => {
    expect(recipeAccepts(RECIPES.makeGlass, 'sand')).toBe(true);
    expect(recipeAccepts(RECIPES.makeGlass, 'iron')).toBe(false);
  });

  it('accepts a tuple whichever side each half arrived on', () => {
    expect(recipeAccepts(RECIPES.makeSteel, ['iron', 'carbon'])).toBe(true);
    expect(recipeAccepts(RECIPES.makeSteel, ['carbon', 'iron'])).toBe(true);
  });

  it('rejects a tuple it cannot consume', () => {
    expect(recipeAccepts(RECIPES.makeSteel, ['slag', 'carbon'])).toBe(false);
  });

  it('rejects a tuple of duplicates', () => {
    expect(recipeAccepts(RECIPES.makeSteel, ['iron', 'iron'])).toBe(false);
  });

  it('rejects a lone material for a tuple recipe', () => {
    expect(recipeAccepts(RECIPES.makeSteel, 'iron')).toBe(false);
  });

  it('rejects a tuple for a single-material recipe', () => {
    expect(recipeAccepts(RECIPES.makeGlass, ['sand', 'sand'])).toBe(false);
  });
});

describe('recipe pricing', () => {
  const everyRecipe = [...Object.values(RECIPES), ...PLANNED_RECIPES];

  it.each(everyRecipe)('pays more for a $to than for the parts it consumes', ({ from, to }) => {
    expect(gainPerPacket(from, to)).toBeGreaterThan(0);
  });

  it('pays more the deeper into the tree a recipe sits', () => {
    expect(gainPerPacket(['sand'], 'glass')).toBeLessThan(
      gainPerPacket(['steel', 'copper'], 'motor'),
    );
    expect(gainPerPacket(['steel', 'copper'], 'motor')).toBeLessThan(
      gainPerPacket(['motor', 'solarPanel'], 'rover'),
    );
  });
});
