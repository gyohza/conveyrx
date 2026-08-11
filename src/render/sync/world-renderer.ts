import { Container, Graphics, Sprite, Text } from '../pixi';
import { MACHINE_DEFS, isJoinMachine } from '@sim/content/machine-defs';
import { MATERIALS } from '@sim/content/materials';
import { RECIPES } from '@sim/content/recipes';
import { cashText, isCash, isTuple } from '@sim/core/packet';
import type { PacketMaterial } from '@sim/core/packet';
import { TICK_MS } from '@sim/content/timing';
import { SUBSCRIBER_COST } from '@sim/content/economy';
import { findBaseEntryConveyor } from '@sim/core/base';
import type {
  ConveyorEntity,
  MachineEntity,
  SourceYield,
  ObservableEntity,
} from '@sim/core/entities';
import type { SimEvent } from '@sim/core/events';
import { findEntityAt, findSource } from '@sim/core/grid';
import {
  conveyorInSide,
  conveyorLanes,
  hasUnwiredInput,
  isBasePowered,
  machinePorts,
  poweredConveyors,
  reachableFromObservables,
} from '@sim/core/routing';
import { observableCap } from '@sim/core/observable';
import type { GridSize, SimState } from '@sim/core/state';
import {
  SUBSCRIBER_COLUMNS,
  danglingConveyor,
  danglingConveyorTarget,
  subscriberLayout,
  subscriberSlotState,
} from '@sim/core/subscriber';
import type {
  Subscription,
  SubscriberColumn,
  SubscriberFunctionKind,
  SubscriberSlotState,
} from '@sim/core/subscriber';
import { directionToRadians, oppositeDirection, translate } from '@sim/core/types';
import type { Direction, EntityId, GridPos, GridRect, PacketId } from '@sim/core/types';
import { CREATION_KINDS, isCreationKind } from '@sim/content/creation-kinds';
import { SUBJECT_DEF } from '@sim/content/subject-kind';
import type { BuildKind } from '@sim/content/subject-kind';
import { sellMethodTileLabel } from '@sim/content/market';
import { createHash2 } from '../hash-utils';
import { fitFontSize } from '../label-fit';
import type { GameTextures } from '../sprites/game-textures';
import {
  CELL_SIZE,
  MACHINE_LABEL_COLOR,
  MACHINE_SUB_LABEL_COLOR,
  MACHINE_UNCONFIGURED_LABEL_COLOR,
  PLUG_PRONG_LENGTH,
  drawDashedRoundedRect,
} from '../sprites/shapes';
import { generateBaseTraces, TRACE_SUBDIVISIONS } from './base-traces';

export { CELL_SIZE, TICK_MS };

export type Preview =
  | {
      kind: 'build';
      pos: GridPos;
      tool: 'conveyor' | BuildKind;
      direction: Direction;
      omnidirectional?: boolean;
      valid: boolean;
    }
  | { kind: 'erase'; pos: GridPos; valid: boolean }
  | { kind: 'hover'; pos: GridPos };

interface PacketView {
  root: Container;
  body: Sprite;
  label: Text;
  outline: Graphics;
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  progress: number;
  scale: number;
  scaleTarget: number;
  pulse: number;
  despawning: boolean;
}

/**
 * A tuple wears no material's colour, because it is not one: it is the pair a join packed, riding
 * the pipe in a neutral shell labelled with both halves until a `map` behind the join turns it into
 * a product and it takes that product's colour.
 */
const TUPLE_TINT = 0xe2e8f0;

/** Proceeds ride in a green shell rather than any material's colour — the pipe is carrying a number. */
const CASH_TINT = 0x4ade80;

function packetTint(material: PacketMaterial): number {
  if (isTuple(material)) return TUPLE_TINT;
  if (isCash(material)) return CASH_TINT;
  return MATERIALS[material].color;
}

function packetLabel(material: PacketMaterial): string {
  if (isTuple(material)) return material.map((part) => MATERIALS[part].shortLabel).join('+');
  if (isCash(material)) return cashText(material.cash);
  return MATERIALS[material].shortLabel;
}

const SUBSCRIBED_TINT = 0x4ade80;
const UNSUBSCRIBED_TINT = 0x64748b;

/** Neon halo riding behind the packet that completes a `take(n)` — the trailing shadow of RxJS's `complete()`, chasing the last `next()` down the same pipe. */
const COMPLETION_OUTLINE_COLOR = 0x22d3ee;
const SUBJECT_NAME_COLOR = 0xf0f9ff;
const SIGNAL_WIRE_COLOR = 0x7dd3fc;
const SIGNAL_DASH_LENGTH = 6;
const SIGNAL_DASH_PITCH = 12;
const COMPLETION_OUTLINE_HALF = 15;

const COUNTER_COLOR = 0xbfdbfe;
const COUNTER_EMPTY_COLOR = 0xef4444;
const COUNTER_BLINK_MS = 400;

const STRANDED_ALPHA = 0.5;
const STRANDED_MARK_COLOR = 0xef4444;

/** Dark blue reads clearly against the grid's mid-gray ground; the green this replaced didn't. */
const CTA_COLOR = 0x1e3a8a;

const HULL_FLOOR = 0xdbe3ea;
const HULL_WALL = 0xc7d2de;
/** Dark enough to read against the light hull surface. */
const HULL_SEAM = 0x475569;
const BUS_COLOR = 0x38bdf8;
const BUS_PAD_COLOR = 0xa5f3fc;

const HULL_ERROR_COLOR = 0xef4444;
/** Pixi's own child names, the only way to tell the glow layer's base graphics apart. */
export const BASE_GLOW_LABEL = 'base-glow';
export const BASE_ERROR_LABEL = 'base-error';

/** Green/red/blue for next/error/complete — the RxJS `subscribe(onNext, onError, onComplete)` triad. */
const COLUMN_TINT: Record<SubscriberColumn, number> = {
  next: 0x22c55e,
  error: 0xef4444,
  complete: 0x3b82f6,
};

const LANE_COLORS = [
  0x22d3ee, 0xf472b6, 0x60a5fa, 0x4ade80, 0xa78bfa, 0xfb923c, 0x2dd4bf, 0xf87171,
];
const GLOW_ALPHA = 0.9;

/** Baked for one clockwise turn (west→south); the other 7 are that same texture rotated and/or mirrored (scale.x = -1). */
interface CurveOrientation {
  inSide: Direction;
  outSide: Direction;
  rotation: Direction;
  flip: boolean;
}

const CURVE_ORIENTATIONS: CurveOrientation[] = [
  { inSide: 'west', outSide: 'south', rotation: 'east', flip: false },
  { inSide: 'north', outSide: 'west', rotation: 'south', flip: false },
  { inSide: 'east', outSide: 'north', rotation: 'west', flip: false },
  { inSide: 'south', outSide: 'east', rotation: 'north', flip: false },
  { inSide: 'east', outSide: 'south', rotation: 'east', flip: true },
  { inSide: 'south', outSide: 'west', rotation: 'south', flip: true },
  { inSide: 'west', outSide: 'north', rotation: 'west', flip: true },
  { inSide: 'north', outSide: 'east', rotation: 'north', flip: true },
];

