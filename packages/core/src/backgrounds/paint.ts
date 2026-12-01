// The painter a background draws with: a handful of primitives that each
// append defs and layers, ported from the prototype that designed the set
// (squinch-brand/diagram-backgrounds-round3/gen.py).
//
// Two rules hold for every primitive, and every background inherits them:
//
// - **Light and dark draw the same markup.** The adaptive SVG merges a light
//   and a dark render attribute by attribute and refuses any difference that
//   is not a colour (render/adaptive.ts). So the theme may change a colour,
//   or a strength folded into a colour's alpha (`rgba`), and nothing else:
//   no element drawn in one theme and not the other, no number that moves.
//   Where a layer belongs to one theme only it is drawn in both, transparent
//   in the other.
// - **Ids are placeholders until the end.** `id()` hands out `@B…`, which
//   `index.ts` replaces with a name hashed from the finished markup.
import { EASE_IN, EASE_OUT, n1, n4, rgba } from "./num.js";

export const VIOLET = "#7858FF";
export const CYAN = "#15B6FF";
export const MAGENTA = "#C441FE";
export const BLUE = "#3585FF";

/** How a depth-0 container frame reads over the background. `tint` darkens
 *  (lightens, in dark) whatever is under it, so the background shows through;
 *  `veil` lays a mostly opaque sheet of the base colour, for line patterns
 *  that would otherwise run through the frame's contents. */
export type FrameMode = "tint" | "veil";

export class Painter {
  readonly defs: string[] = [];
  readonly layers: string[] = [];
  private n = 0;
  /** the ground's flat colour; a background may replace it (Blueprint, Paper) */
  base: string;
  frame: FrameMode = "tint";
  /** the veil's colour, when it should not be the theme's own recession */
  frameFill?: string;
  /** strength of the shared edge falloff, 0..1 */
  vignette = 1;

  constructor(
    readonly W: number,
    readonly H: number,
    readonly dark: boolean,
    readonly canvas: string,
    readonly recess: string,
  ) {
    this.base = canvas;
  }

  /** Pick by theme. The one place a background may branch on it, and only
   *  for a value — never for whether something is drawn. */
  L<T>(light: T, dark: T): T {
    return this.dark ? dark : light;
  }

  id(kind: string): string {
    this.n++;
    return `@B${kind}${this.n}`;
  }

  add(markup: string): void {
    this.layers.push(markup);
  }

  private full(fill: string, extra = ""): string {
    return `<rect width="${this.W}" height="${this.H}" fill="${fill}"${extra}/>`;
  }

  fill(color: string): void {
    this.add(this.full(color));
  }

  /** A linear gradient across the canvas, top to bottom by default.
   *  Stops are `[offset, colour, alpha]`. */
  vgrad(stops: [number, string, number][], x1 = 0, y1 = 0, x2 = 0, y2 = 1): void {
    const i = this.id("lg");
    const s = stops.map(([o, c, a]) => `<stop offset="${n4(o)}" stop-color="${rgba(c, a)}"/>`).join("");
    this.defs.push(`<linearGradient id="${i}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${s}</linearGradient>`);
    this.add(this.full(`url(#${i})`));
  }

  /** A soft radial glow with an eased falloff (no hard rim). `sy` squashes
   *  it vertically and `rot` turns it, about its own centre. */
  glow(cx: number, cy: number, r: number, color: string, a: number, sy = 1, rot = 0): void {
    const i = this.id("rg");
    const stops = EASE_OUT.map((e, k) => `<stop offset="${n4(k / 8)}" stop-color="${rgba(color, a * e)}"/>`).join("");
    const tr = sy !== 1 || rot
      ? ` gradientTransform="translate(${n1(cx)} ${n1(cy)}) rotate(${rot}) scale(1 ${n4(sy)}) translate(${n1(-cx)} ${n1(-cy)})"`
      : "";
    this.defs.push(
      `<radialGradient id="${i}" cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(r)}" gradientUnits="userSpaceOnUse"${tr}>${stops}</radialGradient>`,
    );
    this.add(this.full(`url(#${i})`));
  }

  /** A Gaussian blur filter; returns its id. */
  blur(sd: number): string {
    const i = this.id("bl");
    this.defs.push(`<filter id="${i}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${sd}"/></filter>`);
    return i;
  }

