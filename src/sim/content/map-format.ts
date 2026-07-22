import type { MineSpec, MineYield } from '../core/entities';
import type { GridSize } from '../core/state';
import type { GridPos } from '../core/types';
import { MATERIALS } from './materials';
import type { MaterialDef, MaterialId } from './materials';

export interface ParsedStageMap {
  grid: GridSize;
  sinkPos: GridPos;
  mines: MineSpec[];
}

/** Throws if two materials share a `shortLabel` — a silent overwrite would misparse stage map tokens. */
export function buildShortLabelIndex(
  materials: Record<string, MaterialDef>,
): Record<string, MaterialId> {
  const entries = Object.values(materials).map((def) => [def.shortLabel, def.id] as const);
  const index: Record<string, MaterialId> = Object.fromEntries(entries);
  if (Object.keys(index).length !== entries.length) {
    throw new Error('Duplicate material shortLabel detected — shortLabels must be unique');
  }
  return index;
}

const SHORT_LABEL_TO_MATERIAL: Record<string, MaterialId> = buildShortLabelIndex(MATERIALS);

const MINE_TOKEN = /^M([A-Z]+)$/;

/**
 * Parses a whitespace-separated token grid, one row per line: `.` empty, `S` the cash sink
 * (exactly one), `M<letters>` a mine, each letter a material's shortLabel repeated once per unit
 * of weight — e.g. `MCCCCC` is a pure mine weighted 100% carbon, `MIIIIX` an iron mine weighted
 * 4:1 toward iron over its slag byproduct.
 */
export function parseStageMap(text: string): ParsedStageMap {
  const rows = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.split(/\s+/));

  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  if (height === 0 || width === 0) throw new Error('Stage map is empty');
  if (rows.some((row) => row.length !== width)) {
    throw new Error('Stage map rows must all have the same number of columns');
  }

  const mines: MineSpec[] = [];
  let sinkPos: GridPos | undefined;

  rows.forEach((row, y) => {
    row.forEach((token, x) => {
      if (token === '.') return;
      if (token === 'S') {
        if (sinkPos) throw new Error('Stage map has more than one sink ("S") tile');
        sinkPos = { x, y };
        return;
      }
      const mineMatch = MINE_TOKEN.exec(token);
      if (mineMatch) {
        const weights = new Map<MaterialId, number>();
        for (const letter of mineMatch[1]) {
          const material = SHORT_LABEL_TO_MATERIAL[letter];
          if (!material) {
            throw new Error(
              `Unknown material letter "${letter}" in token "${token}" at (${x}, ${y})`,
            );
          }
          weights.set(material, (weights.get(material) ?? 0) + 1);
        }
        const yields: MineYield[] = [...weights].map(([material, weight]) => ({
          material,
          weight,
        }));
        mines.push({ position: { x, y }, yields });
        return;
      }
      throw new Error(`Unknown stage map token "${token}" at (${x}, ${y})`);
    });
  });

  if (!sinkPos) throw new Error('Stage map is missing a sink ("S") tile');
  return { grid: { width, height }, sinkPos, mines };
}
