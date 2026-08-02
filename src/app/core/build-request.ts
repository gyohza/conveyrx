import { CREATION_KINDS } from '@sim/content/creation-kinds';
import type { CreationKind } from '@sim/content/creation-kinds';
import type { BuildRequest } from '@sim/core/editing';
import type { MachineKind } from '@sim/core/entities';

export function isCreationKind(kind: CreationKind | MachineKind): kind is CreationKind {
  return kind in CREATION_KINDS;
}

/**
 * The single place a dragged tool becomes a build request, so the ghost a drag paints and the drop
 * that follows it can never disagree about what would be built there.
 */
export function buildRequestFor(kind: CreationKind | MachineKind): BuildRequest {
  return isCreationKind(kind) ? { type: 'observable', kind } : { type: 'machine', kind };
}
