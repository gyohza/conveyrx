import type { MachineKind } from '../core/entities';
import type {
  Availability,
  MaterialNode,
  RecipeEdge,
  RecipeGraph,
  SourceNode,
  SourceYieldShare,
} from './recipe-graph';
import type { MaterialId } from './materials';
import type { SourceId } from './sources';

export const NODE_WIDTH = 168;
export const NODE_HEIGHT = 56;
const COLUMN_GAP = 116;
const ROW_GAP = 32;
const BARYCENTRE_SWEEPS = 4;

export interface Point {
  x: number;
  y: number;
}

interface LayoutBox {
  key: string;
  x: number;
  y: number;
  availability: Availability;
  reason?: string;
}

export interface MaterialLayoutNode extends LayoutBox {
  kind: 'material';
  id: MaterialId;
  label: string;
  colorHex: string;
  sellPrice: number;
}

export interface RecipeLayoutNode extends LayoutBox {
  kind: 'recipe';
  id: string;
  label: string;
  operator?: MachineKind;
  cost?: number;
}

export interface SourceLayoutNode extends LayoutBox {
  kind: 'source';
  id: SourceId;
  label: string;
  yields: readonly SourceYieldShare[];
}

export type LayoutNode = MaterialLayoutNode | RecipeLayoutNode | SourceLayoutNode;

export interface LayoutLink {
  from: string;
  to: string;
  availability: Availability;
  points: readonly Point[];
}

export interface RecipeLayout {
  nodes: readonly LayoutNode[];
  links: readonly LayoutLink[];
  width: number;
  height: number;
}

export function materialKey(id: MaterialId): string {
  return `material:${id}`;
}

export function recipeKey(id: string): string {
  return `recipe:${id}`;
}

export function sourceKey(id: SourceId): string {
  return `source:${id}`;
}

function seedNodes(graph: RecipeGraph): Map<string, LayoutNode> {
  const nodes = new Map<string, LayoutNode>();
  for (const source of graph.sources) {
    nodes.set(sourceKey(source.id), { ...sourceBox(source), x: 0, y: 0 });
  }
  for (const material of graph.nodes) {
    nodes.set(materialKey(material.id), { ...materialBox(material), x: 0, y: 0 });
  }
  for (const edge of graph.edges) {
    nodes.set(recipeKey(edge.id), { ...recipeBox(edge), x: 0, y: 0 });
  }
  return nodes;
}

function materialBox(material: MaterialNode): Omit<MaterialLayoutNode, 'x' | 'y'> {
  return {
    kind: 'material',
    key: materialKey(material.id),
    id: material.id,
    label: material.label,
    colorHex: material.colorHex,
    sellPrice: material.sellPrice,
    availability: material.availability,
    reason: material.reason,
  };
}

function sourceBox(source: SourceNode): Omit<SourceLayoutNode, 'x' | 'y'> {
  return {
    kind: 'source',
    key: sourceKey(source.id),
    id: source.id,
    label: source.label,
    yields: source.yields,
    availability: source.availability,
    reason: source.reason,
  };
}

function recipeBox(edge: RecipeEdge): Omit<RecipeLayoutNode, 'x' | 'y'> {
  return {
    kind: 'recipe',
    key: recipeKey(edge.id),
    id: edge.id,
    label: edge.label,
    operator: edge.operator,
    cost: edge.cost,
    availability: edge.availability,
    reason: edge.reason,
  };
}

interface Connection {
  from: string;
  to: string;
  availability: Availability;
}

function connections(graph: RecipeGraph): Connection[] {
  const yielded = graph.sources.flatMap((source) =>
    source.yields.map((material) => ({
      from: sourceKey(source.id),
      to: materialKey(material.material),
      availability: source.availability,
    })),
  );
  const converted = graph.edges.flatMap((edge) => [
    ...edge.inputs.map((input) => ({
      from: materialKey(input),
      to: recipeKey(edge.id),
      availability: edge.availability,
    })),
    {
      from: recipeKey(edge.id),
      to: materialKey(edge.output),
      availability: edge.availability,
    },
  ]);
  return [...yielded, ...converted];
}

/**
 * Longest-path layering by relaxation rather than a topological sort: a material sits one column
 * past the last recipe that can produce it, so a join never renders to the left of either input.
 * The iteration cap keeps a cyclic recipe chain from spinning forever.
 */
