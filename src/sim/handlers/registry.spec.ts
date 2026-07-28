import { describe, expect, it } from 'vitest';
import { getHandler, registerHandlers } from './registry';
import type { MachineHandler } from './registry';

describe('handler registry', () => {
  it('returns handlers that were registered in the exhaustive record', () => {
    const mapHandler: MachineHandler = { kind: 'map', step: () => [] };
    const filterHandler: MachineHandler = { kind: 'filter', step: () => [] };
    const takeHandler: MachineHandler = { kind: 'take', step: () => [] };
    const zipHandler: MachineHandler = { kind: 'zip', step: () => [] };

    registerHandlers({
      map: mapHandler,
      filter: filterHandler,
      take: takeHandler,
      zip: zipHandler,
    });

    expect(getHandler('map')).toBe(mapHandler);
    expect(getHandler('filter')).toBe(filterHandler);
    expect(getHandler('take')).toBe(takeHandler);
    expect(getHandler('zip')).toBe(zipHandler);
  });

  it('throws a clear error when no handler is registered for a machine kind', () => {
    // @ts-expect-error - deliberately an unregistered kind to exercise the error path
    expect(() => getHandler('unregistered-kind')).toThrow(/unregistered-kind/);
  });
});
