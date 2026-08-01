import { describe, expect, it } from 'vitest';
import { buildRecipeGraph } from './recipe-graph';
import type { RecipeGraph } from './recipe-graph';
import { layoutRecipeGraph, NODE_HEIGHT, NODE_WIDTH } from './recipe-layout';
import type { LayoutNode } from './recipe-layout';
import { createStage1State } from './stage1-layout';
import { materialColorHex } from './materials';

function layoutOf(graph: RecipeGraph) {
  const layout = layoutRecipeGraph(graph);
  const find = (key: string): LayoutNode => {
    const found = layout.nodes.find((n) => n.key === key);
    if (!found) throw new Error(`no laid-out node for ${key}`);
    return found;
  };
  return { layout, find };
}

function stage1Layout() {
  return layoutOf(buildRecipeGraph(createStage1State()));
}

describe('layoutRecipeGraph', () => {
  it('opens on the terrain, with each raw material one column past the source that yields it', () => {
    const { find } = stage1Layout();

    expect(find('source:sandDune').x).toBe(0);
    expect(find('material:sand').x).toBeGreaterThan(find('source:sandDune').x);
  });

  it('links a source to every material it yields, carrying the source availability', () => {
    const { layout } = stage1Layout();

    const slag = layout.links.find(
      (l) => l.from === 'source:ironRidge' && l.to === 'material:slag',
    );
    expect(slag?.availability).toBe('locked');
  });

  it('places a recipe after its inputs and its output after the recipe', () => {
    const { find } = stage1Layout();

    expect(find('recipe:makeGlass').x).toBeGreaterThan(find('material:sand').x);
    expect(find('material:glass').x).toBeGreaterThan(find('recipe:makeGlass').x);
  });

  it('places a join after both of its inputs, not just the first', () => {
    const { find } = stage1Layout();

    const join = find('recipe:makeSteel').x;
    expect(join).toBeGreaterThan(find('material:iron').x);
    expect(join).toBeGreaterThan(find('material:carbon').x);
  });

  it('never overlaps two boxes that share a column', () => {
    const { layout } = stage1Layout();

    for (const a of layout.nodes) {
      for (const b of layout.nodes) {
        if (a === b || a.x !== b.x) continue;
        const overlaps = a.y < b.y + NODE_HEIGHT && b.y < a.y + NODE_HEIGHT;
        expect(overlaps, `${a.key} overlaps ${b.key}`).toBe(false);
      }
    }
  });

  it('anchors each link on the facing edges of the boxes it joins', () => {
    const { layout, find } = stage1Layout();

    const link = layout.links.find(
      (l) => l.from === 'material:sand' && l.to === 'recipe:makeGlass',
    );
    const sand = find('material:sand');
    const recipe = find('recipe:makeGlass');

    expect(link?.points.at(0)).toEqual({ x: sand.x + NODE_WIDTH, y: sand.y + NODE_HEIGHT / 2 });
    expect(link?.points.at(-1)).toEqual({ x: recipe.x, y: recipe.y + NODE_HEIGHT / 2 });
  });

  it('carries the graph availability and colour onto the boxes so the chart can dim them', () => {
    const { find, layout } = stage1Layout();

    const iron = find('material:iron');
    expect(iron.availability).toBe('locked');
    expect(iron.kind === 'material' && iron.colorHex).toBe(materialColorHex('iron'));
    expect(layout.links.every((l) => l.availability !== undefined)).toBe(true);
  });

  it('marks a link into a locked recipe as locked, so the whole chain reads as blocked', () => {
    const { layout } = stage1Layout();

    const link = layout.links.find(
      (l) => l.from === 'material:sand' && l.to === 'recipe:makeGlass',
    );
    expect(link?.availability).toBe('locked');
  });

  it('reports a canvas big enough to contain every box', () => {
    const { layout } = stage1Layout();

    for (const node of layout.nodes) {
      expect(node.x + NODE_WIDTH).toBeLessThanOrEqual(layout.width);
      expect(node.y + NODE_HEIGHT).toBeLessThanOrEqual(layout.height);
    }
  });

  it('orders a column by its inputs rather than declaration order, so links do not cross', () => {
    const graph: RecipeGraph = {
      sources: [],
      nodes: [
        { id: 'sand', label: 'Sand', colorHex: '#fff', sellPrice: 1, availability: 'available' },
        { id: 'iron', label: 'Iron', colorHex: '#fff', sellPrice: 1, availability: 'available' },
        { id: 'glass', label: 'Glass', colorHex: '#fff', sellPrice: 1, availability: 'available' },
        { id: 'steel', label: 'Steel', colorHex: '#fff', sellPrice: 1, availability: 'available' },
      ],
      edges: [
        {
          id: 'makeSteel',
          label: 'steel',
          operator: 'zip',
          inputs: ['iron'],
          output: 'steel',
          cost: 1,
          availability: 'available',
        },
        {
          id: 'makeGlass',
          label: 'glass',
          operator: 'map',
          inputs: ['sand'],
          output: 'glass',
          cost: 1,
          availability: 'available',
        },
      ],
    };

    const { find } = layoutOf(graph);

    expect(find('recipe:makeGlass').y).toBeLessThan(find('recipe:makeSteel').y);
  });
});
