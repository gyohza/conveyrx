import type { SimState } from '@sim/core/state';

const SAVE_KEY = 'conveyrx.save.v1';
/**
 * Bumped when Stage 1's mine layout shrank to a single mine (Sand Dune): an older save's
 * `mines`/`sources` can reference the removed Iron Mine/Coal Seam/Copper Mine tiles, so it's
 * discarded rather than migrated, same precedent as every prior bump.
 */
const SAVE_VERSION = 7;

interface SavePayload {
  version: number;
  state: SimState;
}

export function saveGame(state: SimState): void {
  try {
    const payload: SavePayload = { version: SAVE_VERSION, state };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
  } catch {
    /* quota exceeded or storage disabled; losing the autosave isn't worth crashing over */
  }
}

export function loadGame(): SimState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const payload = JSON.parse(raw) as SavePayload;
    return payload.version === SAVE_VERSION ? payload.state : null;
  } catch {
    return null;
  }
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* empty */
  }
}
