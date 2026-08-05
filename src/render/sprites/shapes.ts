import { Graphics } from 'pixi.js';
import type { MachineKind } from '@sim/core/entities';
import type { CreationKind } from '@sim/content/creation-kinds';

export const CELL_SIZE = 48;

export function drawPacketShape(): Graphics {
  const g = new Graphics();
  g.circle(0, 0, 12).fill({ color: 0x0b0b14, alpha: 0.9 });
  g.circle(0, 0, 11).fill({ color: 0xffffff });
  g.circle(-4, -4, 4).fill({ color: 0xffffff, alpha: 0.55 });
  return g;
}

function rotatePoint(x: number, y: number, angle: number): [number, number] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [x * cos - y * sin, x * sin + y * cos];
}

function drawArrow(g: Graphics, x: number, y: number, angle: number, color: number): Graphics {
  const base: [number, number][] = [
    [-5, -5],
    [5, 0],
    [-5, 5],
  ];
  const points = base.flatMap(([px, py]) => {
    const [rx, ry] = rotatePoint(px, py, angle);
    return [x + rx, y + ry];
  });
  return g.poly(points).fill({ color });
}

/** Matches the observable (`of`/`from`) tiles' own body color, so an unpowered pipe reads as part of the same "observable" family rather than a distinct rail material. */
const RAIL = { color: 0x334155, width: 4 };
/** The arrow reads as part of the rail itself, not a separate decoration painted on top of it. */
const ARROW_COLOR = RAIL.color;
/** The plug is the pipe's own cut end, so it shares the rail's color rather than looking like a separate material. */
const PLUG_COLOR = RAIL.color;

/**
 * Pixi's `generateTexture` crops to each Graphics object's own bounds, then `anchor(0.5)` centers
 * on that crop — so a rail and its glow only align if both crop to identical bounds. This
 * invisible square pins every rail/glow shape to the same fixed box regardless of which sides it
 * touches.
 */
const BOUNDS_PIN = 40;
function pinBounds(g: Graphics): Graphics {
  return g
    .rect(-BOUNDS_PIN, -BOUNDS_PIN, BOUNDS_PIN * 2, BOUNDS_PIN * 2)
    .fill({ color: 0x15151f, alpha: 0 });
}

/** Centered exactly on the tile's own edge, so the arrowhead straddles the border — half in this tile, half in the next. */
const ARROW_REACH = 26;

/**
 * Exported so the stub's cut end can be asserted directly via `containsPoint` — testing through
 * {@link drawConveyorStubTile} itself would just hit its invisible full-tile hit-area rect (see
 * {@link curveRailPath}'s equivalent doc).
 */
export function straightRailPath(g: Graphics, end: number): Graphics {
  return g.moveTo(-24, 0).lineTo(end, 0);
}

export function drawConveyorTile(): Graphics {
  const g = new Graphics();
  pinBounds(g);
  straightRailPath(g, 24).stroke(RAIL);
  drawArrow(g, ARROW_REACH, 0, 0, ARROW_COLOR);
  return g;
}

/**
 * How far past the tile's own center the stub's rail reaches. The plug (see `drawPlugBody`) sits
 * either at the center (unplugged) or advanced by `PLUG_PRONG_LENGTH` (plugged in) — this reach
 * has to fall under the plug's head in *both* positions, or plugging in slides the head clear of
 * the rail's cut end and uncovers a bare gap.
 */
export const STUB_RAIL_REACH = 6;

/** The same rail, cut off short — no arrow. Used for a dangling pipe's terminal segment, where a plug caps the cut end instead of the pipe continuing. */
export function drawConveyorStubTile(): Graphics {
  const g = new Graphics();
  pinBounds(g);
  straightRailPath(g, STUB_RAIL_REACH).stroke(RAIL);
  return g;
}

/**
 * Exported so the path can be asserted directly via `containsPoint` — testing through
 * {@link drawConveyorCurveTile} itself would just hit its invisible full-tile hit-area rect.
 */
export function curveRailPath(g: Graphics): Graphics {
  return g.moveTo(-24, 0).lineTo(0, 0).lineTo(0, 24);
}

