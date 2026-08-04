import { describe, expect, it } from 'vitest';
import {
  declareAllObservables,
  declareObservable,
  feedsAnotherStream,
  observableVarName,
  subVarName,
  subscribeStatement,
  unsubscribeStatement,
} from './rx-codegen';
import {
  addConveyor,
  addMachine,
  addSink,
  addObservable,
  emptyState,
} from '@sim/testing/state-builder';
import type { MaterialId } from '@sim/content/materials';
import { place } from '@sim/core/editing';

function carbons(n: number): MaterialId[] {
  return Array.from({ length: n }, () => 'carbon');
}

describe('declareAllObservables', () => {
  it('invites building an observable when the board is empty', () => {
    expect(declareAllObservables(emptyState())).toContain('of');
  });

  it('shows the materials lookup and the from() declaration for an observable with nothing built downstream', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });

    expect(declareAllObservables(state)).toBe(
      "const carbonMaterials = sourceService.get('0,0').getMaterials();\n" +
        "const carbon$ = from([carbonMaterials.get('a')]);",
    );
  });

  it('declares an interval by its period in milliseconds, mapping each index to a drawn material', () => {
    const state = emptyState();
    addObservable(
      state,
      { x: 0, y: 0 },
      { kind: 'interval', periodTicks: 20, yields: [{ material: 'sand', weight: 1 }] },
    );

    expect(declareAllObservables(state)).toBe(
      "const sandMaterials = sourceService.get('0,0').getMaterials();\n" +
        'const sand$ = interval(3000).pipe(\n' +
        '    map(i => sandMaterials.get(i))\n' +
        ');',
    );
  });

  it('shows a placeholder comment in place of an interval with no period picked yet', () => {
    const state = emptyState();
    addObservable(
      state,
      { x: 0, y: 0 },
      { kind: 'interval', yields: [{ material: 'sand', weight: 1 }] },
    );

    expect(declareAllObservables(state)).toContain('interval(/* choose a period */)');
  });

  it('keeps downstream operators after an interval’s own index-to-material map', () => {
    const state = emptyState();
    addObservable(
      state,
      { x: 0, y: 0 },
      { kind: 'interval', periodTicks: 20, yields: [{ material: 'sand', weight: 1 }] },
    );
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'map', { x: 2, y: 0 });

    const code = declareAllObservables(state);

    expect(code).toContain('map(i => sandMaterials.get(i)),\n    map(sand => new Glass(sand))');
  });

  it('adds a .pipe(map(...)) stage for a machine encountered along the way', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['sand', 'sand'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'map', { x: 2, y: 0 });

    const code = declareAllObservables(state);

    expect(code).toContain('.pipe(');
    expect(code).toContain('map(sand => new Glass(sand))');
  });

  it('shows a placeholder comment in place of an unconfigured map machine', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['sand', 'sand'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'map', { x: 2, y: 0 }, null);

    expect(declareAllObservables(state)).toContain('map(/* choose a recipe */)');
  });

  it('shows a placeholder comment in place of an unconfigured filter machine', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['carbon', 'slag'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'filter', { x: 2, y: 0 }, null);

    expect(declareAllObservables(state)).toContain('filter(/* choose materials to allow */)');
  });

  it('shows a placeholder comment in place of an unconfigured take machine', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['carbon'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'take', { x: 2, y: 0 }, null);

    expect(declareAllObservables(state)).toContain('take(/* choose a count */)');
  });

  it('declares each channel as a Subject<void> ahead of the streams that name it', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['carbon'] });
    place(state, { type: 'subject' }, { x: 4, y: 2 });

    const code = declareAllObservables(state);

    expect(code).toContain('const a$ = new Subject<void>();');
    expect(code.indexOf('new Subject<void>()')).toBeLessThan(code.indexOf('const carbon$'));
  });

  it('represents a takeUntil machine as takeUntil() naming its channel', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['carbon'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    place(state, { type: 'subject' }, { x: 4, y: 2 });
    const subject = Object.values(state.subjects)[0];
    addMachine(state, 'takeUntil', { x: 2, y: 0 }, subject.id);

    expect(declareAllObservables(state)).toContain('takeUntil(a$)');
  });

  it('shows a placeholder comment in place of an unconfigured takeUntil machine', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['carbon'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'takeUntil', { x: 2, y: 0 }, null);

    expect(declareAllObservables(state)).toContain('takeUntil(/* choose a Subject */)');
  });

  it('represents a switchMap machine as a call to the sell method it was given', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['iron'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'switchMap', { x: 2, y: 0 }, 'sellIron');

    expect(declareAllObservables(state)).toContain(
      'switchMap(value => marketService.sellIron(value))',
    );
  });

  it('shows a placeholder comment in place of an unconfigured switchMap machine', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['iron'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'switchMap', { x: 2, y: 0 }, null);

    expect(declareAllObservables(state)).toContain('switchMap(/* choose a sell method */)');
  });

  it('represents a filter machine as a filter() predicate', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['carbon', 'slag'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'filter', { x: 2, y: 0 }, ['carbon']);

    expect(declareAllObservables(state)).toContain('filter(value => value instanceof Carbon)');
  });

  it('represents a filter allowing several materials as an "any of" predicate', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['carbon', 'iron'] });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addMachine(state, 'filter', { x: 2, y: 0 }, ['carbon', 'iron']);

    expect(declareAllObservables(state)).toContain(
      'filter(value => [Carbon, Iron].some(T => value instanceof T))',
    );
  });

  it('names a mixed-material observable generically ("ore") instead of after one material', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: ['carbon', 'slag'] });

    expect(declareAllObservables(state)).toContain(
      "const oreMaterials = sourceService.get('0,0').getMaterials();\n" +
        "const ore$ = from([\n  oreMaterials.get('a'),\n  oreMaterials.get('b'),\n]);",
    );
  });

  it('wraps a long emission array onto multiple lines', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: carbons(20) });

    const code = declareAllObservables(state);

    expect(code).toContain('[\n');
    // first line is the fixed lookup declaration; only the wrapped array needs to stay narrow
    expect(
      code
        .split('\n')
        .slice(1)
        .every((line) => line.length <= 60),
    ).toBe(true);
  });

  it('numbers variable and materials names in step, once more than one observable exists', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });
    addObservable(state, { x: 0, y: 1 }, { sequence: carbons(1) });

    const code = declareAllObservables(state);

    expect(code).toContain('carbon1$');
    expect(code).toContain('carbon2$');
    expect(code).toContain('carbon1Materials');
    expect(code).toContain('carbon2Materials');
  });

  it("keys each observable's lookup by its grid position, so two observables of the same material never collide", () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });
    addObservable(state, { x: 0, y: 1 }, { sequence: carbons(1) });

    const code = declareAllObservables(state);

    expect(code).toContain("sourceService.get('0,0')");
    expect(code).toContain("sourceService.get('0,1')");
  });
});