function pickConveyorCurve(
  inSide: Direction | null,
  outSide: Direction,
): CurveOrientation | undefined {
  return inSide
    ? CURVE_ORIENTATIONS.find((o) => o.inSide === inSide && o.outSide === outSide)
    : undefined;
}

export function cellCenter(pos: GridPos): { x: number; y: number } {
  return { x: (pos.x + 0.5) * CELL_SIZE, y: (pos.y + 0.5) * CELL_SIZE };
}

/** A join takes its arguments as the streams wired into its sides, so it is never waiting on a menu
 * the way every other operator is — it reads as configured from the moment it is placed. */
function isConfigured(machine: MachineEntity): boolean {
  return isJoinMachine(machine) || machine.config !== null;
}

/** What sits under a machine's name: its arguments only, never the name again — the tile already
 * carries `take()` above, so repeating it in `take 3` just spends the cell's width twice. */
function machineSubLabel(machine: MachineEntity, subjectName?: string): string {
  if (isJoinMachine(machine)) return '';
  if (machine.kind === 'takeUntil') return machine.config ? (subjectName ?? '?') : 'set args';
  if (!machine.config) return 'set args';
  if (machine.kind === 'map') {
    const recipe = RECIPES[machine.config.recipeId];
    const inputs = recipe.from.map((m) => MATERIALS[m].shortLabel).join('+');
    return `${inputs}→${MATERIALS[recipe.to].shortLabel}`;
  }
  if (machine.kind === 'filter') {
    return `pass ${machine.config.allow.map((m) => MATERIALS[m].shortLabel).join('')}`;
  }
  if (machine.kind === 'switchMap') return machine.config.method;
  return `n = ${machine.config.count}`;
}

/** What goes inside the parens of a wrapped name — a join has nothing to pick, so its parens stay
 * empty, and an operator still waiting on its arg picker shows the same `?` the picker itself does. */
function tileArgText(machine: MachineEntity, subjectName?: string): string {
  if (isJoinMachine(machine)) return '';
  return machine.config ? machineSubLabel(machine, subjectName) : '?';
}

/**
 * The two rows of text a machine tile carries: its name, and its arguments underneath. A name too
 * long for one legible row wraps instead, and the argument rides in the parens of the tail — see
 * {@link MachineDef.nameSplit}.
 */
export function machineTileRows(
  machine: MachineEntity,
  subjectName?: string,
): [name: string, sub: string] {
  const { tileRows, nameSplit, label } = MACHINE_DEFS[machine.kind];
  if (tileRows) return [...tileRows];
  if (nameSplit) return [nameSplit[0], `${nameSplit[1]}(${tileArgText(machine, subjectName)})`];
  return [label, machineSubLabel(machine, subjectName)];
}

/** The channel a `takeUntil` listens to, by the name the board shows on the Subject's own tile. */
export function listenedChannelName(state: SimState, machine: MachineEntity): string | undefined {
  if (machine.kind !== 'takeUntil' || !machine.config) return undefined;
  return state.subjects[machine.config.subjectId]?.name;
}

/**
 * How many packets are still coming: whichever runs out first, the observable's own length or the
 * ground underneath it — which is why even an endless `interval` shows a number here. An
 * unconfigured `interval` reports 0 so it blinks the same "this one has nothing left to give"
 * warning a drained observable does — it really will never emit until a period is picked.
 */
function remainingOf(state: SimState, observable: ObservableEntity): number {
  if (observable.kind === 'interval' && observable.periodTicks === null) return 0;
  const source = findSource(state, observable.position);
  const inGround = source ? source.capacity - source.extracted : Infinity;
  return Math.max(0, Math.min(observableCap(observable) - observable.cursor, inGround));
}

function observableCounterText(state: SimState, observable: ObservableEntity): string {
  if (observable.kind === 'interval' && observable.periodTicks === null) return '?';
  return String(remainingOf(state, observable));
}

/** Rasterized past the world container's `MAX_ZOOM`, matching TILE_TEXTURE_RESOLUTION in game-textures.ts. */
const LABEL_RESOLUTION = 3;

function makeLabel(text: string, size: number, color: number, bold = false): Text {
  const label = new Text({
    text,
    resolution: LABEL_RESOLUTION,
    style: {
      fontFamily: 'Chakra Petch, Segoe UI, system-ui, sans-serif',
      fontSize: size,
      fill: color,
      fontWeight: bold ? '700' : '600',
      padding: 4,
      align: 'center',
    },
  });
  label.anchor.set(0.5);
  return label;
}

export const SLOT_LABEL_SIZE = 10;
export const SLOT_LABEL_MIN_SIZE = 6;
export const MACHINE_NAME_SIZE = 13;
export const MACHINE_NAME_MIN_SIZE = 8;
/** Leaves a little air between the longest label and its cell's edges. */
const LABEL_PADDING = 8;
export const LABEL_MAX_WIDTH = CELL_SIZE - LABEL_PADDING;

/**
 * Labels are centred on their own cell with nothing to clip them, so a name too wide at its natural
 * size — `sellSolarPanel()` in a Subscriber slot, `filter()` on a machine — spills across the
 * neighbouring tiles. Shrinking it until it measures inside one cell keeps it readable and contained.
 */
export function cellLabelFontSize(
  text: string,
  max = SLOT_LABEL_SIZE,
  min = SLOT_LABEL_MIN_SIZE,
): number {
  return fitFontSize(text, LABEL_MAX_WIDTH, { min, max });
}

/** Module-scoped so the crater field stays stable across every buildStatic rebuild within a session, but still varies between sessions. */
const SURFACE_SEED = Math.random() * 1000;
const hash2 = createHash2(SURFACE_SEED);

export interface CraterSpec {
  cx: number;
  cy: number;
  r: number;
}

const CRATER_GAP = 4;

export function craterField(width: number, height: number): CraterSpec[] {
  const lattice = 80;
  const accepted: CraterSpec[] = [];
  for (let gy = 0; gy < height / lattice + 1; gy++) {
    for (let gx = 0; gx < width / lattice + 1; gx++) {
      if (hash2(gx, gy) > 0.4) continue;
      const cx = (gx + 0.1 + hash2(gx + 0.5, gy) * 0.8) * lattice;
      const cy = (gy + 0.1 + hash2(gx, gy + 0.5) * 0.8) * lattice;
      if (cx > width || cy > height) continue;
      const r = 5 + hash2(gx + 0.3, gy + 0.7) ** 1.7 * 38;
      const collides = accepted.some(
        (other) => Math.hypot(other.cx - cx, other.cy - cy) < other.r + r + CRATER_GAP,
      );
      if (collides) continue;
      accepted.push({ cx, cy, r });
    }
  }
  return accepted;
}

