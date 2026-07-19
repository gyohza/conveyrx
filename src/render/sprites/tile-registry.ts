import { MACHINE_DEFS } from '@sim/content/machine-defs';
import { SOURCE_KINDS } from '@sim/content/source-kinds';
import type { SourceKind } from '@sim/content/source-kinds';
import type { MachineKind } from '@sim/core/entities';

/**
 * Single source of truth for which machine/source kinds need a tile — `game-textures.ts`'s
 * full-resolution bakes and `pixi-app.ts`'s toolbar thumbnail extraction both iterate these
 * instead of each hand-listing the same kinds, so a new machine or source kind only needs adding
 * to `MACHINE_DEFS`/`SOURCE_KINDS` to get a tile everywhere.
 */
export const TILE_MACHINE_KINDS = Object.keys(MACHINE_DEFS) as MachineKind[];
export const TILE_SOURCE_KINDS = Object.keys(SOURCE_KINDS) as SourceKind[];