describe('observableVarName / subVarName', () => {
  it('stay unnumbered with a single observable', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });

    expect(observableVarName(state, observable)).toBe('carbon$');
    expect(subVarName(state, observable)).toBe('sub');
  });

  it('number both names in step, once more than one observable exists', () => {
    const state = emptyState();
    addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });
    const second = addObservable(state, { x: 0, y: 1 }, { sequence: carbons(1) });

    expect(observableVarName(state, second)).toBe('carbon2$');
    expect(subVarName(state, second)).toBe('sub2');
  });
});

describe('subscribeStatement / unsubscribeStatement', () => {
  it('declares with `let` the first time, and consumes into the sink it reaches', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addSink(state, { x: 2, y: 0 });

    const line = subscribeStatement(state, observable, 'carbon$', 'sub', true);

    expect(line).toBe('let sub = carbon$.subscribe(value => TreasuryService.deposit(value));');
  });

  it('reassigns without `let` on subsequent subscriptions', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });

    const line = subscribeStatement(state, observable, 'carbon$', 'sub', false);

    expect(line).toBe('sub = carbon$.subscribe();');
  });

  it('subscribes with an empty callback when no sink is reachable yet', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });

    const line = subscribeStatement(state, observable, 'carbon$', 'sub', true);

    expect(line).toBe('let sub = carbon$.subscribe();');
  });

  it('switches to the observer object once an error handler is installed alongside next', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addSink(state, { x: 2, y: 0 });
    state.subscriber!.functions.error = ['report'];

    const line = subscribeStatement(state, observable, 'carbon$', 'sub', true);

    expect(line).toBe(
      'let sub = carbon$.subscribe({ next: value => TreasuryService.deposit(value), ' +
        'error: err => AuditService.report(err) });',
    );
  });

  it('passes the error handler alone when nothing is installed in next', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addSink(state, { x: 2, y: 0 });
    state.subscriber!.functions.next = [];
    state.subscriber!.functions.error = ['report'];

    const line = subscribeStatement(state, observable, 'carbon$', 'sub', true);

    expect(line).toBe('let sub = carbon$.subscribe({ error: err => AuditService.report(err) });');
  });

  it('subscribes with no observer at all while both columns are empty', () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });
    addConveyor(state, { x: 1, y: 0 }, 'east');
    addSink(state, { x: 2, y: 0 });
    state.subscriber!.functions.next = [];

    expect(subscribeStatement(state, observable, 'carbon$', 'sub', true)).toBe(
      'let sub = carbon$.subscribe();',
    );
  });

  it('renders the unsubscribe call against the given subscription variable', () => {
    expect(unsubscribeStatement('sub')).toBe('sub.unsubscribe();');
  });
});

