// The first rounds of the set: light and texture on the neutral ground.
// Ported from the prototype (gen.py); see `docs/notes/backgrounds.md`.
import { diag, n1, rgba } from "../num.js";
import { BLUE, CYAN, VIOLET, type Painter } from "../paint.js";
import type { BackgroundSpec } from "../types.js";

const GROUP = "Earlier";

export const mark: BackgroundSpec = {
  name: "mark", label: "Mark", group: GROUP, kind: "pitch",
  blurb: "The brand mark's two ends in opposite corners: violet behind the title, cyan under the far corner.",
  draw(p: Painter) {
    const { W, H } = p, D = diag(W, H);
    p.fill(p.base);
    p.glow(0, 0, D * 0.69, VIOLET, p.L(0.26, 0.34));
    p.glow(W, H, D * 0.65, CYAN, p.L(0.2, 0.26));
  },
};

export const tide: BackgroundSpec = {
  name: "tide", label: "Tide", group: GROUP, kind: "pitch",
  blurb: "A sky: blue across the top fading to the neutral ground, with a breath of cyan at the foot.",
  draw(p: Painter) {
    p.fill(p.base);
    p.vgrad([[0, BLUE, 0.2], [0.3, BLUE, 0.11], [0.6, BLUE, 0.04], [1, BLUE, 0]]);
    p.vgrad([[0.6, CYAN, 0], [0.85, CYAN, 0.05], [1, CYAN, 0.12]]);
  },
};

export const grid: BackgroundSpec = {
  name: "grid", label: "Grid", group: GROUP, kind: "field",
  blurb: "No colour: the drafting table. A dot on the layout's own 16px grid, and a soft vignette.",
  draw(p: Painter) {
    const { W, H } = p;
    p.fill(p.base);
    p.frame = "veil";
    // its own, rounder vignette replaces the shared one in dark
    p.vignette = p.L(1, 0);
    p.dots(p.L("#1C1C1A", "#FFFFFF"), p.L(0.16, 0.09), 16, 0.85);
    const i = p.id("vg");
    const a = p.L(0.07, 0.35);
    const st = ([[0, 0], [0.45, 0], [0.7, 0.35], [0.85, 0.7], [1, 1]] as const)
      .map(([o, v]) => `<stop offset="${o}" stop-color="${rgba("#000000", a * v)}"/>`).join("");
    p.defs.push(
      `<radialGradient id="${i}" cx="${W / 2}" cy="${H / 2}" r="${n1(diag(W, H) / 2)}" gradientUnits="userSpaceOnUse">${st}</radialGradient>`,
    );
    p.add(`<rect width="${W}" height="${H}" fill="url(#${i})"/>`);
  },
};
