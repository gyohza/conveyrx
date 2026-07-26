import { MATERIALS, type MaterialId } from './materials';
import type { SinkEntity } from '../core/entities';
import type { SimState } from '../core/state';

type SellMethodName = `sell${Capitalize<MaterialId>}`;

function sellAtListPrice(material: MaterialId) {
  return (state: SimState, sink: SinkEntity): number => {
    const amount = MATERIALS[material].sellPrice;
    if (sink.sinkType === 'cash') {
      state.economy.cash += amount;
      state.economy.saleCount += 1;
    } else {
      state.economy.research += amount;
    }
    state.economy.materialSaleCounts[material] =
      (state.economy.materialSaleCounts[material] ?? 0) + 1;
    return amount;
  };
}

/**
 * Per-material sell dispatch — one named method per material rather than a single templated
 * `sell<T>()`, so a future material can grow bespoke sell-time behavior without reshaping the
 * dispatch site in `stepSink`. Every method is built from the same {@link sellAtListPrice} factory
 * today; that's the correct resting state until one of them needs to diverge.
 */
export const Market: Record<SellMethodName, (state: SimState, sink: SinkEntity) => number> = {
  sellSand: sellAtListPrice('sand'),
  sellIron: sellAtListPrice('iron'),
  sellCarbon: sellAtListPrice('carbon'),
  sellCopper: sellAtListPrice('copper'),
  sellSlag: sellAtListPrice('slag'),
  sellGlass: sellAtListPrice('glass'),
  sellSilicon: sellAtListPrice('silicon'),
  sellSteel: sellAtListPrice('steel'),
  sellMotor: sellAtListPrice('motor'),
  sellSolarPanel: sellAtListPrice('solarPanel'),
  sellRover: sellAtListPrice('rover'),
};

export function sellMethodName(material: MaterialId): SellMethodName {
  return `sell${material.charAt(0).toUpperCase()}${material.slice(1)}` as SellMethodName;
}
