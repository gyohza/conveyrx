import type { Graphics, Renderer, Texture } from '../pixi';
import type { MachineKind } from '@sim/core/entities';
import type { CreationKind } from '@sim/content/creation-kinds';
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
  drawSourceByproductTile,
  drawSourceTile,
  drawOmnidirectionalGhost,
  drawPacketShape,
  drawObservableTile,
  drawSubjectTile,
} from './shapes';
import { TILE_MACHINE_KINDS, TILE_CREATION_KINDS } from './tile-registry';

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
  observable: Record<CreationKind, Texture>;
  subject: Texture;
  source: Texture;
  sourceByproduct: Texture;
  highlight: Texture;
  omnidirectionalGhost: Texture;
}

/** Rasterized past the world container's `MAX_ZOOM` (applied by `layout()` in pixi-app.ts) to stay crisp. */
const TILE_TEXTURE_RESOLUTION = 3;

export function warmGameTextures(renderer: Renderer): GameTextures {
  const bake = (draw: () => Graphics) =>
    bakeTexture<Graphics, Texture>(renderer, draw, TILE_TEXTURE_RESOLUTION);
  const machine = Object.fromEntries(
    TILE_MACHINE_KINDS.map((kind) => [kind, bake(() => drawMachineTile(kind))]),
  ) as Record<MachineKind, Texture>;
  const observable = Object.fromEntries(
    TILE_CREATION_KINDS.map((kind) => [kind, bake(() => drawObservableTile(kind))]),
  ) as Record<CreationKind, Texture>;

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
    observable,
    subject: bake(drawSubjectTile),
    source: bake(drawSourceTile),
    sourceByproduct: bake(drawSourceByproductTile),
    highlight: bake(drawCellHighlight),
    omnidirectionalGhost: bake(drawOmnidirectionalGhost),
  };
}
