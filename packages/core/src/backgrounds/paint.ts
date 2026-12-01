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
import { EASE_IN, EASE_OUT, exp, lightness, n1, n4, rgba } from "./num.js";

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
    /** the theme's CSS font stack, for the one background that sets type */
    readonly font = "sans-serif",
  ) {
    this.base = canvas;
  }

  /** The canvas's size as one length: its diagonal scaled to equal the width
   *  at the reference canvas (1448×1040), where the set was designed. A pitch
   *  sizes its glows by this rather than by the width, so a tall, narrow
   *  canvas gets glows as big as a wide one of the same area. */
  get S(): number {
    return Math.sqrt(this.W * this.W + this.H * this.H) * 0.8122;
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

  /** A canvas-sized rect. */
  full(fill: string, extra = ""): string {
    return `<rect width="${this.W}" height="${this.H}" fill="${fill}"${extra}/>`;
  }

  /**
   * A rect filling only the part of the canvas inside the box centred on
   * (cx, cy) with half-sizes hx×hy. A gradient that is clear past its radius
   * needs no more, and resvg's cost is by the area painted: a canvas-wide
   * rect for a corner glow costs tens of milliseconds for nothing.
   */
  boxed(fill: string, cx: number, cy: number, hx: number, hy: number): string {
    const x0 = Math.max(0, Math.floor(cx - hx)), y0 = Math.max(0, Math.floor(cy - hy));
    const x1 = Math.min(this.W, Math.ceil(cx + hx)), y1 = Math.min(this.H, Math.ceil(cy + hy));
    if (x0 === 0 && y0 === 0 && x1 === this.W && y1 === this.H) return this.full(fill);
    if (x1 <= x0 || y1 <= y0) return "";
    return `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${fill}"/>`;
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
    const hy = rot ? Math.max(r, r * sy) : r * sy, hx = rot ? hy : r;
    this.add(this.boxed(`url(#${i})`, cx, cy, hx, hy));
  }

  /**
   * A blurred ellipse: flat at alpha `a` inside, falling off over `sd` px
   * at its rim, as a Gaussian blur of a filled ellipse does. Drawn as a
   * radial gradient (the rim is the normal curve's integral, as a logistic),
   * because a blur over a canvas-sized blob costs a second to rasterize.
   */
  blob(cx: number, cy: number, rx: number, ry: number, color: string, a: number, sd: number): void {
    const i = this.id("rb");
    const R = rx + 3 * sd;
    const at = (d: number) => a / (1 + exp((-1.702 * (rx - d)) / sd));
    let stops = `<stop offset="0" stop-color="${rgba(color, at(0))}"/>`;
    const d0 = Math.max(0, rx - 3 * sd);
    for (let k = 0; k <= 10; k++) {
      const d = d0 + ((R - d0) * k) / 10;
      if (d > 0) stops += `<stop offset="${n4(d / R)}" stop-color="${rgba(color, k === 10 ? 0 : at(d))}"/>`;
    }
    const tr = ry !== rx ? ` gradientTransform="translate(${n1(cx)} ${n1(cy)}) scale(1 ${n4(ry / rx)}) translate(${n1(-cx)} ${n1(-cy)})"` : "";
    this.defs.push(`<radialGradient id="${i}" cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(R)}" gradientUnits="userSpaceOnUse"${tr}>${stops}</radialGradient>`);
    this.add(this.boxed(`url(#${i})`, cx, cy, R, (R * ry) / rx));
  }

  /**
   * A soft elliptical ring of light: a Gaussian band `sd` px either side of
   * the ellipse rx×ry, peaking at alpha `a`; returns a rect painted with it. It is
   * what a blurred stroke looks like, as a banded radial gradient, which
   * costs nothing to rasterize where a blur over a canvas-wide ring costs
   * a hundred milliseconds or more.
   */
  ring(cx: number, cy: number, rx: number, ry: number, color: string, a: number, sd: number): string {
    const i = this.id("rr");
    const R = rx + 4 * sd;
    let stops = `<stop offset="0" stop-color="${rgba(color, 0)}"/>`;
    for (let d = -3.5; d <= 3.5; d += 0.5)
      stops += `<stop offset="${n4((rx + d * sd) / R)}" stop-color="${rgba(color, a * exp(-d * d / 2))}"/>`;
    const tr = ry !== rx ? ` gradientTransform="translate(${n1(cx)} ${n1(cy)}) scale(1 ${n4(ry / rx)}) translate(${n1(-cx)} ${n1(-cy)})"` : "";
    this.defs.push(`<radialGradient id="${i}" cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(R)}" gradientUnits="userSpaceOnUse"${tr}>${stops}</radialGradient>`);
    return this.boxed(`url(#${i})`, cx, cy, R, (R * ry) / rx);
  }

  /**
   * A Gaussian blur filter; returns its id. `sd` may be two numbers ("x y"). Pass `box` (x0, y0, x1, y1) where the blurred shape is
   * big and only part of it can be seen: a blur costs by the area it covers,
   * and the default region (the shape's box and half again each side) of a
   * canvas-wide ring is four canvases. The box is clipped to the canvas, with
   * room for the blur's tail.
   */
  blur(sd: number | string, box?: readonly [number, number, number, number]): string {
    const i = this.id("bl");
    let region = `x="-50%" y="-50%" width="200%" height="200%"`;
    if (box) {
      const [sx, sy = sx] = String(sd).split(" ").map(Number);
      const x0 = Math.max(box[0], -3 * sx), y0 = Math.max(box[1], -3 * sy);
      const x1 = Math.min(box[2], this.W + 3 * sx), y1 = Math.min(box[3], this.H + 3 * sy);
      region = `filterUnits="userSpaceOnUse" x="${n1(x0)}" y="${n1(y0)}" width="${n1(Math.max(1, x1 - x0))}" height="${n1(Math.max(1, y1 - y0))}"`;
    }
    this.defs.push(`<filter id="${i}" ${region}><feGaussianBlur stdDeviation="${sd}"/></filter>`);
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

  /** Film grain, to break up banding in a broad gradient, or as a texture
   *  (Paper's tooth). Opt-in, and cheap: the noise fills one 256px tile that
   *  repeats, so its cost does not grow with the canvas. It is zero-mean —
   *  lighter and darker grains in equal measure, each gain set from the
   *  ground's own lightness — so it adds texture without shifting the tone.
   *  `a` is a strength in the prototype's units (0.04 faint, 0.1 heavy). The
   *  theme reaches it only through the two flood colours, which the adaptive
   *  merge treats as colour. */
  grain(a: number, seed = 7): void {
    const f = this.id("gf"), t = this.id("gt");
    const lv = a * 55 / 255;
    const lb = Math.min(0.97, Math.max(0.03, lightness(this.base)));
    // The noise sits around 0.5 with a spread of about 0.1; `k` stretches it
    // to an alpha without clipping, and the flood's alpha sets the gain.
    const k = 2, gain = (side: number) => lv / side / (0.1 * k);
    const half = (sign: 1 | -1) =>
      `0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${sign * k} 0 0 0 ${n4(-sign * k * 0.5)}`;
    this.defs.push(
      `<filter id="${f}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">` +
      `<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${seed}" stitchTiles="stitch" result="n"/>` +
      `<feColorMatrix in="n" type="matrix" values="${half(1)}" result="a"/>` +
      `<feFlood flood-color="${rgba("#FFFFFF", gain(1 - lb))}"/><feComposite in2="a" operator="in" result="w"/>` +
      `<feColorMatrix in="n" type="matrix" values="${half(-1)}" result="b"/>` +
      `<feFlood flood-color="${rgba("#000000", gain(lb))}"/><feComposite in2="b" operator="in" result="d"/>` +
      `<feMerge><feMergeNode in="w"/><feMergeNode in="d"/></feMerge></filter>` +
      `<pattern id="${t}" patternUnits="userSpaceOnUse" width="256" height="256">` +
      `<rect width="256" height="256" filter="url(#${f})"/></pattern>`,
    );
    this.add(this.full(`url(#${t})`));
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
