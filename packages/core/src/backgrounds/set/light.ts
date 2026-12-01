// Light and colour: skies, glows and studio light, sized to the canvas.
// Ported from the prototype (gen.py); see `docs/notes/backgrounds.md`.
import { cos, mix, n1, noise, rgba, rng, sin } from "../num.js";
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

// ---------------------------------------------------------------- night skies
// Orbit, Nebula and Flare came later than the rest of the set, drawn to sit
// beside Aurora and Horizon: one light phenomenon each, kept to the edges.

const PI = 3.141592653589793;

/** `n` stars, each placed by `at` as [x, y, alpha]: white in dark, and in
 *  light the same dots, transparent, so both themes draw one markup. */
function stars(p: Painter, seed: number, n: number, at: (r: ReturnType<typeof rng>) => [number, number, number]): void {
  const r = rng(seed);
  let s = "";
  for (let k = 0; k < n; k++) {
    const [x, y, a] = at(r);
    if (a <= 0.02) continue;
    s += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${r.range(0.4, 1.05).toFixed(2)}" fill-opacity="${a.toFixed(2)}"/>`;
  }
  p.add(`<g fill="${p.L("#FFFFFF00", "#FFFFFF")}">${s}</g>`);
}

/** A linear gradient in user space; stops are [offset, colour, alpha]. */
function lin(p: Painter, x1: number, y1: number, x2: number, y2: number, stops: readonly (readonly [number, string, number])[]): string {
  const id = p.id("lu");
  p.defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n1(x1)}" y1="${n1(y1)}" x2="${n1(x2)}" y2="${n1(y2)}">` +
    stops.map(([o, c, a]) => `<stop offset="${+o.toFixed(4)}" stop-color="${rgba(c, a)}"/>`).join("") + `</linearGradient>`);
  return id;
}

/** A radial gradient in user space; stops are [offset, colour, alpha]. */
function rad(p: Painter, cx: number, cy: number, r: number, stops: readonly (readonly [number, string, number])[]): string {
  const id = p.id("ru");
  p.defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(r)}">` +
    stops.map(([o, c, a]) => `<stop offset="${+o.toFixed(4)}" stop-color="${rgba(c, a)}"/>`).join("") + `</radialGradient>`);
  return id;
}

export const orbit: BackgroundSpec = {
  name: "orbit", label: "Orbit", group: GROUP, kind: "pitch",
  blurb: "The curve of a planet along the foot of the diagram, seen from orbit: a thin bright line of atmosphere, a sunrise breaking on its left, stars above.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.base = p.L("#E2E4EA", "#0A0C14");
    p.vgrad([[0, p.L("#DCE1EC", "#05070E"), 1], [0.7, p.L("#E3E5EA", "#0B0E18"), 1], [1, p.L("#E1E5EE", "#101626"), 1]]);
    stars(p, 71, 120, (r) => { const y = r.range(0, H * 0.8); return [r.range(0, W), y, r.range(0.15, 0.6) * (1 - y / (H * 0.8))]; });
    const R = S * 1.7, cx = W * 0.56, cy = H * 0.9 + R;
    const Rm = R * 1.1, o = R / Rm;
    const body = p.L("#D3D9E4", "#04060B");
    const air = p.L("#2F63D6", "#7CC4FF");
    // the planet, its lit rim and the air over it, in one gradient
    const g = rad(p, cx, cy, Rm, [
      [0, body, 1], [o - 0.05, body, 1], [o - 0.012, mix(body, air, p.L(0.08, 0.1)), 1], [o - 0.002, mix(body, air, p.L(0.3, 0.45)), 1],
      [o, air, p.L(0.7, 0.85)], [o + 0.0025, CYAN, p.L(0.3, 0.4)], [o + 0.012, BLUE, p.L(0.13, 0.16)],
      [o + 0.035, VIOLET, p.L(0.05, 0.06)], [o + 0.07, VIOLET, 0],
    ]);
    p.add(p.boxed(`url(#${g})`, cx, cy, Rm, Rm));
    // the sun, just breaking over the limb
    const sx = W * 0.16, sy = cy - Math.sqrt(R * R - (sx - cx) * (sx - cx));
    p.glow(sx, sy, S * 0.55, BLUE, p.L(0.08, 0.12), 0.45);
    p.glow(sx, sy, S * 0.22, CYAN, p.L(0.16, 0.22), 0.4);
    p.glow(sx, sy, S * 0.9, p.L("#FFFFFF", "#CFE6FF"), p.L(0.5, 0.5), 0.006);
    p.glow(sx, sy, S * 0.05, "#FFFFFF", p.L(0.8, 0.9));
    // the limb itself, crisp, brightest toward the sun
    const lg = lin(p, 0, 0, W, 0, [[0, "#FFFFFF", p.L(0.5, 0.75)], [sx / W, "#FFFFFF", p.L(0.95, 1)], [0.55, air, p.L(0.6, 0.6)], [1, air, p.L(0.25, 0.2)]]);
    p.add(`<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(R)}" fill="none" stroke="url(#${lg})" stroke-width="1.1"/>`);
  },
};

