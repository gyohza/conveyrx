import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { MaterialIconComponent } from './material-icon.component';
import { MATERIALS, materialColorHex } from '@sim/content/materials';

describe('MaterialIconComponent', () => {
  it('renders the material short label as a circular, colored badge', () => {
    const fixture = TestBed.createComponent(MaterialIconComponent);
    fixture.componentRef.setInput('material', 'silicon');
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent?.trim()).toBe(MATERIALS.silicon.shortLabel);
    const probe = document.createElement('div');
    probe.style.backgroundColor = materialColorHex('silicon');
    expect(el.style.backgroundColor).toBe(probe.style.backgroundColor);
    expect(el.classList.contains('rounded-full')).toBe(true);
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe(MATERIALS.silicon.label);
  });

  it('sizes itself from the size input, defaulting to a sensible chip size', () => {
    const fixture = TestBed.createComponent(MaterialIconComponent);
    fixture.componentRef.setInput('material', 'iron');
    fixture.detectChanges();
    const defaultSize = parseFloat((fixture.nativeElement as HTMLElement).style.width);

    fixture.componentRef.setInput('size', 16);
    fixture.detectChanges();

    expect(parseFloat((fixture.nativeElement as HTMLElement).style.width)).toBe(16);
    expect(parseFloat((fixture.nativeElement as HTMLElement).style.width)).not.toBe(defaultSize);
  });
});
