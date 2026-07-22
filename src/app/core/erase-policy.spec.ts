import { describe, expect, it } from 'vitest';
import { canEraseCell } from './erase-policy';
import type { SimState } from '@sim/core/state';
import type { GridPos } from '@sim/core/types';

const POS: GridPos = { x: 1, y: 1 };

function stateWithEntityKind(kind: 'source' | 'conveyor'): SimState {
  const empty = { sources: {}, sinks: {}, machines: {}, conveyors: {} };
  const collection = kind === 'source' ? 'sources' : 'conveyors';
  return { ...empty, [collection]: { a: { id: 'a', position: POS } } } as unknown as SimState;
}

describe('canEraseCell', () => {
  it('defers to the engine when it refuses (protected, active, or empty cell)', () => {
    const engine = { canErase: () => false, state: () => stateWithEntityKind('conveyor') };
    const onboarding = { canEraseSource: () => true };

    expect(canEraseCell(engine, onboarding, POS)).toBe(false);
  });

  it('allows erasing a non-source entity the engine approves', () => {
    const engine = { canErase: () => true, state: () => stateWithEntityKind('conveyor') };
    const onboarding = { canEraseSource: () => false };

    expect(canEraseCell(engine, onboarding, POS)).toBe(true);
  });

  it('blocks erasing a source while onboarding has it locked in place', () => {
    const engine = { canErase: () => true, state: () => stateWithEntityKind('source') };
    const onboarding = { canEraseSource: () => false };

    expect(canEraseCell(engine, onboarding, POS)).toBe(false);
  });

  it('allows erasing a source once onboarding releases the lock', () => {
    const engine = { canErase: () => true, state: () => stateWithEntityKind('source') };
    const onboarding = { canEraseSource: () => true };

    expect(canEraseCell(engine, onboarding, POS)).toBe(true);
  });
});
