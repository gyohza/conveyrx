import type { SimState } from '@sim/core/state';

export const SAVE_KEY = 'conveyrx.save.v1';
/**
 * Bumped for the terminology rename: what used to be `state.sources` (the placed `of`/`from`
 * tiles) is now `state.observables`, and `state.mines` (the terrain they stand on) took the
 * `sources` name over. An older save's `sources` key therefore means the opposite of what it says,
 * which is worse than no save at all. Discarded rather than migrated, same precedent as every
 * prior bump.
 */
const SAVE_VERSION = 10;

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
    /* storage disabled; nothing to clear */
  }
}
