import { describe, expect, it } from 'vitest';
import {
  MENU_MARGIN,
  computeMenuPlacement,
  computeSubmenuOffset,
  submenuHeight,
} from './function-picker-placement';

const VIEWPORT = { width: 1024, height: 768 };

describe('computeMenuPlacement', () => {
  it('falls back to the top-left corner without an anchor', () => {
    expect(computeMenuPlacement(null, VIEWPORT)).toEqual({ top: 0, left: 0 });
  });

  it('sits just below a cell with room underneath', () => {
    const anchor = new DOMRect(100, 200, 40, 40);

    const placement = computeMenuPlacement(anchor, VIEWPORT);

    expect(placement.top).toBeGreaterThan(anchor.bottom);
    expect(placement.left).toBe(anchor.left);
  });

  it('flips above a cell pinned to the bottom of the screen', () => {
    const anchor = new DOMRect(100, VIEWPORT.height - 30, 40, 40);

    const placement = computeMenuPlacement(anchor, VIEWPORT);

    expect(placement.top).toBeLessThan(anchor.top);
  });

  it('never places the menu above the top edge', () => {
    const anchor = new DOMRect(100, 0, 4, 4);

    const placement = computeMenuPlacement(anchor, { width: 1024, height: 40 });

    expect(placement.top).toBeGreaterThanOrEqual(MENU_MARGIN);
  });
});

describe('computeSubmenuOffset', () => {
  it('keeps the submenu level with the menu when it fits below', () => {
    expect(computeSubmenuOffset(100, 11, VIEWPORT)).toBe(0);
  });

  it('shifts the submenu up so its last method stays on screen', () => {
    const menuTop = VIEWPORT.height - 100;

    const offset = computeSubmenuOffset(menuTop, 11, VIEWPORT);

    expect(offset).toBeLessThan(0);
    expect(menuTop + offset + submenuHeight(11)).toBeLessThanOrEqual(VIEWPORT.height - MENU_MARGIN);
  });

  it('never shifts the submenu past the top edge, even when it cannot fit at all', () => {
    const shortViewport = { width: 1024, height: 200 };
    const menuTop = 150;

    const offset = computeSubmenuOffset(menuTop, 11, shortViewport);

    expect(menuTop + offset).toBeGreaterThanOrEqual(MENU_MARGIN);
  });

  it('never pushes the submenu below its menu', () => {
    expect(computeSubmenuOffset(10, 1, VIEWPORT)).toBe(0);
  });
});
