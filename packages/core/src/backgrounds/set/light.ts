// Light and colour: skies, glows and studio light, sized to the canvas.
// Ported from the prototype (gen.py); see `docs/notes/backgrounds.md`.
import { mix, n1, rgba, rng, sin } from "../num.js";
import { BLUE, CYAN, MAGENTA, VIOLET, type Painter } from "../paint.js";
import type { BackgroundSpec } from "../types.js";

const GROUP = "Light and colour";

export const aurora: BackgroundSpec = {
  name: "aurora", label: "Aurora", group: GROUP, kind: "pitch",
  blurb: "A real aurora: green curtains with a sharp lower hem and rays fading up into teal and blue, hung above the diagram in a night sky, with a fainter band glowing up from the bottom.",
  draw(p: Painter) {
    const { W, H, S } = p;
    const r = rng(31);
    p.base = p.L("#E1E4E3", "#121518");
    p.vgrad([[0, p.L("#D9E6E6", "#0B1A22"), 1], [0.44, p.L("#E1E4E3", "#101619"), 1], [1, p.L("#E3E3E1", "#141517"), 1]]);
    const [GREEN, TEAL, SKY] = p.L(["#0EA678", "#0B8F9A", "#2F63D6"], ["#3BF0A0", "#2BD4C8", "#4A7DFF"]);
    // the broad glow under the curtains, and the band's along the foot
    p.glow(W * 0.62, H * 0.24, S * 0.55, GREEN, p.L(0.1, 0.16), 0.35, 12);
    p.glow(W * 0.8, H * 0.1, S * 0.35, SKY, p.L(0.06, 0.1), 0.5);
    p.glow(W * 0.3, H * 1.02, S * 0.5, GREEN, p.L(0.06, 0.09), 0.28, -4);
    p.glow(W * 0.62, H * 1.04, S * 0.3, TEAL, p.L(0.04, 0.06), 0.3);
    // A ray is a narrow rect filled with a gradient that rises from a sharp
    // hem through green into teal and sky. The theme's strength for each
    // curtain rides the gradient's colours, so the rays themselves — and
    // their per-ray opacity — are the same markup in both themes.
    const ray = (k: number) => {
      const id = p.id("au");
      const s = [[0, GREEN, 0], [0.035, GREEN, 1], [0.22, GREEN, 0.55], [0.55, TEAL, 0.22], [0.85, SKY, 0.07], [1, SKY, 0]] as const;
      p.defs.push(
        `<linearGradient id="${id}" x1="0" y1="1" x2="0" y2="0">` +
        s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${rgba(c, a * k)}"/>`).join("") + `</linearGradient>`,
      );
      return id;
    };
    const group = p.L(0.48, 0.58);
    // hem at the left, slope, wave, height, strength, x range
    const curtains = [
      [0.11, 0.24, 0.03, 0.2, ray(group), 1, 0.12, 1.04],
      [0.08, 0.06, 0.02, 0.12, ray(group), 0.55, -0.04, 0.55],
      // the fainter band along the bottom
      [0.985, -0.035, 0.012, 0.15, ray(group * p.L(0.62, 0.42)), 1, -0.06, 0.7],
    ] as const;
    // rays are sized to the canvas, so a bigger canvas gets wider rays, not
    // more of them: the count, and so the size, stays put
    const unit = S / 1448;
    for (const [y0, slope, amp, hh, grad, strength, xa, xb] of curtains) {
      const ph = r.range(0, 6);
      // rays are grouped by opacity, in steps of 0.05, on whole pixels: short,
      // repetitive markup that compresses well
      const byOp = new Map<number, [number, number, number, number][]>();
      for (let x = xa * W; x < xb * W;) {
        const u = (x - xa * W) / ((xb - xa) * W);
        const hem = H * (y0 + slope * u + amp * sin(u * 7 + ph) + amp * 0.5 * sin(u * 17 + ph * 2));
        const fold = 0.5 + 0.5 * sin(u * 23 + ph) * sin(u * 9 + 1.7);
        const lit = r.range(0.55, 1);
        const edge = Math.min(1, u / 0.12, (1 - u) / 0.18);
        const op = strength * edge * (0.35 + 0.65 * fold * Math.sqrt(fold)) * lit;
        const h = H * hh * (0.7 + 0.5 * fold) * r.range(0.8, 1.15);
        const w = r.range(4, 8) * unit;
        const q = Math.round(op * 20);
        if (q > 0) {
          const l = byOp.get(q) ?? [];
          l.push([Math.round(x), Math.round(hem - h), Math.max(1, Math.round(w)), Math.round(h)]);
          byOp.set(q, l);
        }
        x += w * 0.8;
      }
      // each ray stays its own element, as the gradient runs over its own box
      const paths = [...byOp].sort((a, b) => a[0] - b[0])
        .map(([q, l]) => `<g fill-opacity="${q / 20}">` +
          l.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`).join("") + `</g>`).join("");
      // each curtain is blurred over its own box, not over the canvas
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      for (const l of byOp.values())
        for (const [x, y, w, h] of l) {
          bx0 = Math.min(bx0, x); by0 = Math.min(by0, y);
          bx1 = Math.max(bx1, x + w); by1 = Math.max(by1, y + h);
        }
      const soft = p.blur("2.2 5", [bx0 - 7, by0 - 15, bx1 + 7, by1 + 15]);
      p.add(`<g fill="url(#${grad})" filter="url(#${soft})">${paths}</g>`);
    }
    // stars, in both themes; the light sky has none, so its are transparent
    let stars = "";
    for (let k = 0; k < 90; k++) {
      const x = r.range(0, W), y = r.range(0, H * 0.45);
      stars += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${r.range(0.4, 1).toFixed(2)}" fill-opacity="${r.range(0.15, 0.5).toFixed(2)}"/>`;
    }
    const m = p.maskLinear([[0, 1], [0.25, 0.8], [0.45, 0]]);
    p.add(`<g fill="${p.L("#FFFFFF00", "#FFFFFF")}" mask="url(#${m})">${stars}</g>`);
  },
};

export const frost: BackgroundSpec = {
  name: "frost", label: "Frost", group: GROUP, kind: "pitch",
  blurb: "Saturated colour behind a milky veil, like a frosted-glass panel, with heavier grain.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    // The prototype blurred five ellipses by 110px, which cost seconds to
    // rasterize; each is drawn as the blurred ellipse it makes instead.
    const a = p.L(0.55, 0.6);
    const blobs = [[0.08, 0.1, 0.34, MAGENTA], [0.42, 0.02, 0.3, VIOLET], [0.95, 0.3, 0.34, CYAN],
      [0.2, 0.92, 0.3, BLUE], [0.78, 0.98, 0.26, VIOLET]] as const;
    for (const [x, y, rr, c] of blobs) p.blob(x * W, y * H, rr * S, rr * S * 0.7, c, a, 110);
    p.fill(rgba(p.base, p.L(0.66, 0.73)));
    p.grain(0.08, 3);
  },
};