/**
 * Baked for the single case "enters from the west edge, exits the south edge". Every other turn
 * is this same texture rotated in 90° steps and, for the opposite chirality, mirrored on x — see
 * world-renderer.ts's curve-orientation lookup.
 */
export function drawConveyorCurveTile(): Graphics {
  const g = new Graphics();
  pinBounds(g);
  curveRailPath(g).stroke(RAIL);
  drawArrow(g, 0, ARROW_REACH, Math.PI / 2, ARROW_COLOR);
  return g;
}

export function drawConveyorCurveStubTile(): Graphics {
  const g = new Graphics();
  pinBounds(g);
  curveRailPath(g).stroke(RAIL);
  return g;
}

/**
 * How far the prongs stick out past the plug's head — also how far `world-renderer.ts` advances
 * the plug sprite toward the outlet once subscribed, so it visually seats by exactly its own
 * prong length rather than jumping all the way to the wall.
 */
export const PLUG_PRONG_LENGTH = 9;

const PLUG_HEAD_RIGHT_EDGE = 8;

function drawPlugHead(g: Graphics): void {
  g.roundRect(-4, -9, 12, 18, 3).fill({ color: PLUG_COLOR });
}

/** Flush against the head's own right edge, aimed at the outlet on the Subscriber's wall (see world-renderer.ts's `drawOutlet`). */
function drawPlugProngs(g: Graphics): void {
  g.rect(PLUG_HEAD_RIGHT_EDGE, -7, PLUG_PRONG_LENGTH, 4).fill({ color: PLUG_COLOR });
  g.rect(PLUG_HEAD_RIGHT_EDGE, 3, PLUG_PRONG_LENGTH, 4).fill({ color: PLUG_COLOR });
}

function drawPlugBody(g: Graphics): void {
  drawPlugHead(g);
  drawPlugProngs(g);
}

/**
 * The universal power glyph — a broken ring with a vertical line through the gap. Exported so its
 * geometry can be asserted directly via `containsPoint`, without `drawConveyorPlugTile`'s
 * `pinBounds` full-tile hit rect masking it (see `curveRailPath`'s doc comment for the same
 * pattern).
 */
export function drawPowerSymbol(g: Graphics, cx: number, cy: number, color: number): void {
  const r = 4.5;
  const gapHalfAngle = Math.PI / 3.2;
  const top = -Math.PI / 2;
  g.arc(cx, cy, r, top + gapHalfAngle, top - gapHalfAngle + Math.PI * 2).stroke({
    color,
    width: 1.6,
  });
  g.moveTo(cx, cy - r - 2)
    .lineTo(cx, cy)
    .stroke({ color, width: 1.6 });
}

const POWER_OFF_COLOR = 0x8a7550;
const POWER_ON_COLOR = 0x4ade80;

/**
 * An outlet/plug glyph, facing east by convention — overlaid on the cut end of whichever conveyor
 * tile's stub texture (straight or curved) is the "pipe terminal", then rotated to match that
 * conveyor's own direction the same way its arrow normally would be. Its power symbol is dim while
 * nothing is actually subscribed yet.
 */
export function drawConveyorPlugTile(): Graphics {
  const g = new Graphics();
  pinBounds(g);
  drawPlugBody(g);
  drawPowerSymbol(g, 1, 0, POWER_OFF_COLOR);
  return g;
}

export function drawConveyorPlugPluggedTile(): Graphics {
  const g = new Graphics();
  pinBounds(g);
  drawPlugBody(g);
  drawPowerSymbol(g, 1, 0, POWER_ON_COLOR);
  return g;
}

/**
 * Shared footprint for every squarish operator tile (machines, observables, sources, and the
 * highlight/selection overlays that sit on top of them) — pulled from one place so none of them
 * can drift to a different size and stop reading as the same kind of block. Conveyors are the
 * only tiles exempt: they're rails, not squares.
 */
const TILE_SIZE = CELL_SIZE;
const TILE_RADIUS = 8;
const TILE_BORDER = 2;
const TILE_INNER_SIZE = TILE_SIZE - TILE_BORDER * 2;
const TILE_INNER_RADIUS = TILE_RADIUS - 1;