describe('declareObservable', () => {
  it("looks a 'from' observable up on the observable service, then reads its drawn items off the result", () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { sequence: carbons(1) });

    expect(declareObservable(state, observable, 'carbon$')).toBe(
      "const carbonMaterials = sourceService.get('0,0').getMaterials();\n" +
        "const carbon$ = from([carbonMaterials.get('a')]);",
    );
  });

  it("looks an 'of' observable up on the observable service, then reads its bought slots off the result", () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 1 });

    expect(declareObservable(state, observable, 'carbon$')).toBe(
      "const carbonMaterials = sourceService.get('0,0').getMaterials();\n" +
        "const carbon$ = of(carbonMaterials.get('a'));",
    );
  });

  it("renders 'of()' with no lookup line when nothing has been bought yet", () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 0 });

    expect(declareObservable(state, observable, 'carbon$')).toBe('const carbon$ = of();');
  });

  it("wraps a long 'of' argument list onto multiple lines", () => {
    const state = emptyState();
    const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 20 });

    const code = declareObservable(state, observable, 'carbon$');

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

describe('joins', () => {
  function boardWithJoin(
    mapRecipe: 'makeSteel' | null = 'makeSteel',
    joinKind: 'zip' | 'combineLatest' = 'zip',
  ) {
    const state = emptyState(8, 5);
    const iron = addObservable(state, { x: 3, y: 0 }, { kind: 'from', sequence: ['iron'] });
    addConveyor(state, { x: 3, y: 1 }, 'south');
    const carbon = addObservable(state, { x: 1, y: 2 }, { kind: 'from', sequence: ['carbon'] });
    addConveyor(state, { x: 2, y: 2 }, 'east');
    addMachine(state, joinKind, { x: 3, y: 2 }, undefined, 'east');
    addConveyor(state, { x: 4, y: 2 }, 'east');
    addMachine(state, 'map', { x: 5, y: 2 }, mapRecipe, 'east');
    addConveyor(state, { x: 6, y: 2 }, 'east');
    addSink(state, { x: 7, y: 2 });
    return { state, iron, carbon };
  }

  it('reads as zip(), naming the primary emission and the other stream as its two arguments', () => {
    const { state, iron } = boardWithJoin();

    const code = declareObservable(state, iron, observableVarName(state, iron));

    expect(code).toContain("zip(from([iron1Materials.get('a')]), carbon2$)");
  });

  it('leaves the pairing to zip() and the product to the map behind it', () => {
    const { state, iron } = boardWithJoin();

    const code = declareObservable(state, iron, observableVarName(state, iron));

    expect(code).toContain('map(([iron, carbon]) => new Steel(iron, carbon))');
    expect(code).not.toContain('zipWith');
  });

  it('says what is missing when only one stream is wired in', () => {
    const state = emptyState(8, 5);
    const iron = addObservable(state, { x: 3, y: 0 }, { kind: 'from', sequence: ['iron'] });
    addConveyor(state, { x: 3, y: 1 }, 'south');
    addMachine(state, 'zip', { x: 3, y: 2 }, undefined, 'east');

    expect(declareObservable(state, iron, observableVarName(state, iron))).toContain(
      "zip(from([ironMaterials.get('a')]), /* connect a second stream */)",
    );
  });

  it('leaves the recipe as a to-do while the map behind the join is unconfigured', () => {
    const { state, iron } = boardWithJoin(null);

    expect(declareObservable(state, iron, observableVarName(state, iron))).toContain(
      'map(/* choose a recipe */)',
    );
  });

  it('declares the joined-in stream first, so it exists by the time it is named', () => {
    const { state } = boardWithJoin();

    const code = declareAllObservables(state);

    expect(code.indexOf('const carbon2$')).toBeLessThan(code.indexOf('const iron1$'));
  });

  it('marks the joined-in stream as one nothing subscribes to directly', () => {
    const { state, iron, carbon } = boardWithJoin();

    expect(feedsAnotherStream(state, carbon)).toBe(true);
    expect(feedsAnotherStream(state, iron)).toBe(false);
  });

  it('spells combineLatest() with its array of streams, never the pipeable form', () => {
    const { state, iron } = boardWithJoin('makeSteel', 'combineLatest');

    const code = declareObservable(state, iron, observableVarName(state, iron));

    expect(code).toContain("combineLatest([from([iron1Materials.get('a')]), carbon2$])");
    expect(code).not.toContain('combineLatestWith');
  });

  it('leaves the product to the map behind combineLatest, same as zip', () => {
    const { state, iron } = boardWithJoin('makeSteel', 'combineLatest');

    expect(declareObservable(state, iron, observableVarName(state, iron))).toContain(
      'map(([iron, carbon]) => new Steel(iron, carbon))',
    );
  });

  it('says what is missing when only one stream is wired into a combineLatest', () => {
    const state = emptyState(8, 5);
    const iron = addObservable(state, { x: 3, y: 0 }, { kind: 'from', sequence: ['iron'] });
    addConveyor(state, { x: 3, y: 1 }, 'south');
    addMachine(state, 'combineLatest', { x: 3, y: 2 }, undefined, 'east');

    expect(declareObservable(state, iron, observableVarName(state, iron))).toContain(
      "combineLatest([from([ironMaterials.get('a')]), /* connect a second stream */])",
    );
  });
});
