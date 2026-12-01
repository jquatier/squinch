// Backgrounds, as pixels (docs/notes/backgrounds.md). Core holds what can be
// checked in markup: validity, determinism, size, the language. Two promises
// need the rasteriser, which lives here:
//
// - text stays readable: a background never takes secondary text on the canvas,
//   or in a frame, under WCAG AA (4.5:1);
// - a PNG stays quick: the prototype's blurs cost seconds in resvg, and a
//   background that reintroduced one would only show as a slow export.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { backgroundList, render, themes, type Theme } from "@squinch/core";
import { rasterize } from "../src/raster.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const FIXTURE = readFileSync(join(root, "examples", "payments", "payments.squinch"), "utf8");
const NAMES = backgroundList().map((b) => b.name);
const svgOf = async (theme: string, background?: string) =>
  (await render(FIXTURE, { theme, background })).svg!;

// WCAG relative luminance and contrast ratio
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const hideText = (svg: string) => svg.replace(/<text\b/g, '<text display="none"');

const WIDTH = 724; // half size: glyphs still resolve, and it is four times quicker

describe("text on a background", () => {
  // Where the fixture's text sits, and what lies under it, from the render
  // without a background: a pixel the text changes is text (grown by a pixel
  // for its antialiased edge), and the pixel without text says whether it is
  // bare canvas or the inside of a frame. Those are the places a background shows
  // through behind words; everywhere else text sits on an opaque card.
  const plan = async (t: Theme) => {
    const svg = await svgOf(t.name);
    const withText = rasterize(svg, { width: WIDTH });
    const bare = rasterize(hideText(svg), { width: WIDTH });
    const W = bare.width, H = bare.height, P = bare.pixels, T = withText.pixels;
    const near = (i: number, c: [number, number, number]) =>
      Math.abs(P[i * 4] - c[0]) <= 1 && Math.abs(P[i * 4 + 1] - c[1]) <= 1 && Math.abs(P[i * 4 + 2] - c[2]) <= 1;
    const under = new Uint8Array(W * H); // 1 canvas, 2 frame
    const text = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      under[i] = near(i, rgb(t.canvas)) ? 1 : near(i, rgb(t.surfaceAlt)) ? 2 : 0;
      if (T[i * 4] !== P[i * 4] || T[i * 4 + 1] !== P[i * 4 + 1] || T[i * 4 + 2] !== P[i * 4 + 2]) text[i] = 1;
    }
    const grown = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        if (text[y * W + x])
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const X = x + dx, Y = y + dy;
              if (X >= 0 && Y >= 0 && X < W && Y < H) grown[Y * W + X] = 1;
            }
    return { W, H, under, text: grown };
  };

  /** The background's mean colour round each pixel of class `k`, over the pixels
   *  of that class within `r` (a glyph's height): what text there reads
   *  against, without the lines and dots a glyph is far larger than. */
  const backgroundUnder = (px: Uint8Array, under: Uint8Array, k: number, W: number, H: number, r: number) => {
    const sum = (v: (i: number) => number) => {
      const S = new Float64Array((W + 1) * (H + 1));
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
          S[(y + 1) * (W + 1) + x + 1] = v(y * W + x) + S[y * (W + 1) + x + 1] + S[(y + 1) * (W + 1) + x] - S[y * (W + 1) + x];
      return S;
    };
    const N = sum((i) => +(under[i] === k));
    const C = [0, 1, 2].map((c) => sum((i) => (under[i] === k ? px[i * 4 + c] : 0)));
    return (x: number, y: number) => {
      const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      const box = (S: Float64Array) => S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0];
      const n = box(N);
      return lum(box(C[0]) / n, box(C[1]) / n, box(C[2]) / n);
    };
  };

  it.each(["light", "dark"])("keeps secondary text at 4.5:1 on every background, %s", async (name) => {
    const t = themes[name as "light" | "dark"];
    const { W, H, under, text } = await plan(t);
    const muted = lum(...rgb(t.muted));
    const fails: string[] = [];
    for (const bg of NAMES) {
      const px = rasterize(hideText(await svgOf(t.name, bg)), { width: WIDTH }).pixels;
      for (const k of [1, 2]) {
        const at = backgroundUnder(px, under, k, W, H, 3);
        let worst = Infinity;
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++)
            if (text[y * W + x] && under[y * W + x] === k) worst = Math.min(worst, contrast(muted, at(x, y)));
        if (worst < 4.5) fails.push(`${bg} ${k === 1 ? "canvas" : "frame"} ${worst.toFixed(2)}`);
      }
    }
    expect(fails).toEqual([]);
  }, 120_000);
});

describe("rasterizing a background", () => {
  it("costs at most a few times the bare diagram", async () => {
    // Ratios, not milliseconds, so a slower machine moves both sides. Each
    // side is the best of three, taken in turn, so a busy moment elsewhere
    // in the suite lands on both. The ceiling is loose: it is there to catch
    // a blur over the canvas (the prototype's Frost was 190x), not to hold
    // a background to a few percent. Aurora's curtains are blurred, by design,
    // and pay for it. One theme is enough: the two differ only in colour,
    // which resvg paints at the same cost.
    const CEILING: Record<string, number> = { aurora: 5 };
    const time = (svg: string) => {
      const t0 = performance.now();
      rasterize(svg);
      return performance.now() - t0;
    };
    const fails: string[] = [];
    const base = await svgOf("dark");
    time(base);
    for (const bg of NAMES) {
      const svg = await svgOf("dark", bg);
      let a = Infinity, b = Infinity;
      for (let k = 0; k < 3; k++) {
        a = Math.min(a, time(base));
        b = Math.min(b, time(svg));
      }
      const r = b / a;
      if (r > (CEILING[bg] ?? 3.5)) fails.push(`${bg} ${r.toFixed(1)}x`);
    }
    expect(fails).toEqual([]);
  }, 180_000);
});
