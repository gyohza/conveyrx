import { FROM_COST, OF_PLACEMENT_COST } from './economy';

/** interval is intentionally absent: it never completes on its own, so it's introduced later, after the subscription/leak lesson from `from` is established. */
export type CreationKind = 'of' | 'from';

export interface CreationKindDef {
  kind: CreationKind;
  label: string;
  cost: number;
  /** `from`-only: its fixed total emission count, independent of the source (see `observableCap`). `of` has no fixed length — it only grows via purchased slots. */
  sequenceLength?: number;
  rateTicks: number;
  description: string;
  expandedDescription: string;
  docsUrl: string;
}

export const CREATION_KINDS: Record<CreationKind, CreationKindDef> = {
  of: {
    kind: 'of',
    label: 'of()',
    cost: OF_PLACEMENT_COST,
    rateTicks: 20,
    description: 'starts a stream from explicit packets',
    expandedDescription:
      'A creation operator: it builds an Observable out of the packets you list, emits exactly those, in the order you add them, and then completes. Free to place, but each slot costs more than the last to add — and on a source with a byproduct, buying a slot resolves its material by the same odds as `from`. Nothing is extracted until you subscribe.',
    docsUrl: 'https://rxjs.dev/api/index/function/of',
  },
  from: {
    kind: 'from',
    label: 'from()',
    cost: FROM_COST,
    sequenceLength: 6,
    rateTicks: 20,
    description: 'starts a stream from an iterable',
    expandedDescription:
      "A creation operator: it builds an Observable out of an iterable. Draws each packet live from the source's odds, one at a time, until it's produced its full count, then completes. Nothing is extracted until you subscribe, and a forgotten subscription keeps draining upkeep even once it's done producing.",
    docsUrl: 'https://rxjs.dev/api/index/function/from',
  },
};
