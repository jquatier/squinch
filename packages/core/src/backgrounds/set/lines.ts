// Line work: contours, lattices, traces and arches.
// Ported from the prototype (gen.py); see `docs/notes/backgrounds.md`.
import { cos, diag, exp, n1, rad, rgba, rng, sin } from "../num.js";
import { CYAN, BLUE, VIOLET, type Painter } from "../paint.js";
import { clip, polyline, simplify, type Pt } from "../path.js";
import type { BackgroundSpec } from "../types.js";

const GROUP = "Line work";

/** Marching squares over a lattice of heights: the line where `z` crosses
 *  `lv`, as joined polylines.
 *
 *  This runs once per level over the whole lattice (33 levels, a cell every
 *  8px), and was most of what made Contour the slowest background by an order
 *  of magnitude. So it allocates nothing for a cell the line misses and two
 *  points for one it crosses, and the joining works on numbers alone: an end
 *  is keyed by one number, ends that meet share a slot, and a slot's ends are
 *  a linked list in typed arrays. A line grown backward is collected and
 *  reversed rather than unshifted point by point. */
function contours(Z: Float64Array, nx: number, ny: number, xs: (i: number) => number, ys: (j: number) => number, lv: number): Pt[][] {
  // a segment k runs from end 2k to end 2k+1
  const pts: Pt[] = [];
  const cross = (ax: number, ay: number, bx: number, by: number, va: number, vb: number) => {
    const t = va === vb ? 0.5 : (lv - va) / (vb - va);
    pts.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
  };
  for (let j = 0; j < ny - 1; j++) {
    const y0 = ys(j), y1 = ys(j + 1), row = j * nx, below = row + nx;
    for (let i = 0; i < nx - 1; i++) {
      const tl = Z[row + i], tr = Z[row + i + 1], br = Z[below + i + 1], bl = Z[below + i];
      const c = (tl > lv ? 8 : 0) | (tr > lv ? 4 : 0) | (br > lv ? 2 : 0) | (bl > lv ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const x0 = xs(i), x1 = xs(i + 1);
      // the four sides' crossings, each made only where its case draws it
      // (top: x0,y0→x1,y0 · right: x1,y0→x1,y1 · bottom: x0,y1→x1,y1 · left: x0,y0→x0,y1)
      const L = c === 1 || c === 14 || c === 3 || c === 12 || c === 7 || c === 8 || c === 5 || c === 10;
      if (L) cross(x0, y0, x0, y1, tl, bl);
      switch (c) {
        case 1: case 14: cross(x0, y1, x1, y1, bl, br); break;
        case 3: case 12: cross(x1, y0, x1, y1, tr, br); break;
        case 7: case 8: cross(x0, y0, x1, y0, tl, tr); break;
        case 2: case 13: cross(x0, y1, x1, y1, bl, br); cross(x1, y0, x1, y1, tr, br); break;
        case 4: case 11: cross(x0, y0, x1, y0, tl, tr); cross(x1, y0, x1, y1, tr, br); break;
        case 6: case 9: cross(x0, y0, x1, y0, tl, tr); cross(x0, y1, x1, y1, bl, br); break;
        // a saddle: two segments
        case 5: cross(x0, y0, x1, y0, tl, tr); cross(x0, y1, x1, y1, bl, br); cross(x1, y0, x1, y1, tr, br); break;
        case 10: cross(x0, y1, x1, y1, bl, br); cross(x0, y0, x1, y0, tl, tr); cross(x1, y0, x1, y1, tr, br); break;
      }
    }
  }
  // Join the segments end to end. Two ends meet when they agree to a
  // hundredth of a pixel; the ends that meet at one place are a list, in the
  // order the scan made them.
  const m = pts.length, n = m >> 1;
  const slotOf = new Int32Array(m), next = new Int32Array(m).fill(-1);
  const head: number[] = [], tail: number[] = [];
  const slots = new Map<number, number>();
  for (let e = 0; e < m; e++) {
    const q = pts[e];
    const key = (Math.round(q[0] * 100) + 0x4000000) * 0x4000000 + Math.round(q[1] * 100) + 0x2000000;
    let s = slots.get(key);
    if (s === undefined) {
      slots.set(key, (s = head.length));
      head.push(e);
      tail.push(e);
    } else {
      next[tail[s]] = e;
      tail[s] = e;
    }
    slotOf[e] = s;
  }
  const used = new Uint8Array(n);
  /** Walk on from end `e`, appending each point reached. */
  const grow = (e: number, into: Pt[]) => {
    for (;;) {
      let f = head[slotOf[e]];
      while (f !== -1 && used[f >> 1]) f = next[f];
      if (f === -1) return;
      used[f >> 1] = 1;
      e = f ^ 1;
      into.push(pts[e]);
    }
  };
  const lines: Pt[][] = [];
  for (let k = 0; k < n; k++) {
    if (used[k]) continue;
    used[k] = 1;
    const fwd: Pt[] = [pts[2 * k], pts[2 * k + 1]], back: Pt[] = [];
    grow(2 * k + 1, fwd);
    grow(2 * k, back);
    lines.push(back.length ? back.reverse().concat(fwd) : fwd);
  }
  return lines;
}

export const contour: BackgroundSpec = {
  name: "contour", label: "Contour", group: GROUP, kind: "pitch",
  blurb: "Topographic contour lines in violet, every fifth line heavier, as if the system were a landscape.",
  draw(p: Painter) {
    const { W, H } = p;
    p.fill(p.base);
    p.frame = "veil";
    const step = 8;
    const nx = Math.floor(W / step) + 3, ny = Math.floor(H / step) + 3;
    const xs = (i: number) => i * step - step, ys = (j: number) => j * step - step;
    const r = rng(5);
    const hills = Array.from({ length: 14 }, () => {
      const cx = r.range(-0.1, 1.1) * W, cy = r.range(-0.1, 1.1) * H, s = r.range(140, 380);
      return [cx, cy, 1 / (2 * s * s), r.range(-1, 1)] as const;
    });
    const Z = new Float64Array(nx * ny);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x = xs(i), y = ys(j);
        let z = 0.25 * sin(x / 260 + 1.3) * cos(y / 210);
        for (const [cx, cy, k, a] of hills) z += a * exp(-((x - cx) * (x - cx) + (y - cy) * (y - cy)) * k);
        Z[j * nx + i] = z;
        if (z < lo) lo = z;
        if (z > hi) hi = z;
      }
    const thin: string[] = [], thick: string[] = [];
    for (let li = 1; li < 33; li++) {
      const lv = lo + ((hi - lo) * li) / 33;
      for (const line of contours(Z, nx, ny, xs, ys, lv)) {
        const d = polyline(simplify(line, 0.45));
        if (d) (li % 5 === 1 ? thick : thin).push(d);
      }
    }
    const col = p.L("#4B3BC0", "#A99BFF");
    const m = p.maskRadial(W * 0.45, H * 0.45, diag(W, H) * 0.6, 0.45, 1);
    p.add(
      `<g mask="url(#${m})" fill="none">` +
      `<path d="${thin.join("")}" stroke="${rgba(col, p.L(0.18, 0.16))}" stroke-width="0.72"/>` +
      `<path d="${thick.join("")}" stroke="${rgba(col, p.L(0.34, 0.3))}" stroke-width="0.86"/></g>`,
    );
  },
};

