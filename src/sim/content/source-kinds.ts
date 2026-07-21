import { FROM_COST, OF_COST } from './economy';

/** interval is intentionally absent: it never completes on its own, so it's introduced later, after the subscription/leak lesson from `from` is established. */
export type SourceKind = 'of' | 'from';

export interface SourceKindDef {
  kind: SourceKind;
  label: string;
  cost: number;
  sequenceLength: number;
  rateTicks: number;
  description: string;
  expandedDescription: string;
  docsUrl: string;
}

export const SOURCE_KINDS: Record<SourceKind, SourceKindDef> = {
  of: {
    kind: 'of',
    label: 'of',
    cost: OF_COST,
    sequenceLength: 3,
    rateTicks: 20,
    description: 'starts a stream from explicit values',
    expandedDescription:
      'A source operator — RxJS calls this category "source" operators. Emits exactly the values you give it, in the order you pick them, then completes. Nothing is extracted until you subscribe, and you choose every value by hand — nothing is drawn from an iterable automatically.',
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
      'A source operator — RxJS calls this category "source" operators. Emits each item of the mine\'s yield in order, then completes. Nothing is extracted until you subscribe, and a forgotten subscription keeps draining upkeep even once it\'s done producing.',
    docsUrl: 'https://rxjs.dev/api/index/function/from',
  },
};