export const nebula: BackgroundSpec = {
  name: "nebula", label: "Nebula", group: GROUP, kind: "pitch",
  blurb: "Two clouds of glowing gas in opposite corners, magenta and violet over cyan, billowing and cut by dark dust, in a field of stars.",
  draw(p: Painter) {
    const { W, H, S } = p;
    const r = rng(53);
    p.base = p.L("#E5E3EA", "#0D0B15");
    p.vgrad([[0, p.L("#E3E0EB", "#100D1B"), 1], [1, p.L("#E6E5EA", "#0B0A11"), 1]]);
    // the broad wash under each cloud
    p.glow(W * 0.9, H * 0.08, S * 0.5, VIOLET, p.L(0.14, 0.24), 0.62, -22);
    p.glow(W * 0.08, H * 0.98, S * 0.42, BLUE, p.L(0.12, 0.2), 0.55, 14);
    // a cloud is many small puffs, set where noise is high, coloured hot at
    // the heart and cool at the rim
    const cloud = (cx: number, cy: number, rx: number, ry: number, n: number, seed: number, cols: readonly string[]) => {
      for (let i = 0; i < n; i++) {
        const a = r.range(0, 2 * PI), d = Math.sqrt(r.next());
        const x = cx + cos(a) * rx * d, y = cy + sin(a) * ry * d;
        const v = noise(x, y, S * 0.09, seed);
        if (v < 0.42) continue;
        const c = cols[Math.min(cols.length - 1, Math.floor(d * cols.length))];
        p.glow(x, y, S * r.range(0.04, 0.1) * (1.2 - 0.5 * d), c, p.L(0.1, 0.2) * Math.min(1, (v - 0.32) * 3), r.range(0.5, 1), r.range(-40, 40));
      }
    };
    cloud(W * 0.88, H * 0.1, S * 0.34, S * 0.22, 70, 3, ["#FF6FC4", MAGENTA, VIOLET, CYAN]);
    cloud(W * 0.1, H * 0.95, S * 0.28, S * 0.18, 48, 9, [CYAN, BLUE, VIOLET, MAGENTA]);
    // dust lanes: dark in the night, pale in the day
    for (const [x, y, rr, rot] of [[0.8, 0.13, 0.1, -25], [0.92, 0.2, 0.06, 10], [0.86, 0.04, 0.05, 40], [0.14, 0.93, 0.08, 18]] as const)
      p.glow(W * x, H * y, S * rr, p.L("#FFFFFF", "#000000"), p.L(0.3, 0.5), 0.28, rot);
    // stars, thickest in the clouds
    stars(p, 59, 280, (q) => {
      const x = q.range(0, W), y = q.range(0, H);
      const near = Math.max(1 - Math.sqrt((x / W - 0.86) ** 2 + (y / H - 0.12) ** 2) / 0.5, 1 - Math.sqrt((x / W - 0.12) ** 2 + (y / H - 0.94) ** 2) / 0.45, 0);
      return [x, y, q.range(0.1, 0.65) * (0.25 + 0.75 * near)];
    });
    // a few bright stars, with spikes
    let sp = "";
    for (const [x, y, k] of [[0.7, 0.07, 1], [0.95, 0.38, 0.7], [0.22, 0.84, 0.85], [0.04, 0.64, 0.6]] as const) {
      const X = W * x, Y = H * y, L = S * 0.018 * k;
      sp += `M${n1(X - L)} ${n1(Y)}h${n1(2 * L)}M${n1(X)} ${n1(Y - L)}v${n1(2 * L)}`;
      p.glow(X, Y, S * 0.012 * k, "#FFFFFF", p.L(0, 0.7));
    }
    p.add(`<path d="${sp}" stroke="${p.L("#FFFFFF00", "#FFFFFF8C")}" stroke-width="0.7"/>`);
  },
};

