// Generates docs/assets/mark-architecture.svg — the S framed as a small
// architecture diagram: a wire frame whose apex sits over the S's top point,
// two verticals, and three flat diamond nodes on the wires.
//
//   npx tsx scripts/mark-architecture.mts
//
// Maintainer-only, like mark-stack.mts and for the same reason: the S is lifted
// verbatim from docs/assets/mark.svg — paths *and* gradient stops — so this
// mark cannot drift from the plain one, and the frame is parameters rather
// than path data. scripts/brand-icons.mts rasterises the result into the four
// icons that wear it.
//
// Everything is placed on one isometric lattice fitted to the S itself, in
// mark.svg's own pixel space (the S is not moved or scaled here):
//
//   * pt(i, j) = O + i·EI + j·EJ. EI runs down-left along the S's left-hand
//     strokes, EJ down-right along its right-hand ones; (i+1, j+1) is a
//     straight drop of ~30.9px. Line i = 0 … j = 0 meet at the S's top point,
//     so the diagonal j − i = 0 is the vertical through that point, x = O.x.
//   * The S fills the lattice diamond [5, 20] × [5, 20]. Its outer edges, in
//     lattice units: upper-left j = 5.09 over i 5.23–15.39, lower-left
//     i = 19.93 over j 12.16–19.89, lower-right j = 19.92 over i 10.44–19.91.
//   * The frame is that diamond pushed out two steps: apex (3, 3), ~76px above
//     the S, and the lines i = 3, j = 3, i = 22, j = 22. Its verticals stand
//     OFF either side of the S's point — symmetric about the point, not about
//     the old tile's centre, which sits ~5.7px to its left.
//   * Each node sits on its wire, so every line runs straight. The two lower
//     ones are centred on the S edge they face (the midpoints of the ranges
//     above); the stack keeps i = 9, where it lined up in the chosen draft.
//   * Behind it all, the lattice itself is drawn as a grid filling a square
//     centred on the S (no rounded corners, no tile — the mark is transparent): every lattice
//     line faintly, and the six that run along the S's own strokes
//     (i = 6, 11, 15, 19 and j = 6, 19) a little stronger. It is grey rather
//     than white so it reads on a light page as well as a dark one.
//   * A wire stops at a node's edge rather than running underneath it: a
//     standalone mark cannot paint an opaque fill (it would have to be the
//     page's own colour), so the nodes are outlines on any ground.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// ── the lattice, in mark.svg's pixel space ─────────────────────────────────
const O = { x: 772.2664984642387, y: 23.76489688459851 };
const EI = { x: -27.11715664765245, y: 15.619482229047843 };
const EJ = { x: 27.11715664765245, y: 15.280517770952155 };
type P = [number, number];
const pt = (i: number, j: number): P => [O.x + i * EI.x + j * EJ.x, O.y + i * EI.y + j * EJ.y];
/** The point on lattice line i = `i` (or j = `j`) at screen x. */
const onI = (i: number, x: number): P => {
  const [ax, ay] = pt(i, 0), [bx, by] = pt(i, 1), t = (x - ax) / (bx - ax);
  return [x, ay + (by - ay) * t];
};
const onJ = (j: number, x: number): P => {
  const [ax, ay] = pt(0, j), [bx, by] = pt(1, j), t = (x - ax) / (bx - ax);
  return [x, ay + (by - ay) * t];
};

// ── the frame ──────────────────────────────────────────────────────────────
const OFF = 288.625; // half the distance between the verticals
const XL = O.x - OFF, XR = O.x + OFF;
const APEX = pt(3, 3);
const TL = onJ(3, XL), BL = onI(22, XL), TR = onI(3, XR), BR = onJ(22, XR);

// ── the nodes: lattice centre, side n, corner rounding r (share of a side) ──
const N = 2.2, H = N / 2, R = 0.14;
const STACK: P = [9, 3]; // on the left line j = 3
const LEFT: P = [22, (12.16 + 19.89) / 2]; // on i = 22, under the lower-left edge
const RIGHT: P = [(10.44 + 19.91) / 2, 22]; // on j = 22, under the lower-right edge

// ── style ──────────────────────────────────────────────────────────────────
const GREY = "#8A90A6";
const SW = 5; // every stroke
const WIRE_OPACITY = 0.7;
const DOT = { rx: 13, ry: 7.51 }; // a circle of r 13 seen on the lattice

// ── the grid ───────────────────────────────────────────────────────────────
const GRID_SIDE = 700; // the square it fills, centred on the frame
const GRID_MINOR = { width: 1.6, opacity: 0.16 };
const GRID_MAJOR = { width: 2.8, opacity: 0.32, i: [6, 11, 15, 19], j: [6, 19] };

const n = (v: number) => v.toFixed(2).replace(/\.?0+$/, "");
const xy = ([x, y]: P) => `${n(x)} ${n(y)}`;

/** A lattice-aligned square seen in projection — a flat diamond — with each
 *  corner rounded by a quadratic through it. */
const diamond = ([ci, cj]: P) => {
  const cs = [pt(ci - H, cj - H), pt(ci - H, cj + H), pt(ci + H, cj + H), pt(ci + H, cj - H)];
  const toward = (a: P, b: P): P => [a[0] + (b[0] - a[0]) * R, a[1] + (b[1] - a[1]) * R];
  const d = cs.map((c, k) => {
    const prev = cs[(k + 3) % 4], next = cs[(k + 1) % 4];
    return `${k ? "L" : "M"}${xy(toward(c, prev))}Q${xy(c)} ${xy(toward(c, next))}`;
  });
  return { d: `${d.join("")}Z`, corners: cs };
};

