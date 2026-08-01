import { beforeEach, describe, expect, it } from 'vitest';
import { SAVE_KEY, clearSavedGame, loadGame, saveGame } from './game-save';
import { createStage1State } from '@sim/content/stage1-layout';

describe('game-save', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns null when nothing has been saved', () => {
    expect(loadGame()).toBeNull();
  });

  it('round-trips a saved state', () => {
    const state = createStage1State();
    state.economy.cash = 42;

    saveGame(state);

    expect(loadGame()).toEqual(state);
  });

  it('discards a save written under a different schema version', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 999, state: createStage1State() }));

    expect(loadGame()).toBeNull();
  });

  it('discards a save written before the stage-1 source-count change (version 6)', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 6, state: createStage1State() }));

    expect(loadGame()).toBeNull();
  });

  it('discards a save written before sources carried a ceiling (version 11)', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 11, state: createStage1State() }));

    expect(loadGame()).toBeNull();
  });

  it('returns null for corrupted JSON instead of throwing', () => {
    localStorage.setItem(SAVE_KEY, 'not json');

    expect(() => loadGame()).not.toThrow();
    expect(loadGame()).toBeNull();
  });

  it('clearSavedGame removes the save', () => {
    saveGame(createStage1State());

    clearSavedGame();

    expect(loadGame()).toBeNull();
  });
});