export const studio: BackgroundSpec = {
  name: "studio", label: "Studio", group: GROUP, kind: "pitch",
  blurb: "A seamless photo-studio sweep: lighter at the top, a soft spotlight behind the title, darker toward the floor. No colour at all.",
  draw(p: Painter) {
    const { W, H, S } = p;
    const [top, bot] = p.L(["#E9E9E7", "#D3D3D0"], ["#1E1E22", "#0E0E10"]);
    p.base = bot;
    p.vgrad([[0, top, 1], [0.55, mix(top, bot, 0.45), 1], [1, bot, 1]]);
    p.glow(W * 0.32, -H * 0.05, S * 0.6, "#FFFFFF", p.L(0.45, 0.07), 0.75);
    p.glow(W / 2, H * 1.25, S * 0.75, "#000000", p.L(0.1, 0.35), 0.6);
  },
};

export const horizon: BackgroundSpec = {
  name: "horizon", label: "Horizon", group: GROUP, kind: "pitch",
  blurb: "A luminous horizon line over a perspective floor grid, the sky cooling to blue above it and a violet-magenta glow where they meet: the diagram stands on a stage.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    const o = 0.6, hy = H * o;
    // the sky: cool overhead, warming toward the horizon
    p.vgrad([[0, BLUE, p.L(0.07, 0.12)], [o * 0.55, VIOLET, p.L(0.04, 0.07)], [o - 0.02, MAGENTA, p.L(0.08, 0.1)],
      [o, MAGENTA, p.L(0.1, 0.12)], [o + 0.05, VIOLET, p.L(0.03, 0.04)], [1, VIOLET, 0]]);
    // the glow on the horizon, in layers
    p.glow(W * 0.5, hy, S * 0.95, CYAN, p.L(0.08, 0.1), 0.16);
    p.glow(W * 0.5, hy, S * 0.62, VIOLET, p.L(0.3, 0.34), 0.3);
    p.glow(W * 0.5, hy, S * 0.3, MAGENTA, p.L(0.18, 0.2), 0.22);
    p.glow(W * 0.5, hy, S * 0.1, p.L("#FFFFFF", "#FFD6F0"), p.L(0.35, 0.22), 0.3);
    // the floor settles darker toward the viewer (in dark)
    p.vgrad([[o, "#000000", 0], [1, "#000000", p.L(0, 0.22)]]);
    // a fine luminous line, brightest in the middle, over a blurred bloom
    const lc = p.L("#7A5CFF", "#D9CCFF");
    const line = (k: number) => {
      const id = p.id("hl");
      const s = [[0, 0], [0.25, 0.25], [0.5, p.L(0.85, 0.9)], [0.75, 0.25], [1, 0]] as const;
      p.defs.push(`<linearGradient id="${id}">${s.map(([q, a]) => `<stop offset="${q}" stop-color="${rgba(lc, a * k)}"/>`).join("")}</linearGradient>`);
      return id;
    };
    const bloom = line(p.L(0.35, 0.45)), crisp = line(1), bl = p.blur(3);
    p.add(`<rect y="${n1(hy - 3)}" width="${W}" height="6" fill="url(#${bloom})" filter="url(#${bl})"/>`);
    p.add(`<rect y="${n1(hy - 0.6)}" width="${W}" height="1.2" fill="url(#${crisp})"/>`);
    // the floor grid: rays from a vanishing point, and rungs closing up
    // toward the horizon
    const vx = W * 0.5;
    const d: string[] = [];
    for (let i = -24; i <= 24; i++) {
      const xb = vx + i * 96;
      d.push(`M${n1(vx + i * 6)} ${n1(hy)}L${n1(vx + (xb - vx) * 2.2)} ${n1(hy + (H - hy) * 2.2)}`);
    }
    for (let k = 1; hy + 5 * k * k <= H; k++) d.push(`M0 ${n1(hy + 5 * k * k)}H${W}`);
    // the grid fades in below the horizon: a vertical gradient as the
    // stroke, which a mask over the canvas did at twice the cost
    const col = p.L("#5B47D6", "#9C8CFF"), k = p.L(0.26, 0.3), fade = p.id("hf");
    p.defs.push(
      `<linearGradient id="${fade}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${H}">` +
      ([[0.6, 0], [0.62, 0.25], [0.8, 0.8], [1, 1]] as const)
        .map(([q, a]) => `<stop offset="${q}" stop-color="${rgba(col, a * k)}"/>`).join("") + `</linearGradient>`,
    );
    p.add(`<path d="${d.join("")}" fill="none" stroke="url(#${fade})" stroke-width="0.72"/>`);
  },
};

export const spectrum: BackgroundSpec = {
  name: "spectrum", label: "Spectrum", group: GROUP, kind: "pitch",
  blurb: "Five strong colours (orange, pink, violet, green and olive) blended into a low band of light along the bottom.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    // as Frost: the blurred ellipses (by 80px) drawn as what they make. A
    // radial gradient's rim is as narrow as the ellipse is flat (here, two
    // thirds as wide in y), which keeps more colour at the foot; the alpha
    // is eased back to match.
    const a = p.L(0.34, 0.42) * 0.86;
    const cols = ["#ED7100", "#E7157B", "#8C4FFF", "#01A88D", "#7AA116"];
    cols.forEach((c, k) => p.blob(W * (0.02 + 0.24 * k), H * 1.03, S * 0.19, H * 0.17, c, a, 80));
  },
};