function drawBaseTile(g: Graphics, fill: number, edge: number): Graphics {
  const half = TILE_SIZE / 2;
  const innerHalf = TILE_INNER_SIZE / 2;
  g.roundRect(-half, -half, TILE_SIZE, TILE_SIZE, TILE_RADIUS).fill({ color: edge });
  g.roundRect(-innerHalf, -innerHalf, TILE_INNER_SIZE, TILE_INNER_SIZE, TILE_INNER_RADIUS).fill({
    color: fill,
  });
  return g;
}

export const OUTPUT_NOTCH_START_X = 16;

function drawOutputNotch(g: Graphics, color: number): Graphics {
  g.poly([OUTPUT_NOTCH_START_X, -7, 25, 0, OUTPUT_NOTCH_START_X, 7]).fill({ color });
  return g;
}

/**
 * Every operator tile carries its name and argument as text drawn straight over its own glyph
 * (see world-renderer.ts's machine pass), so `glyph` is deliberately the darkest tone of each
 * tile's hue: the light label reads against it, while the shape still separates from `fill`.
 * `notch` stays bright — it sits past {@link OUTPUT_NOTCH_START_X}, clear of the label.
 */
export interface MachineTilePalette {
  fill: number;
  edge: number;
  glyph: number;
  notch: number;
}

/** Both operators end a subscription, so they read as one family on the board and are told apart by
 * their glyphs alone — which only holds if a tweak to either colour reaches both. */
const TAKE_FAMILY_PALETTE: MachineTilePalette = {
  fill: 0xbe123c,
  edge: 0x7f1d1d,
  glyph: 0x3f0413,
  notch: 0xfda4af,
};

export const MACHINE_TILE_PALETTE: Record<MachineKind, MachineTilePalette> = {
  map: { fill: 0x4f46e5, edge: 0x3730a3, glyph: 0x1e1b4b, notch: 0xa5b4fc },
  filter: { fill: 0x0d9488, edge: 0x115e59, glyph: 0x042f2e, notch: 0x5eead4 },
  take: TAKE_FAMILY_PALETTE,
  takeUntil: TAKE_FAMILY_PALETTE,
  switchMap: { fill: 0x15803d, edge: 0x14532d, glyph: 0x052e16, notch: 0x86efac },
  zip: { fill: 0xa16207, edge: 0x713f12, glyph: 0x422006, notch: 0xfde68a },
  combineLatest: { fill: 0x9333ea, edge: 0x6b21a8, glyph: 0x3b0764, notch: 0xe9d5ff },
};

/** The operator name, its configured argument, and the same argument while still unconfigured — kept beside {@link MACHINE_TILE_PALETTE} because the glyph tone underneath is picked to contrast with them. */
export const MACHINE_LABEL_COLOR = 0xe0e7ff;
export const MACHINE_SUB_LABEL_COLOR = 0xc7d2fe;
export const MACHINE_UNCONFIGURED_LABEL_COLOR = 0xfca5a5;

/** One shape becoming another: a packet goes in round and leaves square, which is all `map` ever does. */
function drawMapGlyph(g: Graphics, color: number): void {
  g.circle(-9, 0, 5).fill({ color });
  g.poly([-2, -5, 3, 0, -2, 5]).fill({ color });
  g.rect(7, -4.5, 8, 9).fill({ color });
}

/** A funnel: everything goes in at the top, only some of it comes out the spout. */
function drawFilterGlyph(g: Graphics, color: number): void {
  g.poly([-9, -8, 9, -8, 2, 3, 2, 9, -2, 9, -2, 3]).fill({ color });
}

/** Two chevrons pinched to a waist — an hourglass, for the operator that ends the stream once its count runs out. */
function drawTakeGlyph(g: Graphics, color: number): void {
  g.poly([-7, -8, 7, -8, 0, 0]).fill({ color });
  g.poly([-7, 8, 7, 8, 0, 0]).fill({ color });
}

/** `take`'s hourglass cut short by a bar coming in from the side — the stream ends on something
 * arriving from elsewhere, not on a count running out. */
function drawTakeUntilGlyph(g: Graphics, color: number): void {
  g.poly([-11, -8, 1, -8, -5, 0]).fill({ color });
  g.poly([-11, 8, 1, 8, -5, 0]).fill({ color });
  g.rect(6, -9, 3.5, 18).fill({ color });
}

