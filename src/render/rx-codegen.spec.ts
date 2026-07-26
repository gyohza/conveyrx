import { describe, expect, it } from 'vitest';
import {
  declareAllSources,
  declareSource,
  sourceVarName,
  subVarName,
  subscribeStatement,
  unsubscribeStatement,
} from './rx-codegen';
import {
  addConveyor,
  addMachine,
  addSink,
  addSource,
  emptyState,
} from '@sim/testing/state-builder';
import type { MaterialId } from '@sim/content/materials';

function carbons(n: number): MaterialId[] {
  return Array.from({ length: n }, () => 'carbon');
}

describe('declareAllSources', () => {
  it('invites building a source when the board is empty', () => {
    expect(declareAllSources(emptyState())).toContain('of');
  });

  it('shows the materials lookup and the from() declaration for a source with nothing built downstream', () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: carbons(1) });

    expect(declareAllSources(state)).toBe(
      "const carbonMaterials = sourceService.get('0,0').getMaterials();\n" +
        "const carbon$ = from([carbonMaterials.get('a')]);",
    );
  });

  it('adds a .pipe(map(...)) stage for a machine encountered along the way', () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: ['sand', 'sand'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'map', { x: 2, y: 0 });

    const code = declareAllSources(state);

    expect(code).toContain('.pipe(');
    expect(code).toContain('map(sand => new Glass(sand))');
  });

  it('shows a placeholder comment in place of an unconfigured map machine', () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: ['sand', 'sand'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'map', { x: 2, y: 0 }, null);

    expect(declareAllSources(state)).toContain('map(/* choose a recipe */)');
  });

  it('shows a placeholder comment in place of an unconfigured filter machine', () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: ['carbon', 'slag'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'filter', { x: 2, y: 0 }, null);

    expect(declareAllSources(state)).toContain('filter(/* choose materials to allow */)');
  });

  it('shows a placeholder comment in place of an unconfigured take machine', () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: ['carbon'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'take', { x: 2, y: 0 }, null);

    expect(declareAllSources(state)).toContain('take(/* choose a count */)');
  });

  it('represents a filter machine as a filter() predicate', () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: ['carbon', 'slag'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'filter', { x: 2, y: 0 }, ['carbon']);

    expect(declareAllSources(state)).toContain('filter(value => value instanceof Carbon)');
  });

  it('represents a filter allowing several materials as an "any of" predicate', () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: ['carbon', 'iron'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'filter', { x: 2, y: 0 }, ['carbon', 'iron']);

    expect(declareAllSources(state)).toContain(
      'filter(value => [Carbon, Iron].some(T => value instanceof T))',
    );
  });

  it('names a mixed-material source generically ("ore") instead of after one material', () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: ['carbon', 'slag'] });

    expect(declareAllSources(state)).toContain(
      "const oreMaterials = sourceService.get('0,0').getMaterials();\n" +
        "const ore$ = from([\n  oreMaterials.get('a'),\n  oreMaterials.get('b'),\n]);",
    );
  });

  it('wraps a long emission array onto multiple lines', () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: carbons(20) });

    const code = declareAllSources(state);

    expect(code).toContain('[\n');
    // first line is the fixed lookup declaration; only the wrapped array needs to stay narrow
    expect(
      code
        .split('\n')
        .slice(1)
        .every((line) => line.length <= 60),
    ).toBe(true);
  });

  it('numbers variable and materials names in step, once more than one source exists', () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: carbons(1) });
    addSource(state, { x: 0, y: 1 }, { sequence: carbons(1) });

    const code = declareAllSources(state);

    expect(code).toContain('carbon1$');
    expect(code).toContain('carbon2$');
    expect(code).toContain('carbon1Materials');
    expect(code).toContain('carbon2Materials');
  });

  it("keys each source's lookup by its grid position, so two sources of the same material never collide", () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: carbons(1) });
    addSource(state, { x: 0, y: 1 }, { sequence: carbons(1) });

    const code = declareAllSources(state);

    expect(code).toContain("sourceService.get('0,0')");
    expect(code).toContain("sourceService.get('0,1')");
  });
});

describe('sourceVarName / subVarName', () => {
  it('stay unnumbered with a single source', () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 }, { sequence: carbons(1) });

    expect(sourceVarName(state, source)).toBe('carbon$');
    expect(subVarName(state, source)).toBe('sub');
  });

  it('number both names in step, once more than one source exists', () => {
    const state = emptyState();
    addSource(state, { x: 0, y: 0 }, { sequence: carbons(1) });
    const second = addSource(state, { x: 0, y: 1 }, { sequence: carbons(1) });

    expect(sourceVarName(state, second)).toBe('carbon2$');
    expect(subVarName(state, second)).toBe('sub2');
  });
});

describe('subscribeStatement / unsubscribeStatement', () => {
  it('declares with `let` the first time, and consumes into the sink it reaches', () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 }, { sequence: carbons(1) });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addSink(state, { x: 2, y: 0 });

    const line = subscribeStatement(state, source, 'carbon$', 'sub', true);

    expect(line).toBe('let sub = carbon$.subscribe(value => subscriber.sell(value));');
  });

  it('reassigns without `let` on subsequent subscriptions', () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 }, { sequence: carbons(1) });

    const line = subscribeStatement(state, source, 'carbon$', 'sub', false);

    expect(line).toBe('sub = carbon$.subscribe();');
  });

  it('subscribes with an empty callback when no sink is reachable yet', () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 }, { sequence: carbons(1) });

    const line = subscribeStatement(state, source, 'carbon$', 'sub', true);

    expect(line).toBe('let sub = carbon$.subscribe();');
  });

  it('renders the unsubscribe call against the given subscription variable', () => {
    expect(unsubscribeStatement('sub')).toBe('sub.unsubscribe();');
  });
});

describe('declareSource', () => {
  it("looks a 'from' source up on the source service, then reads its drawn items off the result", () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 }, { sequence: carbons(1) });

    expect(declareSource(state, source, 'carbon$')).toBe(
      "const carbonMaterials = sourceService.get('0,0').getMaterials();\n" +
        "const carbon$ = from([carbonMaterials.get('a')]);",
    );
  });

  it("looks an 'of' source up on the source service, then reads its bought slots off the result", () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 }, { kind: 'of', sequence: carbons(1) });

    expect(declareSource(state, source, 'carbon$')).toBe(
      "const carbonMaterials = sourceService.get('0,0').getMaterials();\n" +
        "const carbon$ = of(carbonMaterials.get('a'));",
    );
  });

  it("renders 'of()' with no lookup line when nothing has been bought yet", () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 }, { kind: 'of', sequence: [] });

    expect(declareSource(state, source, 'carbon$')).toBe('const carbon$ = of();');
  });

  it("wraps a long 'of' argument list onto multiple lines", () => {
    const state = emptyState();
    const source = addSource(state, { x: 0, y: 0 }, { kind: 'of', sequence: carbons(20) });

    const code = declareSource(state, source, 'carbon$');

    expect(code).toContain('of(\n');
    expect(code).not.toContain('new Map');
    expect(code.match(/carbonMaterials\.get\(/g)).toHaveLength(20);
    // first line is the fixed lookup declaration; only the wrapped args need to stay narrow
    expect(
      code
        .split('\n')
        .slice(1)
        .every((line) => line.length <= 60),
    ).toBe(true);
  });
});
