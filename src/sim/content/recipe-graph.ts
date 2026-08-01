import { isGateSatisfied } from '../core/gate-condition';
import type { MachineKind } from '../core/entities';
import type { SimState } from '../core/state';
import { MACHINE_DEFS } from './machine-defs';
import { MATERIALS, materialColorHex } from './materials';
import type { MaterialId } from './materials';
import { PLANNED_RECIPES, RECIPES } from './recipes';
import type { PlannedRecipeId, RecipeId } from './recipes';
import { SOURCE_DEFS, isPlannedSource } from './sources';
import type { SourceDef, SourceId } from './sources';
import { STAGE1_EXPANSIONS } from './stage1-layout';
import { unlockGateFor } from './unlock-gates';
import type { GridPos } from '../core/types';

/**
 * `planned` is deliberately distinct from `locked`: several materials carry a sell price but have
 * no source and no recipe anywhere in the content, so a chart that showed them as merely locked
 * would promise a tech tree that does not exist yet and read as a bug.
 */
export type Availability = 'available' | 'locked' | 'planned';

export interface MaterialNode {
  id: MaterialId;
  label: string;
  colorHex: string;
  sellPrice: number;
  availability: Availability;
  /** Player-facing explanation of what is standing in the way. Absent only when `available`. */
  reason?: string;
}

/**
 * `operator` and `cost` are absent exactly when no operator in the game can perform the conversion —
 * a {@link PLANNED_RECIPES} entry. Nothing else in the graph distinguishes the two, since a
 * buildable recipe can be planned by propagation alone when one of its inputs is.
 */
export interface RecipeEdge {
  id: RecipeId | PlannedRecipeId;
  label: string;
  operator?: MachineKind;
  inputs: readonly MaterialId[];
  output: MaterialId;
  cost?: number;
  availability: Availability;
  reason?: string;
}

export interface SourceYieldShare {
  material: MaterialId;
  /** Fraction of this source's packets, so a byproduct reads as the minority it is. */
  share: number;
}

export interface SourceNode {
  id: SourceId;
  label: string;
  yields: readonly SourceYieldShare[];
  availability: Availability;
  reason?: string;
}

export interface RecipeGraph {
  sources: readonly SourceNode[];
  nodes: readonly MaterialNode[];
  edges: readonly RecipeEdge[];
}

const AVAILABILITY_RANK: Record<Availability, number> = { available: 0, locked: 1, planned: 2 };

interface Blocker {
  availability: Availability;
  reason?: string;
}

function operatorBlocker(operator: MachineKind): string {
  return `Unlock ${MACHINE_DEFS[operator].label} first`;
}

function replaceEdge(
  edges: Map<RecipeSpec['id'], RecipeEdge>,
  id: RecipeSpec['id'],
  blocker: Blocker,
): boolean {
  const edge = edges.get(id)!;
  const reason = blocker.availability === 'available' ? undefined : blocker.reason;
  if (edge.availability === blocker.availability && edge.reason === reason) return false;
  edges.set(id, { ...edge, availability: blocker.availability, reason });
  return true;
}

function replaceNode(
  nodes: Map<MaterialId, MaterialNode>,
  material: MaterialId,
  node: MaterialNode,
  route: RecipeEdge,
): boolean {
  const reason = route.availability === 'available' ? undefined : route.reason;
  if (node.availability === route.availability && node.reason === reason) return false;
  nodes.set(material, { ...node, availability: route.availability, reason });
  return true;
}

