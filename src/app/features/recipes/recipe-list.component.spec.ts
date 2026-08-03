import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { RecipeListComponent } from './recipe-list.component';
import { buildRecipeGraph } from '@sim/content/recipe-graph';
import { createStage1State } from '@sim/content/stage1-layout';
import { RECIPES } from '@sim/content/recipes';
import { gainPerPacket } from '@sim/testing/pricing';

function render() {
  const state = createStage1State();
  state.economy.peakCash = 100_000;
  const fixture = TestBed.createComponent(RecipeListComponent);
  fixture.componentRef.setInput('graph', buildRecipeGraph(state));
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

function card(el: HTMLElement, id: string): HTMLElement {
  const found = el.querySelector<HTMLElement>(`[data-recipe="${id}"]`);
  if (!found) throw new Error(`no card for ${id}`);
  return found;
}

describe('RecipeListComponent', () => {
  it('states the formula of a recipe as a sentence, not only as chips', () => {
    const text = card(render(), 'makeGlass').querySelector('[data-testid="formula-text"]');

    expect(text?.textContent).toMatch(/sand/i);
    expect(text?.textContent).toMatch(/map\(\)/);
    expect(text?.textContent).toMatch(/glass/i);
  });

  it('hides the decorative chip row from assistive tech so the sentence is not read twice', () => {
    const chips = card(render(), 'makeGlass').querySelector('[data-testid="formula"]');

    expect(chips?.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows what the operator costs to build and what the conversion earns per packet', () => {
    const text = card(render(), 'makeGlass').textContent ?? '';

    expect(text).toContain(`Ƶ${RECIPES.makeGlass.cost}`);
    expect(text).toContain(`+Ƶ${gainPerPacket(['sand'], 'glass')}`);
  });

  it('subtracts the summed price of both inputs from the gain a join earns', () => {
    const text = card(render(), 'makeSteel').textContent ?? '';

    expect(text).toMatch(/iron/i);
    expect(text).toMatch(/carbon/i);
    expect(text).toContain(`+Ƶ${gainPerPacket(['iron', 'carbon'], 'steel')}`);
  });

  it('marks a blocked recipe and names what is in the way', () => {
    const state = createStage1State();
    const fixture = TestBed.createComponent(RecipeListComponent);
    fixture.componentRef.setInput('graph', buildRecipeGraph(state));
    fixture.detectChanges();

    const steel = card(fixture.nativeElement, 'makeSteel');
    expect(steel.getAttribute('data-availability')).toBe('locked');
    expect(steel.textContent).toContain('map()');
  });

  it('lists the raw materials the map yields with their sell prices', () => {
    const sand = render().querySelector('[data-material="sand"]');

    expect(sand?.textContent).toContain('Sand');
    expect(sand?.textContent).toContain('4');
  });

  it('names the source a raw material comes out of', () => {
    expect(render().querySelector('[data-material="sand"]')?.textContent).toContain('Sand Dune');
  });

  it('shows a designed-but-unbuilt recipe as planned rather than hiding it', () => {
    const rover = card(render(), 'makeRover');

    expect(rover.getAttribute('data-availability')).toBe('planned');
    expect(rover.textContent).toContain('Rover');
  });

  it('states that a planned recipe has no operator instead of inventing one', () => {
    const motor = card(render(), 'makeMotor');

    expect(motor.querySelector('[data-testid="formula-text"]')?.textContent).toMatch(
      /no operator/i,
    );
  });
});