export const iso: BackgroundSpec = {
  name: "iso", label: "Iso", group: GROUP, kind: "pitch",
  blurb: "An isometric lattice at the mark's own 30° angles, faintly violet, with every fourth line heavier.",
  draw(p: Painter) {
    const { W, H } = p;
    p.fill(p.base);
    p.frame = "veil";
    const gap = 16 * 0.8660254037844386 * 1.5;
    const D = diag(W, H);
    const thin: string[] = [], thick: string[] = [];
    for (const ang of [30, 90, 150]) {
      const dx = cos(rad(ang)), dy = sin(rad(ang));
      const kmax = Math.floor(D / gap) + 2;
      for (let k = -kmax; k <= kmax; k++) {
        const ox = -dy * k * gap, oy = dx * k * gap;
        const seg = clip([ox - dx * D, oy - dy * D], [ox + dx * D, oy + dy * D], 0, 0, W, H);
        if (seg) (k % 4 === 0 ? thick : thin).push(polyline(seg));
      }
    }
    const col = p.L("#3B3480", "#B4ABFF");
    const m = p.maskRadial(W * 0.45, H * 0.45, D * 0.6, 0.4, 1);
    p.add(
      `<g mask="url(#${m})" fill="none">` +
      `<path d="${thin.join("")}" stroke="${rgba(col, p.L(0.1, 0.08))}" stroke-width="0.58"/>` +
      `<path d="${thick.join("")}" stroke="${rgba(col, p.L(0.22, 0.18))}" stroke-width="0.72"/></g>`,
    );
  },
};

