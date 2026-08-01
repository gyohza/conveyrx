import { describe, expect, it } from 'vitest';
import {
  COPPER_MINE,
  PLACED_SOURCES,
  SAND_DUNE,
  SOURCE_DEFS,
  isPlannedSource,
  sourceSpec,
} from './sources';

describe('source definitions', () => {
  it('gives every source the flavour name the glossary gives it', () => {
    expect(SOURCE_DEFS.map((source) => source.label)).toEqual([
      'Sand Dune',
      'Iron Ridge',
      'Coal Seam',
      'Copper Mine',
    ]);
  });

  it('keeps every source the recipe book draws on ground an expansion actually reaches', () => {
    expect(isPlannedSource(COPPER_MINE)).toBe(false);
    expect(PLACED_SOURCES.some(isPlannedSource)).toBe(false);
  });

  it('copies the yields onto the spec so the map cannot mutate the definition', () => {
    const spec = sourceSpec(SAND_DUNE);
    spec.yields[0].weight = 99;

    expect(SAND_DUNE.yields[0].weight).not.toBe(99);
  });
});
