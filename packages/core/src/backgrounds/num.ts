// Numbers for backgrounds. Determinism is a non-negotiable (CLAUDE.md): the
// same source must draw byte-identical SVG on every platform, so nothing here
// calls `Math.random`, and nothing calls `Math.pow`, `Math.sin` or `Math.cos`
// either — their results are not pinned across JS engines the way `+ - * /`
// and `Math.sqrt` are (IEEE 754 requires those to be correctly rounded).
// Curves are constant tables, randomness is an integer hash, and every number
// reaching the string goes through one formatter.

/** A coordinate or length: one decimal place, no trailing zeros, never `-0`. */
export function n1(x: number): string {
  const r = Math.round(x * 10) / 10;
  if (r === 0) return "0";
  return String(r);
}

/** A unitless value that needs more room than a coordinate (gradient offsets,
 *  transform scales): up to four decimal places. */
export function n4(x: number): string {
  const r = Math.round(x * 10000) / 10000;
  if (r === 0) return "0";
  return String(r);
}

/** `#RRGGBB` plus an alpha byte. Alpha rides the colour rather than an
 *  `*-opacity` attribute so the adaptive merge treats a theme difference in
 *  strength as colour, which it is (render/adaptive.ts merges colour only).
 *  An alpha of 1 returns the bare six-digit colour. */
export function rgba(hex: string, a: number): string {
  const c = hex.slice(0, 7).toUpperCase();
  const v = Math.max(0, Math.min(255, Math.round(a * 255)));
  if (v === 255) return c;
  return c + v.toString(16).toUpperCase().padStart(2, "0");
}

/** Mix two `#RRGGBB` colours, `t` of the way from `a` to `b`. */
export function mix(a: string, b: string, t: number): string {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  let out = "#";
  for (let i = 0; i < 3; i++) {
    const v = Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t);
    out += v.toString(16).toUpperCase().padStart(2, "0");
  }
  return out;
}

/** Relative lightness of a `#RRGGBB`, 0..1 — enough to tell a light canvas
 *  from a dark one, which is all a background asks of a theme. */
export function lightness(hex: string): number {
  const ch = (i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  return (ch(0) * 0.299 + ch(1) * 0.587 + ch(2) * 0.114) / 255;
}

/** FNV-1a over a string, as eight hex digits. Names ids after the markup they
 *  stand for, so two renders that share a document (the HTML export) can
 *  never meet two different bodies under one id. */
export function hash8(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** An integer hash of a lattice point, mapped to [0, 1). Keyed on absolute
 *  cell coordinates rather than on a draw sequence, so a canvas that grows
 *  keeps every cell it had and only adds cells at the new edge. */
export function cell(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise at a point, on a lattice of `size` px cells. */
export function noise(x: number, y: number, size: number, seed: number): number {
  const fx = x / size, fy = y / size;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = fx - ix, ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = cell(ix, iy, seed), b = cell(ix + 1, iy, seed);
  const c = cell(ix, iy + 1, seed), d = cell(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** (1 − k/8)^2.2 for k = 0..8: the eased falloff of a glow, so it has no
 *  hard rim. A table, not a `pow` call (see the header). */
export const EASE_OUT = [1, 0.74545, 0.53105, 0.35558, 0.21764, 0.11558, 0.04737, 0.01031, 0];

/** (k/8)^1.6 for k = 0..8: the ramp of a radial mask. */
export const EASE_IN = [0, 0.0359, 0.10882, 0.20819, 0.32988, 0.47142, 0.6311, 0.80763, 1];

/** The diagonal of a W×H canvas. */
export const diag = (w: number, h: number) => Math.sqrt(w * w + h * h);

// ---------------------------------------------------------------- curves
// `Math.sin`, `Math.cos` and `Math.exp` are implementation-defined in
// precision (ECMA-262 only asks for an approximation), so two engines may
// disagree in the last bit — enough to flip a rounding and change a byte.
// These use `+ - * /` alone, which IEEE 754 pins.

const PI = 3.141592653589793;
const TAU = 2 * PI;

/** Sine to ~1e-9, from a range reduction and a Taylor series. */
export function sin(x: number): number {
  // reduce to [-π, π], then fold to [-π/2, π/2]
  let r = x - TAU * Math.round(x / TAU);
  if (r > PI / 2) r = PI - r;
  else if (r < -PI / 2) r = -PI - r;
  const r2 = r * r;
  // r - r³/3! + r⁵/5! - … to r¹³: error < (π/2)¹⁵/15! ≈ 6e-10
  return r * (1 - r2 / 6 * (1 - r2 / 20 * (1 - r2 / 42 * (1 - r2 / 72 * (1 - r2 / 110 * (1 - r2 / 156))))));
}

export function cos(x: number): number {
  return sin(x + PI / 2);
}

/** e^x for the range a background needs (|x| ≲ 60), to ~1e-12 relative:
 *  a short series on x/1024, squared back up ten times. */
export function exp(x: number): number {
  if (x < -700) return 0;
  const y = x / 1024;
  let e = 1 + y * (1 + y / 2 * (1 + y / 3 * (1 + y / 4 * (1 + y / 5 * (1 + y / 6)))));
  for (let i = 0; i < 10; i++) e *= e;
  return e;
}

/** Degrees to radians. */
export const rad = (deg: number) => (deg * PI) / 180;

// ---------------------------------------------------------------- randomness
/** A seeded stream of numbers in [0, 1) (mulberry32: integer arithmetic
 *  only, so every engine draws the same sequence). For pitches, which are
 *  drawn for one canvas; a field keys its randomness on cells instead
 *  (`cell`), so it keeps what it had when the canvas grows. */
export function rng(seed: number): { next(): number; range(a: number, b: number): number; int(n: number): number } {
  let s = seed | 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (n) => Math.floor(next() * n),
  };
}