/**
 * Rim widths are quantised onto this many buckets so every crater sharing a bucket strokes in one
 * call. A continuous `r * 0.16` would mean one stroke per crater, and crater count grows with map
 * area — the difference between a handful of strokes and several hundred on a full-size map.
 */
const CRATER_RIM_WIDTH_BUCKETS = 4;
const CRATER_RIM_MIN_WIDTH = 1.5;
const CRATER_RIM_MAX_WIDTH = 7;

function craterRimWidth(r: number): number {
  const raw = Math.max(CRATER_RIM_MIN_WIDTH, r * 0.16);
  const span = CRATER_RIM_MAX_WIDTH - CRATER_RIM_MIN_WIDTH;
  const bucket = Math.round(((raw - CRATER_RIM_MIN_WIDTH) / span) * (CRATER_RIM_WIDTH_BUCKETS - 1));
  return CRATER_RIM_MIN_WIDTH + (bucket / (CRATER_RIM_WIDTH_BUCKETS - 1)) * span;
}

function drawCraters(g: Graphics, width: number, height: number): void {
  const craters = craterField(width, height);
  if (craters.length === 0) return;

  for (const { cx, cy, r } of craters) g.circle(cx, cy, r);
  g.fill({ color: 0x323234, alpha: 0.3 });

  for (const { cx, cy, r } of craters) g.circle(cx + r * 0.2, cy + r * 0.2, r * 0.72);
  g.fill({ color: 0x282829, alpha: 0.26 });

  const rimStart = Math.PI * 1.05;
  const rimEnd = Math.PI * 1.85;
  const byRimWidth = new Map<number, CraterSpec[]>();
  for (const crater of craters) {
    const rimWidth = craterRimWidth(crater.r);
    const bucket = byRimWidth.get(rimWidth);
    if (bucket) bucket.push(crater);
    else byRimWidth.set(rimWidth, [crater]);
  }
  for (const [rimWidth, bucket] of byRimWidth) {
    for (const { cx, cy, r } of bucket) {
      // Without this moveTo, arc() continues from the Graphics cursor's last position (unlike
      // circle()), drawing a stray line back to the previous crater's rim.
      const rimR = r * 0.94;
      g.moveTo(cx + rimR * Math.cos(rimStart), cy + rimR * Math.sin(rimStart)).arc(
        cx,
        cy,
        rimR,
        rimStart,
        rimEnd,
      );
    }
    g.stroke({ color: 0x6c6c72, width: rimWidth, alpha: 0.32 });
  }
}

interface Speck {
  x: number;
  y: number;
  r: number;
}

function drawGrain(g: Graphics, width: number, height: number): void {
  const lattice = 9;
  // Grain is dense enough that a fill per speck runs to five figures on a full-size map; the two
  // tones are collected and stroked as two batched paths instead.
  const light: Speck[] = [];
  const dark: Speck[] = [];
  for (let gy = 0; gy < height / lattice + 1; gy++) {
    for (let gx = 0; gx < width / lattice + 1; gx++) {
      const roll = hash2(gx + 0.11, gy + 0.37);
      if (roll > 0.22) continue;
      const cx = (gx + hash2(gx + 0.6, gy + 0.2)) * lattice;
      const cy = (gy + hash2(gx + 0.2, gy + 0.6)) * lattice;
      if (cx > width || cy > height) continue;
      const speck = { x: cx, y: cy, r: 0.6 + hash2(gx + 0.8, gy + 0.4) * 0.7 };
      (roll < 0.11 ? light : dark).push(speck);
    }
  }
  if (light.length > 0) {
    for (const { x, y, r } of light) g.circle(x, y, r);
    g.fill({ color: 0x68686c, alpha: 0.28 });
  }
  if (dark.length > 0) {
    for (const { x, y, r } of dark) g.circle(x, y, r);
    g.fill({ color: 0x323234, alpha: 0.2 });
  }
}

// Built from many low-alpha concentric circles rather than Pixi's canvas-backed FillGradient,
// which needs a real 2D context and can't run headlessly in the jsdom test environment.
function drawSurfaceShading(g: Graphics, width: number, height: number): void {
  const focusX = width * 0.12;
  const focusY = height * 0.15;
  const maxRadius = Math.hypot(width, height) * 0.62 * 2;
  const rings = 48;
  for (let ring = rings; ring >= 1; ring--) {
    g.circle(focusX, focusY, maxRadius * (ring / rings)).fill({ color: 0xffffff, alpha: 0.02 });
  }
}

export class WorldRenderer {
  readonly backgroundLayer = new Container();
  readonly gridLayer = new Container();
  readonly entityLayer = new Container();
  readonly glowLayer = new Container();
  readonly packetLayer = new Container();
  readonly overlayLayer = new Container();
  readonly strandedLayer = new Container();

  private readonly packetViews = new Map<PacketId, PacketView>();
  private readonly viewPool: PacketView[] = [];
  private pendingUnsubscribePacketId: PacketId | null = null;
  private readonly highlight: Sprite;
  private readonly ghost: Sprite;
  private readonly selection: Sprite;
  private readonly observableSprites = new Map<number, Sprite>();
  private readonly observableCounters = new Map<EntityId, { label: Text; remaining: number }>();
  private readonly conveyorGlowSprites = new Map<EntityId, Sprite>();
  private baseGlow: Graphics | null = null;
  private baseErrorWash: Graphics | null = null;
  private errored = false;
  private subscriptionCtaLabel: Text | null = null;
  private subscriptionPlugSprite: Sprite | null = null;
  private subscriptionPlugPositions: {
    rest: { x: number; y: number };
    plugged: { x: number; y: number };
  } | null = null;
  private gridBoundsMask: Graphics | null = null;
  private groundSize: GridSize | null = null;
  private blinkClock = 0;

  constructor(
    stage: Container,
    private readonly textures: GameTextures,
  ) {
    stage.addChild(
      this.backgroundLayer,
      this.gridLayer,
      this.entityLayer,
      this.glowLayer,
      this.packetLayer,
      this.overlayLayer,
      this.strandedLayer,
    );
    this.highlight = new Sprite(textures.highlight);
    this.highlight.anchor.set(0.5);
    this.highlight.visible = false;
    this.ghost = new Sprite();
    this.ghost.anchor.set(0.5);
    this.ghost.visible = false;
    this.ghost.alpha = 0.55;
    this.selection = new Sprite(textures.highlight);
    this.selection.anchor.set(0.5);
    this.selection.visible = false;
    this.selection.tint = 0x38bdf8;
    this.selection.alpha = 0.5;
    this.overlayLayer.addChild(this.highlight, this.ghost, this.selection);
  }

