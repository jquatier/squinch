// Camo: digital camouflage, as dots and as micro-pixels.
// Ported from the prototype (gen.py); see `docs/notes/backgrounds.md`.
//
// Both are drawn on one square tile that repeats, so their file size is fixed
// whatever the canvas (the prototype drew every cell of the canvas, up to
// 60 KB gzipped). Dot camo scales its tile down on a small canvas. The noise wraps at the tile's edge, so the seam does not
// show; the octave sizes are chosen to divide the tile for that reason.
import { cell, n4, rgba } from "../num.js";
import type { Painter } from "../paint.js";
import { rects } from "../path.js";
import type { BackgroundSpec } from "../types.js";

const GROUP = "Camo";

/** Value noise on an `n`×`n` grid of cells that wraps at its edges, at
 *  lattice spacing `s` cells (which must divide `n`). */
function wrapNoise(n: number, s: number, seed: number): Float64Array {
  const m = n / s;
  // the lattice, once: m×m values, read wrapped
  const lat = new Float64Array(m * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) lat[j * m + i] = cell(i, j, seed);
  const at = (i: number, j: number) => lat[(j % m) * m + (i % m)];
  const out = new Float64Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const fx = x / s, fy = y / s;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      const a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1);
      const top = a + (b - a) * tx, bot = c + (d - c) * tx;
      out[y * n + x] = top + (bot - top) * ty;
    }
  return out;
}

/** One on/off grid per cover fraction: independent blobs of noise, each cut
 *  at the level that leaves `cover` of the tile on. */
// A tile does not depend on the canvas or the theme, so it is worked out once.
const tiles = new Map<string, Uint8Array[]>();

function camoLayers(n: number, covers: readonly number[], seed: number, scales: readonly (readonly [number, number])[]): Uint8Array[] {
  const key = JSON.stringify([n, covers, seed, scales]);
  const hit = tiles.get(key);
  if (hit) return hit;
  const made = covers.map((cover, li) => {
    const Z = new Float64Array(n * n);
    scales.forEach(([s, w], oi) => {
      const o = wrapNoise(n, s, seed * 64 + li * 8 + oi);
      for (let k = 0; k < Z.length; k++) Z[k] += o[k] * w;
    });
    const cut = Float64Array.from(Z).sort()[Math.floor((1 - cover) * (Z.length - 1))];
    return Uint8Array.from(Z, (z) => (z >= cut ? 1 : 0));
  });
  tiles.set(key, made);
  return made;
}

/** A grid's on cells as runs along each row, in px. */
function runs(on: (x: number, y: number) => boolean, n: number, c: number): string {
  const out: [number, number, number, number][] = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n;) {
      if (!on(x, y)) {
        x++;
        continue;
      }
      let k = x;
      while (k < n && on(k, y)) k++;
      out.push([x * c, y * c, (k - x) * c, c]);
      x = k;
    }
  return rects(out);
}

export const dotCamo: BackgroundSpec = {
  name: "dot-camo", label: "Dot camo", group: GROUP, kind: "pitch",
  blurb: "Digital camo set as a halftone: a dot on every 8px cell, larger in the darker patches, so the pattern appears from a distance and dissolves up close.",
  draw(p: Painter) {
    const { W, H } = p;
    p.fill(p.base);
    const c = 8, n = 96, T = n * c;
    const lay = camoLayers(n, [0.55, 0.32, 0.14], 303, [[32, 1], [12, 0.4], [4, 0.16]]);
    const level = (x: number, y: number) => lay[0][y * n + x] + lay[1][y * n + x] + lay[2][y * n + x];
    // Each level is a plain grid of dots of its own size, clipped to the
    // cells at that level: four patterns and four outlines in place of a
    // circle per cell.
    const radii = [0.7, 1.4, 2.1, 2.8];
    let tile = "";
    radii.forEach((r, k) => {
      const dot = p.id("dd"), clip = p.id("dc");
      const col = k < 3 ? p.L("#2A2740", "#CFC8FF") : p.L("#5B3FE0", "#9C8CFF");
      p.defs.push(
        `<pattern id="${dot}" patternUnits="userSpaceOnUse" width="${c}" height="${c}">` +
        `<circle cx="${c / 2}" cy="${c / 2}" r="${r}" fill="${rgba(col, p.L(0.16, 0.24) + 0.03 * k)}"/></pattern>` +
        `<clipPath id="${clip}"><path d="${runs((x, y) => level(x, y) === k, n, c)}"/></clipPath>`,
      );
      tile += `<rect width="${T}" height="${T}" fill="url(#${dot})" clip-path="url(#${clip})"/>`;
    });
    // The dots and patches are sized for the reference canvas. A small
    // diagram is shown larger, so at full size they would read as a coarse
    // screen with a few stray clusters; they shrink with the canvas instead,
    // as the glows of a pitch do, down to half size.
    const k = Math.min(1, Math.max(0.5, p.S / 1448));
    const t = p.id("dt");
    p.defs.push(`<pattern id="${t}" patternUnits="userSpaceOnUse" width="${T}" height="${T}"${k < 1 ? ` patternTransform="scale(${n4(k)})"` : ""}>${tile}</pattern>`);
    p.add(`<rect width="${W}" height="${H}" fill="url(#${t})"/>`);
    // Quiet in the middle, full at the edges. The prototype shrank each dot
    // toward the middle; the ground laid back over them, opaque in the middle
    // and clear at the edges, reads the same at this size. (It is what a
    // mask would do on a flat ground, at a fraction of the cost.)
    const g = p.id("de");
    p.defs.push(
      `<radialGradient id="${g}" r="0.7071">` +
      [[0, 0], [0.25, 0], [0.3, 0.2], [0.5, 0.45], [0.75, 0.75], [1, 1]]
        .map(([o, a]) => `<stop offset="${o}" stop-color="${rgba(p.base, 1 - a)}"/>`).join("") +
      `</radialGradient>`,
    );
    p.add(`<rect width="${W}" height="${H}" fill="url(#${g})"/>`);
  },
};

export const microCamo: BackgroundSpec = {
  name: "micro-camo", label: "Micro camo", group: GROUP, kind: "field",
  blurb: "A true two-scale digital camo: big patches broken up by 4px micro-pixels at every edge, in cool tonal greys, low contrast and full bleed.",
  draw(p: Painter) {
    p.fill(p.base);
    p.frame = "veil";
    const c = 4, n = 192, T = n * c;
    const lay = camoLayers(n, [0.44, 0.28, 0.14], 606, [[96, 1], [32, 0.42], [12, 0.2], [3, 0.14]]);
    const tones = p.L(["#DADADC", "#D0D1D5", "#C4C4CD"], ["#1C1C20", "#232328", "#2C2A36"]);
    const t = p.id("mc");
    p.defs.push(
      `<pattern id="${t}" patternUnits="userSpaceOnUse" width="${T}" height="${T}">` +
      `<g shape-rendering="crispEdges">` +
      lay.map((on, k) => `<path d="${runs((x, y) => on[y * n + x] === 1, n, c)}" fill="${tones[k]}"/>`).join("") +
      `</g></pattern>`,
    );
    p.add(`<rect width="${p.W}" height="${p.H}" fill="url(#${t})"/>`);
  },
};