export const flare: BackgroundSpec = {
  name: "flare", label: "Flare", group: GROUP, kind: "pitch",
  blurb: "A light just off the top-right corner, as a lens sees it: a long blue streak across the top, a faint halo, and soft ghosts of the aperture down the far diagonal.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.base = p.L("#E3E3E4", "#0A0B12");
    p.vgrad([[0, p.L("#DFE3EC", "#0B0F1C"), 1], [0.5, p.L("#E3E3E3", "#0A0B12"), 1], [1, p.L("#E3E3E2", "#09090F"), 1]]);
    const sx = W * 0.9, sy = H * 0.06;
    p.glow(sx, sy, S * 0.6, BLUE, p.L(0.1, 0.16));
    p.glow(sx, sy, S * 0.2, CYAN, p.L(0.14, 0.22));
    p.add(p.ring(sx, sy, S * 0.26, S * 0.26, p.L(VIOLET, "#8FD6FF"), p.L(0.07, 0.08), S * 0.012));
    // the anamorphic streak: a glow squashed flat, and a fine core
    p.glow(sx, sy, W * 1.1, p.L(BLUE, "#4FA8FF"), p.L(0.25, 0.32), 0.018);
    p.glow(sx, sy, W * 0.95, p.L("#5B8CF0", "#DDEEFF"), p.L(0.45, 0.75), 0.0035);
    p.glow(sx, sy, S * 0.045, "#FFFFFF", p.L(0.9, 0.95));
    // ghosts down the line through the middle, kept off the middle itself
    const ex = W - sx * 0.95, ey = H - sy * 0.6;
    const ghosts = [
      [0.12, 0.016, CYAN, 0.22, 0], [0.2, 0.03, VIOLET, 0.1, 1], [0.27, 0.012, MAGENTA, 0.2, 0],
      [0.76, 0.045, MAGENTA, 0.08, 0], [0.86, 0.085, BLUE, 0.07, 1], [0.95, 0.028, CYAN, 0.16, 0], [1.06, 0.12, VIOLET, 0.05, 0],
    ] as const;
    let rims = "";
    for (const [t, rr, c, a, hex] of ghosts) {
      const x = sx + (ex - sx) * t, y = sy + (ey - sy) * t, R = S * rr;
      const k = p.L(0.7, 1.2);
      const fill = rad(p, x, y, R, [[0, c, a * 0.35 * k], [0.7, c, a * 0.6 * k], [0.95, c, a * k], [1, c, 0]]);
      if (hex) {
        const v = [0, 1, 2, 3, 4, 5].map((i) => `${n1(x + R * cos(i * PI / 3 + 0.3))} ${n1(y + R * sin(i * PI / 3 + 0.3))}`);
        p.add(`<path d="M${v.join("L")}Z" fill="url(#${fill})"/>`);
      } else p.add(`<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(R)}" fill="url(#${fill})"/>`);
      if (!hex) rims += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(R)}"/>`;
    }
    p.add(`<g fill="none" stroke="${p.L(rgba(VIOLET, 0.14), rgba("#FFFFFF", 0.12))}" stroke-width="0.8">${rims}</g>`);
  },
};

// ------------------------------------------------------------------ Bokeh
const AMBER = "#FFB347";

