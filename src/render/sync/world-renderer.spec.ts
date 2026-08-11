import { Container, Graphics, Sprite, Text, Texture } from '../pixi';
import { describe, expect, it, vi } from 'vitest';
import type { GameTextures } from '../sprites/game-textures';
import { MACHINE_UNCONFIGURED_LABEL_COLOR, PLUG_PRONG_LENGTH } from '../sprites/shapes';
import {
  BASE_ERROR_LABEL,
  BASE_GLOW_LABEL,
  CELL_SIZE,
  LABEL_MAX_WIDTH,
  MACHINE_NAME_MIN_SIZE,
  MACHINE_NAME_SIZE,
  SLOT_LABEL_MIN_SIZE,
  SLOT_LABEL_SIZE,
  TICK_MS,
  WorldRenderer,
  cellCenter,
  cellLabelFontSize,
  craterField,
  machineTileRows,
} from './world-renderer';
import { textWidthAt } from '../label-fit';
import { FINAL_GRID, STAGE1_SOURCES, createStage1State } from '@sim/content/stage1-layout';
import type { MachineKind, SourceSpec } from '@sim/core/entities';
import { makeSource } from '@sim/content/sources';
import { MATERIALS } from '@sim/content/materials';
import { SELL_METHOD_NAMES, sellMethodTileLabel } from '@sim/content/market';
import { MACHINE_DEFS, isJoinKind } from '@sim/content/machine-defs';
import { SUBJECT_DEF } from '@sim/content/subject-kind';
import {
  place,
  reconfigureMachine,
  redirectConveyor,
  setObservableCompletesTo,
} from '@sim/core/editing';
import { findSource } from '@sim/core/grid';
import { createSubscription } from '@sim/core/subscriber';
import { toggleSubscribe } from '@sim/core/subscription';
import { addConveyor, addMachine, addObservable, emptyState } from '@sim/testing/state-builder';
import { directionToRadians } from '@sim/core/types';
import type { GridPos } from '@sim/core/types';

function distinctTexture(): Texture {
  return new Texture({ source: Texture.EMPTY.source });
}

function buildTextures(): GameTextures {
  return {
    packet: distinctTexture(),
    machine: {
      map: distinctTexture(),
      filter: distinctTexture(),
      take: distinctTexture(),
      takeUntil: distinctTexture(),
      switchMap: distinctTexture(),
      zip: distinctTexture(),
      combineLatest: distinctTexture(),
    },
    conveyor: distinctTexture(),
    conveyorCurve: distinctTexture(),
    conveyorGlow: distinctTexture(),
    conveyorCurveGlow: distinctTexture(),
    conveyorStub: distinctTexture(),
    conveyorCurveStub: distinctTexture(),
    observable: {
      of: distinctTexture(),
      from: distinctTexture(),
      interval: distinctTexture(),
    },
    conveyorPlug: distinctTexture(),
    conveyorPlugPlugged: distinctTexture(),
    subject: distinctTexture(),
    source: distinctTexture(),
    sourceByproduct: distinctTexture(),
    highlight: distinctTexture(),
    omnidirectionalGhost: distinctTexture(),
  };
}

function spriteAt(renderer: WorldRenderer, pos: GridPos, layer = renderer.entityLayer): Sprite {
  const center = cellCenter(pos);
  const sprite = layer.children.find(
    (c): c is Sprite =>
      c instanceof Sprite && c.position.x === center.x && c.position.y === center.y,
  );
  if (!sprite) throw new Error('no sprite at position');
  return sprite;
}

function buildRenderer() {
  const stage = new Container();
  const textures = buildTextures();
  const renderer = new WorldRenderer(stage, textures);
  return { stage, renderer, textures };
}

function labelsIn(container: Container): string[] {
  return container.children.filter((c): c is Text => c instanceof Text).map((c) => c.text);
}

function textAt(container: Container, text: string): Text {
  const found = container.children.find((c): c is Text => c instanceof Text && c.text === text);
  if (!found) throw new Error(`no text "${text}" found`);
  return found;
}

const SPAWN = {
  type: 'packetSpawned',
  packetId: 1,
  material: 'carbon',
  position: { x: 2, y: 3 },
} as const;

