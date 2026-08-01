import { clamp, type Viewport } from './coach-mark-placement';

export const MENU_MARGIN = 8;

const MENU_GAP = 4;
const MENU_PADDING = 8;
const ITEM_HEIGHT = 32;
const MENU_HEIGHT = MENU_PADDING + ITEM_HEIGHT;

export function submenuHeight(itemCount: number): number {
  return MENU_PADDING + itemCount * ITEM_HEIGHT;
}

export function computeMenuPlacement(
  anchorRect: DOMRect | null,
  viewport: Viewport,
): { top: number; left: number } {
  if (!anchorRect) return { top: 0, left: 0 };

  const below = anchorRect.bottom + MENU_GAP;
  const fitsBelow = below + MENU_HEIGHT + MENU_MARGIN <= viewport.height;
  const top = fitsBelow ? below : anchorRect.top - MENU_GAP - MENU_HEIGHT;

  return { top: Math.max(MENU_MARGIN, top), left: anchorRect.left };
}

/**
 * How far the submenu rides above its trigger. The method list is an order of magnitude taller than
 * the one-row menu that opens it, so anchoring it flush to the menu drops most of the sell methods
 * off the bottom of the screen whenever the Subscriber sits low on the map.
 */
export function computeSubmenuOffset(
  menuTop: number,
  itemCount: number,
  viewport: Viewport,
): number {
  const highestTop = MENU_MARGIN;
  const lowestTop = viewport.height - MENU_MARGIN - submenuHeight(itemCount);
  return clamp(Math.min(menuTop, lowestTop), highestTop, menuTop) - menuTop;
}
