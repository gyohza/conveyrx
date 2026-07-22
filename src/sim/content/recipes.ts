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