function assignColumns(keys: readonly string[], links: readonly Connection[]): Map<string, number> {
  const column = new Map(keys.map((key) => [key, 0]));
  let remaining = keys.length;
  let changed = true;
  while (changed && remaining-- > 0) {
    changed = false;
    for (const link of links) {
      const candidate = column.get(link.from)! + 1;
      if (candidate > column.get(link.to)!) {
        column.set(link.to, candidate);
        changed = true;
      }
    }
  }
  return column;
}

function groupByColumn(
  keys: readonly string[],
  column: ReadonlyMap<string, number>,
): Map<number, string[]> {
  const columns = new Map<number, string[]>();
  for (const key of keys) {
    const index = column.get(key)!;
    const group = columns.get(index);
    if (group) group.push(key);
    else columns.set(index, [key]);
  }
  return columns;
}

function neighbourIndex(links: readonly Connection[], reversed: boolean): Map<string, string[]> {
  const neighbours = new Map<string, string[]>();
  for (const link of links) {
    const [key, neighbour] = reversed ? [link.from, link.to] : [link.to, link.from];
    const existing = neighbours.get(key);
    if (existing) existing.push(neighbour);
    else neighbours.set(key, [neighbour]);
  }
  return neighbours;
}

function rowIndex(columns: ReadonlyMap<number, string[]>): Map<string, number> {
  const rows = new Map<string, number>();
  for (const group of columns.values()) group.forEach((key, row) => rows.set(key, row));
  return rows;
}

/**
 * Crossing minimisation is NP-hard, so this is the standard barycentre heuristic: sweep the columns
 * repeatedly, each time re-ordering a column by the mean row of its neighbours in the previous one.
 * A column keeps its current order where a node has no neighbours to average.
 */
function orderRows(columns: Map<number, string[]>, links: readonly Connection[]): void {
  const indices = [...columns.keys()].sort((a, b) => a - b);
  const predecessors = neighbourIndex(links, false);
  const successors = neighbourIndex(links, true);

  for (let sweep = 0; sweep < BARYCENTRE_SWEEPS; sweep++) {
    const forwards = sweep % 2 === 0;
    const order = forwards ? indices : [...indices].reverse();
    const neighbours = forwards ? predecessors : successors;
    const rows = rowIndex(columns);

    for (const index of order) {
      const group = columns.get(index)!;
      const barycentre = new Map(
        group.map((key) => {
          const adjacent = (neighbours.get(key) ?? []).map((n) => rows.get(n) ?? 0);
          const mean = adjacent.length
            ? adjacent.reduce((sum, row) => sum + row, 0) / adjacent.length
            : (rows.get(key) ?? 0);
          return [key, mean];
        }),
      );
      group.sort((a, b) => barycentre.get(a)! - barycentre.get(b)!);
      group.forEach((key, row) => rows.set(key, row));
    }
  }
}

function elbow(from: LayoutNode, to: LayoutNode): Point[] {
  const start = { x: from.x + NODE_WIDTH, y: from.y + NODE_HEIGHT / 2 };
  const end = { x: to.x, y: to.y + NODE_HEIGHT / 2 };
  const middle = (start.x + end.x) / 2;
  return [start, { x: middle, y: start.y }, { x: middle, y: end.y }, end];
}

/**
 * Turns the availability graph into plain coordinates. Kept free of any DOM or Angular so the chart
 * component only has to draw, and so the geometry stays unit-testable on numbers alone.
 */
export function layoutRecipeGraph(graph: RecipeGraph): RecipeLayout {
  const nodes = seedNodes(graph);
  const links = connections(graph);
  const keys = [...nodes.keys()];

  const columns = groupByColumn(keys, assignColumns(keys, links));
  orderRows(columns, links);

  const tallest = Math.max(...[...columns.values()].map((group) => group.length), 0);
  const height = Math.max(tallest * NODE_HEIGHT + Math.max(tallest - 1, 0) * ROW_GAP, NODE_HEIGHT);

  for (const [index, group] of columns) {
    const span = group.length * NODE_HEIGHT + Math.max(group.length - 1, 0) * ROW_GAP;
    const top = (height - span) / 2;
    group.forEach((key, row) => {
      const node = nodes.get(key)!;
      nodes.set(key, {
        ...node,
        x: index * (NODE_WIDTH + COLUMN_GAP),
        y: top + row * (NODE_HEIGHT + ROW_GAP),
      });
    });
  }

  const columnCount = columns.size;
  return {
    nodes: [...nodes.values()],
    links: links.map((link) => ({
      ...link,
      points: elbow(nodes.get(link.from)!, nodes.get(link.to)!),
    })),
    width: columnCount * NODE_WIDTH + Math.max(columnCount - 1, 0) * COLUMN_GAP,
    height,
  };
}
