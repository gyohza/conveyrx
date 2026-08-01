import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ToolButtonComponent } from './tool-button.component';

const TEST_DOCS_URL = 'https://rxjs.dev/api/index/function/map';

function setInputs(
  fixture: ReturnType<typeof TestBed.createComponent<ToolButtonComponent>>,
  inputs: Partial<{
    label: string;
    detail: string;
    cost: number | null;
    affordable: boolean;
    docsUrl: string;
  }>,
): void {
  fixture.componentRef.setInput('label', inputs.label ?? 'map');
  fixture.componentRef.setInput('detail', inputs.detail ?? 'transforms items in a stream');
  if (inputs.cost !== undefined) fixture.componentRef.setInput('cost', inputs.cost);
  if (inputs.affordable !== undefined)
    fixture.componentRef.setInput('affordable', inputs.affordable);
  if (inputs.docsUrl !== undefined) fixture.componentRef.setInput('docsUrl', inputs.docsUrl);
}

describe('ToolButtonComponent', () => {
  it('shows the label, detail, and cost', () => {
    const fixture = TestBed.createComponent(ToolButtonComponent);
    setInputs(fixture, {
      label: 'map',
      detail: 'transforms items in a stream',
      cost: 70,
    });
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('map');
    expect(text).toContain('transforms items in a stream');
    expect(text).toContain('Ƶ70');
  });

  it('advertises no keyboard shortcut — every tool is drag-only, so a key press must never arm one', () => {
    const fixture = TestBed.createComponent(ToolButtonComponent);
    setInputs(fixture, {});
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[aria-hidden="true"]')).toBeNull();
  });

  it('keeps cost out of the truncated detail text so a long description never clips it', () => {
    const fixture = TestBed.createComponent(ToolButtonComponent);
    setInputs(fixture, { detail: 'starts a stream from an iterable', cost: 25 });
    fixture.detectChanges();

    const truncated = fixture.nativeElement.querySelector('.truncate') as HTMLElement;
    expect(truncated.textContent?.trim()).toBe('starts a stream from an iterable');
    expect(fixture.nativeElement.textContent).toContain('Ƶ25');
  });

  it('does not render a docs link when no docsUrl is given', () => {
    const fixture = TestBed.createComponent(ToolButtonComponent);
    setInputs(fixture, {});
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('a')).toBeNull();
  });

  it('renders a docs link pointing at the given URL, opening in a new tab', () => {
    const fixture = TestBed.createComponent(ToolButtonComponent);
    setInputs(fixture, { docsUrl: TEST_DOCS_URL });
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('a') as HTMLAnchorElement;
    expect(link).not.toBeNull();
    expect(link.href).toBe(TEST_DOCS_URL);
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });

  it('disables the main button when unaffordable', () => {
    const fixture = TestBed.createComponent(ToolButtonComponent);
    setInputs(fixture, { affordable: false });
    fixture.detectChanges();

    expect((fixture.nativeElement.querySelector('button') as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('marks its thumbnail as non-draggable, so a press-and-drag never gets hijacked into a native image drag', () => {
    const fixture = TestBed.createComponent(ToolButtonComponent);
    setInputs(fixture, {});
    fixture.componentRef.setInput('thumbnailUrl', 'data:image/png;base64,abc');
    fixture.detectChanges();

    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.draggable).toBe(false);
  });
});
