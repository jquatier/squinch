// Backgrounds that carry the Squinch mark itself. The mark is the real one,
// lifted from docs/assets/mark.svg by scripts/gen-backgrounds-mark.ts.
import { MARK } from "../mark.generated.js";
import { n1, n4 } from "../num.js";
import { CYAN, MAGENTA, type Painter } from "../paint.js";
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
