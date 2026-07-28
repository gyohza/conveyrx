import { describe, expect, it } from 'vitest';
import { isGateSatisfied } from '../core/gate-condition';
import {
  COAL_SEAM_EXPANSION_ID,
  COAL_SEAM_IRON_SALE_COUNT,
  IRON_RIDGE_EXPANSION_ID,
  STAGE1_EXPANSIONS,
  STAGE1_GRID,
  STAGE1_SOURCES,
  STAGE1_SINK_POS,
  createStage1State,
} from './stage1-layout';

function expansion(id: string) {
  const found = STAGE1_EXPANSIONS.find((e) => e.id === id);
  if (!found) throw new Error(`no expansion "${id}"`);
  return found;
}

describe('stage1-layout', () => {
  it('keeps Sand Dune as the first, pure source (onboarding walkthrough anchors on index 0)', () => {
    expect(STAGE1_SOURCES[0].yields).toEqual([{ material: 'sand', weight: 5 }]);
  });

  it('starts with that source alone, so the setup arc has exactly one place to build', () => {
    expect(STAGE1_SOURCES).toHaveLength(1);
  });

  it('holds the slag-byproducing Iron Source back behind an expansion gate', () => {
    const ironRidge = STAGE1_EXPANSIONS.find((e) => e.id === IRON_RIDGE_EXPANSION_ID);
    expect(ironRidge).toBeDefined();
    expect(ironRidge!.sources[0].yields).toEqual([
      { material: 'iron', weight: 4 },
      { material: 'slag', weight: 1 },
    ]);
  });

  it('brings Coal Seam in pure, so pairing is the only new lesson on the tile', () => {
    expect(expansion(COAL_SEAM_EXPANSION_ID).sources[0].yields).toEqual([
      { material: 'carbon', weight: 5 },
    ]);
  });

  it('lands Coal Seam after Iron Ridge — carbon has nothing to pair with before iron exists', () => {
    const ids = STAGE1_EXPANSIONS.map((e) => e.id);
    expect(ids.indexOf(COAL_SEAM_EXPANSION_ID)).toBeGreaterThan(
      ids.indexOf(IRON_RIDGE_EXPANSION_ID),
    );
  });

  it('opens Coal Seam on iron actually sold, off the operator ladder entirely', () => {
    const state = createStage1State();
    const gate = expansion(COAL_SEAM_EXPANSION_ID).gate;

    expect(isGateSatisfied(state, gate)).toBe(false);

    state.economy.materialSaleCounts.iron = COAL_SEAM_IRON_SALE_COUNT - 1;
    expect(isGateSatisfied(state, gate)).toBe(false);

    state.economy.materialSaleCounts.iron = COAL_SEAM_IRON_SALE_COUNT;
    expect(isGateSatisfied(state, gate)).toBe(true);
  });

  it('keeps a cash branch on Coal Seam, so never selling iron delays rather than ends the run', () => {
    const state = createStage1State();
    const cashBranch = expansion(COAL_SEAM_EXPANSION_ID).gate;

    state.economy.peakCash = Number.MAX_SAFE_INTEGER;
    expect(state.economy.materialSaleCounts.iron ?? 0).toBe(0);
    expect(isGateSatisfied(state, cashBranch)).toBe(true);
  });

  it('never opens a Coal Seam gate on a flag — every flag in the chain already fires a reveal', () => {
    const flagKinds = (function kinds(gate = expansion(COAL_SEAM_EXPANSION_ID).gate): string[] {
      return gate.kind === 'any' ? gate.conditions.flatMap((inner) => kinds(inner)) : [gate.kind];
    })();
    expect(flagKinds).not.toContain('flag');
  });

  it('grows the grid far enough to hold every source an expansion brings with it', () => {
    for (const expansion of STAGE1_EXPANSIONS) {
      for (const source of expansion.sources) {
        expect(source.position.x).toBeLessThan(expansion.grid.width);
        expect(source.position.y).toBeLessThan(expansion.grid.height);
      }
    }
  });

  it('never reuses a starting source cell for an expansion source', () => {
    const starting = STAGE1_SOURCES.map((m) => `${m.position.x},${m.position.y}`);
    for (const expansion of STAGE1_EXPANSIONS) {
      for (const source of expansion.sources) {
        expect(starting).not.toContain(`${source.position.x},${source.position.y}`);
        expect(source.position).not.toEqual(STAGE1_SINK_POS);
      }
    }
  });

  it('never stacks two expansion sources on the same cell', () => {
    const cells = STAGE1_EXPANSIONS.flatMap((e) =>
      e.sources.map((source) => `${source.position.x},${source.position.y}`),
    );
    expect(new Set(cells).size).toBe(cells.length);
  });

  it('places every source on distinct, in-bounds cells that do not overlap the sink', () => {
    for (const source of STAGE1_SOURCES) {
      expect(source.position.x).toBeGreaterThanOrEqual(0);
      expect(source.position.x).toBeLessThan(STAGE1_GRID.width);
      expect(source.position.y).toBeGreaterThanOrEqual(0);
      expect(source.position.y).toBeLessThan(STAGE1_GRID.height);
      expect(source.position).not.toEqual(STAGE1_SINK_POS);
    }

    const positions = STAGE1_SOURCES.map((source) => `${source.position.x},${source.position.y}`);
    expect(new Set(positions).size).toBe(positions.length);
  });
});