const WIRES: P[][] = [
  [APEX, pt(STACK[0] - H, STACK[1])], // apex down the left line to the stack
  [pt(STACK[0] + H, STACK[1]), TL, BL, pt(LEFT[0], LEFT[1] - H)], // on from the stack to the left node
  [APEX, TR, BR, pt(RIGHT[0] - H, RIGHT[1])], // down the right to the right node
];
const DOTS = [APEX, TR, BR, TL, BL];
const NODES = [STACK, LEFT, RIGHT].map(diamond);

// ── the S, lifted verbatim from the mark ───────────────────────────────────
const src = readFileSync(join(root, "docs/assets/mark.svg"), "utf8");
const paths = [...src.matchAll(/<path fill="url\(#([^)]+)\)" d="([^"]+)"\/>/g)];
if (paths.length !== 2) throw new Error(`expected 2 paths in docs/assets/mark.svg, found ${paths.length}`);
const gradients = [...src.matchAll(/<linearGradient id="([^"]+)"([^>]*)>([\s\S]*?)<\/linearGradient>/g)];
if (gradients.length !== 2) throw new Error(`expected 2 gradients in docs/assets/mark.svg`);
// namespaced, so this mark can be inlined beside mark.svg or mark-stack.svg
const ns = (id: string) => id.replace(/^sq-/, "sqa-");

// ── the viewBox: the grid's square, centred on the S ───────────────────────
// mark.svg's own viewBox is the S's bounding box squared up about its centre,
// so its centre is the S's; the square shares it, and the frame (which hangs
// lower than the S, its nodes below the S's lower arms) has to fit inside.
const [vx, vy, vw, vh] = src.match(/viewBox="([^"]+)"/)![1].trim().split(/\s+/).map(Number);
const cx = vx + vw / 2, cy = vy + vh / 2;
const SQ = { x0: cx - GRID_SIDE / 2, y0: cy - GRID_SIDE / 2, x1: cx + GRID_SIDE / 2, y1: cy + GRID_SIDE / 2 };
const xs: number[] = [], ys: number[] = [];
for (const [x, y] of [...WIRES.flat(), ...NODES.flatMap((d) => d.corners)]) xs.push(x), ys.push(y);
for (const [x, y] of DOTS) xs.push(x - DOT.rx, x + DOT.rx), ys.push(y - DOT.ry, y + DOT.ry);
if (Math.min(...xs) < SQ.x0 || Math.max(...xs) > SQ.x1 || Math.min(...ys) < SQ.y0 || Math.max(...ys) > SQ.y1)
  throw new Error("the frame does not fit the grid square");
console.log(`frame margin in the square: left ${n(Math.min(...xs) - SQ.x0)} right ${n(SQ.x1 - Math.max(...xs))} top ${n(Math.min(...ys) - SQ.y0)} bottom ${n(SQ.y1 - Math.max(...ys))}`);
const VIEW = `${n(SQ.x0)} ${n(SQ.y0)} ${GRID_SIDE} ${GRID_SIDE}`;

/** Lattice line i = k (or j = k) clipped to the square, or null if it misses. */
const clip = (from: P, dir: { x: number; y: number }): string | null => {
  let t0 = -1e6, t1 = 1e6;
  for (const [p, d, lo, hi] of [[from[0], dir.x, SQ.x0, SQ.x1], [from[1], dir.y, SQ.y0, SQ.y1]] as const) {
    const a = (lo - p) / d, b = (hi - p) / d;
    t0 = Math.max(t0, Math.min(a, b)), t1 = Math.min(t1, Math.max(a, b));
  }
  if (t1 - t0 < 1e-6) return null;
  const at = (t: number): P => [from[0] + dir.x * t, from[1] + dir.y * t];
  return `M${xy(at(t0))}L${xy(at(t1))}`;
};
const gridLines = (ks: number[]) =>
  [...ks.map((k) => clip(pt(k, 0), EJ)), ...ks.map((k) => clip(pt(0, k), EI))].filter(Boolean).join("");
const ALL = Array.from({ length: 81 }, (_, k) => k - 40);
const MINOR = gridLines(ALL);
const MAJOR =
  [...GRID_MAJOR.i.map((k) => clip(pt(k, 0), EJ)), ...GRID_MAJOR.j.map((k) => clip(pt(0, k), EI))].join("");

const svg = `<?xml version="1.0" encoding="utf-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW}">
  <defs>
${gradients.map((g) => `    <linearGradient id="${ns(g[1])}"${g[2]}>${g[3].trim()}</linearGradient>`).join("\n")}
  </defs>
  <g fill="none" stroke="${GREY}">
    <path stroke-width="${GRID_MINOR.width}" stroke-opacity="${GRID_MINOR.opacity}" d="${MINOR}"/>
    <path stroke-width="${GRID_MAJOR.width}" stroke-opacity="${GRID_MAJOR.opacity}" d="${MAJOR}"/>
  </g>
  <g fill="none" stroke="${GREY}" stroke-width="${SW}" stroke-linecap="round" stroke-linejoin="round">
    <g stroke-opacity="${WIRE_OPACITY}">
${WIRES.map((w) => `      <path d="M${w.map(xy).join("L")}"/>`).join("\n")}
    </g>
${NODES.map((d) => `    <path d="${d.d}"/>`).join("\n")}
  </g>
  <g fill="${GREY}">
${DOTS.map(([x, y]) => `    <ellipse cx="${n(x)}" cy="${n(y)}" rx="${DOT.rx}" ry="${DOT.ry}"/>`).join("\n")}
  </g>
  ${paths.map((m) => `<path fill="url(#${ns(m[1])})" d="${m[2]}"/>`).join("\n  ")}
</svg>
`;

const dest = join(root, "docs/assets/mark-architecture.svg");
writeFileSync(dest, svg);
console.log(`wrote ${dest} — ${svg.length} bytes`);