export const hex: BackgroundSpec = {
  name: "hex", label: "Hex", group: GROUP, kind: "field",
  blurb: "A honeycomb that shows only toward the edges and corners; the middle of the diagram stays clean.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    // pointy-top hexagons; the tile is one hexagon and the stem to the next row
    const s = 14, w = 24.2; // √3·s, at the tenth the prototype drew it
    const id = p.id("hx");
    const d = `M${n1(w / 2)} 0L${n1(w)} ${s / 2}L${n1(w)} ${1.5 * s}L${n1(w / 2)} ${2 * s}L0 ${1.5 * s}L0 ${s / 2}Z` +
      `M${n1(w / 2)} ${2 * s}V${3 * s}`;
    p.defs.push(
      `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${w}" height="${3 * s}">` +
      `<path d="${d}" fill="none" stroke="${rgba(p.L("#000000", "#FFFFFF"), p.L(0.19, 0.17))}" stroke-width="0.72"/></pattern>`,
    );
    const m = p.maskRadial(W * 0.5, H * 0.5, diag(W, H) * 0.55, 0, 1);
    p.add(`<rect width="${W}" height="${H}" fill="url(#${id})" mask="url(#${m})"/>`);
    p.glow(W, H, S * 0.45, CYAN, p.L(0.1, 0.14));
  },
};

export const flow: BackgroundSpec = {
  name: "flow", label: "Flow", group: GROUP, kind: "pitch",
  blurb: "A bundle of fine violet-to-cyan lines sweeping up from the bottom-left corner, like a long exposure of traffic.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    const id = p.id("fl");
    // the prototype's 0.5 stroke opacity rides the colours
    p.defs.push(
      `<linearGradient id="${id}" x1="0" y1="${H}" x2="${W}" y2="0" gradientUnits="userSpaceOnUse">` +
      `<stop offset="0" stop-color="${rgba(VIOLET, 0.5)}"/><stop offset="0.55" stop-color="${rgba(BLUE, 0.5)}"/>` +
      `<stop offset="1" stop-color="${rgba(CYAN, 0.5)}"/></linearGradient>`,
    );
    let d = "";
    for (let i = 0; i < 80; i++) {
      const u = i / 79;
      const y0 = H * (0.7 + 0.34 * u), y3 = H * (0.08 + 0.3 * u);
      const c1x = W * (0.35 + 0.06 * sin(u * 5)), c1y = H * (1.02 + 0.05 * u);
      const c2x = W * (0.62 - 0.05 * u), c2y = H * (0.22 + 0.32 * u);
      d += `M-40 ${n1(y0)}C${n1(c1x)} ${n1(c1y)} ${n1(c2x)} ${n1(c2y)} ${W + 40} ${n1(y3)}`;
    }
    const m = p.maskLinear([[0, 0], [0.25, 1], [0.75, 1], [1, 0.15]], 0, 0, 1, 0);
    p.add(`<path mask="url(#${m})" d="${d}" fill="none" stroke="url(#${id})" stroke-width="0.72"/>`);
    p.glow(0, H, S * 0.4, VIOLET, p.L(0.1, 0.14));
  },
};

