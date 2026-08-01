import { MATERIALS, type MaterialId } from './materials';
import { isTuple, materialText } from '../core/packet';
import type { Packet } from '../core/packet';
import type { SinkEntity } from '../core/entities';
import type { SimState } from '../core/state';

export type SellMethodName = `sell${Capitalize<MaterialId>}`;

export function sellMethodName(material: MaterialId): SellMethodName {
  return `sell${material.charAt(0).toUpperCase()}${material.slice(1)}` as SellMethodName;
}

export const SELL_METHOD_NAMES: readonly SellMethodName[] = (
  Object.keys(MATERIALS) as MaterialId[]
).map(sellMethodName);

/** How a method reads anywhere the player sees it — call parens included, so it shows as something
 * callable rather than a bare identifier. */
export function sellMethodLabel(name: SellMethodName): string {
  return `${name}()`;
}

/**
 * The same name broken over two lines for a map tile. `sellSolarPanel()` on one line has to shrink
 * past legibility to fit a single cell, whereas splitting after the `sell` prefix roughly halves
 * the widest line and buys back the font size.
 */
export function sellMethodTileLabel(name: SellMethodName): string {
  return `sell\n${name.slice('sell'.length)}()`;
}

function sellAtListPrice<M extends MaterialId>(material: M) {
  return (state: SimState, sink: SinkEntity, packet: Packet & { material: M }): number => {
    if (packet.material !== material) {
      throw new Error(
        `${sellMethodName(material)} cannot sell a ${materialText(packet.material)} packet`,
      );
    }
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
 * One static method per material, each typed to accept only a packet of its own material — e.g.
 * `MarketService.sellCarbon(state, sink, sandPacket)` is a compile error, not a maybe-triggered
 * runtime check. The player installs a specific method (e.g. `sellIron`) into the Subscriber, and
 * only a packet of that exact material sells through it. Every method is built from the same
 * {@link sellAtListPrice} factory today; that's the correct resting state until one needs bespoke
 * behavior.
 */
export class MarketService {
  static readonly sellSand = sellAtListPrice('sand');
  static readonly sellIron = sellAtListPrice('iron');
  static readonly sellCarbon = sellAtListPrice('carbon');
  static readonly sellCopper = sellAtListPrice('copper');
  static readonly sellSlag = sellAtListPrice('slag');
  static readonly sellGlass = sellAtListPrice('glass');
  static readonly sellSilicon = sellAtListPrice('silicon');
  static readonly sellSteel = sellAtListPrice('steel');
  static readonly sellMotor = sellAtListPrice('motor');
  static readonly sellSolarPanel = sellAtListPrice('solarPanel');
  static readonly sellRover = sellAtListPrice('rover');
}

/**
 * Hands an arriving packet to the sell methods the player installed in the Subscriber's `next`
 * column. A packet that none of them covers is still handed to one — and that method throws, which
 * is the entire point: a value the handler cannot process is a real error, not a silent drop.
 *
 * The matching method is preferred over the first, so installing several methods reads as a
 * dispatch table rather than a chain in which every material but one would throw. This is also the
 * one seam where method-to-packet pairing is checked at runtime rather than statically — TypeScript
 * cannot correlate a runtime string lookup with a runtime field, hence the cast, with each method's
 * own guard in {@link sellAtListPrice} backing it up. Direct `MarketService.sellX` calls keep the
 * full compile-time guarantee.
 *
 * There is no sell method for a tuple and never will be — a tuple is a pair of materials, not a
 * product — so one that reaches a Subscriber lands on the first installed method and throws. That is
 * `zip` without a `map` behind it, failing exactly where RxJS would.
 */
export function sellThroughSubscriber(
  state: SimState,
  sink: SinkEntity,
  packet: Packet,
  installed: readonly SellMethodName[],
): number {
  const { material } = packet;
  const name = isTuple(material)
    ? undefined
    : installed.find((method) => method === sellMethodName(material));
  const sell = MarketService[name ?? installed[0]] as (
    state: SimState,
    sink: SinkEntity,
    packet: Packet,
  ) => number;
  return sell(state, sink, packet);
}