function disc(p: Painter, stops: readonly (readonly [number, string, number])[]): string {
  const id = p.id("rd");
  p.defs.push(`<radialGradient id="${id}">` + stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${rgba(c, a)}"/>`).join("") + `</radialGradient>`);
  return id;
}
const night = (p: Painter, top: string, bot: string) => {
  p.base = p.L("#E3E3E6", bot);
  p.vgrad([[0, p.L("#E0E1E9", top), 1], [1, p.L("#E4E4E5", bot), 1]]);
};

export const bokeh: BackgroundSpec = {
  name: "bokeh", label: "Bokeh", group: GROUP, kind: "pitch",
  blurb: "City lights far out of focus, as a long lens sees them at night: soft discs of cyan, violet, magenta and amber drifting in two corners.",
  draw(p: Painter) {
    const { W, H, S } = p;
    night(p, "#0B0B14", "#09090E");
    const cols = [CYAN, VIOLET, MAGENTA, AMBER, BLUE];
    // one gradient per colour, in each disc's own box: a bright rim, as an
    // out-of-focus light has
    const g = cols.map((c) => disc(p, [[0, c, p.L(0.09, 0.12)], [0.86, c, p.L(0.11, 0.14)], [0.94, c, p.L(0.15, 0.19)], [1, c, 0]]));
    p.glow(W * 0.88, H * 0.12, S * 0.4, VIOLET, p.L(0.06, 0.1));
    p.glow(W * 0.1, H * 0.9, S * 0.4, CYAN, p.L(0.06, 0.1));
    const r = rng(51);
    const by = new Map<number, string>();
    const cluster = (cx: number, cy: number, n: number, spread: number) => {
      for (let i = 0; i < n; i++) {
        const a = r.range(0, 2 * PI), d = spread * Math.sqrt(r.next());
        const x = cx + cos(a) * d * 1.3, y = cy + sin(a) * d * 0.8;
        const R = S * r.range(0.015, 0.06);
        const c = r.int(cols.length);
        by.set(c, (by.get(c) ?? "") + `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(R)}"/>`);
      }
    };
    cluster(W * 0.9, H * 0.1, 26, S * 0.22);
    cluster(W * 0.08, H * 0.92, 20, S * 0.18);
    for (const [c, s] of [...by].sort((a, b) => a[0] - b[0])) p.add(`<g fill="url(#${g[c]})">${s}</g>`);
  },
};

// Nightside came from a third round, the night side of a planet beside Orbit.
const RED = "#FF4D5E";
const ORANGE = "#FF8A3D";

export const nightside: BackgroundSpec = {
  name: "nightside", label: "Nightside", group: GROUP, kind: "pitch",
  blurb: "The night side of a planet along the foot of the diagram: its cities scattered in warm lights, a thin green line of airglow at the limb, stars above.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.base = p.L("#E2E4EA", "#0A0B12");
    p.vgrad([[0, p.L("#DDE1EA", "#06070D"), 1], [1, p.L("#E3E5EA", "#0C0F18"), 1]]);
    stars(p, 111, 150, (q) => { const y = q.range(0, H * 0.82); return [q.range(0, W), y, q.range(0.15, 0.6) * (1 - y / (H * 0.82))]; });
    const R = S * 1.6, cx = W * 0.62, cy = H * 0.85 + R;
    const Rm = R * 1.06, o = R / Rm;
    const body = p.L("#D4D8E2", "#04050A");
    const g = rad(p, cx, cy, Rm, [
      [0, body, 1], [o - 0.002, body, 1], [o, "#6CFFB0", p.L(0.35, 0.5)], [o + 0.003, "#2FD98A", p.L(0.18, 0.22)],
      [o + 0.009, RED, p.L(0.05, 0.07)], [o + 0.02, VIOLET, p.L(0.03, 0.04)], [o + 0.04, VIOLET, 0],
    ]);
    p.add(p.boxed(`url(#${g})`, cx, cy, Rm, Rm));
    // cities: specks clustered by noise on the visible cap, thinning toward
    // the limb, where they crowd as the surface turns away
    const r = rng(113);
    let s = "";
    for (let i = 0; i < 2600 && s.length < 16000; i++) {
      const x = r.range(0, W), top = cy - Math.sqrt(Math.max(0, R * R - (x - cx) * (x - cx)));
      if (top > H) continue;
      const y = r.range(top + 2, H);
      const v = noise(x, y * 2.2, S * 0.05, 7);
      if (v < 0.52) continue;
      const a = Math.min(1, (v - 0.5) * 3) * r.range(0.3, 1) * Math.min(1, (y - top) / (S * 0.02));
      if (a < 0.08) continue;
      s += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${r.range(0.6, 1.4).toFixed(2)}" fill-opacity="${a.toFixed(2)}"/>`;
    }
    p.add(`<g fill="${p.L("#B9802E", "#FFC46B")}">${s}</g>`);
    // the haze of light over the biggest cities
    for (let i = 0, n = 0; i < 400 && n < 16; i++) {
      const x = r.range(0, W), top = cy - Math.sqrt(Math.max(0, R * R - (x - cx) * (x - cx)));
      if (top > H - S * 0.01) continue;
      const y = r.range(top + S * 0.01, H);
      if (noise(x, y * 2.2, S * 0.05, 7) < 0.66) continue;
      p.glow(x, y, S * r.range(0.02, 0.045), p.L(ORANGE, AMBER), p.L(0.1, 0.16), 0.4);
      n++;
    }
    const lg = lin(p, 0, 0, W, 0, [[0, "#6CFFB0", p.L(0.2, 0.25)], [0.6, "#6CFFB0", p.L(0.6, 0.75)], [1, "#6CFFB0", p.L(0.25, 0.3)]]);
    p.add(`<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(R * (1 + 0.0015))}" fill="none" stroke="url(#${lg})" stroke-width="0.9"/>`);
  },
};