/** (1 − k/25)^1.3 for k = 0..24: how the arches fade outward. A table, not
 *  a `pow` call (see num.ts). */
const ARCH_FADE = [1, 0.94831, 0.89727, 0.84689, 0.79719, 0.7482, 0.69993, 0.65243, 0.60571, 0.5598, 0.51475,
  0.47059, 0.42737, 0.38514, 0.34394, 0.30386, 0.26497, 0.22735, 0.19112, 0.15641, 0.12341, 0.09233, 0.06352, 0.0375, 0.01523];

export const arches: BackgroundSpec = {
  name: "arches", label: "Arches", group: GROUP, kind: "pitch",
  blurb: "Nested quarter-arches in two corners, the architectural squinch the tool is named for: violet top-left, cyan bottom-right.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    p.glow(0, 0, S * 0.42, VIOLET, p.L(0.12, 0.18));
    p.glow(W, H, S * 0.42, CYAN, p.L(0.1, 0.15));
    const corners = [[0, 0, 1, p.L("#5B47D6", "#A99BFF")], [W, H, -1, p.L("#0B7FB8", "#5CCBFF")]] as const;
    for (const [cx, cy, sg, col] of corners) {
      let out = "";
      ARCH_FADE.forEach((f, k) => {
        const r = 40 + 24 * k;
        out += `<path d="M${n1(cx + sg * r)} ${n1(cy)}A${r} ${r} 0 0 1 ${n1(cx)} ${n1(cy + sg * r)}" ` +
          `stroke="${rgba(col, p.L(0.36, 0.28) * f)}" stroke-width="${k % 4 === 0 ? 0.86 : 0.58}"/>`;
      });
      p.add(`<g fill="none">${out}</g>`);
    }
  },
};

export const circuit: BackgroundSpec = {
  name: "circuit", label: "Circuit", group: GROUP, kind: "pitch",
  blurb: "Faint circuit-board traces with vias, running at 90° and 45° on the 16px grid, in cyan.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    p.frame = "veil";
    const r = rng(21);
    const g = 16, cw = Math.floor(W / g), ch = Math.floor(H / g);
    const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
    const taken = new Set<number>();
    const cellKey = (x: number, y: number) => (y + 4096) * 16384 + (x + 4096);
    const traces: string[] = [];
    const vias: Pt[] = [];
    for (let n = 0; n < 150; n++) {
      let x = r.int(cw), y = r.int(ch);
      if (taken.has(cellKey(x, y))) continue;
      let d = r.int(4);
      const pts: Pt[] = [[x, y]];
      const segs = 2 + r.int(3);
      for (let sgm = 0; sgm < segs; sgm++) {
        const [dx, dy] = dirs[d];
        let len = 2 + r.int(5);
        let ok = true;
        for (let s = 1; s <= len; s++)
          if (taken.has(cellKey(x + dx * s, y + dy * s))) {
            ok = false;
            len = s - 1;
            break;
          }
        if (len <= 0) break;
        x += dx * len;
        y += dy * len;
        pts.push([x, y]);
        // turn by 45°: to a direction within 45° of this one, of the other kind
        const cur = dirs[d];
        const choices = dirs.map((v, k) => k).filter((k) =>
          k !== d && dirs[k][0] * cur[0] + dirs[k][1] * cur[1] > 0 && (k < 4) !== (d < 4));
        d = choices[r.int(choices.length)];
        if (!ok) break;
      }
      if (pts.length < 2) continue;
      for (let k = 1; k < pts.length; k++) {
        const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
        const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
        for (let s = 0; s <= steps; s++)
          taken.add(cellKey(ax + Math.floor(((bx - ax) * s) / steps), ay + Math.floor(((by - ay) * s) / steps)));
      }
      traces.push("M" + pts.map(([px, py]) => `${px * g} ${py * g}`).join("L"));
      vias.push(pts[pts.length - 1]);
      if (r.next() < 0.5) vias.push(pts[0]);
    }
    const col = p.L("#0B6FA8", "#3FC2FF");
    const m = p.maskRadial(W * 0.45, H * 0.45, diag(W, H) * 0.6, 0.35, 1);
    p.add(`<g mask="url(#${m})">`);
    p.glow(W, H, S * 0.5, CYAN, p.L(0.06, 0.1));
    p.add(
      `<g transform="translate(.5 .5)" fill="none" stroke-width="1.01">` +
      `<path d="${traces.join("")}" stroke="${rgba(col, 0.23)}" stroke-linejoin="round"/>` +
      `<g fill="${p.base}" stroke="${rgba(col, 0.38)}">` +
      vias.map(([vx, vy]) => `<circle cx="${vx * g}" cy="${vy * g}" r="2.4"/>`).join("") +
      `</g></g></g>`,
    );
  },
};

