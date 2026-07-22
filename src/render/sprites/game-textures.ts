import type { Graphics, Renderer, Texture } from 'pixi.js';
import type { MachineKind } from '@sim/core/entities';
import type { SourceKind } from '@sim/content/source-kinds';
import { bakeTexture } from './bake';
import {
  drawCellHighlight,
  drawConveyorCurveGlow,
  drawConveyorCurveStubTile,
  drawConveyorCurveTile,
  drawConveyorGlow,
  drawConveyorPlugPluggedTile,
  drawConveyorPlugTile,
  drawConveyorStubTile,
  drawConveyorTile,
  drawMachineTile,
  drawMineByproductTile,
  drawMineTile,
  drawOmnidirectionalGhost,
  drawPacketShape,
  drawSourceTile,
} from './shapes';
import { TILE_MACHINE_KINDS, TILE_SOURCE_KINDS } from './tile-registry';

export interface GameTextures {
  packet: Texture;
  machine: Record<MachineKind, Texture>;
  conveyor: Texture;
  conveyorCurve: Texture;
  conveyorGlow: Texture;
  conveyorCurveGlow: Texture;
  conveyorStub: Texture;
  conveyorCurveStub: Texture;
  conveyorPlug: Texture;
  conveyorPlugPlugged: Texture;
  source: Record<SourceKind, Texture>;
  mine: Texture;
  mineByproduct: Texture;
  highlight: Texture;
  omnidirectionalGhost: Texture;
}

/** Rasterized past the world container's 2.4x max zoom (see `layout()` in pixi-app.ts) to stay crisp. */
const TILE_TEXTURE_RESOLUTION = 3;

export function warmGameTextures(renderer: Renderer): GameTextures {
  const bake = (draw: () => Graphics) =>
    bakeTexture<Graphics, Texture>(renderer, draw, TILE_TEXTURE_RESOLUTION);
  const machine = Object.fromEntries(
    TILE_MACHINE_KINDS.map((kind) => [kind, bake(() => drawMachineTile(kind))]),
  ) as Record<MachineKind, Texture>;
  const source = Object.fromEntries(
    TILE_SOURCE_KINDS.map((kind) => [kind, bake(() => drawSourceTile(kind))]),
  ) as Record<SourceKind, Texture>;

  return {
    packet: bake(drawPacketShape),
    machine,
    conveyor: bake(drawConveyorTile),
    conveyorCurve: bake(drawConveyorCurveTile),
    conveyorGlow: bake(drawConveyorGlow),
    conveyorCurveGlow: bake(drawConveyorCurveGlow),
    conveyorStub: bake(drawConveyorStubTile),
    conveyorCurveStub: bake(drawConveyorCurveStubTile),
    conveyorPlug: bake(drawConveyorPlugTile),
    conveyorPlugPlugged: bake(drawConveyorPlugPluggedTile),
    source,
    mine: bake(drawMineTile),
    mineByproduct: bake(drawMineByproductTile),
    highlight: bake(drawCellHighlight),
    omnidirectionalGhost: bake(drawOmnidirectionalGhost),
  };
}
