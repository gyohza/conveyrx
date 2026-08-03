import { describe, expect, it } from 'vitest';
import { buildRecipeGraph } from './recipe-graph';
import { makeSource } from './sources';
import { createDebugState } from './debug-state';
import {
  createStage1State,
  IRON_RIDGE_EXPANSION_ID,
  COAL_SEAM_EXPANSION_ID,
} from './stage1-layout';
import { RECIPES } from './recipes';
import type { SimState } from '../core/state';
import { MATERIALS, type MaterialId } from './materials';

function graphOf(state: SimState) {
  const graph = buildRecipeGraph(state);
  return {
    graph,
    source: (id: string) => {
      const found = graph.sources.find((s) => s.id === id);
      if (!found) throw new Error(`no source for ${id}`);
      return found;
    },
    node: (id: MaterialId) => {
      const found = graph.nodes.find((n) => n.id === id);
      if (!found) throw new Error(`no node for ${id}`);
      return found;
    },
    edge: (id: string) => {
      const found = graph.edges.find((e) => e.id === id);
      if (!found) throw new Error(`no edge for ${id}`);
      return found;
    },
  };
}

/** Applies an expansion the way `applyExpansions` does, without needing its gate to be open. */
function landExpansion(state: SimState, id: string, yields: MaterialId[]): void {
  state.appliedExpansions.push(id);
  state.sources.push(
    makeSource(
      { x: 0, y: 0 },
      yields.map((material) => ({ material, weight: 1 })),
    ),
  );
}

function affordEverything(state: SimState): void {
  state.economy.peakCash = 100_000;
}