/**
 * One strand entering and abruptly switching to a second, the first left hanging as a stub — the
 * abandoned inner subscription, which is the only thing about `switchMap` a player must see coming.
 */
function drawSwitchMapGlyph(g: Graphics, color: number): void {
  const stroke = { color, width: 2.5 };
  g.moveTo(-11, 6).lineTo(-2, 6).lineTo(4, -6).lineTo(11, -6).stroke(stroke);
  g.moveTo(-2, 6).lineTo(6, 6).stroke({ color, width: 2.5, alpha: 0.45 });
  g.circle(8.5, 6, 2).fill({ color });
}

/** Two strands running in and leaving as one — the only glyph that has to read as a merge. */
function drawZipGlyph(g: Graphics, color: number): void {
  const stroke = { color, width: 2.5 };
  g.moveTo(-10, -8).lineTo(-1, -8).lineTo(5, 0).stroke(stroke);
  g.moveTo(-10, 8).lineTo(-1, 8).lineTo(5, 0).stroke(stroke);
  g.moveTo(5, 0).lineTo(11, 0).stroke(stroke);
}

/** Zip's merge, but each strand starts at a held dot rather than running off the edge — the two
 * values it keeps, which is the whole difference between the two joins. */
function drawCombineLatestGlyph(g: Graphics, color: number): void {
  const stroke = { color, width: 2.5 };
  g.circle(-7, -7, 3.5).fill({ color });
  g.circle(-7, 7, 3.5).fill({ color });
  g.moveTo(-3, -7).lineTo(4, 0).stroke(stroke);
  g.moveTo(-3, 7).lineTo(4, 0).stroke(stroke);
  g.moveTo(4, 0).lineTo(11, 0).stroke(stroke);
}

function paintMachineGlyph(g: Graphics, kind: MachineKind): void {
  const { glyph } = MACHINE_TILE_PALETTE[kind];
  if (kind === 'map') drawMapGlyph(g, glyph);
  else if (kind === 'filter') drawFilterGlyph(g, glyph);
  else if (kind === 'take') drawTakeGlyph(g, glyph);
  else if (kind === 'takeUntil') drawTakeUntilGlyph(g, glyph);
  else if (kind === 'switchMap') drawSwitchMapGlyph(g, glyph);
  else if (kind === 'zip') drawZipGlyph(g, glyph);
  else if (kind === 'combineLatest') drawCombineLatestGlyph(g, glyph);
}

/**
 * Exported so a glyph can be measured on its own — through {@link drawMachineTile} the base tile's
 * own bounds swallow it (see {@link curveRailPath}'s doc for the same pattern).
 */
export function drawMachineGlyph(kind: MachineKind): Graphics {
  const g = new Graphics();
  paintMachineGlyph(g, kind);
  return g;
}

export function drawMachineTile(kind: MachineKind): Graphics {
  const { fill, edge, notch } = MACHINE_TILE_PALETTE[kind];
  const g = new Graphics();
  drawBaseTile(g, fill, edge);
  drawOutputNotch(g, notch);
  paintMachineGlyph(g, kind);
  return g;
}

/**
 * `of` draws parens `( )` (explicit, hand-picked values — no iterable involved); `from` draws
 * square brackets `[ ]` ("accepts an array/iterable", what `from` actually does); `interval` draws
 * a clock face, the one creation operator whose argument is time rather than values. All three
 * leave the same central gap, where the live remaining-packet counter sits (see world-renderer.ts's
 * `addObservableCounter`).
 */
