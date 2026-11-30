// The brand mark is drawn once, in docs/assets/mark.svg, and everything else
// that shows it is derived from that file. Most of those derivations are
// structural and cannot drift: the site's favicon is copied at build time by
// apps/spa/scripts/sync-media.ts, and the layered and architecture marks read
// its paths *and* its gradient stops out of mark.svg when
// scripts/mark-stack.mts and scripts/mark-architecture.mts regenerate
// docs/assets/mark-stack.svg and docs/assets/mark-architecture.svg.
//
// The rasters are the exception. The site's apple-touch-icon, a VSIX
// (packages/vscode/icon.png) and both plugin listings
// (packages/skill/.claude-plugin/icon.png and packages/skill/assets/icon.png)
// each need a PNG, and each is a committed file that can silently fall behind
// the vector it was made from. It nearly happened once: the mark's ramp was
// very nearly changed to the cooler indigo of the retired logo-dark.png, which
// would have left the extension wearing the old colours with no test to say so.
//
// So scripts/brand-icons.mts renders all four from
// docs/assets/mark-architecture.svg, and this asserts each one is exactly that
// render. This lives in the CLI's suite because the CLI owns the rasteriser
// (src/raster.ts) that can render the SVG to compare against; readme.test.ts
// sets the precedent for repo-wide content guards riding along in this package.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Resvg } from "@resvg/resvg-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/** Raw RGBA for an SVG rendered at `size` square.
 *
 *  `loadSystemFonts: false` is not an optimisation here, it is the repo rule
 *  (nothing in a render may come from the environment) — but it is also what
 *  makes this test viable: neither the mark nor the wrapper below draws any
 *  text, and letting resvg enumerate the host's font book cost seven seconds
 *  on a CI macOS runner, which blew vitest's 5s default and failed the build. */
const pixelsOf = (svg: string, size: number) => {
  const img = new Resvg(svg, {
    font: { loadSystemFonts: false },
    fitTo: { mode: "width", value: size },
  }).render();
  return { w: img.width, h: img.height, px: img.pixels };
};

/** Raw RGBA for a PNG on disk — decoded by handing it back to the renderer as
 *  an embedded image, so this needs no decoder beyond the one already here. */
const pixelsOfPng = (file: string, size: number) => {
  const b64 = readFileSync(file).toString("base64");
  return pixelsOf(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<image href="data:image/png;base64,${b64}" width="${size}" height="${size}"/></svg>`,
    size,
  );
};

/** The mark centred in a `size` square, `pad` px in from every side, on `bg`
 *  if given — the string scripts/brand-icons.mts renders. The mark is nested
 *  whole as an inner `<svg>` that keeps its own viewBox, so its artwork is
 *  untouched and only the frame around it is new. */
const framed = (mark: string, size: number, pad: number, bg?: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
  (bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : "") +
  mark
    .replace(/^<\?xml[^>]*\?>\s*/, "")
    .replace("<svg ", `<svg x="${pad}" y="${pad}" width="${size - 2 * pad}" height="${size - 2 * pad}" `) +
  `</svg>`;

describe("brand", () => {
  // Rasterise the mark and walk every pixel against the committed PNG. Fast
  // once the font book is out of the way (well under a second locally, the
  // 1024px one included), but these carry an explicit timeout rather than
  // riding the 5s default: a shared runner having a bad minute should not be
  // able to turn a brand guard into a red build.
  // Must match ICONS in scripts/brand-icons.mts.
  const RASTERS: [name: string, file: string, size: number, pad: number, bg?: string][] = [
    ["the site's apple-touch-icon", "apps/spa/public/apple-touch-icon.png", 180, 18, "#0B0C10"],
    ["the VS Code extension's icon", "packages/vscode/icon.png", 256, 0],
    ["the Claude plugin directory's icon", "packages/skill/.claude-plugin/icon.png", 1024, 96],
    ["the Agent Plugins icon", "packages/skill/assets/icon.png", 512, 48],
  ];

  it.each(RASTERS)("%s is docs/assets/mark-architecture.svg at its size", (_, file, SIZE, PAD, BG) => {
    const svg = framed(readFileSync(join(root, "docs/assets/mark-architecture.svg"), "utf8"), SIZE, PAD, BG);
    const mark = pixelsOf(svg, SIZE);
    const icon = pixelsOfPng(join(root, file), SIZE);

    expect([icon.w, icon.h], `${file} is not ${SIZE}x${SIZE}`).toEqual([mark.w, mark.h]);

    let worst = 0;
    let at = -1;
    for (let i = 0; i < mark.px.length; i++) {
      const d = Math.abs(mark.px[i] - icon.px[i]);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    // Both sides go through the same rasteriser, so equality is exact — a
    // non-zero difference means the PNG was generated from different artwork,
    // not that the two renderers disagree.
    expect(
      worst,
      `${file} differs from mark-architecture.svg (worst channel delta ${worst} at byte ${at}, ` +
        `pixel ${Math.floor(at / 4)}). Regenerate it with \`npx tsx scripts/brand-icons.mts\`.`,
    ).toBe(0);
  }, 30_000);
});
