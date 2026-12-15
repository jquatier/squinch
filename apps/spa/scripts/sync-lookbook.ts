// Copies the renders the site's /lookbook/ page and the landing's teaser show
// into public/lookbook/, and checks the page against the cases.
//
// The page itself, lookbook/index.html, is written by hand: it groups the
// cases by what they show (a carousel of the full systems, the diagram
// types, then the features by topic), which lookbook/README.md
// — the plain list of every case, for GitHub — has no way to say. This script
// never writes it. It never re-renders a diagram either, so it stays cheap and
// can never draw something the committed SVGs don't already show.
//
// The copies are gitignored, same reasoning as sync-packs.ts: lookbook/out/
// and examples/ are committed at the repo root, and a second copy is a second
// thing to forget to update.
//
// What it checks, so a hand-written page cannot quietly fall behind:
//   - every case in lookbook/cases/ has exactly one card (data-case="<slug>")
//     and no card names a case that is gone;
//   - every /lookbook/ image the page loads exists.
// A render whose size no longer matches the card's width/height only warns:
// the attributes hold the card's shape while the image loads, and a renderer
// change that nudges every drawing should not stop the site from building.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const outDir = join(root, "lookbook", "out");
const casesDir = join(root, "lookbook", "cases");
const page = join(here, "..", "lookbook", "index.html");

const publicDir = join(here, "..", "public", "lookbook");
rmSync(publicDir, { recursive: true, force: true });
mkdirSync(join(publicDir, "examples"), { recursive: true });

// ── every lookbook render, both palettes ────────────────────────────────────
// All of them, not only the ones the page shows: the landing's teaser and its
// light/dark slider read from the same folder.
let copied = 0;
for (const f of readdirSync(outDir))
  if (f.endsWith(".svg")) {
    copyFileSync(join(outDir, f), join(publicDir, f));
    copied++;
  }

// ── the example renders the page shows ──────────────────────────────────────
// Served at /lookbook/examples/<dir>.<view>.dark.svg; every examples/ render
// is named after its folder, so the folder is the name's first part.
const html = readFileSync(page, "utf8");
const problems: string[] = [];
for (const [, f] of html.matchAll(/src="\/lookbook\/examples\/([^"]+)"/g)) {
  const from = join(root, "examples", f.split(".")[0], f);
  if (!existsSync(from)) problems.push(`it loads /lookbook/examples/${f}, but examples/${f.split(".")[0]}/${f} does not exist`);
  else if (!existsSync(join(publicDir, "examples", f))) {
    copyFileSync(from, join(publicDir, "examples", f));
    copied++;
  }
}

// ── the page against the cases ──────────────────────────────────────────────
const cases = readdirSync(casesDir).filter((f) => f.endsWith(".squinch")).map((f) => f.slice(0, -".squinch".length));
const cards = [...html.matchAll(/data-case="([^"]+)"/g)].map((m) => m[1]);
for (const c of cases) {
  const n = cards.filter((s) => s === c).length;
  if (n === 0) problems.push(`case ${c} has no card — add one (a small card in its topic under "Features by topic" is the default)`);
  if (n > 1) problems.push(`case ${c} has ${n} cards`);
}
for (const s of new Set(cards))
  if (!s.startsWith("ex-") && !cases.includes(s)) problems.push(`a card names case ${s}, which lookbook/cases/ no longer has`);

const sizeOf = (svg: string): string | undefined => {
  const m = /<svg[^>]*\swidth="(\d+)" height="(\d+)"/.exec(svg);
  return m ? `${m[1]}x${m[2]}` : undefined;
};
for (const [, src, w, h] of html.matchAll(/<img src="\/lookbook\/([^"]+)" width="(\d+)" height="(\d+)"/g)) {
  const file = join(publicDir, src);
  if (!existsSync(file)) {
    if (!src.startsWith("examples/")) problems.push(`it loads /lookbook/${src}, which lookbook/out/ does not have`);
    continue;
  }
  const size = sizeOf(readFileSync(file, "utf8"));
  if (size && size !== `${w}x${h}`)
    console.warn(`sync-lookbook: /lookbook/${src} is ${size} now; its card says ${w}x${h}`);
}

if (problems.length) {
  console.error(`sync-lookbook: apps/spa/lookbook/index.html is out of step with the cases:\n  - ${problems.join("\n  - ")}`);
  process.exit(1);
}
console.log(`lookbook: ${cases.length} cases on the page, ${copied} images → apps/spa/public/lookbook/`);
