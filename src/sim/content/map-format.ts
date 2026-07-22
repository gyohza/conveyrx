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
const SHORT_LABEL_LOWER: Record<string, MaterialId> = Object.fromEntries(
  Object.entries(SHORT_LABEL_TO_MATERIAL).map(([k, v]) => [k.toLowerCase(), v]),
);

const MINE_TOKEN = /^M(.+)$/;

/**
 * Parses a whitespace-separated token grid, one row per line: `.` empty, `S` the cash sink
 * (exactly one), `M<count><label>…` a mine where each `<count><label>` pair contributes
 * the given weight — e.g. `M5C` is a pure mine weighted 100% carbon, `M4fe1sl` an iron
 * mine weighted 4:1 toward iron over its slag byproduct.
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
        const rest = mineMatch[1];
        let i = 0;
        while (i < rest.length) {
          if (!/[1-9]/.test(rest[i])) {
            throw new Error(
              `Expected a digit at position ${i} in token "${token}" at (${x}, ${y})`,
            );
          }
          const count = Number(rest[i]);
          i++;
          const twoChar = rest.slice(i, i + 2);
          const oneChar = rest[i];
          const key =
            twoChar.toLowerCase() in SHORT_LABEL_LOWER
              ? twoChar.toLowerCase()
              : oneChar.toLowerCase();
          if (!(key in SHORT_LABEL_LOWER)) {
            throw new Error(
              `Unknown material label "${twoChar}" in token "${token}" at (${x}, ${y})`,
            );
          }
          const material = SHORT_LABEL_LOWER[key];
          weights.set(material, (weights.get(material) ?? 0) + count);
          i += key.length;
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
