// Path data for line-work backgrounds, written small. A background's size
// is budgeted (about 10 KB gzipped at the reference canvas) and line work is
// where the bytes go, so polylines are simplified and written as relative
// steps in tenths of a pixel: short, repetitive numbers that compress well.

export type Pt = readonly [number, number];

/** A tenth of a pixel as text, without a leading zero (`.5`, `-1.2`). */
function t10(v: number): string {
  if (v === 0) return "0";
  const s = String(v / 10);
  return s.startsWith("0.") ? s.slice(1) : s.startsWith("-0.") ? "-" + s.slice(2) : s;
}

/** Two numbers, with the separator only where the second needs one. */
const pair = (a: number, b: number) => `${t10(a)}${b < 0 ? "" : " "}${t10(b)}`;

/**
 * A polyline as `M x y l dx dy dx dy …`. Points are rounded to tenths first
 * and the steps taken between the rounded points, so the path lands exactly
 * where an absolute one would: rounding never accumulates along a long line.
 */
export function polyline(pts: readonly Pt[]): string {
  if (pts.length < 2) return "";
  let px = Math.round(pts[0][0] * 10), py = Math.round(pts[0][1] * 10);
  let out = `M${pair(px, py)}l`;
  for (let i = 1; i < pts.length; i++) {
    const x = Math.round(pts[i][0] * 10), y = Math.round(pts[i][1] * 10);
    if (x === px && y === py) continue;
    out += (out.endsWith("l") ? "" : t10(x - px).startsWith("-") ? "" : " ") + pair(x - px, y - py);
    px = x;
    py = y;
  }
  return out.endsWith("l") ? "" : out;
}

/** Douglas–Peucker: drop points within `tol` px of the line they sit on. */
export function simplify(pts: readonly Pt[], tol: number): Pt[] {
  if (pts.length < 3) return [...pts];
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let worst = -1, at = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i];
      // squared distance from the segment a–b
      let d2: number;
      if (len2 === 0) d2 = (x - ax) * (x - ax) + (y - ay) * (y - ay);
      else {
        const c = (x - ax) * dy - (y - ay) * dx;
        d2 = (c * c) / len2;
      }
      if (d2 > worst) {
        worst = d2;
        at = i;
      }
    }
    if (worst > t2) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Clip the segment a–b to the rectangle [x0,x1]×[y0,y1] (Liang–Barsky);
 *  undefined when it misses. */
export function clip(a: Pt, b: Pt, x0: number, y0: number, x1: number, y1: number): [Pt, Pt] | undefined {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  let t0 = 0, t1 = 1;
  const edges: [number, number][] = [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return undefined;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return undefined;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return undefined;
        if (r < t1) t1 = r;
      }
    }
  }
  return [[a[0] + dx * t0, a[1] + dy * t0], [a[0] + dx * t1, a[1] + dy * t1]];
}

/** Rectangles as path data (`M x y h w v h h -w z`), each from the end of the
 *  last, so a run of cells on a grid compresses to near nothing. Integer
 *  coordinates only: these are cells. */
export function rects(cells: readonly (readonly [number, number, number, number])[]): string {
  let out = "", cx = 0, cy = 0, first = true;
  for (const [x, y, w, h] of cells) {
    out += first ? `M${x} ${y}` : `m${x - cx}${y - cy < 0 ? "" : " "}${y - cy}`;
    out += `h${w}v${h}h${-w}z`;
    // after `z` the current point is the subpath's start
    cx = x;
    cy = y;
    first = false;
  }
  return out;
}
