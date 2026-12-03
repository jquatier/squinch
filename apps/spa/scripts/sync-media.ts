// Copies the brand assets the site serves into the SPA's public dir, so the
// app carries no second copy of anything — same reasoning as sync-packs.ts and
// sync-lookbook.ts: docs/assets is already the source of truth, so this only
// ever reads it.
//
// The mark lands as favicon.svg and is then used for *both* jobs: the tab icon
// and the visible logo on the header of every page. (The landing's big layered
// mark is not here: it is inlined into the HTML by a Vite plugin so its planes
// can be animated, so nothing needs to fetch it.) There is one file because there is one
// drawing — four byte-identical copies of it used to live in the tree, which is
// four chances for the brand to drift. docs/assets/mark.svg is the canonical
// one; docs/assets/mark-stack.svg is the layered mark, generated from it by
// scripts/mark-stack.mts and used where the logo can be shown large.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const assetsDir = join(root, "docs", "assets");
const publicDir = join(here, "..", "public");

mkdirSync(publicDir, { recursive: true });

/** [source in docs/assets, name under public/] */
const FILES: [string, string][] = [
  ["mark.svg", "favicon.svg"],
  // The landing's two demo clips, as video with a poster still. The GIFs in
  // docs/assets are the README's — GitHub will not autoplay a video — and the
  // site does not serve them. The montage pair is written by
  // scripts/montage-video.mts, the zoom pair by scripts/hero-gif.mts.
  ["montage-dark.mp4", "montage-dark.mp4"],
  ["montage-dark.webp", "montage-dark.webp"],
  ["zoom-dark.mp4", "zoom-dark.mp4"],
  ["zoom-dark.webp", "zoom-dark.webp"],
  // The mascot stands beside the landing's quotes. mascot.png is the full
  // drawing (1246px, 1.4MB) and stays in docs/assets as the master; the site
  // serves mascot-web.png, the same drawing trimmed to its alpha bounds and
  // resampled to 240px tall — 2x its largest rendered height — and reduced
  // to a 256-colour palette (~18KB). Regenerate with scripts/mascot-web.mts.
  ["mascot-web.png", "mascot.png"],
];
for (const [from, to] of FILES) copyFileSync(join(assetsDir, from), join(publicDir, to));

// The landing's "Motion carries meaning" card shows the README's own motion
// example, the checkout round trip: its comets ride long loops back to the
// shopper, so the motion still reads at card size (the notifications example
// it replaced had 80px legs, and a comet crossed each in half a second). It is
// a committed example render, not a brand asset, and the lookbook sync only
// copies lookbook/out/ — so it rides along here. Dark only:
// the marketing pages never show the light palette — with one exception, the
// "One file, both palettes" band, whose whole subject is the pair. It shows the
// Kubernetes lookbook case both ways under a comparison slider, and the lookbook
// sync already copies both.
const EXAMPLES: [string, string][] = [
  ["checkout/checkout.round-trip.dark.svg", "checkout-round-trip-dark.svg"],
  // /compare/ sets these beside five other tools' renders of the same system.
  // Theirs are committed (apps/spa/compare/img) because the build cannot
  // regenerate them; ours is the committed example, as ever.
  ["microservices/microservices.landscape.dark.svg", "compare-squinch-landscape.svg"],
  ["microservices/microservices.full.dark.svg", "compare-squinch-full.svg"],
];
for (const [from, to] of EXAMPLES)
  copyFileSync(join(root, "examples", from), join(publicDir, to));

console.log(
  `sync-media: ${FILES.length} brand assets + ${EXAMPLES.length} example render → apps/spa/public/`,
);
