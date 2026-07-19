import { describe, expect, it } from 'vitest';
import { BuildToolService } from './build-tool.service';

describe('BuildToolService', () => {
  it('starts with no tool selected', () => {
    const service = new BuildToolService();

    expect(service.tool()).toBeNull();
  });

  it.each(['map', 'filter', 'take', 'of', 'from', 'erase'] as const)(
    'ignores selecting %s — all tools are drag-only and never click-armed',
    (kind) => {
      const service = new BuildToolService();

      service.select(kind);

      expect(service.tool()).toBeNull();
    },
  );

  it('leaves a selected cell untouched when a tool selection is ignored', () => {
    const service = new BuildToolService();
    service.selectCell({ x: 5, y: 5 });

    service.select('map');

    expect(service.selectedCell()).toEqual({ x: 5, y: 5 });
  });

  it('tracks a selected cell, cleared only by deselecting', () => {
    const service = new BuildToolService();
    expect(service.selectedCell()).toBeNull();

    service.selectCell({ x: 2, y: 3 });
    expect(service.selectedCell()).toEqual({ x: 2, y: 3 });

    service.select('erase');
    expect(service.selectedCell()).toEqual({ x: 2, y: 3 });

    service.selectCell({ x: 1, y: 1 });
    service.deselect();
    expect(service.selectedCell()).toBeNull();
  });
});
