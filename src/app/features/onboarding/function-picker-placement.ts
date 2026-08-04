import { clamp, type Viewport } from './coach-mark-placement';

export const MENU_MARGIN = 8;

const MENU_GAP = 4;
const MENU_PADDING = 8;
const ITEM_HEIGHT = 32;

export function submenuHeight(itemCount: number): number {
  return MENU_PADDING + itemCount * ITEM_HEIGHT;
}

/** Where row `index` of the menu sits, in viewport coordinates — what a submenu anchors itself to. */
export function menuRowTop(menuTop: number, index: number): number {
  return menuTop + MENU_PADDING / 2 + index * ITEM_HEIGHT;
}

export function computeMenuPlacement(
  anchorRect: DOMRect | null,
  viewport: Viewport,
  rowCount = 1,
): { top: number; left: number } {
  if (!anchorRect) return { top: 0, left: 0 };

  const menuHeight = MENU_PADDING + rowCount * ITEM_HEIGHT;
  const below = anchorRect.bottom + MENU_GAP;
  const fitsBelow = below + menuHeight + MENU_MARGIN <= viewport.height;
  const top = fitsBelow ? below : anchorRect.top - MENU_GAP - menuHeight;

  return { top: Math.max(MENU_MARGIN, top), left: anchorRect.left };
}

/**
 * How far a submenu rides above the row that opens it. The method list is an order of magnitude
 * taller than the row itself, so anchoring it flush drops most of the methods off the bottom of the
 * screen whenever the Subscriber sits low on the map.
 *
 * Measured against its own row rather than the menu top: a submenu that opens level with a lower row
 * would otherwise render above its trigger, and the diagonal reach for it crosses dead space outside
 * both elements — which closes the menu before the cursor arrives.
 */
export function computeSubmenuOffset(
  rowTop: number,
  itemCount: number,
  viewport: Viewport,
): number {
  const highestTop = MENU_MARGIN;
  const lowestTop = viewport.height - MENU_MARGIN - submenuHeight(itemCount);
  return clamp(Math.min(rowTop, lowestTop), highestTop, rowTop) - rowTop;
}