// Afterglow and Twilight came from a round of sunsets: the sky just after
// the sun has gone, with the glow it left behind and no disc.

/** A sky in bands: stops as [offset, light colour, dark colour]; the last
 *  band is the ground's flat colour too. */
function sky(p: Painter, stops: readonly (readonly [number, string, string])[]): void {
  const [, l, d] = stops[stops.length - 1];
  p.base = p.L(l, d);
  p.vgrad(stops.map(([o, a, b]) => [o, p.L(a, b), 1] as [number, string, number]));
}

export const afterglow: BackgroundSpec = {
  name: "afterglow", label: "Afterglow", group: GROUP, kind: "pitch",
  blurb: "Just after the sun has gone: the sky banded indigo, rose and amber down to the foot of the diagram, warmest where it set, the first stars out above.",
  draw(p: Painter) {
    const { W, H, S } = p;
    sky(p, [[0, "#E3E4F0", "#090A1A"], [0.4, "#E9E2EE", "#160F2E"], [0.7, "#F3DDE6", "#2C1238"], [0.9, "#F8E2D8", "#421632"], [1, "#FAE8D4", "#56202C"]]);
    p.glow(W * 0.4, H, S * 0.9, ORANGE, p.L(0.18, 0.18), 0.3);
    p.glow(W * 0.4, H, S * 0.4, AMBER, p.L(0.22, 0.2), 0.3);
    stars(p, 223, 90, (q) => { const y = q.range(0, H * 0.4); return [q.range(0, W), y, q.range(0.15, 0.55) * (1 - y / (H * 0.4))]; });
  },
};

