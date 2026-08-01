import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UncertainMaterialIconComponent } from './uncertain-material-icon.component';
import { materialColorHex } from '@sim/content/materials';
import type { SourceYield } from '@sim/core/entities';

const MIXED: SourceYield[] = [
  { material: 'iron', weight: 4 },
  { material: 'slag', weight: 1 },
];

function render(yields: SourceYield[]) {
  const fixture = TestBed.createComponent(UncertainMaterialIconComponent);
  fixture.componentRef.setInput('yields', yields);
  fixture.detectChanges();
  return fixture;
}

describe('UncertainMaterialIconComponent', () => {
  it('splits the circle into one differently-coloured half per possible material', () => {
    const fixture = render(MIXED);

    const fills = [...fixture.nativeElement.querySelectorAll('path')].map((path) =>
      (path as SVGPathElement).getAttribute('fill'),
    );
    expect(fills).toEqual([materialColorHex('iron'), materialColorHex('slag')]);
    expect(new Set(fills).size).toBe(2);
  });

  it('marks itself unknown rather than showing a material short code', () => {
    const fixture = render(MIXED);

    expect(fixture.nativeElement.textContent.trim()).toBe('?');
  });

  it('separates the halves with a hairline, so two close colours still read as two', () => {
    const fixture = render(MIXED);

    const strokes = [...fixture.nativeElement.querySelectorAll('path')].map((path) =>
      (path as SVGPathElement).getAttribute('stroke'),
    );
    expect(new Set(strokes).size).toBe(1);
    expect(strokes[0]).toBeTruthy();
  });

  it('flips the "?" to a light glyph over dark materials, and dark over light ones', () => {
    expect(render(MIXED).nativeElement.style.color).toBe('rgb(248, 250, 252)');
    expect(render([{ material: 'sand', weight: 1 }]).nativeElement.style.color).toBe(
      'rgb(2, 6, 23)',
    );
  });

  it('spells the odds out for screen readers, since the roll has not happened yet', () => {
    const fixture = render(MIXED);

    expect(fixture.nativeElement.getAttribute('aria-label')).toBe(
      'Not drawn yet — 80% Iron, 20% Slag',
    );
    expect(fixture.nativeElement.getAttribute('role')).toBe('img');
  });
});