export const traces: BackgroundSpec = {
  name: "traces", label: "Traces", group: GROUP, kind: "pitch",
  blurb: "Fine circuit traces running in from the top-left and bottom-right corners, turning at forty-five degrees and ending in small pads, fading out before they reach the diagram.",
  draw(p: Painter) {
    const { W, H, S } = p;
    const [top, bot] = p.L(["#E3E6EE", "#E6E7EE"], ["#070912", "#0B0C16"]);
    p.base = bot;
    p.vgrad([[0, top, 1], [1, bot, 1]]);
    const c = p.L("#4F6A9A", "#6FD8FF");
    const r = rng(921);
    /** A polyline as one move and whole-pixel relative steps. */
    const rel = (pts: Pt[]) => {
      let px = Math.round(pts[0][0]), py = Math.round(pts[0][1]), d = `M${px} ${py}l`;
      for (let i = 1; i < pts.length; i++) {
        const x = Math.round(pts[i][0]), y = Math.round(pts[i][1]);
        d += `${i > 1 ? " " : ""}${x - px} ${y - py}`;
        px = x; py = y;
      }
      return d;
    };
    // traces from the corner at (x0, y0), heading in along (sx, sy)
    const corner = (x0: number, y0: number, sx: number, sy: number) => {
      const g = p.id("lt");
      const stops = [[0, p.L(0.45, 0.32)], [0.6, p.L(0.18, 0.12)], [1, 0]] as const;
      p.defs.push(`<linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="${n1(x0)}" y1="${n1(y0)}" x2="${n1(x0 + sx * S * 0.5)}" y2="${n1(y0 + sy * S * 0.5)}">` +
        stops.map(([o, a]) => `<stop offset="${o}" stop-color="${rgba(c, a)}"/>`).join("") + `</linearGradient>`);
      let d = "", pads = "";
      for (let i = 0; i < 14; i++) {
        // in from one edge or the other, then a 45° jog, then straight on
        const along = r.next() < 0.5;
        const o = S * (0.02 + i * 0.016 + r.range(0, 0.006));
        let x = along ? x0 + sx * o : x0, y = along ? y0 : y0 + sy * o;
        const L1 = S * r.range(0.04, 0.16), L2 = S * r.range(0.03, 0.1), L3 = S * r.range(0.02, 0.12);
        const pts: Pt[] = [[x, y]];
        if (along) { y += sy * L1; pts.push([x, y]); x += sx * L2; y += sy * L2; pts.push([x, y]); y += sy * L3; }
        else { x += sx * L1; pts.push([x, y]); x += sx * L2; y += sy * L2; pts.push([x, y]); x += sx * L3; }
        pts.push([x, y]);
        d += rel(pts);
        pads += `<circle cx="${Math.round(x)}" cy="${Math.round(y)}" r="${n1(S * 0.0028)}"/>`;
      }
      p.add(`<path d="${d}" fill="none" stroke="url(#${g})" stroke-width="1.1"/><g fill="none" stroke="url(#${g})" stroke-width="1.1">${pads}</g>`);
    };
    corner(0, 0, 1, 1);
    corner(W, H, -1, -1);
    p.glow(0, 0, S * 0.4, p.L("#B8C8E8", CYAN), p.L(0.25, 0.05));
    p.glow(W, H, S * 0.4, p.L("#D8C0E8", VIOLET), p.L(0.25, 0.06));
  },
};
