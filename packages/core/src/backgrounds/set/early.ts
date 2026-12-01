// The first rounds of the set: light and texture on the neutral ground.
// Ported from the prototype (gen.py); see `docs/notes/backgrounds.md`.
import { diag, EASE_IN, n1, n4, rgba } from "../num.js";
import { BLUE, CYAN, MAGENTA, VIOLET, type Painter } from "../paint.js";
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

export const halo: BackgroundSpec = {
  name: "halo", label: "Halo", group: GROUP, kind: "pitch",
  blurb: "A corona over the title: a soft violet bloom with a luminous ring arcing across the top, a breath of cyan at its rim. The drawing's half stays neutral.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    const cx = W * 0.5, cy = -H * 0.16;
    p.glow(cx, cy, S * 0.7, VIOLET, p.L(0.2, 0.28), 0.62);
    p.glow(cx, cy, S * 0.34, MAGENTA, p.L(0.1, 0.14), 0.62);
    p.glow(cx, cy, S * 0.8, CYAN, p.L(0.05, 0.07), 0.55);
    const rx = W * 0.4, ry = H * 0.4;
    // The rings: the prototype blurred strokes (22px by 14, and two hairlines
    // by 2.2), which cost half a second to rasterize. A blurred stroke is a
    // Gaussian band with the stroke's ink spread over it; drawn as one.
    const band = (k: number, col: string, a: number, w: number, sd: number) => {
      const s = Math.sqrt(sd * sd + (w * w) / 12);
      return p.ring(cx, cy, rx * k, ry * k, col, Math.min(1, (a * w) / (s * 2.5066)), s);
    };
    const m = p.maskLinear([[0, 1], [0.22, 0.9], [0.36, 0]]);
    p.add(
      `<g mask="url(#${m})">` +
      band(1, VIOLET, p.L(0.1, 0.16), 22, 14) +
      band(1, p.L(VIOLET, "#B6A6FF"), p.L(0.45, 0.55), 1.01, 2.2) +
      band(1.32, CYAN, p.L(0.18, 0.24), 0.72, 2.2) +
      `</g>`,
    );
  },
};

export const dusk: BackgroundSpec = {
  name: "dusk", label: "Dusk", group: GROUP, kind: "pitch",
  blurb: "A sky just after sunset: cool blue overhead, a warm magenta-to-rose glow along the horizon at the foot of the diagram.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    p.vgrad([[0, BLUE, p.L(0.13, 0.18)], [0.3, BLUE, p.L(0.05, 0.07)], [0.5, BLUE, 0]]);
    p.vgrad([[0.45, MAGENTA, 0], [0.75, MAGENTA, p.L(0.06, 0.09)], [1, MAGENTA, p.L(0.14, 0.2)]]);
    p.glow(W * 0.58, H * 1.06, S * 0.7, "#FF6FA0", p.L(0.22, 0.26), 0.3);
    p.glow(W * 0.58, H * 1.02, S * 0.26, "#FFB08A", p.L(0.16, 0.14), 0.3);
  },
};

export const blueprint: BackgroundSpec = {
  name: "blueprint", label: "Blueprint", group: GROUP, kind: "field",
  blurb: "The architect's sheet: a minor line every 16px and a major every 64, on the layout's own grid, on pale blue or navy.",
  draw(p: Painter) {
    p.base = p.L("#DCE5EE", "#0E1C30");
    p.fill(p.base);
    p.frame = "veil";
    p.frameFill = p.L("#E3EAF1", "#132640");
    const col = p.L("#2F6FB5", "#7FB2EE");
    // one 64px tile; the major line is drawn on both edges of it, so each
    // tile carries half its width and the two halves meet at the seam
    const i = p.id("bp");
    p.defs.push(
      `<pattern id="${i}" patternUnits="userSpaceOnUse" width="64" height="64">` +
      `<path d="M16 0V64M32 0V64M48 0V64M0 16H64M0 32H64M0 48H64" fill="none" stroke="${rgba(col, 0.09)}" stroke-width="0.72"/>` +
      `<path d="M0 0V64M64 0V64M0 0H64M0 64H64" fill="none" stroke="${rgba(col, 0.16)}" stroke-width="0.72"/>` +
      `</pattern>`,
    );
    p.add(`<rect width="${p.W}" height="${p.H}" fill="url(#${i})"/>`);
  },
};

export const paper: BackgroundSpec = {
  name: "paper", label: "Paper", group: GROUP, kind: "pitch",
  blurb: "A sheet of good paper: warm, with a heavier tooth and a soft lift in the middle. Charcoal card stock in dark.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.base = p.L("#E7E3DA", "#1A1917");
    p.fill(p.base);
    p.glow(W * 0.5, H * 0.45, S * 0.6, "#FFFFFF", p.L(0.3, 0.035), 0.8);
    p.grain(p.L(0.09, 0.1), 11);
  },
};

export const prism: BackgroundSpec = {
  name: "prism", label: "Prism", group: GROUP, kind: "pitch",
  blurb: "All four of the mark's stops, one per corner. The loudest option.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    const a = p.L(0.22, 0.26);
    for (const [x, y, c] of [[0, 0, VIOLET], [W, 0, MAGENTA], [0, H, BLUE], [W, H, CYAN]] as const)
      p.glow(x, y, S * 0.7, c, a);
  },
};

export const ripple: BackgroundSpec = {
  name: "ripple", label: "Ripple", group: GROUP, kind: "pitch",
  blurb: "Rings spreading from the header corner like a signal, fading out over a faint violet wash.",
  draw(p: Painter) {
    const D = diag(p.W, p.H);
    p.fill(p.base);
    p.frame = "veil";
    p.glow(0, 0, D * 0.6, VIOLET, p.L(0.1, 0.14));
    // The rings fade out with distance from the corner. A radial mask did
    // that, but the mask is concentric with the rings, so each ring takes one
    // value of it: its opacity. And only a ring's quarter on the canvas is
    // drawn. That takes it from the slowest ground to rasterize to one of
    // the quicker.
    const R = D * 0.75;
    let rings = "";
    for (let r = 28; r < R; r += 28) {
      const t = (r / R) * 8, k = Math.min(7, Math.floor(t));
      const fade = 1 - (EASE_IN[k] + (EASE_IN[k + 1] - EASE_IN[k]) * (t - k));
      rings += `<path d="M${r} 0A${r} ${r} 0 0 1 0 ${r}" stroke-opacity="${n4(fade)}"/>`;
    }
    p.add(`<g fill="none" stroke="${rgba(VIOLET, p.L(0.3, 0.34))}" stroke-width="0.72">${rings}</g>`);
  },
};

export const field: BackgroundSpec = {
  name: "field", label: "Field", group: GROUP, kind: "pitch",
  blurb: "Mark's two glows with Grid's dots over them: colour and a drafting surface at once.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    p.frame = "veil";
    p.glow(0, 0, S * 0.85, VIOLET, p.L(0.22, 0.28));
    p.glow(W, H, S * 0.8, CYAN, p.L(0.16, 0.2));
    p.dots(p.L("#1B1446", "#FFFFFF"), p.L(0.16, 0.1));
  },
};
