/**
 * Advance widths for Chakra Petch 700, as a fraction of font size, read off the font's own `hmtx`
 * table. Baked in rather than measured at runtime because jsdom has no canvas, so Pixi's text
 * measurement throws under test — and because a single averaged per-character ratio badly
 * misjudges names built from wide glyphs (`sellCarbon`) versus narrow ones (`sellIron`).
 */
const GLYPH_ADVANCE: Readonly<Record<string, number>> = {
  ' ': 0.272,
  '(': 0.348,
  ')': 0.348,
  '+': 0.564,
  '-': 0.432,
  '.': 0.238,
  '0': 0.652,
  '1': 0.382,
  '2': 0.574,
  '3': 0.603,
  '4': 0.579,
  '5': 0.606,
  '6': 0.622,
  '7': 0.522,
  '8': 0.638,
  '9': 0.627,
  A: 0.646,
  B: 0.67,
  C: 0.655,
  D: 0.688,
  E: 0.606,
  F: 0.576,
  G: 0.676,
  H: 0.698,
  I: 0.276,
  J: 0.58,
  K: 0.651,
  L: 0.561,
  M: 0.801,
  N: 0.697,
  O: 0.7,
  P: 0.646,
  Q: 0.7,
  R: 0.675,
  S: 0.637,
  T: 0.584,
  U: 0.7,
  V: 0.65,
  W: 0.879,
  X: 0.652,
  Y: 0.634,
  Z: 0.592,
  a: 0.575,
  b: 0.6,
  c: 0.558,
  d: 0.602,
  e: 0.583,
  f: 0.4,
  g: 0.602,
  h: 0.594,
  i: 0.272,
  j: 0.287,
  k: 0.567,
  l: 0.262,
  m: 0.861,
  n: 0.592,
  o: 0.592,
  p: 0.602,
  q: 0.595,
  r: 0.409,
  s: 0.536,
  t: 0.414,
  u: 0.591,
  v: 0.51,
  w: 0.729,
  x: 0.528,
  y: 0.593,
  z: 0.498,
};

/**
 * Charged for any character the table doesn't cover — notably `→`, which Chakra Petch has no glyph
 * for, so the browser substitutes it from an unknown fallback face. One em is a safe ceiling for
 * such a substitution, and over-charging only shrinks a label slightly rather than letting it spill.
 */
const FALLBACK_ADVANCE = 1;

/** Width of the widest line, so a `\n`-separated label is measured the way it is drawn. */
export function textWidthAt(text: string, fontSize: number): number {
  let widest = 0;
  for (const line of text.split('\n')) {
    let advance = 0;
    for (const char of line) advance += GLYPH_ADVANCE[char] ?? FALLBACK_ADVANCE;
    widest = Math.max(widest, advance);
  }
  return widest * fontSize;
}

/**
 * The largest size in `[min, max]` at which `text` renders no wider than `maxWidth`. Returns `min`
 * when even that overflows, so an absurdly long name degrades to "too small but still drawn"
 * rather than spilling across its neighbours.
 */
export function fitFontSize(
  text: string,
  maxWidth: number,
  { min, max }: { min: number; max: number },
): number {
  const unitWidth = textWidthAt(text, 1);
  if (unitWidth === 0) return max;
  const exact = maxWidth / unitWidth;
  if (exact <= min) return min;
  if (exact >= max) return max;
  // Re-multiplying by `unitWidth` can land an ulp above `maxWidth` for a label whose natural width
  // divides it exactly, which would make the returned size overflow the very bound it solves for.
  return textWidthAt(text, exact) > maxWidth ? exact * (1 - Number.EPSILON) : exact;
}