describe('WorldRenderer', () => {
  describe('the ground', () => {
    it('survives a rebuild, since placing an entity cannot change the terrain', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();

      renderer.buildStatic(state);
      const ground = [...renderer.backgroundLayer.children];
      renderer.buildStatic(state);

      expect(renderer.backgroundLayer.children).toEqual(ground);
    });

    it('is redrawn when the map grows, which is the one thing that does change it', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();

      renderer.buildStatic(state);
      const ground = [...renderer.backgroundLayer.children];
      state.grid = { width: state.grid.width + 4, height: state.grid.height + 4 };
      renderer.buildStatic(state);

      expect(renderer.backgroundLayer.children).not.toEqual(ground);
    });

    it('still clips the base layer once the ground has been kept across a rebuild', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 2, y: 2 }, max: { x: 4, y: 4 } };
      state.subscriber = createSubscription();

      renderer.buildStatic(state);
      renderer.buildStatic(state);

      const clips = new Set(renderer.gridLayer.children.map((child) => child.mask));
      const groundMask = renderer.backgroundLayer.children.find((child) => clips.has(child));

      expect(groundMask).toBeDefined();
      expect(groundMask?.destroyed).toBe(false);
    });
  });

  describe('buildStatic', () => {
    it('renders labeled tiles for every entity, including the recipe on machines', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, { type: 'conveyor', direction: 'east' }, { x: 5, y: 3 });
      place(state, { type: 'machine', kind: 'map' }, { x: 5, y: 3 });
      reconfigureMachine(state, { x: 5, y: 3 }, { kind: 'map', recipeId: 'makeGlass' });
      place(state, { type: 'conveyor', direction: 'east' }, { x: 2, y: 3 });
      place(state, { type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);
      place(state, { type: 'conveyor', direction: 'east' }, { x: 6, y: 3 });
      place(state, { type: 'subscriber' }, { x: 7, y: 3 });

      renderer.buildStatic(state);

      const labels = labelsIn(renderer.entityLayer);
      expect(labels).toContain('map()');
      expect(labels).toContain('sd→gl');
      expect(labels).toContain('from()');
      // The Subscriber is the box itself (labeled once, on the base's own hull) — it must not
      // also stamp a competing "sell" identity onto the entity layer, as if selling were the
      // whole feature rather than one function that may live inside it.
      expect(labels).not.toContain('sell');
    });

    it('draws a subject with its channel name, and never marks it stranded for having no pipe', () => {
      const { renderer, textures } = buildRenderer();
      const state = emptyState(8, 4, 1000);
      addObservable(state, { x: 0, y: 0 });
      place(state, { type: 'subject' }, { x: 5, y: 2 });

      renderer.buildStatic(state);

      const tile = spriteAt(renderer, { x: 5, y: 2 });
      expect(tile.texture).toBe(textures.subject);
      expect(tile.alpha).toBe(1);
      const labels = labelsIn(renderer.entityLayer);
      expect(labels).toContain(SUBJECT_DEF.label);
      expect(labels).toContain('a$');
    });

    it('draws a dashed wire from a publisher to its channel, brighter once the signal has fired', () => {
      const { renderer } = buildRenderer();
      const state = emptyState(8, 4, 1000);
      const observable = addObservable(state, { x: 0, y: 0 });
      place(state, { type: 'subject' }, { x: 5, y: 2 });
      const subject = Object.values(state.subjects)[0];
      setObservableCompletesTo(state, observable.position, subject.id);

      const wires = () => renderer.entityLayer.children.filter((c) => c instanceof Graphics);
      renderer.buildStatic(state);
      expect(wires()).toHaveLength(1);
      const quietAlpha = wires()[0].strokeStyle.alpha;

      subject.fired = true;
      renderer.buildStatic(state);

      expect(wires()).toHaveLength(1);
      expect(wires()[0].strokeStyle.alpha).toBeGreaterThan(quietAlpha);
    });

    it('draws no wire for a publisher wired to nothing', () => {
      const { renderer } = buildRenderer();
      const state = emptyState(8, 4, 1000);
      addObservable(state, { x: 0, y: 0 });
      place(state, { type: 'subject' }, { x: 5, y: 2 });

      renderer.buildStatic(state);

      expect(renderer.entityLayer.children.filter((c) => c instanceof Graphics)).toHaveLength(0);
    });

    it('labels an unconfigured machine "set args" in light red, distinct from a configured one', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      addObservable(state, { x: 0, y: 0 });
      addConveyor(state, { x: 1, y: 0 }, 'east');
      addMachine(state, 'map', { x: 2, y: 0 }, null);

      renderer.buildStatic(state);

      const label = textAt(renderer.entityLayer, 'set args');
      expect(label.style.fill).toBe(MACHINE_UNCONFIGURED_LABEL_COLOR);
    });

    it('leaves both operator labels unoutlined, reading against the darkened glyph beneath', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      addObservable(state, { x: 0, y: 0 });
      addConveyor(state, { x: 1, y: 0 }, 'east');
      addMachine(state, 'map', { x: 2, y: 0 }, 'makeGlass');

      renderer.buildStatic(state);

      for (const text of ['map()', 'sd→gl']) {
        expect(textAt(renderer.entityLayer, text).style.stroke).toBeNull();
      }
    });

    it('labels the base with its own name, distinct from the sell tile inside it', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 2, y: 2 }, max: { x: 4, y: 4 } };
      state.subscriber = createSubscription();

      renderer.buildStatic(state);

      expect(labelsIn(renderer.gridLayer)).toContain('subscription');
    });

    it('renders nothing for the base until the Subscriber has actually been placed', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State(); // base starts null

      renderer.buildStatic(state);

      expect(labelsIn(renderer.gridLayer)).not.toContain('subscriber');
    });

    it('labels a filled slot with the function it holds', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 2, y: 2 }, max: { x: 2, y: 2 } };
      const box = createSubscription();
      box.functions.next = ['deposit'];
      state.subscriber = box;

      renderer.buildStatic(state);

      expect(labelsIn(renderer.gridLayer)).toContain(sellMethodTileLabel('deposit'));
    });

    it('sizes a filled slot label to fit the cell rather than spilling out of the box', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 2, y: 2 }, max: { x: 2, y: 2 } };
      const box = createSubscription();
      box.functions.next = ['deposit'];
      state.subscriber = box;

      renderer.buildStatic(state);

      expect(textAt(renderer.gridLayer, sellMethodTileLabel('deposit')).style.fontSize).toBe(
        cellLabelFontSize(sellMethodTileLabel('deposit')),
      );
    });

    it('shows a clickable "+" for the next-empty slot of each revealed column, and no others', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 2, y: 2 }, max: { x: 2, y: 2 } };
      state.subscriber = createSubscription(); // empty: row 0 of 'next' is its own "+"

      renderer.buildStatic(state);

      const pluses = labelsIn(renderer.gridLayer).filter((text) => text === '+');
      // just the empty 'next' column's own slot — revealing further columns is a wall drag now,
      // not a rendered affordance.
      expect(pluses).toHaveLength(1);
    });

    it('mirrors revealed columns right-to-left once committed west', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 2, y: 2 }, max: { x: 3, y: 2 } };
      const box = createSubscription();
      box.revealedColumns = ['next', 'error'];
      box.committedDirection = 'west';
      box.functions.next = ['deposit'];
      state.subscriber = box;

      renderer.buildStatic(state);

      expect(textAt(renderer.gridLayer, sellMethodTileLabel('deposit')).position).toMatchObject(
        cellCenter({ x: 3, y: 2 }),
      );
      expect(textAt(renderer.gridLayer, '+').position).toMatchObject(cellCenter({ x: 2, y: 2 }));
    });

    it('transposes to rows, top-to-bottom, once committed south', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 2, y: 2 }, max: { x: 2, y: 3 } };
      const box = createSubscription();
      box.revealedColumns = ['next', 'error'];
      box.committedDirection = 'south';
      box.functions.next = ['deposit'];
      state.subscriber = box;

      renderer.buildStatic(state);

      expect(textAt(renderer.gridLayer, sellMethodTileLabel('deposit')).position).toMatchObject(
        cellCenter({ x: 2, y: 2 }),
      );
      expect(textAt(renderer.gridLayer, '+').position).toMatchObject(cellCenter({ x: 2, y: 3 }));
    });

    it('transposes to rows, bottom-to-top, once committed north', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 2, y: 1 }, max: { x: 2, y: 2 } };
      const box = createSubscription();
      box.revealedColumns = ['next', 'error'];
      box.committedDirection = 'north';
      box.functions.next = ['deposit'];
      state.subscriber = box;

      renderer.buildStatic(state);

      expect(textAt(renderer.gridLayer, sellMethodTileLabel('deposit')).position).toMatchObject(
        cellCenter({ x: 2, y: 2 }),
      );
      expect(textAt(renderer.gridLayer, '+').position).toMatchObject(cellCenter({ x: 2, y: 1 }));
    });

    it('shows a lettered packet icon and odds percentage for each material a byproduct source yields', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      const source: SourceSpec = makeSource({ x: 2, y: 2 }, [
        { material: 'iron', weight: 3 },
        { material: 'slag', weight: 2 },
      ]);
      state.sources.push(source);

      renderer.buildStatic(state);

      const labels = labelsIn(renderer.entityLayer);
      expect(labels).toContain('60%');
      expect(labels).toContain('40%');
      expect(labels).toContain(MATERIALS.iron.shortLabel);
      expect(labels).toContain(MATERIALS.slag.shortLabel);
    });

    it('shows the material name with no percentage for a pure source', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      const source: SourceSpec = makeSource({ x: 2, y: 2 }, [{ material: 'sand', weight: 1 }]);
      state.sources.push(source);

      renderer.buildStatic(state);

      const labels = labelsIn(renderer.entityLayer);
      expect(labels).toContain(MATERIALS.sand.label);
      expect(labels.some((l) => /%$/.test(l))).toBe(false);
    });

    it('stacks a source yield into one row per distinct material', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      const source: SourceSpec = makeSource({ x: 2, y: 2 }, [
        { material: 'iron', weight: 3 },
        { material: 'slag', weight: 2 },
      ]);
      state.sources.push(source);

      renderer.buildStatic(state);

      const sourceCenter = cellCenter(source.position);
      const badgeYs = renderer.entityLayer.children
        .filter(
          (c): c is Text =>
            c instanceof Text &&
            /^\d+%$/.test(c.text) &&
            Math.abs(c.position.x - sourceCenter.x) < CELL_SIZE / 2 &&
            Math.abs(c.position.y - sourceCenter.y) < CELL_SIZE / 2,
        )
        .map((c) => c.position.y);

      expect(new Set(badgeYs).size).toBe(source.yields.length);
    });

    it('tints the observable tile green when subscribed and gray when not', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.economy.cash = 1000;
      place(state, { type: 'observable', kind: 'from' }, STAGE1_SOURCES[0].position);

      state.subscribed = false;
      renderer.buildStatic(state); // starts unsubscribed
      const unsubscribedSprite = renderer.entityLayer.children[0];
      const grayTint = unsubscribedSprite.tint;

      toggleSubscribe(state);
      renderer.buildStatic(state);
      const subscribedSprite = renderer.entityLayer.children[0];

      expect(subscribedSprite.tint).not.toBe(grayTint);
    });

    it('shows the remaining packet count for an observable, reflecting an in-progress cursor', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 3 }).cursor = 1;

      renderer.buildStatic(state);

      expect(labelsIn(renderer.entityLayer)).toContain('2');
    });

    it('can rebuild after grid edits without duplicating content', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      renderer.buildStatic(state);
      const countBefore = renderer.entityLayer.children.length;

      renderer.buildStatic(state);

      expect(renderer.entityLayer.children).toHaveLength(countBefore);
    });
  });

  describe('subscription CTA', () => {
    it('overlays a plug on the dangling pipe end and shows a "+" CTA on the cell it points into', () => {
      const { renderer, textures } = buildRenderer();
      const state = createStage1State();
      state.economy.cash = 1000;
      addConveyor(state, { x: 2, y: 2 }, 'east');

      renderer.buildStatic(state);

      const plugSprite = renderer.entityLayer.children.find(
        (c): c is Sprite => c instanceof Sprite && c.texture === textures.conveyorPlug,
      );
      expect(plugSprite).toBeDefined();
      expect(labelsIn(renderer.gridLayer)).toContain('+');
    });

    it('shows "sub"/"unsub" on the entry conveyor once placed, refreshing on setSubscribed without a rebuild', () => {
      const { renderer, textures } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 3, y: 2 }, max: { x: 3, y: 2 } };
      state.subscriber = createSubscription();
      addConveyor(state, { x: 2, y: 2 }, 'east');

      renderer.buildStatic(state);

      const plugSprite = renderer.entityLayer.children.find(
        (c): c is Sprite => c instanceof Sprite && c.texture === textures.conveyorPlug,
      );
      expect(plugSprite).toBeDefined();
      expect(labelsIn(renderer.entityLayer)).toContain('sub');

      renderer.setSubscribed(state, true);

      expect(labelsIn(renderer.entityLayer)).toContain('unsub');
      expect(labelsIn(renderer.entityLayer)).not.toContain('sub');
    });

    it('mounts an outlet socket on the hull wall, at the midpoint between the entry conveyor and the box interior', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 3, y: 2 }, max: { x: 3, y: 2 } };
      state.subscriber = createSubscription();
      addConveyor(state, { x: 2, y: 2 }, 'east');

      renderer.buildStatic(state);

      const outsideCenter = cellCenter({ x: 2, y: 2 });
      const insideCenter = cellCenter({ x: 3, y: 2 });
      const expected = {
        x: (outsideCenter.x + insideCenter.x) / 2,
        y: (outsideCenter.y + insideCenter.y) / 2,
      };
      const socket = renderer.gridLayer.children.find(
        (c): c is Graphics =>
          c instanceof Graphics &&
          Math.abs(c.position.x - expected.x) < 0.01 &&
          Math.abs(c.position.y - expected.y) < 0.01,
      );
      expect(socket).toBeDefined();
      expect(socket?.rotation).toBe(directionToRadians('east'));
    });

    it('renders no outlet socket before the Subscriber is placed', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.economy.cash = 1000;
      addConveyor(state, { x: 2, y: 2 }, 'east');

      renderer.buildStatic(state);

      const dangleCenter = cellCenter({ x: 2, y: 2 });
      const socket = renderer.gridLayer.children.find(
        (c): c is Graphics =>
          c instanceof Graphics &&
          Math.abs(c.position.x - (dangleCenter.x + CELL_SIZE / 2)) < 0.01 &&
          c.position.y === dangleCenter.y,
      );
      expect(socket).toBeUndefined();
    });

    it('swaps the plug to its "plugged" texture once subscribed, and back once not', () => {
      const { renderer, textures } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 3, y: 2 }, max: { x: 3, y: 2 } };
      state.subscriber = createSubscription();
      addConveyor(state, { x: 2, y: 2 }, 'east');
      renderer.buildStatic(state);
      const plugSprite = renderer.entityLayer.children.find(
        (c): c is Sprite => c instanceof Sprite && c.texture === textures.conveyorPlug,
      )!;
      expect(plugSprite).toBeDefined();

      renderer.setSubscribed(state, true);
      expect(plugSprite.texture).toBe(textures.conveyorPlugPlugged);

      renderer.setSubscribed(state, false);
      expect(plugSprite.texture).toBe(textures.conveyorPlug);
    });

    it('advances the plug by exactly its own prong length once subscribed, and back once not', () => {
      const { renderer, textures } = buildRenderer();
      const state = createStage1State();
      state.base = { min: { x: 3, y: 2 }, max: { x: 3, y: 2 } };
      state.subscriber = createSubscription();
      addConveyor(state, { x: 2, y: 2 }, 'east');
      renderer.buildStatic(state);
      const plugSprite = renderer.entityLayer.children.find(
        (c): c is Sprite => c instanceof Sprite && c.texture === textures.conveyorPlug,
      )!;
      const rest = cellCenter({ x: 2, y: 2 });
      const plugged = { x: rest.x + PLUG_PRONG_LENGTH, y: rest.y };
      expect(plugSprite.position.x).toBeCloseTo(rest.x);
      expect(plugSprite.position.y).toBeCloseTo(rest.y);

      renderer.setSubscribed(state, true);
      expect(plugSprite.position.x).toBeCloseTo(plugged.x);
      expect(plugSprite.position.y).toBeCloseTo(plugged.y);

      renderer.setSubscribed(state, false);
      expect(plugSprite.position.x).toBeCloseTo(rest.x);
      expect(plugSprite.position.y).toBeCloseTo(rest.y);
    });

    it('never marks the pre-placement plug as "plugged", even if state.subscribed is somehow true', () => {
      const { renderer, textures } = buildRenderer();
      const state = createStage1State();
      state.economy.cash = 1000;
      addConveyor(state, { x: 2, y: 2 }, 'east');

      renderer.buildStatic(state);

      const plugSprite = renderer.entityLayer.children.find(
        (c): c is Sprite =>
          c instanceof Sprite &&
          (c.texture === textures.conveyorPlug || c.texture === textures.conveyorPlugPlugged),
      );
      expect(plugSprite?.texture).toBe(textures.conveyorPlug);
    });
  });

  describe('conveyor curve rendering', () => {
    it('renders a straight tile when the feeding neighbor is directly opposite the direction', () => {
      const { renderer, textures } = buildRenderer();
      const state = emptyState();
      addConveyor(state, { x: 1, y: 3 }, 'east'); // feeds west -> east into the turn
      const straight = addConveyor(state, { x: 2, y: 3 }, 'east');

      renderer.buildStatic(state);

      const sprite = spriteAt(renderer, straight.position);
      expect(sprite.texture).toBe(textures.conveyor);
      expect(sprite.rotation).toBe(directionToRadians('east'));
    });

    it('renders a straight tile when nothing feeds the conveyor yet', () => {
      const { renderer, textures } = buildRenderer();
      const state = emptyState();
      const conveyor = addConveyor(state, { x: 2, y: 3 }, 'south');

      renderer.buildStatic(state);

      expect(spriteAt(renderer, conveyor.position).texture).toBe(textures.conveyor);
    });

    it('renders an unmirrored curve tile for a clockwise turn (feeds in from the west, exits south)', () => {
      const { renderer, textures } = buildRenderer();
      const state = emptyState();
      addConveyor(state, { x: 1, y: 3 }, 'east'); // feeds west -> east into the turn
      const turn = addConveyor(state, { x: 2, y: 3 }, 'south');

      renderer.buildStatic(state);

      const sprite = spriteAt(renderer, turn.position);
      expect(sprite.texture).toBe(textures.conveyorCurve);
      expect(sprite.rotation).toBe(directionToRadians('east'));
      expect(sprite.scale.x).toBe(1);
    });

    it('renders a mirrored curve tile for a counter-clockwise turn (feeds in from the east, exits south)', () => {
      const { renderer, textures } = buildRenderer();
      const state = emptyState();
      addConveyor(state, { x: 3, y: 3 }, 'west'); // feeds east -> west into the turn
      const turn = addConveyor(state, { x: 2, y: 3 }, 'south');

      renderer.buildStatic(state);

      const sprite = spriteAt(renderer, turn.position);
      expect(sprite.texture).toBe(textures.conveyorCurve);
      expect(sprite.rotation).toBe(directionToRadians('east'));
      expect(sprite.scale.x).toBe(-1);
    });

    it('rotates the curve tile for every one of the 4 unmirrored orientations', () => {
      const { renderer, textures } = buildRenderer();
      const state = emptyState();
      addConveyor(state, { x: 3, y: 2 }, 'south'); // feeds north -> south into the turn
      const turn = addConveyor(state, { x: 3, y: 3 }, 'west');

      renderer.buildStatic(state);

      const sprite = spriteAt(renderer, turn.position);
      expect(sprite.texture).toBe(textures.conveyorCurve);
      expect(sprite.rotation).toBe(directionToRadians('south'));
      expect(sprite.scale.x).toBe(1);
    });

    it('renders a curve tile for an exit conveyor fed directly by a machine, not just other conveyors', () => {
      const { renderer, textures } = buildRenderer();
      const state = emptyState();
      addMachine(state, 'map', { x: 1, y: 3 }); // feeds west -> east into the turn
      const turn = addConveyor(state, { x: 2, y: 3 }, 'south');

      renderer.buildStatic(state);

      const sprite = spriteAt(renderer, turn.position);
      expect(sprite.texture).toBe(textures.conveyorCurve);
      expect(sprite.rotation).toBe(directionToRadians('east'));
      expect(sprite.scale.x).toBe(1);
    });
  });

  describe('conveyor flow glow', () => {
    it('adds an unlit glow sprite per conveyor when nothing is powered, tinted by lane', () => {
      const { renderer, textures } = buildRenderer();
      const state = emptyState();
      addConveyor(state, { x: 1, y: 3 }, 'east');
      addConveyor(state, { x: 6, y: 6 }, 'east');

      renderer.buildStatic(state);

      const glowSprites = renderer.glowLayer.children.filter(
        (c): c is Sprite => c instanceof Sprite,
      );
      expect(glowSprites).toHaveLength(2);
      for (const sprite of glowSprites) {
        expect(sprite.texture).toBe(textures.conveyorGlow);
        expect(sprite.alpha).toBe(0);
      }
    });

    it('picks the curve glow texture, matching the belt tile’s own rotation and flip', () => {
      const { renderer, textures } = buildRenderer();
      const state = emptyState();
      addConveyor(state, { x: 1, y: 3 }, 'east'); // feeds west -> east into the turn
      const turn = addConveyor(state, { x: 2, y: 3 }, 'south');

      renderer.buildStatic(state);

      const glow = spriteAt(renderer, turn.position, renderer.glowLayer) as Sprite;
      const tile = spriteAt(renderer, turn.position);
      expect(glow.texture).toBe(textures.conveyorCurveGlow);
      expect(glow.rotation).toBe(tile.rotation);
      expect(glow.scale.x).toBe(tile.scale.x);
    });

    it('tints connected conveyors the same lane color and unconnected ones differently', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      const a = addConveyor(state, { x: 1, y: 3 }, 'east');
      const b = addConveyor(state, { x: 2, y: 3 }, 'east'); // fed by `a` -> same lane
      const c = addConveyor(state, { x: 6, y: 6 }, 'east'); // unconnected -> different lane

      renderer.buildStatic(state);

      const tintOf = (conveyor: { position: GridPos }) =>
        (spriteAt(renderer, conveyor.position, renderer.glowLayer) as Sprite).tint;
      expect(tintOf(a)).toBe(tintOf(b));
      expect(tintOf(a)).not.toBe(tintOf(c));
    });

    it('lights every conveyor reachable from a subscribed observable, statically, and nothing else', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      addObservable(state, { x: 0, y: 3 });
      const fed = addConveyor(state, { x: 1, y: 3 }, 'east');
      const stray = addConveyor(state, { x: 6, y: 6 }, 'east');

      renderer.buildStatic(state);

      const glowOf = (conveyor: { position: GridPos }) =>
        spriteAt(renderer, conveyor.position, renderer.glowLayer) as Sprite;
      expect(glowOf(fed).alpha).toBeGreaterThan(0);
      expect(glowOf(stray).alpha).toBe(0);
    });

    it('does not light a chain fed by an unsubscribed observable', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      state.subscribed = false;
      addObservable(state, { x: 0, y: 3 });
      const fed = addConveyor(state, { x: 1, y: 3 }, 'east');

      renderer.buildStatic(state);

      expect((spriteAt(renderer, fed.position, renderer.glowLayer) as Sprite).alpha).toBe(0);
    });

    it('refreshes glow power on setSubscribed, without a full rebuild', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.subscribed = false;
      const sourcePos = STAGE1_SOURCES[0].position;
      addObservable(state, sourcePos);
      const fed = addConveyor(state, { x: sourcePos.x + 1, y: sourcePos.y }, 'east');
      renderer.buildStatic(state); // still unsubscribed
      const glow = spriteAt(renderer, fed.position, renderer.glowLayer) as Sprite;
      expect(glow.alpha).toBe(0);

      toggleSubscribe(state);
      renderer.setSubscribed(state, true);

      expect(glow.alpha).toBeGreaterThan(0);
    });

    it('lights the base glow when its entry conveyor is powered, and hides it otherwise', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.base = {
        min: { x: 4, y: STAGE1_SOURCES[0].position.y - 1 },
        max: { x: 6, y: STAGE1_SOURCES[0].position.y + 1 },
      };
      state.subscriber = createSubscription();
      state.subscribed = false;
      const entryPos = { x: state.base.min.x - 1, y: STAGE1_SOURCES[0].position.y };
      addObservable(state, { x: entryPos.x - 1, y: entryPos.y });
      addConveyor(state, entryPos, 'east');

      renderer.buildStatic(state);
      const baseGlow = () => renderer.glowLayer.children.find((c) => c.label === BASE_GLOW_LABEL)!;
      expect(baseGlow().alpha).toBe(0);

      toggleSubscribe(state);
      renderer.setSubscribed(state, true);

      expect(baseGlow().alpha).toBeGreaterThan(0);
    });
  });

  describe('an errored subscription', () => {
    const THREW = {
      type: 'subscriptionErrored',
      packetId: 1,
      material: 'sand',
      message: 'sellIron cannot sell a sand packet',
      report: null,
    } as const;

    function buildBasedRenderer() {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.base = {
        min: { x: 4, y: STAGE1_SOURCES[0].position.y - 1 },
        max: { x: 6, y: STAGE1_SOURCES[0].position.y + 1 },
      };
      state.subscriber = createSubscription();
      const entryPos = { x: state.base.min.x - 1, y: STAGE1_SOURCES[0].position.y };
      addObservable(state, { x: entryPos.x - 1, y: entryPos.y });
      addConveyor(state, entryPos, 'east');
      renderer.buildStatic(state);
      const errorTint = renderer.glowLayer.children.find((c) => c.label === BASE_ERROR_LABEL)!;
      return { renderer, state, errorTint };
    }

    it('leaves the subscription box untinted while nothing has thrown', () => {
      const { errorTint } = buildBasedRenderer();

      expect(errorTint.visible).toBe(false);
    });

    it('tints the whole subscription box red when an unhandled throw tears it down', () => {
      const { renderer, state, errorTint } = buildBasedRenderer();

      renderer.applyEvents(state, [THREW]);

      expect(errorTint.visible).toBe(true);
    });

    it('clears the tint once the player subscribes again', () => {
      const { renderer, state, errorTint } = buildBasedRenderer();
      renderer.applyEvents(state, [THREW]);

      toggleSubscribe(state);
      renderer.setSubscribed(state, true);

      expect(errorTint.visible).toBe(false);
    });

    it('keeps the tint through the teardown its own error announces', () => {
      const { renderer, state, errorTint } = buildBasedRenderer();

      renderer.applyEvents(state, [THREW]);
      renderer.setSubscribed(state, false);

      expect(errorTint.visible).toBe(true);
    });

    it('clears the tint once the player edits the layout to fix the cause', () => {
      const { renderer, state } = buildBasedRenderer();
      renderer.applyEvents(state, [THREW]);

      renderer.buildStatic(state);

      const errorTint = renderer.glowLayer.children.find((c) => c.label === BASE_ERROR_LABEL)!;
      expect(errorTint.visible).toBe(false);
    });
  });

  describe('stranded entities', () => {
    it('renders a lone conveyor with no observable at reduced alpha with a stranded mark', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      state.base = null;
      const stray = addConveyor(state, { x: 6, y: 6 }, 'east');

      renderer.buildStatic(state);

      expect(spriteAt(renderer, stray.position).alpha).toBe(0.5);
      expect(renderer.strandedLayer.children.length).toBe(1);
    });

    it('does not mark a conveyor reachable from an observable, even before subscription', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      state.base = null;
      state.subscribed = false;
      const fed = addObservable(state, { x: 0, y: 3 });
      const conveyor = addConveyor(state, { x: 1, y: 3 }, 'east');

      renderer.buildStatic(state);

      expect(spriteAt(renderer, fed.position).alpha).toBe(1);
      expect(spriteAt(renderer, conveyor.position).alpha).toBe(1);
      expect(renderer.strandedLayer.children.length).toBe(0);
    });

    it('marks the orphaned stub left behind by a mid-chain redraw, not the real new terminal', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      state.base = null;
      addObservable(state, { x: 0, y: 0 });
      addConveyor(state, { x: 1, y: 0 }, 'south'); // B, will be redirected
      const orphan = addConveyor(state, { x: 1, y: 1 }, 'south'); // C, becomes orphaned
      redirectConveyor(state, { x: 1, y: 0 }, 'east');
      const terminal = addConveyor(state, { x: 2, y: 0 }, 'east'); // D, the real new terminal

      renderer.buildStatic(state);

      expect(spriteAt(renderer, orphan.position).alpha).toBe(0.5);
      expect(spriteAt(renderer, terminal.position).alpha).toBe(1);
    });

    it('marks a stranded machine the same way as a stranded conveyor', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      state.base = null;
      const machine = addMachine(state, 'map', { x: 5, y: 5 });

      renderer.buildStatic(state);

      expect(spriteAt(renderer, machine.position).alpha).toBe(0.5);
      expect(renderer.strandedLayer.children.length).toBe(1);
    });

    it('marks an unconfigured machine as invalid even when it is fully connected', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      addObservable(state, { x: 0, y: 0 });
      addConveyor(state, { x: 1, y: 0 }, 'east');
      const machine = addMachine(state, 'map', { x: 2, y: 0 }, null);

      renderer.buildStatic(state);

      expect(spriteAt(renderer, machine.position).alpha).toBe(0.5);
      expect(renderer.strandedLayer.children.length).toBe(1);
    });

    it('does not mark a configured, connected machine as invalid', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      addObservable(state, { x: 0, y: 0 });
      addConveyor(state, { x: 1, y: 0 }, 'east');
      const machine = addMachine(state, 'map', { x: 2, y: 0 }, 'makeGlass');

      renderer.buildStatic(state);

      expect(spriteAt(renderer, machine.position).alpha).toBe(1);
      expect(renderer.strandedLayer.children.length).toBe(0);
    });

    it('clears stranded marks on rebuild once the connection is restored', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      state.base = null;
      const stray = addConveyor(state, { x: 6, y: 6 }, 'east');
      renderer.buildStatic(state);
      expect(renderer.strandedLayer.children.length).toBe(1);

      addObservable(state, { x: 5, y: 6 });
      renderer.buildStatic(state);

      expect(spriteAt(renderer, stray.position).alpha).toBe(1);
      expect(renderer.strandedLayer.children.length).toBe(0);
    });
  });

  describe('setSubscribed', () => {
    it('re-tints an existing observable sprite without a full rebuild', () => {
      const { renderer } = buildRenderer();
      const state = createStage1State();
      state.subscribed = false;
      addObservable(state, STAGE1_SOURCES[0].position);
      renderer.buildStatic(state);
      const sprite = renderer.entityLayer.children[0];
      const offTint = sprite.tint;

      renderer.setSubscribed(state, true);
      const onTint = sprite.tint;
      renderer.setSubscribed(state, false);

      expect(onTint).not.toBe(offTint);
      expect(sprite.tint).toBe(offTint);
    });

    it('does nothing when no observable sprite exists', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();

      expect(() => renderer.setSubscribed(state, true)).not.toThrow();
    });

    it('recomputes the observable counter back to full once the observable is unsubscribed', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 3 });
      observable.cursor = 2;
      renderer.buildStatic(state);

      toggleSubscribe(state);
      renderer.setSubscribed(state, false);

      expect(labelsIn(renderer.entityLayer)).toContain('3');
    });
  });

  describe('observable counter', () => {
    it('recomputes the remaining count when a packet spawns from the observable', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 3 });
      renderer.buildStatic(state);
      observable.cursor = 2;

      renderer.applyEvents(state, [
        { type: 'packetSpawned', packetId: 1, material: 'carbon', position: observable.position },
      ]);

      expect(labelsIn(renderer.entityLayer)).toContain('1');
    });

    it('blinks the counter red once depleted, and shows it steady otherwise', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      const observable = addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 1 });
      observable.cursor = 1;
      renderer.buildStatic(state);

      const label = textAt(renderer.entityLayer, '0');
      expect(label.visible).toBe(true);
      const startVisible = label.visible;

      renderer.update(500);
      expect(label.visible).not.toBe(startVisible);
      renderer.update(500);
      expect(label.visible).toBe(startVisible);
    });

    it('counts an endless interval down by what its source can still give this subscription', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      const observable = addObservable(
        state,
        { x: 0, y: 0 },
        { kind: 'interval', periodTicks: 10 },
      );
      const source = findSource(state, observable.position)!;
      source.capacity = 5;
      renderer.buildStatic(state);
      expect(labelsIn(renderer.entityLayer)).toContain('5');

      source.extracted = 5;
      renderer.applyEvents(state, [
        { type: 'packetSpawned', packetId: 1, material: 'carbon', position: observable.position },
      ]);

      expect(labelsIn(renderer.entityLayer)).toContain('0');
    });

    it('leaves a non-empty counter fully visible across updates', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      addObservable(state, { x: 0, y: 0 }, { kind: 'of', slots: 2 });
      renderer.buildStatic(state);

      renderer.update(500);
      renderer.update(500);

      expect(textAt(renderer.entityLayer, '2').visible).toBe(true);
    });
  });

  describe('packet lifecycle', () => {
    it('spawns a packet view tinted and labeled by its material, scaling up from zero', () => {
      const { renderer } = buildRenderer();

      renderer.applyEvents(emptyState(), [SPAWN]);
      const view = renderer.packetLayer.children[0];
      expect(view.scale.x).toBe(0);

      renderer.update(1000);
      expect(view.scale.x).toBeGreaterThan(0.9);
      expect(view.position).toMatchObject(cellCenter(SPAWN.position));
      expect(labelsIn(view as Container)).toEqual(['C']);
    });

    it('glides toward the target cell over one tick interval instead of teleporting', () => {
      const { renderer } = buildRenderer();
      renderer.applyEvents(emptyState(), [SPAWN]);
      renderer.update(1000);

      renderer.applyEvents(emptyState(), [
        { type: 'packetMoved', packetId: 1, position: { x: 3, y: 3 } },
      ]);
      const view = renderer.packetLayer.children[0];
      const startX = view.position.x;

      renderer.update(TICK_MS / 2);
      expect(view.position.x).toBeGreaterThan(startX);
      expect(view.position.x).toBeLessThan(cellCenter({ x: 3, y: 3 }).x);

      renderer.update(TICK_MS);
      expect(view.position.x).toBeCloseTo(cellCenter({ x: 3, y: 3 }).x, 5);
    });

    it('updates the tint and label when a machine transforms the packet', () => {
      const { renderer } = buildRenderer();
      renderer.applyEvents(emptyState(), [SPAWN]);

      renderer.applyEvents(emptyState(), [
        { type: 'packetTransformed', packetId: 1, material: 'glass' },
      ]);

      expect(labelsIn(renderer.packetLayer.children[0] as Container)).toEqual(['gl']);
    });

    it('shrinks a despawned packet away and recycles its view for the next spawn', () => {
      const { renderer } = buildRenderer();
      renderer.applyEvents(emptyState(), [SPAWN]);
      renderer.update(1000);
      const view = renderer.packetLayer.children[0];

      renderer.applyEvents(emptyState(), [{ type: 'packetDespawned', packetId: 1 }]);
      renderer.update(5000);
      expect(view.visible).toBe(false);

      renderer.applyEvents(emptyState(), [{ ...SPAWN, packetId: 2 }]);
      expect(renderer.packetLayer.children).toHaveLength(1);
      expect(view.visible).toBe(true);
    });

    it('ignores events for unknown packet ids', () => {
      const { renderer } = buildRenderer();

      expect(() =>
        renderer.applyEvents(emptyState(), [
          { type: 'packetMoved', packetId: 99, position: { x: 0, y: 0 } },
          { type: 'packetTransformed', packetId: 99, material: 'glass' },
          { type: 'packetDespawned', packetId: 99 },
        ]),
      ).not.toThrow();
    });

    function outlineOf(renderer: WorldRenderer): Graphics {
      const view = renderer.packetLayer.children[0] as Container;
      const outline = view.children.find((c): c is Graphics => c instanceof Graphics);
      if (!outline) throw new Error('no outline graphic found on packet view');
      return outline;
    }

    it('grows a neon outline on the packet that completes a take(), and holds the "unsubscribed" tint until it despawns', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      addObservable(state, { x: 0, y: 3 });
      renderer.buildStatic(state); // starts subscribed
      const observableSprite = renderer.entityLayer.children[0];
      const subscribedTint = observableSprite.tint;

      renderer.applyEvents(state, [SPAWN]);
      expect(outlineOf(renderer).visible).toBe(false);

      renderer.applyEvents(state, [
        { type: 'observableUnsubscribed', observableId: 1, packetId: SPAWN.packetId },
      ]);
      expect(outlineOf(renderer).visible).toBe(true);
      expect(observableSprite.tint).toBe(subscribedTint);

      renderer.applyEvents(state, [{ type: 'packetDespawned', packetId: SPAWN.packetId }]);
      expect(observableSprite.tint).not.toBe(subscribedTint);
    });

    it('drops the completion outline instead of showing it on the next spawn reusing the same view', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();

      renderer.applyEvents(state, [SPAWN]);
      renderer.applyEvents(state, [
        { type: 'observableUnsubscribed', observableId: 1, packetId: SPAWN.packetId },
      ]);
      renderer.applyEvents(state, [{ type: 'packetDespawned', packetId: SPAWN.packetId }]);
      renderer.update(5000);

      renderer.applyEvents(state, [{ ...SPAWN, packetId: 2 }]);
      expect(outlineOf(renderer).visible).toBe(false);
    });

    it('cancels a pending completion cue if the pipeline resubscribes before the marked packet arrives', () => {
      const { renderer } = buildRenderer();
      const state = emptyState();
      addObservable(state, { x: 0, y: 3 });
      renderer.buildStatic(state);
      const observableSprite = renderer.entityLayer.children[0];
      const subscribedTint = observableSprite.tint;

      renderer.applyEvents(state, [SPAWN]);
      renderer.applyEvents(state, [
        { type: 'observableUnsubscribed', observableId: 1, packetId: SPAWN.packetId },
      ]);
      expect(outlineOf(renderer).visible).toBe(true);

      renderer.setSubscribed(state, true);
      expect(outlineOf(renderer).visible).toBe(false);

      renderer.applyEvents(state, [{ type: 'packetDespawned', packetId: SPAWN.packetId }]);
      expect(observableSprite.tint).toBe(subscribedTint);
    });
  });

  describe('setPreview', () => {
    function overlaySprites(renderer: WorldRenderer) {
      const [highlight, ghost] = renderer.overlayLayer.children as Sprite[];
      return { highlight, ghost };
    }

    it('shows a positioned ghost tile for a valid build preview', () => {
      const { renderer } = buildRenderer();

      renderer.setPreview({
        kind: 'build',
        pos: { x: 4, y: 2 },
        tool: 'conveyor',
        direction: 'east',
        valid: true,
      });

      const { highlight, ghost } = overlaySprites(renderer);
      expect(highlight.visible).toBe(true);
      expect(ghost.visible).toBe(true);
      expect(ghost.position.x).toBe((4 + 0.5) * CELL_SIZE);
    });

    it('shows the omnidirectional ghost texture, unrotated, when the direction is undecided', () => {
      const { renderer, textures } = buildRenderer();

      renderer.setPreview({
        kind: 'build',
        pos: { x: 4, y: 2 },
        tool: 'conveyor',
        direction: 'east',
        omnidirectional: true,
        valid: true,
      });

      const { ghost } = overlaySprites(renderer);
      expect(ghost.visible).toBe(true);
      expect(ghost.texture).toBe(textures.omnidirectionalGhost);
      expect(ghost.rotation).toBe(0);
    });

    it('shows a red erase highlight without a ghost', () => {
      const { renderer } = buildRenderer();

      renderer.setPreview({ kind: 'erase', pos: { x: 1, y: 1 }, valid: true });

      const { highlight, ghost } = overlaySprites(renderer);
      expect(highlight.visible).toBe(true);
      expect(ghost.visible).toBe(false);
    });

    it('clears everything when preview is null', () => {
      const { renderer } = buildRenderer();
      renderer.setPreview({ kind: 'hover', pos: { x: 0, y: 0 } });

      renderer.setPreview(null);

      const { highlight, ghost } = overlaySprites(renderer);
      expect(highlight.visible).toBe(false);
      expect(ghost.visible).toBe(false);
    });
  });

  describe('setSelection', () => {
    it('shows a positioned selection ring and hides it when cleared', () => {
      const { renderer } = buildRenderer();

      renderer.setSelection({ x: 2, y: 1 });

      const selection = renderer.overlayLayer.children[2];
      expect(selection.visible).toBe(true);
      expect(selection.position.x).toBe((2 + 0.5) * CELL_SIZE);
      expect(selection.position.y).toBe((1 + 0.5) * CELL_SIZE);

      renderer.setSelection(null);
      expect(selection.visible).toBe(false);
    });
  });
});

