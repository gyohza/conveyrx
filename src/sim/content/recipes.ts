import type { MaterialId } from './materials';

export type RecipeId = 'makeGlass' | 'makeSilicon';

export interface RecipeDef {
  id: RecipeId;
  label: string;
  from: MaterialId;
  to: MaterialId;
  cost: number;
}

export const RECIPES: Record<RecipeId, RecipeDef> = {
  makeGlass: { id: 'makeGlass', label: 'Make Glass', from: 'sand', to: 'glass', cost: 60 },
  makeSilicon: { id: 'makeSilicon', label: 'Make Silicon', from: 'sand', to: 'silicon', cost: 70 },
};

export type JoinRecipeId = 'makeSteel';

export interface JoinRecipeDef {
  id: JoinRecipeId;
  label: string;
  from: readonly [MaterialId, MaterialId];
  to: MaterialId;
  cost: number;
}

export const JOIN_RECIPES: Record<JoinRecipeId, JoinRecipeDef> = {
  makeSteel: {
    id: 'makeSteel',
    label: 'Make Steel',
    from: ['iron', 'carbon'],
    to: 'steel',
    cost: 90,
  },
};

/**
 * Throwing on a pair it cannot consume is the point, not an oversight: `zip` pairs positionally and
 * never inspects content, so a mismatched pair is a value the recipe genuinely cannot handle — the
 * same class of error as a sell method handed the wrong material, and it ends the subscription the
 * same way. Holding out for a matching pair instead would deadlock silently and misrepresent `zip`.
 *
 * Which physical side each half arrived on is not content, though — input ports are ordered by an
 * invisible compass sweep — so the pair is matched as an unordered multiset.
 */
export function joinProduct(recipe: JoinRecipeDef, materials: readonly MaterialId[]): MaterialId {
  const remaining = [...recipe.from];
  const consumed = materials.every((material) => {
    const index = remaining.indexOf(material);
    if (index === -1) return false;
    remaining.splice(index, 1);
    return true;
  });
  if (!consumed || remaining.length > 0) {
    throw new Error(`${recipe.id} cannot join ${materials.join(' and ')}`);
  }
  return recipe.to;
}