describe('buildRecipeGraph', () => {
  it('covers every material exactly once', () => {
    const { graph } = graphOf(createStage1State());

    expect(graph.nodes).toHaveLength(new Set(graph.nodes.map((n) => n.id)).size);
    expect(graph.nodes.map((n) => n.id)).toContain('rover');
  });

  it('marks a material the map already yields as available', () => {
    const { node } = graphOf(createStage1State());

    expect(node('sand').availability).toBe('available');
  });

  it('marks a material from an unlanded expansion as locked, naming the expansion', () => {
    const { node } = graphOf(createStage1State());

    expect(node('iron').availability).toBe('locked');
    expect(node('iron').reason).toContain('Iron Ridge');
  });

  it('unlocks that material once its expansion has landed', () => {
    const state = createStage1State();
    landExpansion(state, IRON_RIDGE_EXPANSION_ID, ['iron', 'slag']);

    expect(graphOf(state).node('iron').availability).toBe('available');
  });

  it('locks a recipe whose operator is still gated, naming the operator', () => {
    const { edge } = graphOf(createStage1State());

    expect(edge('makeGlass').availability).toBe('locked');
    expect(edge('makeGlass').reason).toContain('map()');
  });

  it('opens a recipe once its operator is affordable and its inputs are available', () => {
    const state = createStage1State();
    affordEverything(state);

    const { edge, node } = graphOf(state);
    expect(edge('makeGlass').availability).toBe('available');
    expect(node('glass').availability).toBe('available');
  });

  it('propagates a locked input downstream: the recipe and its output both stay locked', () => {
    const state = createStage1State();
    affordEverything(state);
    landExpansion(state, IRON_RIDGE_EXPANSION_ID, ['iron', 'slag']);

    const { edge, node } = graphOf(state);
    expect(node('carbon').availability).toBe('locked');
    expect(edge('makeSteel').availability).toBe('locked');
    expect(node('steel').availability).toBe('locked');
  });

  it('opens a join only once both of its inputs are available', () => {
    const state = createStage1State();
    affordEverything(state);
    landExpansion(state, IRON_RIDGE_EXPANSION_ID, ['iron', 'slag']);
    landExpansion(state, COAL_SEAM_EXPANSION_ID, ['carbon']);

    const { edge, node } = graphOf(state);
    expect(edge('makeSteel').availability).toBe('available');
    expect(node('steel').availability).toBe('available');
  });

  it('marks a material no source and no buildable recipe reaches as planned, not merely locked', () => {
    const state = createStage1State();
    affordEverything(state);

    const { node } = graphOf(state);
    expect(node('rover').availability).toBe('planned');
    expect(node('rover').reason).toContain('Motor');
  });

  // The distinction the recipe book turns on: "planned" means the game does not contain it, while
  // "locked" means it is out there and the player has not reached it yet. Copper is the second.
  it('marks a material whose source is real but ungated-for as locked, not planned', () => {
    const state = createStage1State();
    affordEverything(state);

    expect(graphOf(state).node('copper').availability).toBe('locked');
  });

  describe('sources', () => {
    it('names the terrain each raw material comes out of', () => {
      const { source } = graphOf(createStage1State());

      expect(source('sandDune').label).toBe('Sand Dune');
      expect(source('sandDune').yields.map((y) => y.material)).toEqual(['sand']);
      expect(source('sandDune').availability).toBe('available');
    });

    it('reports the odds of each yield so a multi-material source reads honestly', () => {
      const { source } = graphOf(createStage1State());

      expect(source('ironRidge').yields).toEqual([
        { material: 'iron', share: 0.8 },
        { material: 'slag', share: 0.2 },
      ]);
    });

    it('locks a source whose expansion has not landed, naming the expansion', () => {
      const { source } = graphOf(createStage1State());

      expect(source('ironRidge').availability).toBe('locked');
      expect(source('ironRidge').reason).toContain('Iron Ridge');
    });

    it('unlocks it once that expansion has landed', () => {
      const state = createStage1State();
      landExpansion(state, IRON_RIDGE_EXPANSION_ID, ['iron', 'slag']);

      expect(graphOf(state).source('ironRidge').availability).toBe('available');
    });

    it('locks the late-ladder Copper Mine behind its own expansion, naming it', () => {
      const { source } = graphOf(createStage1State());

      expect(source('copperMine').availability).toBe('locked');
      expect(source('copperMine').reason).toContain('Copper Flats');
      expect(graphOf(createStage1State()).node('copper').reason).toContain('Copper Mine');
    });
  });

  describe('the designed remainder of the tree', () => {
    it('carries a recipe no operator can run yet, so the tree does not stop at steel', () => {
      const { edge } = graphOf(createStage1State());

      expect(edge('makeRover').inputs).toEqual(['motor', 'solarPanel']);
      expect(edge('makeSolarPanel').inputs).toEqual(['glass', 'silicon', 'copper']);
      expect(edge('makeMotor').availability).toBe('planned');
    });

    it('gives a planned recipe no operator, since no operator can perform it', () => {
      const { edge } = graphOf(createStage1State());

      expect(edge('makeMotor').operator).toBeUndefined();
      expect(edge('makeGlass').operator).toBe('map');
    });

    it('leaves everything downstream of a planned recipe planned too', () => {
      const { node } = graphOf(createDebugState());

      expect(node('motor').availability).toBe('planned');
      expect(node('rover').availability).toBe('planned');
    });
  });

  it('reaches everything the game actually contains once every gate is open', () => {
    const { graph } = graphOf(createDebugState());

    const blocked = [...graph.sources, ...graph.nodes, ...graph.edges].filter(
      (entry) => entry.availability === 'locked',
    );

    expect(blocked).toEqual([]);
  });

  it('carries the operator, cost and prices each recipe needs to be explained', () => {
    const { edge, node } = graphOf(createStage1State());

    expect(edge('makeGlass')).toMatchObject({
      operator: 'map',
      inputs: ['sand'],
      output: 'glass',
      cost: RECIPES.makeGlass.cost,
    });
    expect(edge('makeSteel').operator).toBe('map');
    expect(edge('makeSteel').inputs).toEqual(['iron', 'carbon']);
    expect(node('glass').sellPrice).toBe(MATERIALS.glass.sellPrice);
    expect(node('glass').colorHex).toBe('#a5f3fc');
  });
});
