/** Deterministic PRNG — same seed always produces the same sequence, for reproducible procedural detail. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A 2D coordinate hash bound to `seed`, returning a value in `[0, 1)` for any `(x, y)`. */
export function createHash2(seed: number): (x: number, y: number) => number {
  return (x, y) => {
    const h = Math.sin((x + seed) * 127.1 + (y + seed * 1.37) * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
}
