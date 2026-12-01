// Dots and shapes: star maps, facets, a globe and an LED field.
// Ported from the prototype (gen.py); see `docs/notes/backgrounds.md`.
import { cell, cos, mix, n1, rad, rgba, rng, sin } from "../num.js";
import { CYAN, VIOLET, type Painter } from "../paint.js";
import { polyline, rects, simplify, type Pt } from "../path.js";
import type { BackgroundSpec } from "../types.js";

const GROUP = "Dots and shapes";

export const constellation: BackgroundSpec = {
  name: "constellation", label: "Constellation", group: GROUP, kind: "pitch",
  blurb: "A sparse network of points and links, like a star map of nodes, with a violet glow in one corner.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    p.glow(W * 0.1, H * 0.05, S * 0.45, VIOLET, p.L(0.1, 0.16));
    p.glow(W * 0.95, H * 0.95, S * 0.4, CYAN, p.L(0.08, 0.12));
    const r = rng(42);
    // blue-noise-ish points, by dart throwing
    const pts: Pt[] = [];
    for (let tries = 0; pts.length < 170 && tries < 20000; tries++) {
      const q: Pt = [r.range(0, W), r.range(0, H)];
      if (pts.every(([x, y]) => (q[0] - x) * (q[0] - x) + (q[1] - y) * (q[1] - y) > 58 * 58)) pts.push(q);
    }
    const deg = new Array<number>(pts.length).fill(0);
    let links = "";
    pts.forEach(([x, y], i) => {
      const near = pts
        .map(([qx, qy], j) => [(x - qx) * (x - qx) + (y - qy) * (y - qy), j] as const)
        .filter(([, j]) => j > i)
        .sort((a, b) => a[0] - b[0] || a[1] - b[1])
        .slice(0, 3);
      for (const [dd, j] of near)
        if (dd < 105 * 105 && deg[i] < 3 && deg[j] < 3 && r.next() < 0.65) {
          links += `M${n1(x)} ${n1(y)}L${n1(pts[j][0])} ${n1(pts[j][1])}`;
          deg[i]++;
          deg[j]++;
        }
    });
    const col = p.L("#2A2A5A", "#C8C2FF");
    p.add(`<path d="${links}" fill="none" stroke="${rgba(col, p.L(0.14, 0.16))}" stroke-width="0.72"/>`);
    const dots = pts.map(([x, y]) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${r.range(1.2, 2.4).toFixed(2)}"/>`).join("");
    p.add(`<g fill="${rgba(col, p.L(0.26, 0.4))}">${dots}</g>`);
  },
};

export const facets: BackgroundSpec = {
  name: "facets", label: "Facets", group: GROUP, kind: "pitch",
  blurb: "A low-poly surface of flat triangles a shade apart, lit from the top-left with a violet cast; no gradients, so nothing can band.",
  draw(p: Painter) {
    const { W, H } = p;
    const r = rng(8);
    const s = 130;
    const nx = Math.floor(W / s) + 3, ny = Math.floor(H / s) + 3;
    const P: Pt[] = [];
    // The last row and column are held at or past the canvas's edge: jitter
    // can pull them up to 0.38 of a cell inward, and where the canvas ends
    // late in a cell that left a wedge along the edge no facet covered.
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x = (i - 1) * s + r.range(-0.38, 0.38) * s, y = (j - 1) * s + r.range(-0.38, 0.38) * s;
        P.push([i === nx - 1 ? Math.max(x, W + 1) : x, j === ny - 1 ? Math.max(y, H + 1) : y]);
      }
    const at = (i: number, j: number) => P[j * nx + i];
    const tint = p.L("#D6D1F2", "#1E1B2E");
    let out = "";
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
        const tris = (i + j) % 2 === 0 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]];
        for (const tri of tris) {
          const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
          // lit from the top-left, with a random shade per facet
          const u = Math.min(1, Math.max(0, (cx / W + cy / H) / 2));
          const shade = r.range(-1, 1);
          let col = mix(p.base, tint, Math.max(0, 0.75 - u) * p.L(0.7, 0.9));
          col = mix(col, shade > 0 ? "#FFFFFF" : "#000000",
            Math.abs(shade) * p.L(0.035, shade > 0 ? 0.022 : 0.25));
          out += `<polygon points="${tri.map(([x, y]) => `${n1(x)},${n1(y)}`).join(" ")}" fill="${col}" stroke="${col}"/>`;
        }
      }
    p.add(`<g stroke-width="0.43">${out}</g>`);
  },
};