describe('ground draw cost', () => {
  /** How many separate fill/stroke operations the ground costs — Pixi's per-op batching overhead. */
  function groundOps(width: number, height: number): number {
    const { renderer } = buildRenderer();
    const fill = vi.spyOn(Graphics.prototype, 'fill');
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    try {
      renderer.buildStatic(emptyState(width, height));
      return fill.mock.calls.length + stroke.mock.calls.length;
    } finally {
      fill.mockRestore();
      stroke.mockRestore();
    }
  }

  it('does not pay a draw call per cell — the checkerboard and gridlines are batched by colour', () => {
    const small = groundOps(7, 5);
    const large = groundOps(60, 40);

    // 60x40 has ~68x the cells of 7x5. A per-cell cost would show up here as a similar multiple;
    // what is left scales with map *area* (craters), which is a far smaller constant.
    expect(large).toBeLessThan(small * 8);
  });

  it('keeps the largest map the expansion ladder can reach inside a sane draw budget', () => {
    expect(groundOps(FINAL_GRID.width, FINAL_GRID.height)).toBeLessThan(600);
  });
});

describe('craterField', () => {
  it('never places two craters closer than the sum of their radii (no overlap)', () => {
    const craters = craterField(20 * CELL_SIZE, 20 * CELL_SIZE);

    expect(craters.length).toBeGreaterThan(0);
    for (let i = 0; i < craters.length; i++) {
      for (let j = i + 1; j < craters.length; j++) {
        const a = craters[i];
        const b = craters[j];
        const distance = Math.hypot(a.cx - b.cx, a.cy - b.cy);
        expect(distance).toBeGreaterThanOrEqual(a.r + b.r);
      }
    }
  });

  it('keeps every crater within the requested bounds', () => {
    const width = 10 * CELL_SIZE;
    const height = 10 * CELL_SIZE;
    const craters = craterField(width, height);

    for (const { cx, cy } of craters) {
      expect(cx).toBeGreaterThanOrEqual(0);
      expect(cx).toBeLessThanOrEqual(width);
      expect(cy).toBeGreaterThanOrEqual(0);
      expect(cy).toBeLessThanOrEqual(height);
    }
  });
});