  buildStatic(state: SimState): void {
    this.gridLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.entityLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.glowLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.strandedLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.observableSprites.clear();
    this.observableCounters.clear();
    this.conveyorGlowSprites.clear();

    this.drawGroundIfResized(state.grid);
    this.baseGlow = null;
    this.baseErrorWash = null;
    this.errored = false;
    this.subscriptionPlugSprite = null;
    this.subscriptionPlugPositions = null;
    const terminalConveyor = state.base ? findBaseEntryConveyor(state) : danglingConveyor(state);
    if (state.base && state.subscriber) {
      const traceExclude = terminalConveyor
        ? {
            cell: translate(terminalConveyor.position, terminalConveyor.direction),
            dir: oppositeDirection(terminalConveyor.direction),
          }
        : undefined;
      this.drawBaseLayer(state.base, traceExclude);
      this.drawSubscriberColumns(state.base, state.subscriber);
      if (terminalConveyor) this.drawOutlet(terminalConveyor);
    }

    const lanes = conveyorLanes(state);
    const reachable = reachableFromObservables(state);
    for (const conveyor of Object.values(state.conveyors)) {
      const curve = pickConveyorCurve(conveyorInSide(state, conveyor.position), conveyor.direction);
      const isTerminal = terminalConveyor?.id === conveyor.id;
      let tile: Sprite;
      if (curve) {
        const texture = isTerminal ? this.textures.conveyorCurveStub : this.textures.conveyorCurve;
        tile = this.addTile(texture, conveyor.position, curve.rotation);
        tile.scale.x = curve.flip ? -1 : 1;
      } else {
        const texture = isTerminal ? this.textures.conveyorStub : this.textures.conveyor;
        tile = this.addTile(texture, conveyor.position, conveyor.direction);
      }
      if (!reachable.has(conveyor.id)) {
        tile.alpha = STRANDED_ALPHA;
        this.addStrandedMark(conveyor.position);
      }

      const glow = new Sprite(curve ? this.textures.conveyorCurveGlow : this.textures.conveyorGlow);
      glow.anchor.set(0.5);
      const center = cellCenter(conveyor.position);
      glow.position.set(center.x, center.y);
      glow.rotation = directionToRadians(curve ? curve.rotation : conveyor.direction);
      if (curve) glow.scale.x = curve.flip ? -1 : 1;
      glow.tint = LANE_COLORS[lanes[conveyor.id] % LANE_COLORS.length];
      glow.alpha = 0;
      this.glowLayer.addChild(glow);
      this.conveyorGlowSprites.set(conveyor.id, glow);

      if (isTerminal) {
        const inside = cellCenter(translate(conveyor.position, conveyor.direction));
        const unit = { x: (inside.x - center.x) / CELL_SIZE, y: (inside.y - center.y) / CELL_SIZE };
        const plugged = {
          x: center.x + unit.x * PLUG_PRONG_LENGTH,
          y: center.y + unit.y * PLUG_PRONG_LENGTH,
        };
        const plugSprite = this.addPlugOverlay(
          conveyor,
          curve,
          center,
          plugged,
          state.base !== null && state.subscribed,
        );
        if (state.base !== null) {
          this.subscriptionPlugSprite = plugSprite;
          this.subscriptionPlugPositions = { rest: center, plugged };
        }
      }
    }

    this.drawSubscriptionCta(state);
    for (const observable of Object.values(state.observables)) {
      const { outSide } = machinePorts(state, observable.position);
      const sprite = this.addTile(
        this.textures.observable[observable.kind],
        observable.position,
        outSide ?? 'east',
      );
      sprite.tint = state.subscribed ? SUBSCRIBED_TINT : UNSUBSCRIBED_TINT;
      if (observable.kind === 'interval' && observable.periodTicks === null) {
        sprite.alpha = STRANDED_ALPHA;
        this.addStrandedMark(observable.position);
      }
      this.observableSprites.set(observable.id, sprite);
      this.addCaption(CREATION_KINDS[observable.kind].label, observable.position, 0xbfdbfe);
      this.addObservableCounter(state, observable);
    }
    this.drawSignalWires(state);
    for (const subject of Object.values(state.subjects)) {
      this.addTile(this.textures.subject, subject.position);
      this.addCaption(SUBJECT_DEF.label, subject.position, 0xbae6fd);
      const center = cellCenter(subject.position);
      const name = makeLabel(subject.name, 11, SUBJECT_NAME_COLOR, true);
      name.position.set(center.x, center.y - 9);
      this.entityLayer.addChild(name);
    }
    for (const source of state.sources) {
      if (findEntityAt(state, source.position)) continue;
      const hasByproduct = source.yields.length > 1;
      this.addTile(
        hasByproduct ? this.textures.sourceByproduct : this.textures.source,
        source.position,
      );
      this.addSourceYieldBadge(source.position, source.yields);
    }
    for (const machine of Object.values(state.machines)) {
      const { outSide } = machinePorts(state, machine.position);
      const tile = this.addTile(
        this.textures.machine[machine.kind],
        machine.position,
        outSide ?? 'east',
      );
      if (!reachable.has(machine.id) || !isConfigured(machine) || hasUnwiredInput(state, machine)) {
        tile.alpha = STRANDED_ALPHA;
        this.addStrandedMark(machine.position);
      }
      const [nameText, subText] = machineTileRows(machine, listenedChannelName(state, machine));
      const center = cellCenter(machine.position);
      const name = makeLabel(
        nameText,
        cellLabelFontSize(nameText, MACHINE_NAME_SIZE, MACHINE_NAME_MIN_SIZE),
        MACHINE_LABEL_COLOR,
        true,
      );
      name.position.set(center.x, center.y - 5);
      const sub = makeLabel(
        subText,
        cellLabelFontSize(subText),
        isConfigured(machine) ? MACHINE_SUB_LABEL_COLOR : MACHINE_UNCONFIGURED_LABEL_COLOR,
      );
      sub.position.set(center.x, center.y + 9);
      this.entityLayer.addChild(name, sub);
    }

    this.updateGlowPower(state);
  }

  /** Marks the packet that completed a `take(n)` so its view grows a neon outline for the rest of its trip; {@link setSubscribed} holds off on the "unsubscribed" visuals until that packet actually despawns at the subscriber. */
  private markCompleting(packetId: PacketId): void {
    this.pendingUnsubscribePacketId = packetId;
    const view = this.packetViews.get(packetId);
    if (view) view.outline.visible = true;
  }

  private clearCompleting(): void {
    if (this.pendingUnsubscribePacketId === null) return;
    const view = this.packetViews.get(this.pendingUnsubscribePacketId);
    if (view) view.outline.visible = false;
    this.pendingUnsubscribePacketId = null;
  }

  /**
   * Washes the whole subscription box red for as long as an unhandled throw has it torn down. The
   * teardown itself is indistinguishable from a hand-pulled plug on the board, so without this the
   * only thing marking a dead rig apart from an idle one is a line in the code panel.
   */
  private setErrored(errored: boolean): void {
    this.errored = errored;
    if (this.baseErrorWash) this.baseErrorWash.visible = errored;
  }

