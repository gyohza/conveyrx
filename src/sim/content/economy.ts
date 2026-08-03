export const CONVEYOR_COST = 1;
export const FROM_COST = 140;
export const FILTER_COST = 110;

/** Flat, and the cheapest operator with two inputs: `zip` only packs packets into a tuple — the
 * `map` that turns that tuple into a product is a second tile, priced by its recipe. */
export const ZIP_COST = 60;

/**
 * Deliberately many times `ZIP_COST`, because `combineLatest` spends nothing: a single remembered
 * carbon keeps pairing with every iron that follows it, so as a crafting machine it strictly beats
 * the join it is meant to contrast with. The price is what stops it from simply replacing `zip` the
 * moment it unlocks — it has to be bought back out of the streams it does not consume.
 */
export const COMBINE_LATEST_COST = 480;
/**
 * Flat, unlike `take`'s per-unit scale: a longer quiet window is not a stronger machine, it is a
 * greedier one — it collapses more of the burst and throws away more packets. Pricing the window
 * would read as buying power where the player is really choosing how much to destroy.
 *
 * Deliberately above {@link INTERVAL_COST}, because its unlock gate offers cash as the escape hatch
 * around `everPlacedInterval`: priced any lower, the escape hatch would open the operator before the
 * endless stream it exists to fail against is even affordable.
 */
export const DEBOUNCE_TIME_COST = 260;

/**
 * Above {@link DEBOUNCE_TIME_COST} for the same reason that one sits above {@link INTERVAL_COST}:
 * `throttleTime` is the contrast to the trailing-edge wait, and its gate's cash branch must not
 * open it before the operator it is a contrast to.
 */
export const THROTTLE_TIME_COST = 320;

export const SUBSCRIBER_COST = 5;
export const START_CASH = 55;

/** Charged every tick an observable is subscribed, regardless of whether it's actively delivering. */
export const SUBSCRIPTION_UPKEEP_PER_TICK = 0.01;

/** Cost lives entirely in `of`'s argument slots, see {@link ofSlotCost}. */
export const OF_PLACEMENT_COST = 0;

/** Doubles per slot already bought: 1st $2, 2nd $4, 3rd $8, ... */
export function ofSlotCost(filledCount: number): number {
  return 2 * 2 ** filledCount;
}

export const SLOT_REFUND_RATE = 0.7;

/** Bankruptcy-assistance floor for the escalating `of` slot economy. */
export const CASH_FLOOR = 20;

export const CASH_FLOOR_REGROWTH_PER_TICK = SUBSCRIPTION_UPKEEP_PER_TICK * 2;

export const INTERVAL_COST = 220;

/**
 * An `interval` never completes, so its period is the only thing separating a trickle from a
 * torrent while upkeep stays flat per tick. Pricing it inversely to the period is what stops the
 * shortest one from being strictly the best pick.
 */
export const INTERVAL_PERIOD_COST_SCALE = 4000;

export function intervalPeriodCost(periodTicks: number): number {
  return INTERVAL_PERIOD_COST_SCALE / periodTicks;
}

export const TAKE_BASE_COST = 170;
export const TAKE_COST_PER_UNIT = 5;

export function takeCost(count: number): number {
  return TAKE_BASE_COST + count * TAKE_COST_PER_UNIT;
}

export function everAffordable(peakCash: number, cost: number): boolean {
  return peakCash >= cost;
}

/** Repeated sub-cent float arithmetic (e.g. per-tick upkeep) drifts; snap back to whole cents. */
export function roundCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}
