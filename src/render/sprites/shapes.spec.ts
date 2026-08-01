import { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import {
  MACHINE_LABEL_COLOR,
  MACHINE_LABEL_HALO_COLOR,
  OUTPUT_NOTCH_START_X,
  MACHINE_SUB_LABEL_COLOR,
  MACHINE_TILE_PALETTE,
  MACHINE_UNCONFIGURED_LABEL_COLOR,
  PLUG_PRONG_LENGTH,
  STUB_RAIL_REACH,
  drawMachineGlyph,
  curveRailPath,
  drawCellHighlight,
  drawConveyorCurveGlow,
  drawConveyorCurveStubTile,
  drawConveyorCurveTile,
  drawConveyorGlow,
  drawConveyorPlugPluggedTile,
  drawConveyorPlugTile,
  drawConveyorStubTile,
  drawConveyorTile,
  drawDashedRoundedRect,
  drawMachineTile,
  drawSourceByproductTile,
  drawSourceTile,
  drawOmnidirectionalGhost,
  drawPacketShape,
  drawPowerSymbol,
  drawObservableTile,
  straightRailPath,
} from './shapes';
import { TILE_MACHINE_KINDS } from './tile-registry';

describe('procedural shapes', () => {
  it.each([
    ['packet', drawPacketShape],
    ['conveyor', drawConveyorTile],
    ['conveyor curve', drawConveyorCurveTile],
    ['conveyor stub', drawConveyorStubTile],
    ['conveyor curve stub', drawConveyorCurveStubTile],
    ['conveyor plug', drawConveyorPlugTile],
    ['conveyor plug plugged', drawConveyorPlugPluggedTile],
    ['map machine', () => drawMachineTile('map')],
    ['filter machine', () => drawMachineTile('filter')],
    ['take machine', () => drawMachineTile('take')],
    ['observable of', () => drawObservableTile('of')],
    ['observable from', () => drawObservableTile('from')],
    ['source', drawSourceTile],
    ['source byproduct', drawSourceByproductTile],
    ['highlight', drawCellHighlight],
    ['omnidirectional ghost', drawOmnidirectionalGhost],
    [
      'dashed rounded rect',
      () => drawDashedRoundedRect(40, 40, 8, 4, 3, { color: 0xffffff, width: 1.5 }),
    ],
  ])('draws a non-empty %s shape', (_name, draw) => {
    const g = draw();
    expect(g).toBeInstanceOf(Graphics);
    expect(g.width).toBeGreaterThan(0);
    expect(g.height).toBeGreaterThan(0);
  });
});

describe('operator tile art', () => {
  /** WCAG relative luminance, so the palette can be asserted against real contrast ratios. */
  function relativeLuminance(color: number): number {
    const channel = (shift: number) => {
      const srgb = ((color >> shift) & 0xff) / 255;
      return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  }

  function contrastRatio(a: number, b: number): number {
    const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
    return (lighter + 0.05) / (darker + 0.05);
  }

  const LABEL_CONTRAST_MIN = 7;
  /** A glyph is a big solid shape rather than text, so it stays legible well under the AA text bar. */
  const TILE_CONTRAST_MIN = 2.5;

  it.each(TILE_MACHINE_KINDS)('gives %s a glyph of its own', (kind) => {
    expect(drawMachineGlyph(kind).context.instructions.length).toBeGreaterThan(0);
  });

  it.each(TILE_MACHINE_KINDS)('keeps the %s glyph clear of the output notch', (kind) => {
    expect(drawMachineGlyph(kind).bounds.maxX).toBeLessThan(OUTPUT_NOTCH_START_X);
  });

  it.each(TILE_MACHINE_KINDS)('sinks the %s glyph far below the label sitting on it', (kind) => {
    const { glyph } = MACHINE_TILE_PALETTE[kind];

    for (const labelColor of [
      MACHINE_LABEL_COLOR,
      MACHINE_SUB_LABEL_COLOR,
      MACHINE_UNCONFIGURED_LABEL_COLOR,
    ]) {
      expect(contrastRatio(glyph, labelColor)).toBeGreaterThanOrEqual(LABEL_CONTRAST_MIN);
    }
  });

  it.each([
    ['name', MACHINE_LABEL_COLOR],
    ['argument', MACHINE_SUB_LABEL_COLOR],
    ['unconfigured argument', MACHINE_UNCONFIGURED_LABEL_COLOR],
  ])('meets AA for the operator %s against the halo it is outlined with', (_part, labelColor) => {
    expect(contrastRatio(labelColor, MACHINE_LABEL_HALO_COLOR)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(TILE_MACHINE_KINDS)('still reads the %s glyph against its own tile', (kind) => {
    const { glyph, fill } = MACHINE_TILE_PALETTE[kind];

    expect(contrastRatio(glyph, fill)).toBeGreaterThanOrEqual(TILE_CONTRAST_MIN);
  });
});

describe('drawDashedRoundedRect', () => {
  it('produces multiple separate dash strokes rather than one solid outline', () => {
    const g = drawDashedRoundedRect(40, 40, 8, 4, 3, { color: 0xffffff, width: 1.5 });
    expect(g.context.instructions.length).toBeGreaterThan(4);
  });

  it('roughly fills the requested bounding box', () => {
    const g = drawDashedRoundedRect(40, 40, 8, 4, 3, { color: 0xffffff, width: 1.5 });
    expect(g.width).toBeGreaterThan(36);
    expect(g.height).toBeGreaterThan(36);
  });
});

describe('conveyor tile and glow bake to identical crop bounds', () => {
  it('straight tile and glow share the same bounds', () => {
    expect(drawConveyorTile().bounds).toEqual(drawConveyorGlow().bounds);
  });

  it('curve tile and glow share the same bounds', () => {
    expect(drawConveyorCurveTile().bounds).toEqual(drawConveyorCurveGlow().bounds);
  });

  it('straight and curve tiles share the same bounds as each other (consistent crop size)', () => {
    expect(drawConveyorTile().bounds).toEqual(drawConveyorCurveTile().bounds);
  });

  it('stub variants (no arrow) also share the same bounds', () => {
    expect(drawConveyorStubTile().bounds).toEqual(drawConveyorTile().bounds);
    expect(drawConveyorCurveStubTile().bounds).toEqual(drawConveyorTile().bounds);
  });
});

describe('the stub rail reaches far enough that the plug always hides its cut end', () => {
  function stubRailShape(): Graphics {
    return straightRailPath(new Graphics(), STUB_RAIL_REACH).stroke({ color: 0x8a8a9a, width: 3 });
  }

  it('lies under the plug head while resting (unplugged, centered on the tile)', () => {
    expect(stubRailShape().containsPoint({ x: 0, y: 0 })).toBe(true);
  });

  it('still lies under the plug head once plugged in and advanced', () => {
    // Once plugged in, the plug advances by PLUG_PRONG_LENGTH, so its head's rearmost edge lands
    // 4px behind that (see `drawPlugBody`'s head half-width) — the rail must still reach at least
    // that far, or plugging in uncovers a bare gap between the rail's old end and the plug's head.
    const plugHeadRearEdgeWhenPlugged = PLUG_PRONG_LENGTH - 4;
    expect(stubRailShape().containsPoint({ x: plugHeadRearEdgeWhenPlugged, y: 0 })).toBe(true);
  });
});

describe('drawPowerSymbol', () => {
  function symbolShape(): Graphics {
    const g = new Graphics();
    drawPowerSymbol(g, 0, 0, 0xffffff);
    return g;
  }

  it("its vertical line reaches down through the gap to the ring's own center", () => {
    // A short stub that only nicks the inside of the ring reads as a stray tick mark, not the
    // recognizable power glyph — the line has to visibly pass through the gap to the center.
    expect(symbolShape().containsPoint({ x: 0, y: -1 })).toBe(true);
  });

  it('still pokes out above the ring', () => {
    expect(symbolShape().containsPoint({ x: 0, y: -6 })).toBe(true);
  });
});

describe('curveRailPath', () => {
  function railShape(): Graphics {
    return curveRailPath(new Graphics()).stroke({ color: 0x8a8a9a, width: 3 });
  }

  it('passes exactly through the tile center', () => {
    expect(railShape().containsPoint({ x: 0, y: 0 })).toBe(true);
  });

  it('runs from the center to the west (incoming) and south (outgoing) edges', () => {
    const g = railShape();
    expect(g.containsPoint({ x: -12, y: 0 })).toBe(true);
    expect(g.containsPoint({ x: 0, y: 12 })).toBe(true);
  });

  it('does not extend toward the two closed sides (north, east)', () => {
    const g = railShape();
    expect(g.containsPoint({ x: 12, y: 0 })).toBe(false);
    expect(g.containsPoint({ x: 0, y: -12 })).toBe(false);
  });
});