export function drawObservableTile(kind: CreationKind): Graphics {
  const g = new Graphics();
  drawBaseTile(g, 0x334155, 0x1e293b);
  drawOutputNotch(g, 0xcbd5f5);
  const stroke = { color: 0xffffff, width: 2.5 };
  if (kind === 'of') {
    g.moveTo(-4.5, -8).quadraticCurveTo(-9.5, 0, -4.5, 8).stroke(stroke);
    g.moveTo(4.5, -8).quadraticCurveTo(9.5, 0, 4.5, 8).stroke(stroke);
  } else if (kind === 'from') {
    g.moveTo(-4.5, -8).lineTo(-9.5, -8).lineTo(-9.5, 8).lineTo(-4.5, 8).stroke(stroke);
    g.moveTo(4.5, -8).lineTo(9.5, -8).lineTo(9.5, 8).lineTo(4.5, 8).stroke(stroke);
  } else {
    g.circle(0, 0, 11).stroke({ color: 0xffffff, width: 2 });
    for (const [x, y] of [
      [0, -11],
      [11, 0],
      [0, 11],
      [-11, 0],
    ]) {
      g.circle(x, y, 1.2).fill({ color: 0xffffff });
    }
  }
  return g;
}

export const SUBJECT_TILE_PALETTE = { fill: 0x0369a1, edge: 0x075985, glyph: 0x082f49 };

/**
 * A broadcast node: one filled hub with arcs radiating out of it, and deliberately no output notch —
 * a Subject has no ports, and the missing notch is the fastest way to read that off the tile.
 */
export function drawSubjectTile(): Graphics {
  const g = new Graphics();
  drawBaseTile(g, SUBJECT_TILE_PALETTE.fill, SUBJECT_TILE_PALETTE.edge);
  const stroke = { color: 0xbae6fd, width: 2.5 };
  g.circle(0, 4, 4).fill({ color: 0xbae6fd });
  for (const radius of [9, 14]) {
    g.moveTo(-radius * 0.72, 4 - radius * 0.72)
      .arc(0, 4, radius, Math.PI * 1.25, Math.PI * 1.75)
      .stroke(stroke);
  }
  return g;
}

function drawWashedGround(g: Graphics, wash: number): Graphics {
  drawBaseTile(g, 0x6f6f76, 0x57575d);
  g.roundRect(-21, -21, 42, 42, 7).fill({ color: wash, alpha: 0.22 });
  return g;
}

export function drawSourceTile(): Graphics {
  const g = new Graphics();
  drawWashedGround(g, 0x0d9488);

  g.poly([-19, 16, -19, 3, -12, -9, -3, -13, 3, -13, 12, -9, 19, 3, 19, 16]).fill({
    color: 0x4b4b42,
  });
  g.circle(-13, 8, 2).fill({ color: 0x3a3a34 });
  g.circle(11, 12, 1.6).fill({ color: 0x3a3a34 });

  g.roundRect(-12, -7, 4, 23, 1).fill({ color: 0x5c3f24 });
  g.roundRect(8, -7, 4, 23, 1).fill({ color: 0x5c3f24 });
  g.roundRect(-13, -10, 26, 5, 1).fill({ color: 0x7a5530 });
  g.roundRect(-13, -10, 26, 1.5).fill({ color: 0x9c7040, alpha: 0.7 });

  g.roundRect(-7, -4, 14, 20, 2).fill({ color: 0x12100b });
  g.roundRect(-5, -1, 10, 17, 2).fill({ color: 0x030302 });

  return g;
}

export function drawSourceByproductTile(): Graphics {
  const g = new Graphics();
  drawWashedGround(g, 0x57534e);

  g.poly([-19, 16, -19, 3, -12, -9, -3, -13, 3, -13, 12, -9, 19, 3, 19, 16]).fill({
    color: 0x4b4b42,
  });
  g.circle(-13, 8, 2).fill({ color: 0x3a3a34 });
  g.circle(11, 12, 1.6).fill({ color: 0x3a3a34 });

  g.roundRect(-12, -7, 4, 23, 1).fill({ color: 0x5c3f24 });
  g.roundRect(8, -7, 4, 23, 1).fill({ color: 0x5c3f24 });
  g.roundRect(-13, -10, 26, 5, 1).fill({ color: 0x7a5530 });
  g.roundRect(-13, -10, 26, 1.5).fill({ color: 0x9c7040, alpha: 0.7 });

  g.roundRect(-7, -4, 14, 20, 2).fill({ color: 0x12100b });
  g.roundRect(-5, -1, 10, 17, 2).fill({ color: 0x030302 });
  g.moveTo(-5, 10).lineTo(-1, 2).lineTo(3, 12).lineTo(5, 4).stroke({ color: 0x8a8578, width: 2.5 });

  return g;
}