  setSubscribed(state: SimState, subscribed: boolean): void {
    if (subscribed) {
      this.setErrored(false);
      this.clearCompleting();
    } else if (this.pendingUnsubscribePacketId !== null) return;
    for (const [observableId, sprite] of this.observableSprites) {
      sprite.tint = subscribed ? SUBSCRIBED_TINT : UNSUBSCRIBED_TINT;
      const observable = state.observables[observableId];
      if (observable) this.updateObservableCounter(state, observable);
    }
    this.updateGlowPower(state);
    this.updateSubscriptionCtaLabel(subscribed);
    if (this.subscriptionPlugSprite) {
      this.subscriptionPlugSprite.texture = subscribed
        ? this.textures.conveyorPlugPlugged
        : this.textures.conveyorPlug;
      const pos = subscribed
        ? this.subscriptionPlugPositions?.plugged
        : this.subscriptionPlugPositions?.rest;
      if (pos) this.subscriptionPlugSprite.position.set(pos.x, pos.y);
    }
  }

  private updateGlowPower(state: SimState): void {
    const powered = poweredConveyors(state);
    for (const [conveyorId, sprite] of this.conveyorGlowSprites) {
      sprite.alpha = powered.has(conveyorId) ? GLOW_ALPHA : 0;
    }
    if (this.baseGlow) this.baseGlow.alpha = isBasePowered(state) ? 1 : 0;
  }