export const twilight: BackgroundSpec = {
  name: "twilight", label: "Twilight", group: GROUP, kind: "pitch",
  blurb: "Horizon just after sunset: the sun gone, its glow still burning amber and rose on the luminous horizon line, indigo deepening overhead, the floor grid catching the last of it.",
  draw(p: Painter) {
    const { W, H, S } = p;
    const o = 0.6, hy = H * o, cx = W * 0.5;
    sky(p, [[0, "#E3E4F0", "#090A1A"], [o * 0.5, "#E9E2EE", "#160F2E"], [o * 0.8, "#F2DDE6", "#2A1238"], [o - 0.02, "#F7E1DA", "#3E1632"],
      [o, "#F9E6D6", "#48182E"], [o + 0.0005, "#E9E4EE", "#120C1E"], [1, "#ECE7EE", "#07060E"]]);
    // the glow the sun left on the horizon, in layers
    const k = 1.3;
    p.glow(cx, hy, S * 1.0, MAGENTA, p.L(0.1, 0.13) * k, 0.2);
    p.glow(cx, hy, S * 0.6, ORANGE, p.L(0.18, 0.18) * k, 0.22);
    p.glow(cx, hy, S * 0.28, AMBER, p.L(0.24, 0.2) * k, 0.26);
    p.glow(cx, hy, S * 0.09, p.L("#FFFFFF", "#FFE2C0"), p.L(0.35, 0.22) * k, 0.3);
    p.vgrad([[o, "#000000", 0], [1, "#000000", p.L(0, 0.22)]]);
    // a fine line, brightest where the sun went down, over a soft bloom
    const lc = p.L("#E8566E", "#FFD2A8"), la = p.L(0.85, 0.95);
    const lg = lin(p, 0, 0, W, 0, [[0, lc, 0], [0.2, lc, la * 0.25], [0.5, lc, la], [0.8, lc, la * 0.25], [1, lc, 0]]);
    p.glow(cx, hy, W * 0.6, lc, la * 0.35, 0.012);
    p.add(`<rect y="${n1(hy - 0.6)}" width="${W}" height="1.2" fill="url(#${lg})"/>`);
    // Horizon's floor grid: rays from the vanishing point, rungs closing up
    // toward the horizon, fading in below it
    const d: string[] = [];
    for (let i = -24; i <= 24; i++) {
      const xb = cx + i * 96;
      d.push(`M${n1(cx + i * 6)} ${n1(hy)}L${n1(cx + (xb - cx) * 2.2)} ${n1(hy + (H - hy) * 2.2)}`);
    }
    for (let j = 1; hy + 5 * j * j <= H; j++) d.push(`M0 ${n1(hy + 5 * j * j)}H${W}`);
    const gc = p.L("#C8587E", "#E87A8E"), ga = p.L(0.26, 0.28);
    const fg = lin(p, 0, 0, 0, H, [[o, gc, 0], [o + 0.02, gc, 0.25 * ga], [o + (1 - o) * 0.5, gc, 0.8 * ga], [1, gc, ga]]);
    p.add(`<path d="${d.join("")}" fill="none" stroke="url(#${fg})" stroke-width="0.72"/>`);
  },
};

export const ecliptic: BackgroundSpec = {
  name: "ecliptic", label: "Ecliptic", group: GROUP, kind: "pitch",
  blurb: "Faint orbits sweeping out of the bottom-left corner from a warm glow just out of view, a few with a point of light on them. A solar system as a diagram of itself.",
  draw(p: Painter) {
    const { W, H, S } = p;
    sky(p, [[0, "#E2E4EC", "#06070D"], [1, "#E6E7EB", "#0C0D15"]]);
    // the sun just out of view past the corner, and its glow
    const cx = -S * 0.06, cy = H + S * 0.05;
    p.glow(cx, cy, S * 0.55, AMBER, p.L(0.16, 0.14), 0.8);
    p.glow(cx, cy, S * 0.18, p.L("#FFE2B8", "#FFE9C8"), p.L(0.4, 0.3));
    // orbits as soft rings, flattened as if seen aslant, fainter going out
    const oc = p.L("#6C7390", "#B4BCDD");
    const r = rng(811);
    let rings = "";
    for (const [f, a] of [[0.24, 0.26], [0.38, 0.22], [0.55, 0.19], [0.76, 0.16], [1.02, 0.13], [1.32, 0.1]] as const)
      rings += p.ring(cx, cy, S * f, S * f * 0.46, oc, a * p.L(1.3, 1.2), 1);
    p.add(rings);
    // a planet on three of them
    for (const f of [0.38, 0.76, 1.02]) {
      const t = (r.range(18, 70) * PI) / 180, x = cx + S * f * cos(t), y = cy - S * f * 0.46 * sin(t);
      p.glow(x, y, S * 0.012, p.L("#7E86A8", "#DDE4FF"), p.L(0.6, 0.7));
    }
  },
};