const GLOW_HALO = { color: 0xffffff, width: 10, alpha: 0.3 };
const GLOW_CORE = { color: 0xffffff, width: 4, alpha: 0.9 };

export function drawConveyorGlow(): Graphics {
  const g = new Graphics();
  pinBounds(g);
  g.moveTo(-24, 0).lineTo(24, 0).stroke(GLOW_HALO);
  g.moveTo(-24, 0).lineTo(24, 0).stroke(GLOW_CORE);
  return g;
}

export function drawConveyorCurveGlow(): Graphics {
  const g = new Graphics();
  pinBounds(g);
  curveRailPath(g).stroke(GLOW_HALO);
  curveRailPath(g).stroke(GLOW_CORE);
  return g;
}

export function drawCellHighlight(): Graphics {
  const half = TILE_SIZE / 2;
  return new Graphics().roundRect(-half, -half, TILE_SIZE, TILE_SIZE, TILE_RADIUS).fill({
    color: 0xffffff,
  });
}

/** Traces a rounded rect's boundary clockwise from the top-left straight edge, corners subdivided into short chords so a dash walk (see {@link drawDashedRoundedRect}) can treat the whole thing as one polyline. */
function roundedRectOutline(width: number, height: number, radius: number): [number, number][] {
  const w = width / 2;
  const h = height / 2;
  const r = radius;
  const cornerSteps = 8;
  const points: [number, number][] = [];
  const addArc = (cx: number, cy: number, start: number, end: number) => {
    for (let i = 0; i <= cornerSteps; i++) {
      const t = start + ((end - start) * i) / cornerSteps;
      points.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
  };
  points.push([-w + r, -h]);
  points.push([w - r, -h]);
  addArc(w - r, -h + r, -Math.PI / 2, 0);
  points.push([w, h - r]);
  addArc(w - r, h - r, 0, Math.PI / 2);
  points.push([-w + r, h]);
  addArc(-w + r, h - r, Math.PI / 2, Math.PI);
  points.push([-w, -h + r]);
  addArc(-w + r, -h + r, Math.PI, Math.PI * 1.5);
  return points;
}

/**
 * Pixi's stroke styles have no native dash pattern, so a dashed border is walked by hand: split
 * a rounded rect's outline into short chords, then alternate drawing/skipping fixed-length
 * stretches along them.
 */
export function drawDashedRoundedRect(
  width: number,
  height: number,
  radius: number,
  dash: number,
  gap: number,
  stroke: { color: number; width: number },
): Graphics {
  const g = new Graphics();
  const points = roundedRectOutline(width, height, radius);
  let drawing = true;
  let remaining = dash;
  for (let i = 0; i < points.length - 1; i++) {
    let [cx, cy] = points[i];
    const [nx, ny] = points[i + 1];
    let segLen = Math.hypot(nx - cx, ny - cy);
    while (segLen > 1e-6) {
      const step = Math.min(remaining, segLen);
      const ratio = step / segLen;
      const ex = cx + (nx - cx) * ratio;
      const ey = cy + (ny - cy) * ratio;
      if (drawing) g.moveTo(cx, cy).lineTo(ex, ey).stroke(stroke);
      cx = ex;
      cy = ey;
      segLen -= step;
      remaining -= step;
      if (remaining <= 1e-6) {
        drawing = !drawing;
        remaining = drawing ? dash : gap;
      }
    }
  }
  return g;
}

export function drawOmnidirectionalGhost(): Graphics {
  const g = new Graphics();
  g.roundRect(-20, -20, 40, 40, 6).fill({ color: 0xffffff, alpha: 0.12 });
  g.poly([-6, -10, 6, -10, 0, -18]).fill({ color: 0xffffff, alpha: 0.85 });
  g.poly([-6, 10, 6, 10, 0, 18]).fill({ color: 0xffffff, alpha: 0.85 });
  g.poly([10, -6, 10, 6, 18, 0]).fill({ color: 0xffffff, alpha: 0.85 });
  g.poly([-10, -6, -10, 6, -18, 0]).fill({ color: 0xffffff, alpha: 0.85 });
  return g;
}