  applyEvents(state: SimState, events: SimEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'packetSpawned': {
          this.spawn(event.packetId, event.material, event.position);
          const ref = findEntityAt(state, event.position);
          if (ref?.kind === 'observable') {
            this.updateObservableCounter(state, state.observables[ref.id]);
          }
          break;
        }
        case 'packetMoved':
          this.move(event.packetId, event.position);
          break;
        case 'packetTransformed':
          this.transform(event.packetId, event.material);
          break;
        case 'packetDespawned':
          if (event.packetId === this.pendingUnsubscribePacketId) {
            this.pendingUnsubscribePacketId = null;
            this.setSubscribed(state, false);
          }
          this.despawn(event.packetId);
          break;
        case 'observableUnsubscribed':
          if (event.packetId === undefined) this.setSubscribed(state, false);
          else this.markCompleting(event.packetId);
          break;
        case 'subscriptionErrored':
          this.setErrored(true);
          break;
      }
    }
  }

  update(deltaMS: number): void {
    for (const [packetId, view] of this.packetViews) {
      if (view.progress < 1) {
        view.progress = Math.min(1, view.progress + deltaMS / TICK_MS);
      }
      const eased = 1 - (1 - view.progress) * (1 - view.progress);
      view.root.position.set(
        view.fx + (view.tx - view.fx) * eased,
        view.fy + (view.ty - view.fy) * eased,
      );

      view.scale += (view.scaleTarget - view.scale) * Math.min(1, deltaMS / 60);
      view.pulse = Math.max(0, view.pulse - deltaMS / 250);
      view.root.scale.set(view.scale * (1 + view.pulse * 0.4));

      if (view.despawning && view.scale < 0.05) {
        this.release(packetId, view);
      }
    }

    this.blinkClock += deltaMS;
    const blinkOn = Math.floor(this.blinkClock / COUNTER_BLINK_MS) % 2 === 0;
    for (const counter of this.observableCounters.values()) {
      const depleted = counter.remaining <= 0;
      counter.label.tint = depleted ? COUNTER_EMPTY_COLOR : COUNTER_COLOR;
      counter.label.visible = !depleted || blinkOn;
    }
  }

  setPreview(preview: Preview | null): void {
    if (!preview) {
      this.highlight.visible = false;
      this.ghost.visible = false;
      return;
    }
    const center = cellCenter(preview.pos);
    this.highlight.visible = true;
    this.highlight.position.set(center.x, center.y);

    if (preview.kind === 'hover') {
      this.highlight.tint = 0xffffff;
      this.highlight.alpha = 0.08;
      this.ghost.visible = false;
      return;
    }
    if (preview.kind === 'erase') {
      this.highlight.tint = preview.valid ? 0xef4444 : 0xffffff;
      this.highlight.alpha = preview.valid ? 0.35 : 0.08;
      this.ghost.visible = false;
      return;
    }
    this.highlight.tint = preview.valid ? 0x22c55e : 0xef4444;
    this.highlight.alpha = 0.25;
    this.ghost.visible = true;
    if (preview.omnidirectional) {
      this.ghost.texture = this.textures.omnidirectionalGhost;
      this.ghost.rotation = 0;
    } else {
      this.ghost.texture = this.ghostTexture(preview.tool);
      this.ghost.rotation = directionToRadians(preview.direction);
    }
    this.ghost.position.set(center.x, center.y);
    this.ghost.tint = preview.valid ? 0xffffff : 0xfca5a5;
  }

  setSelection(pos: GridPos | null): void {
    if (!pos) {
      this.selection.visible = false;
      return;
    }
    const center = cellCenter(pos);
    this.selection.visible = true;
    this.selection.position.set(center.x, center.y);
  }

  /**
   * The ground is a pure function of the map's dimensions, and rebuilding it is by far the most
   * expensive thing `buildStatic` does — at the full map its grain alone is some 15,000 specks,
   * tessellating to a quarter of a million vertices. `buildStatic` runs on every placement, and a
   * pipe drag is one placement per cell crossed, so redrawing terrain that cannot have changed is
   * what makes laying pipe stutter. It lives in its own layer for exactly that reason: the layer
   * `buildStatic` clears is `gridLayer`, and the ground is not in it.
   */
  private drawGroundIfResized(grid: GridSize): void {
    if (this.groundSize?.width === grid.width && this.groundSize.height === grid.height) return;

    this.backgroundLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.backgroundLayer.addChild(this.drawGround(grid));
    this.groundSize = { ...grid };
  }

  private drawGround(grid: GridSize): Graphics {
    const g = new Graphics();
    const { width, height } = grid;
    const pixelWidth = width * CELL_SIZE;
    const pixelHeight = height * CELL_SIZE;

    // One fill for the ground, one for the checker's light squares on top. A fill per cell is what
    // the small starting map could afford and a full-size one cannot.
    g.rect(0, 0, pixelWidth, pixelHeight).fill({ color: 0x78787e });
    for (let y = 0; y < height; y++) {
      for (let x = y % 2; x < width; x += 2) {
        g.rect(x * CELL_SIZE, y * CELL_SIZE, CELL_SIZE, CELL_SIZE);
      }
    }
    g.fill({ color: 0x74747a });

    drawCraters(g, pixelWidth, pixelHeight);
    drawGrain(g, pixelWidth, pixelHeight);
    drawSurfaceShading(g, pixelWidth, pixelHeight);

    for (let x = 0; x <= width; x++) {
      g.moveTo(x * CELL_SIZE, 0).lineTo(x * CELL_SIZE, pixelHeight);
    }
    for (let y = 0; y <= height; y++) {
      g.moveTo(0, y * CELL_SIZE).lineTo(pixelWidth, y * CELL_SIZE);
    }
    g.stroke({ color: 0x444448, width: 1 });

    g.rect(0, 0, pixelWidth, pixelHeight).stroke({ color: 0x6c6c72, width: 2 });

    // Craters/shading are drawn as plain unclipped shapes and can extend past a cell near the
    // grid's edge (or, for the shading, well past it by design) — mask them to the play field's
    // exact bounds so nothing bleeds into the surrounding void. The mask must actually be in the
    // scene graph (not just referenced via .mask) to get a correct transform; added ahead of `g`
    // in the same layer, it stays fully hidden under g's own opaque fill either way.
    const mask = new Graphics().rect(0, 0, width * CELL_SIZE, height * CELL_SIZE).fill(0xffffff);
    this.backgroundLayer.addChild(mask);
    g.mask = mask;
    // Reused below to clip the base's halo/traces to the same bounds, so nothing they draw can
    // bleed past the play field either — the mask stays invisible either way, hidden under `g`.
    this.gridBoundsMask = mask;
    return g;
  }

  /** Shared pixel geometry for the hull's outer wall — reused by anything drawn inside it, so it lines up with the wall's actual footprint instead of guessing at it separately. */
  private hullGeometry(rect: GridRect): {
    x0: number;
    y0: number;
    width: number;
    height: number;
    radius: number;
  } {
    const x0 = rect.min.x * CELL_SIZE;
    const y0 = rect.min.y * CELL_SIZE;
    const width = (rect.max.x - rect.min.x + 1) * CELL_SIZE;
    const height = (rect.max.y - rect.min.y + 1) * CELL_SIZE;
    const radius = Math.min(26, width / 2 - 6, height / 2 - 6);
    return { x0, y0, width, height, radius };
  }

  private drawBaseLayer(rect: GridRect, traceExclude?: { cell: GridPos; dir: Direction }): void {
    const { x0, y0, width, height, radius } = this.hullGeometry(rect);

    // The halo and the pins that poke into the buffer ring can reach past the play field's edge
    // when the base sits flush against it — clip both to the grid bounds (reusing the same mask
    // drawGround already set up) so nothing bleeds into the surrounding void.
    const clip = this.gridBoundsMask;

    // Always-on, dim — the buffer ring's only geometry, so pipes can dock at any cell in it.
    const halo = new Graphics();
    halo
      .roundRect(x0, y0, width, height, radius)
      .stroke({ color: HULL_WALL, width: 34, alpha: 0.12 });
    halo
      .roundRect(x0, y0, width, height, radius)
      .stroke({ color: HULL_WALL, width: 16, alpha: 0.18 });
    if (clip) halo.mask = clip;
    this.gridLayer.addChild(halo);

    const g = new Graphics();
    g.roundRect(x0, y0, width, height, radius).fill({ color: HULL_FLOOR });
    g.roundRect(x0 + 8, y0 + 8, width - 16, height - 16, Math.max(radius - 6, 4)).stroke({
      color: HULL_SEAM,
      width: 1.5,
      alpha: 0.5,
    });

    const pxPerSub = CELL_SIZE / TRACE_SUBDIVISIONS;
    for (const trace of generateBaseTraces(rect, traceExclude)) {
      const [start, ...rest] = trace.points;
      g.moveTo(start.x * pxPerSub, start.y * pxPerSub);
      for (const point of rest) g.lineTo(point.x * pxPerSub, point.y * pxPerSub);
      g.stroke({ color: BUS_COLOR, width: 3, alpha: 0.8 });

      const pad = trace.points[trace.points.length - 1];
      const padSize = 6;
      g.roundRect(
        pad.x * pxPerSub - padSize / 2,
        pad.y * pxPerSub - padSize / 2,
        padSize,
        padSize,
        1.5,
      ).fill({ color: BUS_PAD_COLOR });
    }

    g.roundRect(x0, y0, width, height, radius).stroke({ color: HULL_WALL, width: 6, alpha: 1 });
    if (clip) g.mask = clip;
    this.gridLayer.addChild(g);

    const glow = new Graphics();
    glow
      .roundRect(x0, y0, width, height, radius)
      .stroke({ color: HULL_WALL, width: 12, alpha: 0.35 });
    glow
      .roundRect(x0, y0, width, height, radius)
      .stroke({ color: 0xecfeff, width: 5, alpha: 0.95 });
    glow.alpha = 0;
    glow.label = BASE_GLOW_LABEL;
    this.glowLayer.addChild(glow);
    this.baseGlow = glow;

    const wash = new Graphics();
    wash.roundRect(x0, y0, width, height, radius).fill({ color: HULL_ERROR_COLOR, alpha: 0.3 });
    wash.roundRect(x0, y0, width, height, radius).stroke({ color: HULL_ERROR_COLOR, width: 6 });
    wash.label = BASE_ERROR_LABEL;
    wash.visible = this.errored;
    if (clip) wash.mask = clip;
    this.glowLayer.addChild(wash);
    this.baseErrorWash = wash;

    const label = makeLabel('subscription', 11, HULL_SEAM, true);
    label.position.set(x0 + width / 2, y0 - 9);
    this.gridLayer.addChild(label);
  }

  /**
   * A dark receptacle set into the hull wall, exactly where the entry conveyor's cut cable meets
   * it — the socket the plug (see `addPlugOverlay`) visually seats into, whether or not a
   * subscription is actually active. Positioned at the wall line itself (the midpoint between the
   * entry conveyor's own cell and the first cell inside the box), so it reads as mounted on the
   * wall rather than floating in the buffer ring.
   */
  private drawOutlet(entry: ConveyorEntity): void {
    const outside = cellCenter(entry.position);
    const inside = cellCenter(translate(entry.position, entry.direction));
    const socket = new Graphics();
    socket.roundRect(-6, -10, 12, 20, 2).fill({ color: HULL_WALL });
    socket.rect(-5, -7, 8, 4).fill({ color: HULL_SEAM });
    socket.rect(-5, 3, 8, 4).fill({ color: HULL_SEAM });
    socket.position.set((outside.x + inside.x) / 2, (outside.y + inside.y) / 2);
    socket.rotation = directionToRadians(entry.direction);
    this.gridLayer.addChild(socket);
  }

  private ghostTexture(tool: 'conveyor' | BuildKind): GameTextures['conveyor'] {
    if (tool === 'conveyor') return this.textures.conveyor;
    if (tool === 'subject') return this.textures.subject;
    if (isCreationKind(tool)) return this.textures.observable[tool];
    return this.textures.machine[tool];
  }

  private addTile(texture: GameTextures['conveyor'], pos: GridPos, direction?: Direction): Sprite {
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    const center = cellCenter(pos);
    sprite.position.set(center.x, center.y);
    if (direction) sprite.rotation = directionToRadians(direction);
    this.entityLayer.addChild(sprite);
    return sprite;
  }

  /** Discreet marker for a conveyor/machine with no physical path to an observable — see {@link reachableFromObservables}. */
  private addStrandedMark(pos: GridPos): void {
    const center = cellCenter(pos);
    const cx = center.x + CELL_SIZE * 0.32;
    const cy = center.y - CELL_SIZE * 0.32; // top-right corner — clear of center labels/badges
    const r = 5;
    const mark = new Graphics()
      .moveTo(cx - r, cy - r)
      .lineTo(cx + r, cy + r)
      .moveTo(cx + r, cy - r)
      .lineTo(cx - r, cy + r)
      .stroke({ color: STRANDED_MARK_COLOR, width: 2, alpha: 0.9 });
    this.strandedLayer.addChild(mark);
  }

  /**
   * The one link on the board that is not a belt: a publisher and its channel are joined by identity,
   * not adjacency, so the wire is drawn dashed and straight across whatever lies between them —
   * deliberately unlike a conveyor, since nothing physical travels along it.
   */
  private drawSignalWires(state: SimState): void {
    for (const observable of Object.values(state.observables)) {
      const subject =
        observable.completesTo === null ? undefined : state.subjects[observable.completesTo];
      if (!subject) continue;

      const from = cellCenter(observable.position);
      const to = cellCenter(subject.position);
      const wire = new Graphics();
      const span = Math.hypot(to.x - from.x, to.y - from.y);
      const step = { x: (to.x - from.x) / span, y: (to.y - from.y) / span };
      for (let along = 0; along + SIGNAL_DASH_LENGTH < span; along += SIGNAL_DASH_PITCH) {
        wire
          .moveTo(from.x + step.x * along, from.y + step.y * along)
          .lineTo(
            from.x + step.x * (along + SIGNAL_DASH_LENGTH),
            from.y + step.y * (along + SIGNAL_DASH_LENGTH),
          );
      }
      wire.stroke({ width: 2, color: SIGNAL_WIRE_COLOR, alpha: subject.fired ? 0.95 : 0.4 });
      this.entityLayer.addChild(wire);
    }
  }

  private addCaption(text: string, pos: GridPos, color: number, yOffset = 13): void {
    const caption = makeLabel(text, cellLabelFontSize(text, 9), color);
    const center = cellCenter(pos);
    caption.position.set(center.x, center.y + yOffset);
    this.entityLayer.addChild(caption);
  }

  /** Sits in the gap between the tile's own bracket/paren/clock glyphs (see shapes.ts's `drawObservableTile`), not floating above the tile. */
  private addObservableCounter(state: SimState, observable: ObservableEntity): void {
    const label = makeLabel(observableCounterText(state, observable), 10, COUNTER_COLOR, true);
    const center = cellCenter(observable.position);
    label.position.set(center.x, center.y);
    this.entityLayer.addChild(label);
    this.observableCounters.set(observable.id, {
      label,
      remaining: remainingOf(state, observable),
    });
  }

  private updateObservableCounter(state: SimState, observable: ObservableEntity): void {
    const counter = this.observableCounters.get(observable.id);
    if (!counter) return;
    counter.remaining = remainingOf(state, observable);
    counter.label.text = observableCounterText(state, observable);
  }

  /**
   * Caps the "pipe terminal" conveyor's cut-short cable (its stub texture, no arrow) with a
   * plug/outlet glyph, same rotation. Unplugged, it rests at the stub tile's own center, dangling
   * short of the wall; once actually subscribed it advances by exactly its own prong length (see
   * `PLUG_PRONG_LENGTH`) instead of just recoloring in place. Returns the sprite so the caller can
   * keep it live-updatable.
   */
  private addPlugOverlay(
    conveyor: ConveyorEntity,
    curve: CurveOrientation | undefined,
    rest: { x: number; y: number },
    pluggedPos: { x: number; y: number },
    plugged: boolean,
  ): Sprite {
    const plug = new Sprite(
      plugged ? this.textures.conveyorPlugPlugged : this.textures.conveyorPlug,
    );
    plug.anchor.set(0.5);
    const pos = plugged ? pluggedPos : rest;
    plug.position.set(pos.x, pos.y);
    plug.rotation = directionToRadians(curve ? curve.rotation : conveyor.direction);
    if (curve) plug.scale.x = curve.flip ? -1 : 1;
    this.entityLayer.addChild(plug);
    return plug;
  }

  /**
   * The subscription CTA: "+ set up subscription" on the empty cell a dangling pipe points into,
   * pre-placement, or "sub" / "unsub" on the base's entry conveyor once the Subscriber exists.
   * Called unconditionally (unlike the box itself), since the pre-placement CTA has to render
   * before either the base or the Subscriber exist.
   */
  private drawSubscriptionCta(state: SimState): void {
    this.subscriptionCtaLabel = null;
    if (state.base === null) {
      const pos = danglingConveyorTarget(state);
      if (!pos) return;
      const affordable = state.economy.cash >= SUBSCRIBER_COST;
      const alpha = affordable ? 1 : 0.55;
      const center = cellCenter(pos);
      const border = drawDashedRoundedRect(CELL_SIZE - 6, CELL_SIZE - 6, 8, 4, 3, {
        color: CTA_COLOR,
        width: 1.5,
      });
      border.alpha = alpha;
      border.position.set(center.x, center.y);
      this.gridLayer.addChild(border);
      const plus = makeLabel('+', 16, CTA_COLOR, true);
      plus.alpha = alpha;
      plus.position.set(center.x, center.y - 8);
      this.gridLayer.addChild(plus);
      const caption = makeLabel('set up\nsubscription', 6, CTA_COLOR, true);
      caption.alpha = alpha;
      caption.position.set(center.x, center.y + 12);
      this.gridLayer.addChild(caption);
      return;
    }
    const entry = findBaseEntryConveyor(state);
    if (!entry) return;
    const center = cellCenter(entry.position);
    const label = makeLabel('', 10, 0xffffff, true);
    label.position.set(center.x, center.y + 15);
    this.entityLayer.addChild(label);
    this.subscriptionCtaLabel = label;
    this.updateSubscriptionCtaLabel(state.subscribed);
  }

  /** Refreshes the "sub"/"unsub" CTA in place — subscribing fires no layout change, so no rebuild. */
  private updateSubscriptionCtaLabel(subscribed: boolean): void {
    const label = this.subscriptionCtaLabel;
    if (!label) return;
    label.text = subscribed ? 'unsub' : 'sub';
    label.style.fill = subscribed ? 0xef4444 : 0x3b82f6;
  }

  /**
   * Colors every revealed column's cells (green/red/blue for next/error/complete), stamping a
   * function's name into each filled slot and a clickable "+" into each column's own next-empty
   * one. Revealing further columns, or growing the subscription taller, is a wall-drag gesture on the
   * subscription's own border (see pixi-app.ts) rather than anything drawn here.
   */
  private drawSubscriberColumns(rect: GridRect, box: Subscription): void {
    const displayedColumns = SUBSCRIBER_COLUMNS.filter((c) => box.revealedColumns.includes(c));
    const { revealAxis, anchor, sign, capacityAxis } = subscriberLayout(box, rect);
    const capacityExtent = rect.max[capacityAxis] - rect.min[capacityAxis] + 1;

    // Each cell's color wash is a plain square, which would poke past the hull's rounded corners
    // at the box's own edges — clip the whole set to the wall's inner face instead of the wall's
    // own outer path (the wall stroke straddles that path, so its visible inner edge sits a bit
    // further in).
    const { x0, y0, width: hullWidth, height: hullHeight, radius } = this.hullGeometry(rect);
    const wallHalfWidth = 3;
    const washMask = new Graphics()
      .roundRect(
        x0 + wallHalfWidth,
        y0 + wallHalfWidth,
        hullWidth - wallHalfWidth * 2,
        hullHeight - wallHalfWidth * 2,
        Math.max(radius - wallHalfWidth, 2),
      )
      .fill({ color: 0xffffff, alpha: 0 });
    this.gridLayer.addChild(washMask);
    const washLayer = new Container();
    washLayer.mask = washMask;
    this.gridLayer.addChild(washLayer);

    displayedColumns.forEach((column, columnIndex) => {
      const revealCoord = anchor + columnIndex * sign;
      for (let capacityIndex = 0; capacityIndex < capacityExtent; capacityIndex++) {
        const capacityCoord = rect.min[capacityAxis] + capacityIndex;
        const pos =
          revealAxis === 'x'
            ? { x: revealCoord, y: capacityCoord }
            : { x: capacityCoord, y: revealCoord };
        this.drawSubscriberSlot(
          washLayer,
          column,
          pos,
          subscriberSlotState(box, column, capacityIndex),
          box.functions[column][capacityIndex],
        );
      }
    });
  }

  private drawSubscriberSlot(
    washLayer: Container,
    column: SubscriberColumn,
    pos: GridPos,
    slot: SubscriberSlotState,
    fn: SubscriberFunctionKind | undefined,
  ): void {
    if (slot === 'blank') return;
    const tint = COLUMN_TINT[column];
    const center = cellCenter(pos);
    const wash = new Graphics();
    wash
      .rect(pos.x * CELL_SIZE, pos.y * CELL_SIZE, CELL_SIZE, CELL_SIZE)
      .fill({ color: tint, alpha: 0.22 });
    washLayer.addChild(wash);
    const text = slot === 'filled' && fn ? sellMethodTileLabel(fn) : null;
    const label = text
      ? makeLabel(text, cellLabelFontSize(text), 0x0f172a, true)
      : makeLabel('+', 18, tint, true);
    label.position.set(center.x, center.y);
    this.gridLayer.addChild(label);
  }

  private addSourceYieldBadge(pos: GridPos, yields: SourceYield[]): void {
    const center = cellCenter(pos);
    const total = yields.reduce((sum, y) => sum + y.weight, 0);
    const rowHeight = 12;
    const baseY = center.y + 13 - ((yields.length - 1) * rowHeight) / 2;
    yields.forEach(({ material, weight }, i) => {
      const y = baseY + i * rowHeight;
      const iconX = center.x - 12;
      const r = 8;
      const ball = new Graphics();
      ball.circle(iconX, y, r).fill({ color: 0x0b0b14, alpha: 0.9 });
      ball.circle(iconX, y, r * 0.92).fill({ color: MATERIALS[material].color });
      ball.circle(iconX - r * 0.35, y - r * 0.35, r * 0.35).fill({ color: 0xffffff, alpha: 0.55 });
      this.entityLayer.addChild(ball);

      const letter = makeLabel(MATERIALS[material].shortLabel, 6, 0x08131f, true);
      letter.position.set(iconX, y);
      this.entityLayer.addChild(letter);

      const text =
        yields.length > 1 ? `${Math.round((weight / total) * 100)}%` : MATERIALS[material].label;
      const countLabel = makeLabel(text, 10, 0xecfeff, true);
      countLabel.anchor.set(0, 0.5);
      countLabel.position.set(center.x, y);
      this.entityLayer.addChild(countLabel);
    });
  }

  private spawn(packetId: PacketId, material: PacketMaterial, pos: GridPos): void {
    const view = this.viewPool.pop() ?? this.createView();
    const center = cellCenter(pos);
    view.body.texture = this.textures.packet;
    view.body.tint = packetTint(material);
    view.label.text = packetLabel(material);
    view.fx = view.tx = center.x;
    view.fy = view.ty = center.y;
    view.progress = 1;
    view.scale = 0;
    view.scaleTarget = 1;
    view.pulse = 0;
    view.despawning = false;
    view.outline.visible = false;
    view.root.position.set(center.x, center.y);
    view.root.scale.set(0);
    view.root.visible = true;
    this.packetViews.set(packetId, view);
  }

  private move(packetId: PacketId, pos: GridPos): void {
    const view = this.packetViews.get(packetId);
    if (!view) return;
    const center = cellCenter(pos);
    view.fx = view.root.position.x;
    view.fy = view.root.position.y;
    view.tx = center.x;
    view.ty = center.y;
    view.progress = 0;
  }

  private transform(packetId: PacketId, material: PacketMaterial): void {
    const view = this.packetViews.get(packetId);
    if (!view) return;
    view.body.tint = packetTint(material);
    view.label.text = packetLabel(material);
    view.pulse = 1;
  }

  private despawn(packetId: PacketId): void {
    const view = this.packetViews.get(packetId);
    if (!view) return;
    view.despawning = true;
    view.scaleTarget = 0;
  }

  private release(packetId: PacketId, view: PacketView): void {
    view.root.visible = false;
    this.packetViews.delete(packetId);
    this.viewPool.push(view);
  }

  clearPackets(): void {
    for (const [packetId, view] of this.packetViews) this.release(packetId, view);
  }

  private createView(): PacketView {
    const root = new Container();
    const outline = new Graphics();
    const half = COMPLETION_OUTLINE_HALF;
    outline
      .poly([0, -half, half, 0, 0, half, -half, 0])
      .stroke({ width: 3, color: COMPLETION_OUTLINE_COLOR, alpha: 0.9 });
    outline.visible = false;
    const body = new Sprite();
    body.anchor.set(0.5);
    const label = makeLabel('', 10, 0x08131f, true);
    root.addChild(outline, body, label);
    this.packetLayer.addChild(root);
    return {
      root,
      body,
      label,
      outline,
      fx: 0,
      fy: 0,
      tx: 0,
      ty: 0,
      progress: 1,
      scale: 1,
      scaleTarget: 1,
      pulse: 0,
      despawning: false,
    };
  }
}
