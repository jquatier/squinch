// Backgrounds that carry the Squinch mark itself. The mark is the real one,
// lifted from docs/assets/mark.svg by scripts/gen-backgrounds-mark.ts.
import { MARK } from "../mark.generated.js";
import { n1, n4, rgba } from "../num.js";
import { BLUE, CYAN, MAGENTA, VIOLET, type Painter } from "../paint.js";
import type { BackgroundSpec } from "../types.js";

const GROUP = "Squinch brand";

/** Put the mark in defs, in its own gradients; returns the id of a `<g>`. */
export function markDef(p: Painter): string {
  const g = p.id("mk");
  const parts = MARK.paths.map(({ grad, d }) => {
    const id = p.id("mg");
    p.defs.push(
      `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${grad.x1}" y1="${grad.y1}" x2="${grad.x2}" y2="${grad.y2}">` +
      grad.stops.map((c, i) => `<stop offset="${i}" stop-color="${c}"/>`).join("") + `</linearGradient>`,
    );
    return `<path fill="url(#${id})" d="${d}"/>`;
  });
  p.defs.push(`<g id="${g}">${parts.join("")}</g>`);
  return g;
}

/** A `<use>` of the mark with its top-left at (x, y), `size` px square. */
export function markAt(id: string, x: number, y: number, size: number, extra = ""): string {
  return `<use href="#${id}" transform="translate(${n1(x)} ${n1(y)}) scale(${n4(size / MARK.size)}) translate(${-MARK.x} ${-MARK.y})"${extra}/>`;
}

export const watermark: BackgroundSpec = {
  name: "watermark", label: "Watermark", group: GROUP, kind: "pitch",
  blurb: "The Squinch mark, large and faint, settled into the bottom-right corner in its own gradients, with its colours glowing softly around it.",
  draw(p: Painter) {
    const { W, H } = p;
    const D = Math.sqrt(W * W + H * H);
    p.fill(p.base);
    p.glow(W * 0.9, H * 0.95, D * 0.366, CYAN, p.L(0.07, 0.11));
    p.glow(W * 0.95, H * 0.25, D * 0.284, MAGENTA, p.L(0.05, 0.08));
    const id = markDef(p);
    const sz = Math.min(W, H) * 0.62;
    p.add(markAt(id, W * 0.77 - sz / 2, H * 0.69 - sz / 2, sz, ` opacity="0.12"`));
  },
};

export const signature: BackgroundSpec = {
  name: "signature", label: "Signature", group: GROUP, kind: "pitch",
  blurb: "A made-with-Squinch sign-off: the mark's four colours as a fine band along the bottom edge with a soft glow above it, and the mark and name small in the bottom-right corner.",
  draw(p: Painter) {
    const { W, H } = p;
    p.fill(p.base);
    // the band's gradient twice: faint for the glow, near-solid for the band
    const band = (a: number) => {
      const id = p.id("sg");
      const s = [[0, MAGENTA], [0.35, BLUE], [0.65, VIOLET], [1, CYAN]] as const;
      p.defs.push(
        `<linearGradient id="${id}" x2="${W}" gradientUnits="userSpaceOnUse">` +
        s.map(([o, c]) => `<stop offset="${o}" stop-color="${rgba(c, a)}"/>`).join("") + `</linearGradient>`,
      );
      return id;
    };
    const glow = band(p.L(0.1, 0.15)), line = band(p.L(0.85, 0.9));
    const m = p.maskLinear([[0, 0], [0.7, 0], [1, 1]]);
    p.add(`<rect width="${W}" height="${H}" fill="url(#${glow})" mask="url(#${m})"/>`);
    p.add(`<rect y="${H - 3}" width="${W}" height="3" fill="url(#${line})"/>`);
    // The sign-off is a fixed size: on a canvas too narrow to give it room
    // beside the diagram it is left out rather than shrunk.
    if (W < 480) return;
    const id = markDef(p);
    const sz = 22, tx = W - 28;
    p.add(
      `<text x="${tx}" y="${H - 26}" text-anchor="end" font-family="${p.font.replace(/"/g, "'")}" font-size="13" ` +
      `font-weight="500" fill="${rgba(p.L("#000000", "#FFFFFF"), p.L(0.5, 0.55))}">Made with Squinch</text>`,
    );
    p.add(markAt(id, tx - 128 - sz, H - 26 - 16, sz));
  },
};