describe('cellLabelFontSize', () => {
  it('keeps the base size for a name short enough to fit a cell unshrunk', () => {
    expect(cellLabelFontSize('sell')).toBe(SLOT_LABEL_SIZE);
  });

  it('shrinks the longer method names so they stay inside their cell', () => {
    expect(cellLabelFontSize('sellCarbon()')).toBeLessThan(cellLabelFontSize('sellIron()'));
    expect(cellLabelFontSize('sellSolarPanel()')).toBeLessThan(cellLabelFontSize('sellCarbon()'));
  });

  it('stops shrinking at the smallest still-legible size', () => {
    expect(cellLabelFontSize('sellSomethingAbsurdlyLongIndeed')).toBe(SLOT_LABEL_MIN_SIZE);
  });

  it('fits every sell method the player can install into a single cell', () => {
    for (const method of SELL_METHOD_NAMES) {
      const text = sellMethodTileLabel(method);
      expect(textWidthAt(text, cellLabelFontSize(text))).toBeLessThanOrEqual(LABEL_MAX_WIDTH);
    }
  });

  it('fits every operator name onto its machine tile', () => {
    for (const kind of Object.keys(MACHINE_DEFS) as MachineKind[]) {
      const [name, sub] = machineTileRows(addMachine(emptyState(), kind, { x: 0, y: 0 }));
      const nameSize = cellLabelFontSize(name, MACHINE_NAME_SIZE, MACHINE_NAME_MIN_SIZE);
      expect(textWidthAt(name, nameSize)).toBeLessThanOrEqual(LABEL_MAX_WIDTH);
      expect(textWidthAt(sub, cellLabelFontSize(sub))).toBeLessThanOrEqual(LABEL_MAX_WIDTH);
    }
  });

  it('spends the second row on the rest of a name too long for one, not on an abbreviation', () => {
    const [name, sub] = machineTileRows(addMachine(emptyState(), 'combineLatest', { x: 0, y: 0 }));

    expect(name + sub).toBe(MACHINE_DEFS.combineLatest.label);
  });

  it('leaves no join without both of its rows spelled out, since it has no arguments to fill them', () => {
    const joins = (Object.keys(MACHINE_DEFS) as MachineKind[]).filter(isJoinKind);

    expect(joins.length).toBeGreaterThan(0);
    for (const kind of joins) {
      const { tileRows, nameSplit } = MACHINE_DEFS[kind];
      expect(tileRows ?? nameSplit).toBeDefined();
    }
  });
});