export const globe: BackgroundSpec = {
  name: "globe", label: "Globe", group: GROUP, kind: "pitch",
  blurb: "A big wireframe globe rising from the bottom-right corner, lit cyan, for systems that span regions.",
  draw(p: Painter) {
    const { W, H } = p;
    p.fill(p.base);
    const cx = W * 0.88, cy = H * 1.02, R = H * 0.66;
    p.glow(cx, cy, R * 1.35, CYAN, p.L(0.12, 0.17));
    const ct = cos(rad(24)), st = sin(rad(24)), cr = cos(rad(-18)), sr = sin(rad(-18));
    const proj = (phi: number, lam: number): [number, number, number] => {
      const cp = cos(phi), sp = sin(phi), cl = cos(lam), sl = sin(lam);
      const x = R * cp * sl;
      const y = -R * (sp * ct - cp * cl * st);
      const z = R * (sp * st + cp * cl * ct);
      return [cx + x * cr - y * sr, cy + x * sr + y * cr, z];
    };
    const front: Pt[][] = [], back: Pt[][] = [];
    // keep only what lands on the canvas: a long line is cut where it
    // leaves, so the bytes go to the part anyone can see
    const on = ([x, y]: Pt) => x > -4 && x < W + 4 && y > -4 && y < H + 4;
    const keep = (line: Pt[], into: Pt[][]) => {
      let run: Pt[] = [];
      line.forEach((q, k) => {
        if (on(q) || (k > 0 && on(line[k - 1])) || (k < line.length - 1 && on(line[k + 1]))) run.push(q);
        else if (run.length) {
          if (run.length > 1) into.push(run);
          run = [];
        }
      });
      if (run.length > 1) into.push(run);
    };
    const trace = (samples: [number, number, number][]) => {
      let cur: Pt[] = [], face: boolean | undefined;
      for (const [x, y, z] of samples) {
        const f = z >= 0;
        if (face === undefined || f === face) cur.push([x, y]);
        else {
          keep(cur, face ? front : back);
          cur = [cur[cur.length - 1], [x, y]];
        }
        face = f;
      }
      if (cur.length > 1) keep(cur, face ? front : back);
    };
    for (let lat = -75; lat < 90; lat += 15) {
      const s: [number, number, number][] = [];
      for (let l = 0; l <= 360; l += 3) s.push(proj(rad(lat), rad(l)));
      trace(s);
    }
    for (let lon = 0; lon < 180; lon += 15) {
      const s: [number, number, number][] = [];
      for (let q = -90; q <= 90; q += 3) s.push(proj(rad(q), rad(lon)));
      for (let q = 90; q >= -90; q -= 3) s.push(proj(rad(q), rad(lon + 180)));
      trace(s);
    }
    const path = (lines: Pt[][]) => lines.map((l) => polyline(simplify(l, 0.3))).join("");
    const col = p.L("#1F6FA8", "#5CCBFF");
    p.add(
      `<g fill="none">` +
      `<path d="${path(back)}" stroke="${rgba(col, 0.07)}" stroke-width="0.58"/>` +
      `<path d="${path(front)}" stroke="${rgba(col, 0.28)}" stroke-width="0.72"/>` +
      `<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(R)}" stroke="${rgba(col, 0.3)}" stroke-width="0.86"/></g>`,
    );
  },
};

export const pixels: BackgroundSpec = {
  name: "pixels", label: "Pixels", group: GROUP, kind: "pitch",
  blurb: "A crisp LED-matrix field: tiny squares on an 8px pitch that grow toward the top-right and bottom-left corners and dissolve pixel by pixel, violet into cyan over a soft glow.",
  draw(p: Painter) {
    const { W, H, S } = p;
    p.fill(p.base);
    p.glow(W, 0, S * 0.5, VIOLET, p.L(0.07, 0.12), 0.8);
    p.glow(W * 0.78, H * 0.05, S * 0.35, CYAN, p.L(0.05, 0.09), 0.8);
    const g = 8;
    const D = Math.sqrt(W * W + H * H), R1 = D * 0.4, R2 = D * 0.34;
    const groups = new Map<string, [number, number, number, number][]>();
    for (let gy = 0; gy < H; gy += g)
      for (let gx = 0; gx < W; gx += g) {
        const cx = gx + g / 2, cy = gy + g / 2;
        const d1 = Math.sqrt((cx - W) * (cx - W) + cy * cy) / R1;
        const d2 = Math.sqrt(cx * cx + (cy - H) * (cy - H)) / R2;
        let v = Math.max(1 - d1, 0.95 * (1 - d2), 0);
        v = v * v * (3 - 2 * v);
        // a near-normal jitter (three uniforms, sd 0.06), keyed on the cell,
        // which breaks the edge into scattered pixels
        const ix = gx / g, iy = gy / g;
        v += (cell(ix, iy, 1) + cell(ix, iy, 2) + cell(ix, iy, 3) - 1.5) * 0.12;
        const sz = Math.round(Math.min(v, 1) * 5);
        if (sz < 2) continue;
        const k = Math.min(4, Math.max(0, Math.floor((cx / W * 0.5 + (1 - cy / H) * 0.5) * 5)));
        const o = (g - sz) / 2;
        const key = `${k}:${sz}`;
        const l = groups.get(key) ?? [];
        l.push([gx + o, gy + o, sz, sz]);
        groups.set(key, l);
      }
    let out = "";
    for (let k = 0; k <= 4; k++)
      for (let sz = 2; sz <= 5; sz++) {
        const l = groups.get(`${k}:${sz}`);
        if (!l) continue;
        const col = mix(p.L("#5B3FE0", "#8E78FF"), p.L("#0A8CCB", "#45C8FF"), k / 4);
        out += `<path d="${rects(l)}" fill="${rgba(col, p.L(0.2, 0.26) + 0.05 * sz)}"/>`;
      }
    p.add(`<g shape-rendering="crispEdges">${out}</g>`);
  },
};