/** `iron-ridge` reads as "Iron Ridge" — `WorldExpansion` carries no display name of its own. */
function expansionTitle(id: string): string {
  return id
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

interface RecipeSpec {
  id: RecipeId | PlannedRecipeId;
  label: string;
  operator?: MachineKind;
  inputs: readonly MaterialId[];
  output: MaterialId;
  cost?: number;
  plannedReason?: string;
}

/**
 * Reads which operator owns which recipe off `MACHINE_DEFS` rather than hardcoding `map`, so a new
 * operator that declares `availableRecipes` joins the graph without touching this file. A recipe
 * with two inputs still shows both — what feeds it is a tuple, but the graph is about materials.
 */
function recipeSpecs(): RecipeSpec[] {
  const specs: RecipeSpec[] = [];
  for (const def of Object.values(MACHINE_DEFS)) {
    for (const recipeId of def.availableRecipes ?? []) {
      const recipe = RECIPES[recipeId];
      specs.push({
        id: recipe.id,
        label: recipe.label,
        operator: def.kind,
        inputs: [...recipe.from],
        output: recipe.to,
        cost: recipe.cost,
      });
    }
  }
  for (const planned of PLANNED_RECIPES) {
    specs.push({
      id: planned.id,
      label: planned.label,
      inputs: planned.from,
      output: planned.to,
      plannedReason: planned.reason,
    });
  }
  return specs;
}

/** What holds a recipe back on its own account, before any of its inputs are considered. */
function intrinsicBlocker(state: SimState, spec: RecipeSpec): Blocker {
  if (!spec.operator) return { availability: 'planned', reason: spec.plannedReason };
  return {
    availability: operatorAvailability(state, spec.operator),
    reason: operatorBlocker(spec.operator),
  };
}

function operatorAvailability(state: SimState, operator: MachineKind): Availability {
  return isGateSatisfied(state, unlockGateFor(operator)) ? 'available' : 'locked';
}

function positionKey(position: GridPos): string {
  return `${position.x},${position.y}`;
}

/** Position is a terrain tile's identity, the same way `findSource` treats it. */
const EXPANSION_ID_BY_SOURCE_POSITION = new Map(
  STAGE1_EXPANSIONS.flatMap((expansion) =>
    expansion.sources.map((source) => [positionKey(source.position), expansion.id] as const),
  ),
);

function sourceBlocker(state: SimState, source: SourceDef): Blocker {
  if (isPlannedSource(source)) {
    return { availability: 'planned', reason: source.plannedReason };
  }
  const expansion = EXPANSION_ID_BY_SOURCE_POSITION.get(positionKey(source.position));
  if (!expansion || state.appliedExpansions.includes(expansion)) {
    return { availability: 'available' };
  }
  return {
    availability: 'locked',
    reason: `Arrives with the ${expansionTitle(expansion)} expansion`,
  };
}

function yieldShares(source: SourceDef): SourceYieldShare[] {
  const total = source.yields.reduce((sum, { weight }) => sum + weight, 0);
  return source.yields.map(({ material, weight }) => ({ material, share: weight / total }));
}

/** Every named deposit in the game, whether it is on the map, behind a gate, or still only designed. */
function sourceNodes(state: SimState): SourceNode[] {
  return SOURCE_DEFS.map((source) => ({
    id: source.id,
    label: source.label,
    yields: yieldShares(source),
    ...sourceBlocker(state, source),
  }));
}

/**
 * What the terrain alone offers. A material yielded by more than one source takes the most reachable
 * of them, so a second deposit can only ever improve a material's standing.
 *
 * The source's own blocker reason says only *why* it is out of reach, since the row it renders on
 * already carries its name. A material has no such context — "arrives with an expansion" is useless
 * without knowing which deposit — so the name is attached here, where it is actually missing.
 */
function sourceSeeds(sources: readonly SourceNode[]): Map<MaterialId, Blocker> {
  const seeds = new Map<MaterialId, Blocker>();
  for (const source of sources) {
    for (const { material } of source.yields) {
      const seeded = seeds.get(material);
      if (
        seeded &&
        AVAILABILITY_RANK[seeded.availability] <= AVAILABILITY_RANK[source.availability]
      )
        continue;
      seeds.set(material, {
        availability: source.availability,
        reason: source.reason && `${source.label}: ${source.reason}`,
      });
    }
  }
  return seeds;
}

/**
 * Availability flows forward: a recipe is only as reachable as its worst input and its own
 * operator, and a material is as reachable as its best route in. Resolved by iterating to a fixed
 * point rather than a topological sort — the graph is a dozen nodes, and a fixed point stays
 * correct if content ever introduces a cycle.
 */
export function buildRecipeGraph(state: SimState): RecipeGraph {
  const specs = recipeSpecs();
  const sources = sourceNodes(state);
  const seeds = sourceSeeds(sources);
  const intrinsic = new Map(specs.map((spec) => [spec.id, intrinsicBlocker(state, spec)]));

  const nodes = new Map<MaterialId, MaterialNode>();
  for (const material of Object.keys(MATERIALS) as MaterialId[]) {
    const seed = seeds.get(material);
    const produced = specs.some((spec) => spec.output === material);
    nodes.set(material, {
      ...MATERIALS[material],
      colorHex: materialColorHex(material),
      availability: seed?.availability ?? (produced ? 'locked' : 'planned'),
      reason: seed?.reason ?? (produced ? undefined : 'Not in the game yet'),
    });
  }

  const edges = new Map<RecipeSpec['id'], RecipeEdge>();
  for (const spec of specs) {
    edges.set(spec.id, { ...spec, availability: 'locked' });
  }

  for (let pass = 0; pass <= specs.length; pass++) {
    let changed = false;

    for (const spec of specs) {
      const blockers = [
        intrinsic.get(spec.id)!,
        ...spec.inputs.map((input) => {
          const node = nodes.get(input)!;
          return { availability: node.availability, reason: node.reason ?? `Needs ${node.label}` };
        }),
      ];
      const blocker = blockers.reduce((a, b) =>
        AVAILABILITY_RANK[b.availability] > AVAILABILITY_RANK[a.availability] ? b : a,
      );
      changed = replaceEdge(edges, spec.id, blocker) || changed;
    }

    for (const [material, node] of nodes) {
      const routes = specs.filter((spec) => spec.output === material);
      if (seeds.has(material) || routes.length === 0) continue;
      const route = routes
        .map((spec) => edges.get(spec.id)!)
        .reduce((a, b) =>
          AVAILABILITY_RANK[b.availability] < AVAILABILITY_RANK[a.availability] ? b : a,
        );
      changed = replaceNode(nodes, material, node, route) || changed;
    }

    if (!changed) break;
  }

  return { sources, nodes: [...nodes.values()], edges: [...edges.values()] };
}