  /** A mask going from alpha `inner` at the centre to `outer` at radius r. */
  maskRadial(cx: number, cy: number, r: number, inner: number, outer: number): string {
    const g = this.id("mg"), m = this.id("mk");
    const stops = EASE_IN.map((e, k) => `<stop offset="${n4(k / 8)}" stop-color="${rgba("#FFFFFF", inner + (outer - inner) * e)}"/>`).join("");
    this.defs.push(
      `<radialGradient id="${g}" cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(r)}" gradientUnits="userSpaceOnUse">${stops}</radialGradient>` +
      `<mask id="${m}" maskUnits="userSpaceOnUse" x="0" y="0" width="${this.W}" height="${this.H}">${this.full(`url(#${g})`)}</mask>`,
    );
    return m;
  }

  /** A linear mask; stops are `[offset, alpha]`, top to bottom by default. */
  maskLinear(stops: [number, number][], x1 = 0, y1 = 0, x2 = 0, y2 = 1): string {
    const g = this.id("ml"), m = this.id("mk");
    const s = stops.map(([o, a]) => `<stop offset="${n4(o)}" stop-color="${rgba("#FFFFFF", a)}"/>`).join("");
    this.defs.push(
      `<linearGradient id="${g}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${s}</linearGradient>` +
      `<mask id="${m}" maskUnits="userSpaceOnUse" x="0" y="0" width="${this.W}" height="${this.H}">${this.full(`url(#${g})`)}</mask>`,
    );
    return m;
  }

  /** A dot on every `step` px, as a pattern tile — one rect for the whole
   *  field, whatever the canvas size. Anchored at the canvas origin, so the
   *  dots never move when the canvas grows. */
  dots(color: string, a: number, step = 16, r = 1): void {
    const i = this.id("dp");
    this.defs.push(
      `<pattern id="${i}" patternUnits="userSpaceOnUse" width="${step}" height="${step}">` +
      `<circle cx="${n1(step / 2)}" cy="${n1(step / 2)}" r="${n4(r)}" fill="${rgba(color, a)}"/></pattern>`,
    );
    this.add(this.full(`url(#${i})`));
  }

  /** The shared finish: light falls off toward the edges (a lens, not a
   *  frame), and on the light theme a soft lift across the top. Both are
   *  drawn in both themes — the lift is simply transparent in dark. */
  finish(): void {
    const { W, H } = this;
    const a = this.L(0.05, 0.24) * this.vignette;
    const i = this.id("fv");
    const st = ([[0, 0], [0.5, 0], [0.72, 0.3], [0.88, 0.7], [1, 1]] as const)
      .map(([o, v]) => `<stop offset="${o}" stop-color="${rgba("#000000", a * v)}"/>`).join("");
    const r = Math.sqrt(W * W + H * H) * 0.56;
    this.defs.push(
      `<radialGradient id="${i}" cx="${n1(W / 2)}" cy="${n1(H * 0.42)}" r="${n1(r)}" gradientUnits="userSpaceOnUse">${st}</radialGradient>`,
    );
    this.add(this.full(`url(#${i})`));
    this.glow(W * 0.5, -H * 0.1, W * 0.7, "#FFFFFF", this.L(0.22, 0) * this.vignette, 0.5);
  }

  /** The colour the ground settles to at its edges — what a host should
   *  fill around a diagram so it does not sit in a grey letterbox. */
  edge(): string {
    // the base, under the vignette's outer stop
    const a = this.L(0.05, 0.24) * this.vignette;
    const ch = (i: number) => parseInt(this.base.slice(1 + 2 * i, 3 + 2 * i), 16);
    let out = "#";
    for (let i = 0; i < 3; i++) out += Math.round(ch(i) * (1 - a)).toString(16).toUpperCase().padStart(2, "0");
    return out;
  }

  /** What a depth-0 frame is filled with over this ground. */
  frameColor(): string {
    if (this.frame === "tint") return this.L(rgba("#000000", 0.045), rgba("#FFFFFF", 0.03));
    return this.frameFill ? rgba(this.frameFill, 0.85) : rgba(this.recess, 0.78);
  }
}
