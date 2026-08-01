import { Component, computed, input } from '@angular/core';
import { MATERIALS, materialColorHex } from '@sim/content/materials';
import type { SourceYield } from '@sim/core/entities';

const RADIUS = 12;
const DARK_GLYPH = '#020617';
const LIGHT_GLYPH = '#f8fafc';
/** Same slate as the panels this sits in, so the hairline reads as a gap rather than an outline. */
const DIVIDER = '#0f172a';

function relativeLuminance(color: number): number {
  const channel = (shift: number): number => {
    const srgb = ((color >> shift) & 0xff) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}

/** Sector of the full circle, drawn clockwise from 12 o'clock — two yields give two halves. */
function sectorPath(index: number, total: number): string {
  if (total === 1)
    return `M${RADIUS} 0 A${RADIUS} ${RADIUS} 0 1 1 ${RADIUS} 24 A${RADIUS} ${RADIUS} 0 1 1 ${RADIUS} 0 Z`;
  const point = (turn: number): string => {
    const angle = turn * 2 * Math.PI - Math.PI / 2;
    return `${(RADIUS + RADIUS * Math.cos(angle)).toFixed(3)} ${(RADIUS + RADIUS * Math.sin(angle)).toFixed(3)}`;
  };
  const largeArc = 1 / total > 0.5 ? 1 : 0;
  return `M${RADIUS} ${RADIUS} L${point(index / total)} A${RADIUS} ${RADIUS} 0 ${largeArc} 1 ${point((index + 1) / total)} Z`;
}

/**
 * A slot whose material has not been rolled yet: one coloured sector per material the source could
 * hand it. Deliberately shows no short code — nothing has been drawn, and the whole point of an
 * argument slot is that the source resolves it at emit time, differently on every subscription.
 */
@Component({
  selector: 'app-uncertain-material-icon',
  template: `
    <svg viewBox="0 0 24 24" class="absolute inset-0 size-full" aria-hidden="true">
      @for (sector of sectors(); track sector.material) {
        <path
          [attr.d]="sector.path"
          [attr.fill]="sector.color"
          [attr.stroke]="DIVIDER"
          stroke-width="1"
        />
      }
    </svg>
    <span class="relative">?</span>
  `,
  host: {
    class: 'relative inline-flex shrink-0 items-center justify-center rounded-full font-bold',
    role: 'img',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.font-size.px]': 'fontSize()',
    '[style.color]': 'glyphColor()',
    '[attr.aria-label]': 'label()',
  },
})
export class UncertainMaterialIconComponent {
  readonly yields = input.required<readonly SourceYield[]>();
  readonly size = input(24);
  protected readonly DIVIDER = DIVIDER;

  /** The glyph straddles every sector, so it takes one colour: whichever contrasts with the mix. */
  protected readonly glyphColor = computed(() => {
    const mean =
      this.yields().reduce(
        (sum, yielded) => sum + relativeLuminance(MATERIALS[yielded.material].color),
        0,
      ) / this.yields().length;
    return mean > 0.35 ? DARK_GLYPH : LIGHT_GLYPH;
  });

  protected readonly sectors = computed(() =>
    this.yields().map((yielded, index) => ({
      material: yielded.material,
      color: materialColorHex(yielded.material),
      path: sectorPath(index, this.yields().length),
    })),
  );

  protected readonly label = computed(() => {
    const total = this.yields().reduce((sum, yielded) => sum + yielded.weight, 0);
    const odds = this.yields()
      .map(
        (yielded) =>
          `${Math.round((yielded.weight / total) * 100)}% ${MATERIALS[yielded.material].label}`,
      )
      .join(', ');
    return `Not drawn yet — ${odds}`;
  });

  protected readonly fontSize = computed(() => Math.round(this.size() * 0.44));
}
