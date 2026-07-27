import { FROM_COST, OF_PLACEMENT_COST } from './economy';

/** interval is intentionally absent: it never completes on its own, so it's introduced later, after the subscription/leak lesson from `from` is established. */
export type SourceKind = 'of' | 'from';

export interface SourceKindDef {
  kind: SourceKind;
  label: string;
  cost: number;
  /** `from`-only: its fixed total emission count, independent of the mine (see `sourceCap`). `of` has no fixed length — it only grows via purchased slots. */
  sequenceLength?: number;
  rateTicks: number;
  description: string;
  expandedDescription: string;
  docsUrl: string;
}

export const SOURCE_KINDS: Record<SourceKind, SourceKindDef> = {
  of: {
    kind: 'of',
    label: 'of',
    cost: OF_PLACEMENT_COST,
    rateTicks: 20,
    description: 'starts a stream from explicit packets',
    expandedDescription:
      'Grouped under Creation, though RxJS itself calls this a source operator. Emits exactly the packets you give it, in the order you add them, then completes. Free to place, but each slot costs more than the last to add — and on a mine with a byproduct, buying a slot resolves its material by the same odds as `from`. Nothing is extracted until you subscribe.',
    docsUrl: 'https://rxjs.dev/api/index/function/of',
  },
  from: {
    kind: 'from',
    label: 'from',
    cost: FROM_COST,
    sequenceLength: 6,
    rateTicks: 20,
    description: 'starts a stream from an iterable',
    expandedDescription:
      "Grouped under Creation, though RxJS itself calls this a source operator. Draws each packet live from the mine's odds, one at a time, until it's produced its full count, then completes. Nothing is extracted until you subscribe, and a forgotten subscription keeps draining upkeep even once it's done producing.",
    docsUrl: 'https://rxjs.dev/api/index/function/from',
  },
};
