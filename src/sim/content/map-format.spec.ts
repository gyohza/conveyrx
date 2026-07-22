import { describe, expect, it } from 'vitest';
import { buildShortLabelIndex, parseStageMap } from './map-format';
import type { MaterialDef } from './materials';

describe('parseStageMap', () => {
  it('parses grid dimensions from the row/column count', () => {
    const map = `
      .  .  .
      .  .  S
    `;

    expect(parseStageMap(map).grid).toEqual({ width: 3, height: 2 });
  });

  it('finds the sink position', () => {
    const map = `
      .  .  .
      .  S  .
    `;

    expect(parseStageMap(map).sinkPos).toEqual({ x: 1, y: 1 });
  });

  it('builds a weighted yields table from count+label pairs in a mine token', () => {
    const map = `
      M5C     .    .
      .       M2C1sl S
    `;

    expect(parseStageMap(map).mines).toEqual([
      { position: { x: 0, y: 0 }, yields: [{ material: 'carbon', weight: 5 }] },
      {
        position: { x: 1, y: 1 },
        yields: [
          { material: 'carbon', weight: 2 },
          { material: 'slag', weight: 1 },
        ],
      },
    ]);
  });

  it('resolves two-character labels registered in MATERIALS, including iron', () => {
    const map = `
      M1fe .
      .    S
    `;

    expect(parseStageMap(map).mines).toEqual([
      { position: { x: 0, y: 0 }, yields: [{ material: 'iron', weight: 1 }] },
    ]);
  });

  it('throws on an unknown material label inside a mine token', () => {
    expect(() => parseStageMap('M1Q .\n.  S')).toThrow(/"Q"/);
  });

  it('ignores blank lines and leading/trailing whitespace', () => {
    const map = `

      .  S

    `;

    expect(parseStageMap(map).grid).toEqual({ width: 2, height: 1 });
  });

  it('throws when there is no sink', () => {
    expect(() => parseStageMap('. .\n. .')).toThrow(/sink/i);
  });

  it('throws when there is more than one sink', () => {
    expect(() => parseStageMap('S .\n. S')).toThrow(/one sink/i);
  });

  it('throws on an unrecognized token', () => {
    expect(() => parseStageMap('. X\n. S')).toThrow(/"X"/);
  });

  it('throws when rows have inconsistent column counts', () => {
    expect(() => parseStageMap('. . .\n. S')).toThrow(/same number of columns/i);
  });
});

describe('buildShortLabelIndex', () => {
  it('maps each material by its shortLabel', () => {
    const materials: Record<string, MaterialDef> = {
      carbon: { id: 'carbon', label: 'Carbon', shortLabel: 'C', color: 0, sellPrice: 1 },
      iron: { id: 'iron', label: 'Iron', shortLabel: 'Fe', color: 0, sellPrice: 1 },
    };

    expect(buildShortLabelIndex(materials)).toEqual({ C: 'carbon', Fe: 'iron' });
  });

  it('throws when two materials share a shortLabel', () => {
    const materials: Record<string, MaterialDef> = {
      carbon: { id: 'carbon', label: 'Carbon', shortLabel: 'C', color: 0, sellPrice: 1 },
      copper: { id: 'copper', label: 'Copper', shortLabel: 'C', color: 0, sellPrice: 1 },
    };

    expect(() => buildShortLabelIndex(materials)).toThrow(/duplicate/i);
  });
});
