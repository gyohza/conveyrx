import { describe, expect, it } from 'vitest';
import { BuildToolService } from './build-tool.service';

describe('BuildToolService', () => {
  it('starts with no cell selected', () => {
    const service = new BuildToolService();

    expect(service.selectedCell()).toBeNull();
  });

  it('tracks a selected cell, cleared only by deselecting', () => {
    const service = new BuildToolService();

    service.selectCell({ x: 2, y: 3 });
    expect(service.selectedCell()).toEqual({ x: 2, y: 3 });

    service.selectCell({ x: 1, y: 1 });
    service.deselect();
    expect(service.selectedCell()).toBeNull();
  });
});
