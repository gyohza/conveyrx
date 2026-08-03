import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { RecipeChartComponent } from './recipe-chart.component';
import { buildRecipeGraph } from '@sim/content/recipe-graph';
import { createStage1State } from '@sim/content/stage1-layout';
import { MATERIALS } from '@sim/content/materials';

function render() {
  const fixture = TestBed.createComponent(RecipeChartComponent);
  fixture.componentRef.setInput('graph', buildRecipeGraph(createStage1State()));
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

function box(el: HTMLElement, key: string): SVGGElement {
  const found = el.querySelector<SVGGElement>(`[data-node="${key}"]`);
  if (!found) throw new Error(`no box for ${key}`);
  return found;
}

describe('RecipeChartComponent', () => {
  it('draws a box for every source, every material and every recipe', () => {
    const el = render();
    const graph = buildRecipeGraph(createStage1State());

    expect(el.querySelectorAll('[data-node]')).toHaveLength(
      graph.sources.length + graph.nodes.length + graph.edges.length,
    );
  });

  it('starts the tree at the terrain, naming the source and what it yields', () => {
    const text = box(render(), 'source:sandDune').textContent ?? '';

    expect(text).toContain('Sand Dune');
    expect(text).toContain('Sand');
  });

  it('states the odds when a source yields more than one material', () => {
    const text = box(render(), 'source:ironRidge').textContent ?? '';

    expect(text).toContain('80%');
    expect(text).toContain('20%');
  });

  it('draws a designed-but-unbuilt recipe as planned rather than omitting it', () => {
    const rover = box(render(), 'recipe:makeRover');

    expect(rover.getAttribute('data-availability')).toBe('planned');
    expect(rover.querySelector('rect')?.getAttribute('stroke-dasharray')).toBeTruthy();
  });

  it('lists every source in the text alternative alongside the recipes', () => {
    const rows = [...render().querySelectorAll('[data-testid="source-row"]')].map(
      (row) => row.textContent ?? '',
    );

    expect(rows.some((row) => row.includes('Sand Dune') && row.includes('Sand'))).toBe(true);
    expect(rows.some((row) => row.includes('Copper Mine') && /copper flats/i.test(row))).toBe(true);
  });

  it('labels a material box with its name and sell price', () => {
    const text = box(render(), 'material:glass').textContent ?? '';

    expect(text).toContain('Glass');
    expect(text).toContain(String(MATERIALS.glass.sellPrice));
  });

  it('labels a recipe box with the operator that performs it', () => {
    const text = box(render(), 'recipe:makeGlass').textContent ?? '';

    expect(text).toContain('map()');
  });

  it('flags a blocked box with a glyph and a dashed outline, never colour alone', () => {
    const locked = box(render(), 'material:iron');

    expect(locked.getAttribute('data-availability')).toBe('locked');
    expect(locked.querySelector('rect')?.getAttribute('stroke-dasharray')).toBeTruthy();
    expect(locked.querySelector('[data-testid="state-glyph"]')).not.toBeNull();
  });

  it('leaves an available box solid and unglyphed', () => {
    const available = box(render(), 'material:sand');

    expect(available.querySelector('rect')?.getAttribute('stroke-dasharray')).toBeFalsy();
    expect(available.querySelector('[data-testid="state-glyph"]')).toBeNull();
  });

  it('names the blocker on the box itself', () => {
    expect(box(render(), 'material:iron').querySelector('title')?.textContent).toContain(
      'Iron Ridge',
    );
  });

  it('connects the boxes with one path per link', () => {
    const el = render();
    const graph = buildRecipeGraph(createStage1State());
    const yielded = graph.sources.reduce((total, source) => total + source.yields.length, 0);
    const converted = graph.edges.reduce((total, edge) => total + edge.inputs.length + 1, 0);

    expect(el.querySelectorAll('path[data-link]')).toHaveLength(yielded + converted);
  });

  it('presents the drawing as a single named image rather than loose shapes', () => {
    const svg = render().querySelector('svg');

    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('aria-label')).toMatch(/recipe/i);
  });

  it('carries a text alternative that states each recipe and whether it is reachable', () => {
    const el = render();
    const table = el.querySelector('[data-testid="recipe-table"]');
    const rows = [...(table?.querySelectorAll('tbody tr') ?? [])].map((r) => r.textContent ?? '');

    expect(table?.querySelector('caption')?.textContent).toMatch(/recipe/i);
    expect(rows.some((r) => r.includes('Glass') && r.includes('Sand'))).toBe(true);
    expect(
      rows.some((r) => r.includes('Steel') && r.includes('Iron') && r.includes('Carbon')),
    ).toBe(true);
    expect(rows.some((r) => /locked/i.test(r))).toBe(true);
  });
});
