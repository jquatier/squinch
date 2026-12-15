// Positioned + Theme (+ view annotations) → deterministic SVG string.
// Integers, LF, fixed attribute order — the string is the artifact under
// byte-identity tests.
import { balancedLines, fit, headerRoom, measure, titleCut, titleLines, wrapText } from "../metrics.js";
import { FONTS } from "../fonts.generated.js";
import { iconMeta, packMonochrome, packFullBleed } from "../model/packs.js";
import { iconAsset, symbolId } from "../packs/registry.js";
import type { Theme } from "../themes/index.js";
// SHELF_H is layout's: the shelf is inside the card height it sets, so the
// strip the renderer fills and the room the card reserves are one number.
import { parseProse, setProse, CODE_PAD, type ProseFont, type SetProse } from "../prose.js";
import { cardTagline, pillDims, PILL_LINE, PILL_SUB_LINE, noteFont, NOTE_GUTTER, SHELF_H, ROW_H, CARD_HEAD_H, FIELD_ROW_H, CHIP_PAD, CHIP_GAP, FIELD_GAP, REF_ARROW_W } from "../layout/layout.js";
import type { Positioned, PEdge, PNode, PZone, PFrame, LegendSwatch, PLegendEntry } from "../layout/layout.js";
import type { EdgeAnimate, EdgeMark, Hue, SNote, ZoneKind } from "../model/types.js";
import { MARK_HALF, describedLeaf } from "../layout/sizes.js";
import { hueOf } from "../themes/index.js";
import { frameFill, paintBackground } from "../backgrounds/index.js";
import { hash8, lightness } from "../backgrounds/num.js";

const PLATE = 40;
const PAD = 12;
/** comet pace. A comet's trip time grows with the square root of the route's
 *  length, not with the length itself: a constant px/s made a short hop a
 *  blink and a long loop a crawl, so comets on the same diagram looked like
 *  different animations. With the root, a 4x longer edge takes 2x as long, so
 *  every comet reads as the same unhurried trip while a long edge still
 *  visibly covers more ground. Pinned at COMET_REF_PX: an edge that long takes
 *  COMET_REF_S (150px/s), shorter ones move slower and longer ones faster. */
const COMET_REF_PX = 300;
const COMET_REF_S = 2;
/** The share of a comet's cycle spent travelling. The rest is a pause with
 *  nothing on the wire, so each trip reads as one request rather than an
 *  endless loop. */
const COMET_TRAVEL = 0.72;
/** The comet's tail: one continuous streak drawn as stacked dashes on the
 *  route itself, each ending at the head. The longest is the thinnest, so
 *  together they taper smoothly, and because they are dashes of the route they
 *  bend with every corner instead of stepping like a row of dots. */
const COMET_STREAK_LAYERS = 10;
const COMET_STREAK_PX = 44;
/** Duration floor, for a degenerate route of a few px: the root curve already
 *  keeps short edges calm (60px takes 0.89s), so this only stops a zero-length
 *  route from producing a zero-second animation. */
const COMET_MIN_S = 0.4;
/** Every node surface — leaf, actor and card alike — and every boundary drawn
 *  around them (frames, zones) shares this radius. Leaves were drawn at 4 from
 *  the first slice, which left a 64px leaf sharper than the 56px actor beside it
 *  and sharper than the 6px icon tile inside it: an inner shape rounder than its
 *  container reads as a mistake. The restyle handoff (docs/design) already
 *  drew leaves on the card's 8; this is that, carried through. */
const R_NODE = 8;
const R_EDGE = 8;
/** The dashed pattern: 4 on, 7 off, round caps. Each cap adds half the stroke
 *  to a dash's visible length, so at 1.5px the beads read as ~5.5 on ~5.5 off
 *  — a string of beads with a clear gap, rather than chopped line. The
 *  geometric period (11) is what the drift keyframe cares about, and it is
 *  unchanged from the `6 5` this replaced. Dotted and `packets` keep butt
 *  caps: round ones would close a 3px gap entirely. */
const DASHED = "4 7";
const DASHED_CAPS = ' stroke-linecap="round"';
/** Dotted: round dots, one every 5px. A near-zero dash with a round cap is a
 *  dot the width of the stroke, so dotted draws a touch heavier (2px) to keep
 *  the dots as present as the beads of a dashed line. The period stays 5, the
 *  number the shared drift keyframe is built on. */
const DOTTED = "0.01 4.99";
const DOTTED_EXTRA = 0.5;
/** packets: rounded capsules (5 on, 19 off, round caps) riding a faint rail
 *  of the same route, so the path reads even between messages. Period 24. */
const PACKETS = "5 19";
const PACKETS_EXTRA = 0.9;
const RAIL_OPACITY = "0.28";
const DIM = "0.35";

export interface RenderOpts {
  highlight?: string[];
  notes?: SNote[];
  /** drafting-style corner block (bottom-right), free-form key/values */
  titleblock?: Record<string, string>;
  /** view title — the titleblock headline */
  title?: string;
  /** the view's `about`: prose set in the header, under the title, above the drawing */
  about?: string;
  /** Embed the subsetted faces via @font-face (default true), so the SVG
   *  renders with the exact font the metrics were measured from even in
   *  sandboxed contexts like GitHub's <img>. Off = smaller output for hosts
   *  that already serve the fonts. */
  embedFonts?: boolean;
  /** Reveal this many hops of a `show flow`, dimming everything the request has
   *  not reached yet and picking out the current one. A viewer concern — the
   *  DSL declares the flow, the presenter walks it — so it lives here and not
   *  in the model. Omitted, the whole flow shows at once, as before.
   *
   *  Counted over the hops **visible in this view**, not the flow's declared
   *  numbering: a flow that starts two systems away has its opening steps
   *  lifted out of a scoped view, and walking declared numbers there would
   *  spend the first presses on frames where nothing happens. `1` is always
   *  the first hop you can actually see. Badges still read their declared
   *  number — that's the flow's real shape. */
  flowStep?: number;
  /** Hand id-bearing definitions out instead of emitting them inline, keyed by
   *  id. The interactive HTML export puts every view in one document, where
   *  fragment references resolve document-wide — so one `<symbol id="sq-aws-
   *  lambda">` serves all of them and the bodies keep their `<use href="#…">`
   *  untouched. Measured on `examples/microservices`: 27 KB of shared defs
   *  against 126 KB if every view carried its own.
   *
   *  Setting the same id to *different* markup throws. That turns "symbols,
   *  gradients and clip paths are theme-free" from a thing we believe into a
   *  build-time assertion — it fires the day someone themes one. */
  collectDefs?: Map<string, string>;
  /** Suffix for the one def whose content does depend on the theme (`sq-hatch`
   *  bakes `t.border`), so a document carrying two palettes does not have to
   *  pick one. Applied by the emitter to both definition and reference, so
   *  nothing downstream rewrites strings. */
  defsScope?: string;
  /** Stamp the root `<svg>` with `data-squinch="<toolVersion>"` — the one
   *  fact a diagram needs to carry once it leaves the repo, because output is
   *  deterministic *per tool version* and a reader of a stale render has no
   *  other way to learn which squinch drew it. Hosts pass their own manifest
   *  version (the CLI, the playground, the extension); core never reads one —
   *  it is isomorphic and has no manifest to read. Omitted, nothing is
   *  emitted and the output is byte-identical to before the option existed,
   *  which is what keeps the goldens and every fixture snapshot unstamped. */
  toolVersion?: string;
  /** Draw this named background (`backgrounds/index.ts`) behind the diagram
   *  in place of the flat canvas. A name, resolved by the caller: `api.ts`
   *  checks it and applies `none`. Not to be confused with the PNG
   *  rasterizer's `background`, which is a colour to flatten onto. Omitted,
   *  the output is byte-identical to before backgrounds existed. */
  background?: string;
  /** With `background`: the host paints that background itself, behind the
   *  diagram, and keeps it still while the camera moves (the interactive
   *  export and the playground). Frames, wires and cards are styled for the
   *  background exactly as before, but no background is drawn, so the canvas is
   *  transparent. Static output never sets it: an SVG or PNG on its own has
   *  nothing behind it to show. */
  backgroundBehind?: boolean;
}

/** The accent bar down a live system card carries the brand ramp off the
 *  Squinch mark — magenta through to light blue, top to bottom. Brand, not
 *  theme: the same two stops in light and dark, exactly as the logo behaves,
 *  which also means an adaptive render has nothing to switch here.
 *
 *  In objectBoundingBox units, so every bar runs the full ramp over its own
 *  height rather than sampling a slice of one diagram-wide gradient — a short
 *  card and a tall one should look like the same object. */
const ACCENT_GRAD = "sq-accent";
/** Card/actor corner radius: the same as a leaf's, so a card reads as a leaf
 *  with an inside rather than as a different sort of shape. The sheets behind
 *  it share the radius so the stack reads as three of the same object. */
const R_CARD = R_NODE;
/** The artwork inside a PLATE-sized tile. The ring of tile around it is the
 *  point: it separates vendor art from whatever surface the node is drawn on. */
const ICON_ART = 26;
/** The card's own inner margin for anything hung off an edge — the glyph chip
 *  at the top right, the shelf's contents at both ends. One pixel tighter than
 *  PAD, because these sit against a border rather than against text, and the
 *  reference render is built to that rhythm (docs/design). */
const CARD_INSET = 11;
/** The bordered chip holding a card's kind glyph, top-right. Its column is
 *  reserved in `sizeOf`, so the label never runs under it. */
const GLYPH_CHIP = 26;

/** DESIGN §3: "hatched surface variant for `external`" — someone else's system.
 *  A texture rather than a colour, because it has to survive every theme
 *  including `contrast` and read the same in print; and because colour is
 *  already spoken for (accent = subject, muted = scenery, zone tints =
 *  boundary). Drawn over the surface, so the fill still shows through.
 *  Emitted only when a diagram actually owns an external node, which keeps
 *  every other render byte-identical. */
const HATCH = "sq-hatch";
/** One of the few defs whose content depends on the theme (with the card and
 *  actor ramps and the contact shadow), which is why it takes a scope suffix
 *  when several palettes share a document. */
const hatchPattern = (t: Theme, id: string) =>
  `<pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse" ` +
  `patternTransform="rotate(45)">` +
  `<line x1="0" y1="0" x2="0" y2="8" stroke="${t.border}" stroke-width="1.5" opacity="0.4"/>` +
  `</pattern>`;
const hatched = (rc: RC, x: number, y: number, w: number, h: number, rx: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="url(#${rc.hatch})"/>`;
/** The card surface: a 4% ramp, top lighter. Theme-dependent, like the hatch,
 *  so it takes the same scope suffix when several palettes share a document. */
const SURFACE_GRAD = "sq-surface";
const ACTOR_GRAD = "sq-actor";
const surfaceGradient = (t: Theme, id: string) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">` +
  `<stop offset="0" stop-color="${t.surfaceHi}"/><stop offset="1" stop-color="${t.surfaceLo}"/>` +
  `</linearGradient>`;
/** The actor tile over a background: translucent, so it picks up the
 *  background's colour like glass instead of sitting on it as a grey slab. Its own
 *  id, because a document can hold a view with a background and one without. */
const ACTOR_GLASS = "sq-actor-glass";
const actorGlass = (id: string, dark: boolean) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">` +
  (dark
    ? `<stop offset="0" stop-color="#FFFFFF1C"/><stop offset="1" stop-color="#FFFFFF12"/>`
    : `<stop offset="0" stop-color="#00000012"/><stop offset="1" stop-color="#0000001F"/>`) +
  `</linearGradient>`;
/** The actor tile is filled rather than outlined, so its ramp sits a step
 *  darker than a card's — the fill *is* the shape, and at surface tones it
 *  would disappear into the canvas. */
const actorGradient = (t: Theme, id: string) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">` +
  `<stop offset="0" stop-color="${t.actorHi}"/><stop offset="1" stop-color="${t.actorLo}"/>` +
  `</linearGradient>`;
/** The 1px contact shadow. The alpha rides `flood-color` rather than
 *  `flood-opacity` on purpose: the adaptive merge only rewrites colour-valued
 *  attributes, so an opacity that differed between light and dark would read
 *  as geometry and be refused (render/adaptive.ts). resvg honours
 *  feDropShadow, so PNG export keeps it. */
const SHADOW = "sq-shadow";
const shadowFilter = (t: Theme, id: string) =>
  // `color-interpolation-filters="sRGB"` is load-bearing, not boilerplate. SVG
  // filters default to linearRGB, so a filtered element is converted to linear
  // space, filtered, and converted back — at 8 bits. Near white that costs
  // almost nothing; near black the linear encoding is so coarse that the round
  // trip flattens a subtle ramp into a few wide steps. The dark card's 4% ramp
  // spans nine levels, and the trip left five uneven ones with a six-level
  // cliff about three quarters down: the surface visibly "fell" rather than
  // shading. Filtering in sRGB keeps the gradient the renderer computed.
  `<filter id="${id}" x="-10%" y="-10%" width="130%" height="130%" color-interpolation-filters="sRGB">` +
  `<feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="${t.shadow}"/>` +
  `</filter>`;
const accentGradient = () =>
  `<linearGradient id="${ACCENT_GRAD}" x1="0" y1="0" x2="0" y2="1">` +
  `<stop offset="0" stop-color="#C441FE"/><stop offset="1" stop-color="#15B6FF"/>` +
  `</linearGradient>`;

/** Everything the emitters need beyond geometry: theme and type. */
interface RC {
  t: Theme;
  /** the document face — narrower than FontFamily on purpose: `mono` is
   *  reached for per element, never as the body face layout measured with */
  fam: Theme["font"]["metrics"];
  fx: (px: number) => number; // theme-scaled font size
  /** `sq-hatch`, plus the document scope when one is set */
  hatch: string;
  /** the theme-dependent surface defs, scoped the same way as `hatch` */
  grad: string;
  actorGrad: string;
  shadow: string;
  /** when present, id-bearing defs go here instead of into this SVG */
  collect?: Map<string, string>;
  /** Set when a background is drawn: what frames take over it, and the
   *  places — zone chips, crossed frame titles — where the wires under them
   *  are cut away. Over a flat canvas those places paint the canvas colour on
   *  top of the wire; over a background that would be a grey slab, so the
   *  wires are masked instead and the background shows through. */
  background?: { name: string; frame: string; knock: Rect[]; dark: boolean };
  /** Faces this render actually drew with, beyond the two body weights every
   *  render carries. An emitter that reaches for a display weight or the mono
   *  face registers it here (`face()`), and only then is it embedded — a
   *  two-node diagram should not carry 21 KB of base64 for a title block it
   *  does not have. */
  faces: Set<string>;
}

/** The faces every render embeds: the document face at its two body weights.
 *  Kept unconditional because nearly every diagram draws both, and making
 *  them earned would churn every committed render for no bytes saved. */
const BASE_FACES = ["inter:400", "inter:500"];
/** Mono gets its own dedicated name for the same reason `SquinchInter` has
 *  one: the embedded face must win over whatever the page has installed, or
 *  text stops matching the metrics layout was computed from. */
// Unquoted on purpose. CSS takes a multi-word family bare, and resvg — the
// PNG path — did not resolve a *quoted* family after an unknown one: with
// `'IBM Plex Mono'` here every mono run in every PNG (zone details, titleblock
// commits, field types and chips) fell through to Inter while the metrics were
// measured in Plex Mono. packages/cli/test/raster.test.ts holds it.
const MONO_CSS = "SquinchMono, IBM Plex Mono, ui-monospace, monospace";

// Dedicated family names: guarantee the embedded face wins over any
// page-level font, so text width always matches the precomputed metrics.
/** The @font-face rules alone. Exported because the interactive HTML export
 *  hoists them into one <style> for the whole document instead of repeating
 *  33 KB of base64 in every view. One implementation of the rule either way.
 *
 *  `used` names extra `family:weight` faces to embed. The HTML export passes
 *  every face rather than a union of what its views drew: one document holds
 *  many views, any of which may be re-rendered client-side, so a hoisted set
 *  that happened to miss mono would silently fall back mid-navigation. */
export function fontFaceCSS(t: Theme, used: Iterable<string> = []): string {
  const cssName = (family: string) =>
    (family === "mono" ? MONO_CSS : t.font.css).split(",")[0];
  const face = (key: string) => {
    const [family, w] = key.split(":");
    const data = FONTS[family as keyof typeof FONTS]?.[w as "400"];
    if (!data) throw new Error(`no embedded face for ${key} — regenerate with gen-fonts`);
    return `@font-face{font-family:${cssName(family)};font-style:normal;font-weight:${w};` +
      `src:url(data:font/woff2;base64,${data}) format("woff2")}`;
  };
  // sorted so the string is a pure function of the set, and so the two body
  // weights keep leading — which is what keeps existing renders byte-identical
  return [...new Set([...BASE_FACES, ...used])].sort().map(face).join("");
}
/** Every face the bundle carries — the HTML export's hoisted set. */
export function allFaces(): string[] {
  return Object.entries(FONTS).flatMap(([f, ws]) => Object.keys(ws).map((w) => `${f}:${w}`));
}
function fontDefs(t: Theme, used: Iterable<string>): string {
  return `<style>${fontFaceCSS(t, used)}</style>`;
}

/** Crisp fill + stroke in one rect. `extra` lands on the same element. */
function box(
  _rc: RC,
  x: number, y: number, w: number, h: number, rx: number,
  fill: string, stroke: string, strokeW: number, extra = "",
): string {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"${extra}/>`;
}

/** A vendor mark on the icon plate's corner (`badge:`, SPEC §nodes) — a 22px
 *  rounded-square surface plate overlapping the plate's bottom-right, held 5px
 *  clear of the card's interior edge, with the mark at 14px inside it.
 *
 *  Deliberately NOT iconPlate: the logos pack is monochrome, and iconPlate's
 *  monochrome branch draws a brand-coloured plate with a white knockout — the
 *  inverse of this treatment. Here the plate is quiet (surface + border) and
 *  the mark carries its own brand colour from the pack manifest — unless that
 *  colour would vanish into the plate (Kafka's and GitHub's near-blacks on the
 *  dark surface, the yellows on white), in which case the mark draws in ink
 *  and the plate stays quiet: it is the mark that yields, never the plate,
 *  because a brand-coloured plate is the chip treatment this one exists to
 *  invert. The flip is `chipLightness` against `BADGE_INK_GAP` — the same
 *  deterministic integer the knockout chip uses. Colour-pack artwork falls
 *  back to the same clip treatment iconPlate uses.
 */
function badgeMarkup(
  badge: { pack: string; id: string }, plateX: number, plateY: number, rc: RC,
): string {
  const { t } = rc;
  const SIZE = 22, INSET = 4, R = 5;
  // 40px plate → badge spans its corner: plate origin + 25 keeps the badge
  // 5px inside the 64px card (PAD 12 + 25 + 22 = 59).
  const x = plateX + 25, y = plateY + 25;
  const plate = `<rect x="${x}" y="${y}" width="${SIZE}" height="${SIZE}" rx="${R}" fill="${t.surface}" stroke="${t.border}"/>`;
  const asset = iconAsset(badge.pack, badge.id);
  if (!asset) return plate; // validated at check; an unloaded pack degrades to the bare plate
  const ix = x + INSET, iy = y + INSET, isz = SIZE - INSET * 2;
  if (badge.pack === "builtin" || packMonochrome(badge.pack)) {
    const brand = iconMeta(badge.pack, badge.id)?.color ?? t.muted;
    const c = Math.abs(chipLightness(brand) - chipLightness(t.surface)) < BADGE_INK_GAP ? t.ink : brand;
    return (
      plate +
      `<g color="${c}" fill="${c}">` +
      `<use href="#${symbolId(badge.pack, badge.id)}" x="${ix}" y="${iy}" width="${isz}" height="${isz}"/>` +
      `</g>`
    );
  }
  const clip = `clip-${symbolId(badge.pack, badge.id)}-${ix}-${iy}-${isz}`;
  return (
    plate +
    def(rc, clip, `<clipPath id="${clip}"><rect x="${ix}" y="${iy}" width="${isz}" height="${isz}" rx="2"/></clipPath>`) +
    `<g clip-path="url(#${clip})"><use href="#${symbolId(badge.pack, badge.id)}" x="${ix}" y="${iy}" width="${isz}" height="${isz}"/></g>`
  );
}

function edgePath(pts: { x: number; y: number }[], lines: Positioned["lines"]): string {
  if (lines === "straight")
    return `M ${pts[0].x} ${pts[0].y} L ${pts[pts.length - 1].x} ${pts[pts.length - 1].y}`;
  return roundedPath(pts, lines === "curved" ? 24 : R_EDGE);
}

function roundedPath(pts: { x: number; y: number }[], r = R_EDGE): string {
  if (pts.length < 3)
    return `M ${pts[0].x} ${pts[0].y} L ${pts[pts.length - 1].x} ${pts[pts.length - 1].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i - 1], c = pts[i], n = pts[i + 1];
    const rr = Math.min(
      r,
      Math.floor(Math.hypot(c.x - p.x, c.y - p.y) / 2),
      Math.floor(Math.hypot(n.x - c.x, n.y - c.y) / 2),
    );
    if (rr < 2) { d += ` L ${c.x} ${c.y}`; continue; }
    d += ` L ${c.x - Math.sign(c.x - p.x) * rr} ${c.y - Math.sign(c.y - p.y) * rr}`
      + ` Q ${c.x} ${c.y} ${c.x + Math.sign(n.x - c.x) * rr} ${c.y + Math.sign(n.y - c.y) * rr}`;
  }
  d += ` L ${pts[pts.length - 1].x} ${pts[pts.length - 1].y}`;
  return d;
}

/**
 * Crossing hops (DESIGN §4): where two unrelated wires cross, the later edge
 * takes a small gap so a crossing can never read as a junction. Deterministic:
 * declaration order decides who hops, and only perpendicular axis-aligned
 * segments count. Edges that share an endpoint are connected, not crossing.
 */
const HOP = 4; // half-gap in px — an 8px break total
function hopPoints(edges: PEdge[]): Map<string, { x: number; y: number }[]> {
  const hops = new Map<string, { x: number; y: number }[]>();
  const segsOf = (e: PEdge) => {
    const out: { a: { x: number; y: number }; b: { x: number; y: number }; horiz: boolean }[] = [];
    for (let i = 0; i < e.points.length - 1; i++) {
      const a = e.points[i], b = e.points[i + 1];
      if (a.x === b.x && a.y === b.y) continue;
      out.push({ a, b, horiz: Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) });
    }
    return out;
  };
  const between = (v: number, p: number, q: number, pad: number) =>
    v >= Math.min(p, q) + pad && v <= Math.max(p, q) - pad;
  for (let i = 0; i < edges.length; i++)
    for (let j = i + 1; j < edges.length; j++) {
      const A = edges[i], B = edges[j];
      // connected edges meet at a node — that is a junction, not a crossing
      if (A.from === B.from || A.from === B.to || A.to === B.from || A.to === B.to) continue;
      for (const sa of segsOf(A))
        for (const sb of segsOf(B)) {
          if (sa.horiz === sb.horiz) continue;
          const h = sa.horiz ? sa : sb;
          const v = sa.horiz ? sb : sa;
          // the crossing must sit clear of both segments' own bends
          if (!between(v.a.x, h.a.x, h.b.x, HOP + 2)) continue;
          if (!between(h.a.y, v.a.y, v.b.y, HOP + 2)) continue;
          const pt = { x: v.a.x, y: h.a.y };
          (hops.get(B.id) ?? hops.set(B.id, []).get(B.id)!).push(pt);
        }
    }
  return hops;
}

/** Break a polyline into sub-polylines around each hop point. */
function splitAtHops(
  pts: { x: number; y: number }[],
  hops: { x: number; y: number }[],
): { x: number; y: number }[][] {
  const out: { x: number; y: number }[][] = [];
  let cur: { x: number; y: number }[] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
    const on = hops
      .filter((h) =>
        Math.min(a.x, b.x) - 1 <= h.x && h.x <= Math.max(a.x, b.x) + 1 &&
        Math.min(a.y, b.y) - 1 <= h.y && h.y <= Math.max(a.y, b.y) + 1)
      .map((h) => ({ h, d: Math.hypot(h.x - a.x, h.y - a.y) }))
      .filter((x) => x.d > HOP + 2 && x.d < len - HOP - 2)
      .sort((p, q) => p.d - q.d);
    for (const { h, d } of on) {
      cur.push({ x: Math.round(a.x + ux * (d - HOP)), y: Math.round(a.y + uy * (d - HOP)) });
      out.push(cur);
      cur = [{ x: Math.round(a.x + ux * (d + HOP)), y: Math.round(a.y + uy * (d + HOP)) }];
    }
    cur.push(b);
  }
  out.push(cur);
  return out.filter((seg) => seg.length >= 2);
}

/** One head, pointing from `prev` toward `tip` (DESIGN §4: filled chevron 8×6,
 *  open chevron for async — never SVG default markers). */
function head(
  tip: { x: number; y: number },
  prev: { x: number; y: number },
  col: string,
  async: boolean,
  /** the segment is not axis-aligned, so compute the direction with trig */
  exact = false,
  /** ` class="sq-pulse"` when the whole edge breathes — head included */
  cls = "",
): string {
  let bx: number, by: number, ox: number, oy: number;
  if (exact) {
    // A real direction and a real perpendicular. Only `lines: straight` produces
    // segments that are not axis-aligned, and the axis-aligned maths below
    // cannot describe them: `Math.sign` collapses any diagonal onto an axis, so
    // a head on a shallow diagonal came out pointing straight down — 69° off
    // the line it was supposed to terminate.
    const len = Math.hypot(tip.x - prev.x, tip.y - prev.y) || 1;
    const ux = (tip.x - prev.x) / len, uy = (tip.y - prev.y) / len;
    bx = Math.round(tip.x - ux * 8); by = Math.round(tip.y - uy * 8);
    ox = Math.round(-uy * 6); oy = Math.round(ux * 6);
  } else {
    // Axis-aligned, where `(dy, dx)` happens to be the perpendicular and the
    // arithmetic stays in whole pixels with no rounding at all.
    const dx = Math.sign(tip.x - prev.x), dy = Math.sign(tip.y - prev.y);
    bx = tip.x - dx * 8; by = tip.y - dy * 8;
    ox = dy * 6; oy = dx * 6;
  }
  const p1 = `${bx + ox} ${by + oy}`, p2 = `${bx - ox} ${by - oy}`;
  return async
    ? `<path${cls} d="M ${p1} L ${tip.x} ${tip.y} L ${p2}" fill="none" stroke="${col}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path${cls} d="M ${tip.x} ${tip.y} L ${p1} L ${p2} Z" fill="${col}"/>`;
}

/**
 * The heads for an edge. `->`/`~>` point one way, `<->` points both, and `--`
 * points neither — the whole reason those two spellings exist. They used to
 * draw as a plain one-way arrow, because the view graph reduced every arrow to
 * `async: boolean` and the other two kinds fell through the gap. Both are
 * documented in SKILL.md, so a diagram could state something the picture then
 * contradicted.
 */
function arrow(e: PEdge, t: Theme, lines: Positioned["lines"], col: string, cls = ""): string {
  if (e.heads === "none") return "";
  const n = e.points.length;
  // `col` is the stroke's own colour, passed in rather than re-derived: the
  // head has to travel with the line, or a highlighted (or hued) hop ends in
  // a grey point
  // `straight` draws first point to last and discards the route in between, so
  // the head has to take its direction from what is actually drawn. Reading the
  // route's final segment instead pointed the head along a leg the reader never
  // sees.
  const exact = lines === "straight";
  const before = exact ? e.points[0] : e.points[n - 2];
  const after = exact ? e.points[n - 1] : e.points[1];
  const forward = head(e.points[n - 1], before, col, e.async, exact, cls);
  return e.heads === "both"
    ? forward + head(e.points[0], after, col, e.async, exact, cls)
    : forward;
}

/**
 * Relationship marks (DESIGN §4, SPEC §4): crow's-foot notation, drawn on the
 * straight run a wire makes out of its table, in place of the arrowhead. Read
 * from the table outward — a bar is "one", a foot is "many", and a second
 * bar or a ring says whether there must be one.
 *
 * Geometry is in whole and half pixels along the wire's axis, never rotated:
 * a mark is only drawn on an axis-aligned run (layout drops marks where
 * `lines: straight` would need anything else). Everything fits inside
 * `MARK_REACH` of the wall, short of where an 8px corner on the shortest stub
 * has moved the wire by more than a pixel.
 *
 * The ring is open: the wire stops at its far edge (`markGap` says where) and
 * the mark draws the short piece between the wall and the ring's near edge.
 * An open ring needs to know nothing about what it stands on — canvas, frame
 * fill — which a ring filled to hide the wire would.
 */
const MARK_SHAPES: Record<EdgeMark, { bars: number[]; foot?: number; ring?: number }> = {
  "one": { bars: [6] },
  "many": { bars: [], foot: 10 },
  "exactly-one": { bars: [4, 8] },
  "zero-or-one": { bars: [4], ring: 8.5 },
  "one-or-many": { bars: [10], foot: 7 },
  "zero-or-many": { bars: [], foot: 7, ring: 9.5 },
};
const RING_R = 2.5;
/** How far from the wall the wire itself begins: past the ring, or at the wall. */
const markGap = (kind: EdgeMark): number => {
  const ring = MARK_SHAPES[kind].ring;
  return ring === undefined ? 0 : ring + RING_R;
};
/** One mark where the wire meets the wall at `p`, running out toward `q`. */
function markAt(p: { x: number; y: number }, q: { x: number; y: number }, kind: EdgeMark, col: string): string {
  const dx = Math.sign(q.x - p.x), dy = Math.sign(q.y - p.y);
  // `k` px out along the wire, `o` px across it; (dy, dx) is the perpendicular
  const at = (k: number, o: number) => `${p.x + dx * k + dy * o} ${p.y + dy * k + dx * o}`;
  const { bars, foot, ring } = MARK_SHAPES[kind];
  let d = "";
  if (foot !== undefined) d += `M ${at(0, MARK_HALF)} L ${at(foot, 0)} L ${at(0, -MARK_HALF)}`;
  for (const k of bars) d += `${d ? " " : ""}M ${at(k, MARK_HALF)} L ${at(k, -MARK_HALF)}`;
  if (ring !== undefined) d += ` M ${at(0, 0)} L ${at(ring - RING_R, 0)}`;
  return `<path d="${d}" fill="none" stroke="${col}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`
    + (ring === undefined ? "" : `<circle cx="${p.x + dx * ring}" cy="${p.y + dy * ring}" r="${RING_R}" fill="none" stroke="${col}" stroke-width="1.5"/>`);
}

/** Stroke class per animate value. Partial on purpose: `comet` animates a
 *  separate travelling element and leaves the stroke alone, so it has no entry
 *  and the lookup must be allowed to miss. */
const ANIM_CLASS: Partial<Record<EdgeAnimate, string>> = {
  flow: "sq-flow", reverse: "sq-flow-r", slow: "sq-flow-s",
  fast: "sq-flow-f", packets: "sq-pk", pulse: "sq-pulse",
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Greedy word-wrap against the metrics table; ≤maxLines, last line ellipsized. */
function wrap(rc: RC, text: string, maxPx: number, sizePx: number, maxLines: number): string[] {
  return wrapText(text, maxPx, sizePx, rc.fam, maxLines);
}

/** The card/leaf surface: a 4% top-to-bottom ramp instead of a flat fill, over
 *  a 1px contact shadow. Both are defs so the light and dark draws merge into
 *  one adaptive file — a gradient's stops and a shadow's `flood-color` are
 *  colour-valued, which is the only kind of attribute that may differ between
 *  the two palettes (render/adaptive.ts). */
function surfaceRect(
  rc: RC, x: number, y: number, w: number, h: number, rx: number,
): string {
  return (
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" ` +
    `fill="url(#${rc.grad})" stroke="${rc.t.border}" stroke-width="1" ` +
    `filter="url(#${rc.shadow})"/>`
  );
}

/** Hover for a `link:`, carried by the SVG itself so every surface gets it. A
 *  direct rule beats the `grab` a host's stage hands down by inheritance. */
const LINK_CSS =
  "<style>.sq-link{cursor:pointer}.sq-link:hover text,.sq-link:focus-visible text{text-decoration:underline}</style>";

/** Baseline to baseline when a title takes two lines. */
const TITLE_LEAD = 16;

/** The full text as a native tooltip, on a node whose drawing had to cut any of
 *  it. Nothing at all when nothing was cut, not even a line, so an uncut node
 *  stays byte-identical. The group's last child, because its first rect is what
 *  the dive and the hover rule read. */
function pushFullText(L: string[], cut: boolean, ...full: (string | undefined)[]) {
  if (cut) L.push(`<title>${esc(full.filter(Boolean).join("\n"))}</title>`);
}

/** A leaf or person's title, drawn as a link when it has one. The rect is the
 *  hit area and paints nothing: WebKit does not reliably hit-test `<text>`, and
 *  a zoomed-out title is too small a target anyway. Without a link this is the
 *  bare `<text>`, so a render with none stays byte-identical. A label only
 *  reaches a second line once it has outgrown the widest tier. */
function title(n: PNode, x: number, y: number, lines: string[], fill: string, rc: RC): string {
  const size = rc.fx(13);
  const text = lines
    .map((l, i) => `<text x="${x}" y="${y + i * TITLE_LEAD}" font-size="${size}" font-weight="500" fill="${fill}">${esc(l)}</text>`)
    .join("");
  if (!n.link) return text;
  const w = Math.ceil(Math.max(...lines.map((l) => measure(l, size, "500", rc.fam))));
  const h = Math.ceil(size * 1.4) + (lines.length - 1) * TITLE_LEAD;
  const hit = `<rect x="${x}" y="${y - Math.ceil(size * 1.05)}" width="${w}" height="${h}" fill="none" pointer-events="all"/>`;
  return `<a class="sq-link" href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">${hit}${text}</a>`;
}

/** Under a node drawn faded (dimmed, or a context card), an opaque patch of
 *  the canvas — only over a background. A faded card over a flat canvas
 *  reads as a card fading into the page; over a background the same opacity
 *  lets the background show *through* it, and the card reads as glass. */
function underlay(n: PNode, rc: RC, r: number, L: string[]) {
  if (rc.background) L.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${r}" fill="${rc.t.canvas}"/>`);
}

function leaf(n: PNode, rc: RC, dimmed: boolean, L: string[]) {
  const { t } = rc;
  const op = dimmed ? ` opacity="${DIM}"` : "";
  const ctx = n.kind === "context-leaf";
  if (dimmed) underlay(n, rc, R_NODE, L);
  L.push(`<g data-path="${esc(n.path)}" data-kind="${n.kind}"${op}>`);
  // A context leaf keeps the flat surface and the dashed border: it is
  // scenery, and scenery is not lit or lifted off the page.
  if (ctx) L.push(box(rc, n.x, n.y, n.w, n.h, R_NODE, t.surface, t.border, 1.5, ` stroke-dasharray="4 3"`));
  else L.push(surfaceRect(rc, n.x, n.y, n.w, n.h, R_NODE));
  if (n.external) L.push(hatched(rc, n.x, n.y, n.w, n.h, R_NODE));
  // `color:` on a leaf is the card's spine, brought down: one treatment for
  // every node kind, so a coloured leaf and a coloured card read as one rule.
  // A separate element, only when coloured — every uncoloured render stays
  // byte-identical, and the adaptive merge sees the same geometry in both
  // themes with only the fill moving. Context leaves are scenery and stay
  // muted. The artwork on the plate is never touched.
  if (n.color && !ctx) L.push(spine(n, R_NODE, hueOf(t, n.color), rc));
  const px = n.x + PAD, py = n.y + PAD;
  L.push(iconTile(n.icon, px, py, rc, ctx));
  if (n.badge) L.push(badgeMarkup(n.badge, px, py, rc));
  if (n.shownDescription && !n.fields) {
    describedText(n, rc, ctx ? t.muted : t.ink, L);
    L.push(`</g>`);
    return;
  }
  const maxLabel = n.w - PAD - PLATE - PAD - PAD;
  // The second line is the leaf's own `subtitle:` — a caption (runtime,
  // owner, region), a step quieter than the label. A description never draws
  // here: it is prose, and one line at 11px held thirty characters of it
  // before the ellipsis. It stays the card's tagline and the hover card's text.
  const second = n.subtitle;
  const lines = titleLines(n.label, maxLabel, rc.fx(13), "500", rc.fam);
  const two = lines.length > 1;
  // centred on the 64px head: a leaf drawing its fields grows below it, and
  // its head must sit exactly where the plain leaf's does
  const mid = n.y + (n.fields ? LEAF_HEAD_H : n.h) / 2;
  // the block stays centred on the plate; a third line still fits 64 tall
  const labelY = second ? mid + (two ? -11 : -1) : mid + (two ? -3 : 5);
  L.push(title(n, px + PLATE + PAD, labelY, lines, ctx ? t.muted : t.ink, rc));
  const shownSub = second && fit(second, maxLabel, rc.fx(11), "400", rc.fam);
  if (second)
    L.push(
      `<text x="${px + PLATE + PAD}" y="${mid + (two ? 20 : 15)}" font-size="${rc.fx(11)}" fill="${t.faint}">${esc(shownSub as string)}</text>`,
    );
  if (n.fields) fieldRowsMarkup(n, rc, L);
  pushFullText(L, titleCut(lines, n.label) || (!!second && shownSub !== second), n.label, second);
  L.push(`</g>`);
}

/** `show descriptions`: the name, the subtitle, and the description wrapped
 *  under them, set from the top of the box by the same rule that sized it. */
function describedText(n: PNode, rc: RC, ink: string, L: string[]) {
  const { t } = rc;
  const d = describedLeaf(n, n.w, rc.fx, rc.fam);
  const x = n.x + d.left;
  L.push(title(n, x, n.y + d.labelY[0], d.labelLines, ink, rc));
  if (d.sub) L.push(`<text x="${x}" y="${n.y + d.subY!}" font-size="${rc.fx(11)}" fill="${t.faint}">${esc(d.sub)}</text>`);
  d.desc.lines.forEach((line, i) =>
    L.push(`<text x="${x}" y="${n.y + d.descY[i]}" font-size="${rc.fx(11)}" fill="${t.muted}">${esc(line)}</text>`));
  pushFullText(L, titleCut(d.labelLines, n.label) || (!!n.subtitle && d.sub !== n.subtitle) || d.desc.cut,
    n.label, n.subtitle, n.shownDescription);
}

/** A plain leaf's height, and the head of one drawing its fields. */
const LEAF_HEAD_H = 64;

/**
 * A leaf's schema rows (docs/notes/fields.md), under the head: per row a
 * hairline, the name (a dotted prefix faint, the rest in ink), marker chips,
 * `→ ref`, and the type right-aligned in mono. Nothing on a row is an edge
 * target — wires land on the leaf's head. A caption draws on the row when it
 * fits whole; a row that cannot hold everything cuts in the order written
 * below, and whatever it could not show goes in a <title>.
 */
function fieldRowsMarkup(n: PNode, rc: RC, L: string[]) {
  const { t } = rc;
  rc.faces.add("mono:400");
  const MONO = ` font-family="${MONO_CSS}"`;
  const left = n.x + PAD, right = n.x + n.w - PAD;
  const budget = right - left;
  const rows = n.fields!;
  const hair = (top: number) =>
    `<line x1="${n.x + 1}" y1="${top}" x2="${n.x + n.w - 1}" y2="${top}" stroke="${t.shelfLine}" stroke-width="1"/>`;
  const chipW = (m: string) => Math.ceil(measure(m, rc.fx(10), "400", "mono")) + CHIP_PAD * 2;
  rows.forEach((f, i) => {
    const top = n.y + LEAF_HEAD_H + i * FIELD_ROW_H;
    const base = top + 16;
    const R: string[] = [hair(top)];
    const prefix = f.prefix ?? "";
    const full = prefix + f.name;
    const fullW = Math.ceil(measure(full, rc.fx(12), "500", rc.fam));
    const typeW = f.type ? Math.ceil(measure(f.type, rc.fx(11), "400", "mono")) : 0;

    // What a row gives up when it cannot hold everything, in order: the
    // caption, the ref, the type (to 48px, then whole), the trailing markers
    // (folded into a `+N` chip), and last the name. Nothing ever leaves the
    // card: before this the name and chips were never cut, and a long name
    // pushed its chips out over the canvas.
    let chips = [...f.markers];
    const chipsW = (cs: typeof chips) => cs.reduce((a, c) => a + CHIP_GAP + chipW(c), 0);
    let typeKeep = f.type ? Math.min(typeW, 48) + FIELD_GAP : 0;
    let keepType = !!f.type;
    if (fullW + chipsW(chips) > budget - typeKeep) { keepType = false; typeKeep = 0; }
    let folded = 0;
    while (chips.length && fullW + chipsW(chips) > budget) {
      folded++;
      chips = [...f.markers.slice(0, f.markers.length - folded), `+${folded}`];
      if (folded === f.markers.length) break;
    }
    const nameRoom = Math.max(64, budget - chipsW(chips) - typeKeep);
    const shownName = fullW <= nameRoom ? full : fit(full, nameRoom, rc.fx(12), "500", rc.fam);
    const nameCut = shownName !== full;
    // the dotted prefix stays faint for as much of it as survived the cut
    const shownPrefix = shownName.startsWith(prefix) ? prefix : "";
    R.push(
      `<text x="${left}" y="${base}" font-size="${rc.fx(12)}" font-weight="500" fill="${t.ink}">` +
        (shownPrefix ? `<tspan fill="${t.faint}">${esc(shownPrefix)}</tspan>` : "") + `${esc(shownName.slice(shownPrefix.length))}</text>`,
    );
    let x = left + Math.ceil(measure(shownName, rc.fx(12), "500", rc.fam));
    for (const c of chips) {
      x += CHIP_GAP;
      const w = chipW(c);
      R.push(`<rect x="${x}" y="${top + 5}" width="${w}" height="14" rx="3" fill="${t.plate}"/>`);
      R.push(`<text x="${x + CHIP_PAD}" y="${top + 15}" font-size="${rc.fx(10)}"${MONO} fill="${t.muted}">${esc(c)}</text>`);
      x += w;
    }
    let refCut = false;
    if (f.ref) {
      const room = right - (x + 8 + REF_ARROW_W) - typeKeep;
      // under two dozen pixels a ref is an arrow and an ellipsis: drop it
      const shown = room >= 24 ? fit(f.ref, room, rc.fx(11), "400", rc.fam) : "";
      refCut = shown !== f.ref;
      if (shown) {
        // a drawn arrow, mid-height of the type's x-height: shaft and head
        const ax = x + 8, ay = base - 4;
        R.push(`<path d="M${ax} ${ay}h7m-3-3l3 3l-3 3" fill="none" stroke="${t.muted}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`);
        R.push(`<text x="${ax + REF_ARROW_W}" y="${base}" font-size="${rc.fx(11)}" fill="${t.muted}">${esc(shown)}</text>`);
        x += 8 + REF_ARROW_W + Math.ceil(measure(shown, rc.fx(11), "400", rc.fam));
      }
    }
    let shownType = "";
    if (keepType) {
      const room = right - x - FIELD_GAP;
      shownType = room > 0 ? fit(f.type!, room, rc.fx(11), "400", "mono") : "";
      if (shownType)
        R.push(`<text x="${right}" y="${base}" font-size="${rc.fx(11)}"${MONO} text-anchor="end" fill="${t.faint}">${esc(shownType)}</text>`);
    }
    const typeCut = !!f.type && shownType !== f.type;
    // The caption sits on the row when it fits whole between what came before
    // and the type — a README image and a PNG have no tooltip, and the caption
    // is where a key pattern or "null means all gates" lives. It never cuts
    // and never costs anything else its place: when it does not fit it stays
    // in the <title>.
    let captionShown = false;
    if (f.caption) {
      const capW = Math.ceil(measure(f.caption, rc.fx(11), "400", rc.fam));
      const typeLeft = shownType ? right - Math.ceil(measure(shownType, rc.fx(11), "400", "mono")) - FIELD_GAP : right;
      if (!typeCut && !refCut && !nameCut && !folded && x + 8 + capW <= typeLeft) {
        R.push(`<text x="${x + 8}" y="${base}" font-size="${rc.fx(11)}" fill="${t.faint}">${esc(f.caption)}</text>`);
        captionShown = true;
      }
    }
    // whatever the row could not show, in full, as a native tooltip
    const tip = [
      nameCut ? full : "",
      folded ? f.markers.join(" ") : "",
      f.ref && refCut ? `ref ${f.ref}` : "",
      typeCut ? f.type! : "",
      f.caption && !captionShown ? f.caption : "",
    ].filter(Boolean).join("\n");
    if (tip) L.push(`<g>${R.join("")}<title>${esc(tip)}</title></g>`);
    else L.push(...R);
  });
  if (n.moreFields) {
    const top = n.y + LEAF_HEAD_H + rows.length * FIELD_ROW_H;
    L.push(hair(top));
    L.push(`<text x="${left}" y="${top + 16}" font-size="${rc.fx(11)}" font-weight="500" fill="${t.muted}">+${n.moreFields} more field${n.moreFields === 1 ? "" : "s"}</text>`);
  }
}

/** The actor tile (docs/design): filled rather than outlined, so the human who
 *  starts the story separates from the services by shape before the icon is
 *  read. No border, a round avatar, and a caption where a service carries its
 *  description. */
function person(n: PNode, rc: RC, dimmed: boolean, L: string[]) {
  const { t } = rc;
  const op = dimmed ? ` opacity="${DIM}"` : "";
  if (dimmed) underlay(n, rc, R_CARD, L);
  L.push(`<g data-path="${esc(n.path)}" data-kind="${n.kind}"${op}>`);
  L.push(
    `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${R_CARD}" ` +
    `fill="url(#${rc.actorGrad})" filter="url(#${rc.shadow})"/>`,
  );
  if (n.external) L.push(hatched(rc, n.x, n.y, n.w, n.h, R_CARD));
  // the same spine a coloured leaf or card wears (separate, only when coloured)
  if (n.color) L.push(spine(n, R_CARD, hueOf(t, n.color), rc));
  // A disc, not a plate: round is the oldest shorthand for a person, and it
  // keeps the actor legible where the icon is a generic silhouette.
  // showing its description, the disc moves up beside the name, as a plate does
  // The disc sits centred in the column a leaf's 40 plate takes, and the name
  // starts where a leaf's does: an actor over a service reads as one column of
  // marks and one of names, not two that miss by six pixels.
  const r = 17, cx = n.x + PAD + PLATE / 2, cy = n.shownDescription ? n.y + PAD + r + 3 : n.y + Math.round(n.h / 2);
  L.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${t.plate}"/>`);
  // The mark goes on the disc bare — `iconPlate` would draw the monochrome
  // branch's own rounded square inside it, and a square plate centred in a
  // circle reads as a mistake rather than as an avatar. Colour-pack artwork
  // keeps its own palette, same as everywhere else.
  const asset = n.icon && iconAsset(n.icon.pack, n.icon.id);
  if (asset && n.icon)
    L.push(
      `<g color="${t.muted}"><use href="#${symbolId(n.icon.pack, n.icon.id)}" x="${cx - 10}" y="${cy - 10}" width="20" height="20"/></g>`,
    );
  if (n.shownDescription) {
    describedText(n, rc, t.ink, L);
    L.push(`</g>`);
    return;
  }
  const tx = n.x + PAD + PLATE + PAD;
  const maxLabel = n.w - (tx - n.x) - PAD;
  // a name and nothing under it: an actor tile carries no caption line
  const lines = titleLines(n.label, maxLabel, rc.fx(13), "500", rc.fam);
  L.push(title(n, tx, cy + (lines.length > 1 ? -3 : 5), lines, t.ink, rc));
  pushFullText(L, titleCut(lines, n.label), n.label);
  L.push(`</g>`);
}

/** The 3px bar down a node's left edge, clipped to its own radius so it turns
 *  the corner. Cards carry one always (the brand ramp, or a hue); leaves and
 *  actors carry one only when `color:` says so — the shared shape is what
 *  makes a coloured leaf and a coloured card read as one rule. */
function spine(n: PNode, rx: number, fill: string, rc: RC): string {
  const clipId = `sq-clip-${rx}-${n.w}-${n.h}`;
  const clip = def(rc, clipId,
    `<clipPath id="${clipId}"><rect x="0" y="0" width="${n.w}" height="${n.h}" rx="${rx}"/></clipPath>`);
  return clip +
    `<g transform="translate(${n.x},${n.y})" clip-path="url(#${clipId})">` +
    `<rect x="0" y="0" width="3" height="${n.h}" fill="${fill}"/></g>`;
}

/** Two solid sheets peeking out from under a container: "there is more
 *  inside", said by the shape, before anyone clicks. Each sits `6` further down
 *  and `12` further in on both sides than the one in front, a shade darker, on
 *  the same contact shadow — a stack of cards, where the old outlines offset
 *  back *and* right read as a doubled border. Straight down only, so the bleed
 *  is SHEET_BLEED below the card and nothing to its right, where `direction
 *  right` wires leave.
 *
 *  Only the part that shows is drawn: the strip under the card's bottom edge,
 *  down to the sheet's rounded base. A whole sheet would sit under the card,
 *  and a dimmed card (`highlight`, a flow step) is translucent — the sheets
 *  showed through it as a ghost rectangle. The corner arcs start where they
 *  cross the card's edge, and the outline is a separate open path so no
 *  stroke runs along that edge.
 *
 *  Emitted as siblings *outside* the node's own group on purpose. The SPA's
 *  hover rule styles the group's first rect, and the dive animation measures
 *  the group's bounding box — sheets inside it would light the back sheet on
 *  hover and throw every zoom 8px off centre. */
function sheets(n: PNode, rc: RC, dimmed: boolean): string {
  const { t } = rc;
  const op = dimmed ? ` opacity="${DIM}"` : "";
  const r = R_CARD, top = n.y + n.h;
  // back sheet first, so the nearer one overlaps it
  return [{ d: 12, fill: t.sheetFill }, { d: 6, fill: t.sheetFillNear }]
    .map(({ d, fill }) => {
      const x0 = n.x + 2 * d, x1 = n.x + n.w - 2 * d, base = top + d;
      // A strip no deeper than the radius is two partial arcs meeting the
      // card's edge `s` in from each side; a deeper one runs straight down
      // its sides first and then turns the full corner.
      const s = d < r ? Math.round(Math.sqrt(r * r - (r - d) ** 2) * 100) / 100 : r;
      const edge = d < r
        ? `M${x0 + r - s} ${top} A${r} ${r} 0 0 0 ${x0 + r} ${base} ` +
          `H${x1 - r} A${r} ${r} 0 0 0 ${x1 - r + s} ${top}`
        : `M${x0} ${top} V${base - r} A${r} ${r} 0 0 0 ${x0 + r} ${base} ` +
          `H${x1 - r} A${r} ${r} 0 0 0 ${x1} ${base - r} V${top}`;
      return `<path d="${edge} Z" fill="${fill}" filter="url(#${rc.shadow})"${op}/>` +
        `<path d="${edge}" fill="none" stroke="${t.sheetBorder}" stroke-width="1"${op}/>`;
    })
    .join("");
}

function card(n: PNode, rc: RC, dimmed: boolean, L: string[]) {
  const { t } = rc;
  const ctx = n.kind === "context-card";
  // one opacity, never two: dim wins over the context fade
  const op = dimmed ? ` opacity="${DIM}"` : ctx ? ` opacity="0.75"` : "";
  // A context card gets no sheets: it stands for somewhere else, and this view
  // is not the place to advertise diving into it.
  if (dimmed || ctx) underlay(n, rc, R_CARD, L);
  if (!ctx) L.push(sheets(n, rc, dimmed));
  L.push(`<g data-path="${esc(n.path)}" data-kind="${n.kind}"${op}>`);
  if (ctx) L.push(box(rc, n.x, n.y, n.w, n.h, R_CARD, t.surface, t.border, 1.5, ` stroke-dasharray="4 3"`));
  else L.push(surfaceRect(rc, n.x, n.y, n.w, n.h, R_CARD));
  // The spine: the brand ramp down the left edge, clipped to the card's own
  // radius so it turns the corner instead of squaring it off. Containers only
  // — a leaf has no inside, so it gets none of the affordances that imply one.
  // A context card keeps a muted one: the spine is what separates subject from
  // scenery, and colour is the cheapest way to say which is which. An authored
  // `color:` takes the spine over as a solid hue — same element, same shape,
  // so the card reads the same and only its colour says something new.
  const clipId = `sq-cardclip-${n.w}-${n.h}`;
  L.push(def(rc, clipId,
    `<clipPath id="${clipId}"><rect x="0" y="0" width="${n.w}" height="${n.h}" rx="${R_CARD}"/></clipPath>`));
  const inCard = (markup: string) =>
    `<g transform="translate(${n.x},${n.y})" clip-path="url(#${clipId})">${markup}</g>`;
  const spine = ctx ? t.muted : n.color ? hueOf(t, n.color) : `url(#${ACCENT_GRAD})`;
  L.push(inCard(`<rect x="0" y="0" width="3" height="${n.h}" fill="${spine}"/>`));
  // The shelf: what is inside, along the bottom. It continues the card's own
  // surface (the gradient's lower tone) under a hairline, so it reads as one
  // object with a divided base rather than a card sitting on a bar. Drawn only
  // when it has something to hold — an empty strip is just a taller card.
  // A detailed card (`preview <path>`) draws its previewed children as rows
  // under the head instead of as chips, so its shelf keeps only what the rows
  // do not say — the `+N more` and the domain chip. It keeps the shelf even
  // when both are absent: the rows need a base to sit on, and a rank of
  // detailed cards lines up along the bottom (layout sizes it the same way).
  const rows = n.detailed ? n.rows ?? [] : [];
  const hasShelf = rows.length > 0 || !!(n.preview.length || n.more || n.domain);
  if (hasShelf)
    L.push(inCard(
      `<rect x="3" y="${n.h - SHELF_H}" width="${n.w - 3}" height="${SHELF_H}" fill="${t.surfaceLo}"/>` +
      `<line x1="3" y1="${n.h - SHELF_H}" x2="${n.w}" y2="${n.h - SHELF_H}" stroke="${t.shelfLine}" stroke-width="1"/>`,
    ));
  // Hatch last of the surfaces, so "someone else's" covers the shelf too — it
  // is one card, and a texture that stopped at the shelf line read as a gap.
  if (n.external) L.push(hatched(rc, n.x, n.y, n.w, n.h, R_CARD));
  // The card's own mark, on the tile a leaf's icon sits on. The header row is
  // top-aligned in the body it shares with the shelf; with no shelf there is
  // no body to share, so it centres instead of leaving the bottom half empty.
  // A detailed card keeps its head at the small card's height and grows below
  // it, so the two altitudes of one card line up head to head in a rank.
  const bodyH = rows.length ? CARD_HEAD_H : hasShelf ? n.h - SHELF_H : n.h;
  const px = n.x + PAD + 5, py = n.y + Math.round((bodyH - PLATE) / 2);
  if (n.icon) L.push(iconTile(n.icon, px, py, rc, ctx));
  const tx = n.icon ? px + PLATE + PAD : n.x + PAD + 6;
  // the glyph chip's column is reserved whether or not one is drawn, so a long
  // label never runs under it
  const maxText = n.x + n.w - CARD_INSET - GLYPH_CHIP - PAD - tx;
  // Baselines hang off the tile's centre line, so the title/tagline pair reads
  // as one block beside the icon rather than starting at an arbitrary height.
  // Alone, the title takes the centre itself.
  const mid = py + PLATE / 2;
  const shownLabel = fit(n.label, maxText, rc.fx(15), "500", rc.fam);
  // A description takes a second line before it is cut, like a name; the block
  // of three lines stays centred on the plate and inside the head.
  const tag = n.tagline ? cardTagline(n.tagline, n.w, !!n.icon, !!n.glyph, { metrics: rc.fam, scale: rc.t.font.scale }) : undefined;
  const two = !!tag && tag.lines.length > 1;
  L.push(
    `<text x="${tx}" y="${!n.tagline ? mid + 5 : two ? mid - 8 : mid - 2}" font-size="${rc.fx(15)}" font-weight="500" fill="${ctx ? t.muted : t.ink}">${esc(shownLabel)}</text>`,
  );
  if (tag)
    tag.lines.forEach((line, i) => L.push(
      `<text x="${tx}" y="${(two ? mid + 7 : mid + 13) + i * 13}" font-size="${rc.fx(11)}" fill="${t.muted}">${esc(line)}</text>`,
    ));
  if (n.glyph) {
    // A bordered chip, not a bare mark: the glyph says what kind of thing the
    // card is, and the chip is what makes it read as a label rather than as
    // part of the card's own artwork.
    const gx = n.x + n.w - CARD_INSET - GLYPH_CHIP, gy = n.y + 10;
    const asset = iconAsset(n.glyph.pack, n.glyph.id);
    const meta = iconMeta(n.glyph.pack, n.glyph.id);
    if (asset || meta)
      L.push(
        `<rect x="${gx}" y="${gy}" width="${GLYPH_CHIP}" height="${GLYPH_CHIP}" rx="5" fill="${t.surface}" stroke="${t.border}" stroke-width="1"/>`,
      );
    if (asset)
      L.push(
        `<g color="${t.muted}"><use href="#${symbolId(n.glyph.pack, n.glyph.id)}" x="${gx + 5}" y="${gy + 5}" width="16" height="16"/></g>`,
      );
    else if (meta)
      L.push(
        `<text x="${gx + GLYPH_CHIP / 2}" y="${gy + 17}" text-anchor="middle" font-size="${rc.fx(10)}" font-weight="500" fill="${t.muted}">${esc(meta.code)}</text>`,
      );
  }
  // The detailed card's rows: under the head, one line per previewed child —
  // a 22 plate with its mark, its name at 12/500, its caption at 11 in faint —
  // each under a hairline in the shelf's tone. What the chips say at 16px,
  // said at reading size. Still one card: nothing here is an edge target, and
  // a wire into the system lands on the card exactly as it lands on the small
  // one (docs/notes/preview-card.md).
  if (rows.length) {
    const ROW_PLATE = 22;
    const right = n.x + n.w - CARD_INSET;
    rows.forEach((r, i) => {
      const top = CARD_HEAD_H + i * ROW_H;
      const ry = n.y + top;
      L.push(inCard(`<line x1="3" y1="${top}" x2="${n.w}" y2="${top}" stroke="${t.shelfLine}" stroke-width="1"/>`));
      // the plates stand in the head's own icon column, so tile and rows
      // share one left edge
      const rpx = px;
      L.push(`<rect x="${rpx}" y="${ry + 5}" width="${ROW_PLATE}" height="${ROW_PLATE}" rx="4" fill="${t.plate}"/>`);
      L.push(iconPlate(r.icon, rpx + 3, ry + 8, 16, rc, ctx));
      const lx = rpx + ROW_PLATE + 10;
      const label = fit(r.label, right - lx, rc.fx(12), "500", rc.fam);
      L.push(
        `<text x="${lx}" y="${ry + 20}" font-size="${rc.fx(12)}" font-weight="500" fill="${t.ink}">${esc(label)}</text>`,
      );
      if (r.subtitle) {
        const sx = lx + Math.ceil(measure(label, rc.fx(12), "500", rc.fam)) + 8;
        // below two dozen pixels a caption is an ellipsis and nothing else
        if (right - sx >= 24)
          L.push(
            `<text x="${sx}" y="${ry + 20}" font-size="${rc.fx(11)}" fill="${t.faint}">${esc(fit(r.subtitle, right - sx, rc.fx(11), "400", rc.fam))}</text>`,
          );
      }
    });
  }
  // Shelf contents. The bed itself went down with the surface, above.
  if (hasShelf) {
    const sy = n.y + n.h - SHELF_H;
    // Under rows, `+N more` is the list's last line and keeps their column;
    // a shelf of chips keeps the shelf's own inset.
    let ix = rows.length ? px : n.x + CARD_INSET;
    // the rows have already named these; the chips would say it twice
    for (const icon of rows.length ? [] : n.preview) {
      L.push(iconPlate(icon, ix, sy + 7, 16, rc, ctx));
      ix += 22; // 16 of icon + a 6 gap, the shelf's rhythm
    }
    if (n.more) {
      // "+1" beside three chips reads as a count; alone on a shelf under rows
      // it needs the noun
      const label = rows.length ? `+${n.more} more` : `+${n.more}`;
      L.push(
        `<text x="${ix}" y="${sy + 19}" font-size="${rc.fx(11)}" font-weight="500" fill="${t.muted}">${label}</text>`,
      );
      ix += Math.ceil(measure(label, rc.fx(11), "500", rc.fam));
    }
    // The chip takes the room the icons left, not a share of the card: sizing
    // it against half the width let a long domain slide left over the `+N` it
    // was supposed to sit beside. Below MIN_DOMAIN there is no room worth
    // taking — two letters and an ellipsis name nothing — so it steps aside
    // and the icons keep the shelf.
    const MIN_DOMAIN = 44;
    if (n.domain) {
      // ceil, not round: a label measuring 51.05 rounds its chip down to 51
      // and then `fit` ellipsizes the text against its own chip
      const natural = Math.ceil(measure(n.domain, rc.fx(11), "400", rc.fam)) + 12;
      const room = n.x + n.w - CARD_INSET - (ix + 8);
      const dw = Math.min(natural, room);
      if (dw >= MIN_DOMAIN) {
      const dx = n.x + n.w - CARD_INSET - dw;
      L.push(
        // a hairline, because the chip's fill is a couple of percent off the
        // shelf it sits on — quiet by design, but without an edge it read as
        // floating text rather than as a tag
        `<rect x="${dx}" y="${sy + 6}" width="${dw}" height="18" rx="2" fill="${t.plate}" stroke="${t.border}" stroke-width="1"/>` +
        `<text x="${dx + 6}" y="${sy + 19}" font-size="${rc.fx(11)}" fill="${t.muted}">${esc(fit(n.domain, dw - 12, rc.fx(11), "400", rc.fam))}</text>`,
      );
      }
    }
  }
  pushFullText(L, shownLabel !== n.label || !!tag?.cut, n.label, n.tagline);
  L.push(`</g>`);
}

/** The 11px mark a note opens with. It carries the job the amber fill used to
 *  do — "this is commentary, not a diagram object" — without spending a third
 *  hue on it. An authored `style: warning` keeps its distinction here rather
 *  than in the plate: same neutral note, a triangle instead of an i, which is
 *  the difference a reader is scanning for anyway.
 *
 *  Drawn from primitives rather than pulled from a pack: a note is chrome, and
 *  chrome that depended on an installed pack would vanish from a diagram that
 *  happens not to use one. */
function noteGlyph(x: number, y: number, warn: boolean, rc: RC): string {
  const stroke = ` fill="none" stroke="${rc.t.faint}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"`;
  return warn
    ? `<g${stroke}><path d="M${x + 5.5} ${y + 0.6} L${x + 10.8} ${y + 9.9} L${x + 0.2} ${y + 9.9} Z"/>` +
      `<path d="M${x + 5.5} ${y + 4} L${x + 5.5} ${y + 6.4}"/><path d="M${x + 5.5} ${y + 8.2} L${x + 5.5} ${y + 8.3}"/></g>`
    : `<g${stroke}><circle cx="${x + 5.5}" cy="${y + 5.5}" r="4.9"/>` +
      `<path d="M${x + 5.5} ${y + 5} L${x + 5.5} ${y + 8}"/><path d="M${x + 5.5} ${y + 3.2} L${x + 5.5} ${y + 3.3}"/></g>`;
}

/**
 * Sticky chips with a leader to their anchor (DESIGN §5). Returns the extent of
 * everything drawn, because a note placed relative to a node at the edge of the
 * diagram lands outside the canvas and is simply clipped away — `above` on the
 * top row and `below` on the bottom row always do. Three committed diagrams
 * shipped with an invisible note before anything measured this.
 */
function notes(
  p: Positioned, rc: RC, list: SNote[], L: string[],
): { minX: number; minY: number; maxX: number; maxY: number } {
  // The resolver lives in layout now (Positioned consolidation) — this draws
  // p.notes and reports the extent, exactly the numbers the placement used to
  // produce here, so the caller's canvas pad/shift is unchanged.
  const { t } = rc;
  const ext = { minX: 0, minY: 0, maxX: p.width, maxY: p.height };
  for (const n of p.notes ?? []) {
    const note = list[n.i];
    if (!note) continue;
    const { x, y, w, h, prose } = n;
    ext.minX = Math.min(ext.minX, x); ext.minY = Math.min(ext.minY, y);
    ext.maxX = Math.max(ext.maxX, x + w); ext.maxY = Math.max(ext.maxY, y + h);
    // One plate for every note. The amber `warning` fill is retired here
    // (docs/design: the only third hue in a two-hue palette, and it read as a
    // sticky note stuck onto the diagram rather than as part of it) — and the
    // distinction it carried moves to the glyph below in the same change, so
    // an authored `style: warning` is never silently dropped.
    const warn = note.style === "warning";
    const id = note.anchor.kind === "relpos"
      ? `${note.anchor.relpos}:${note.anchor.target}`
      : note.anchor.kind === "edge"
        ? `on:${note.anchor.from}->${note.anchor.to}`
        : note.anchor.corner;
    L.push(`<g data-note="${esc(id)}">`);
    if (n.leader)
      L.push(
        `<line x1="${n.leader.x1}" y1="${n.leader.y1}" x2="${n.leader.x2}" y2="${n.leader.y2}" stroke="${t.border}" stroke-width="1" stroke-dasharray="2 3"/>`,
      );
    L.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${t.surface}" ` +
      `stroke="${t.border}" stroke-width="1" filter="url(#${rc.shadow})"/>`,
    );
    // Aligned to the first line's optical centre, not the box's. A note can
    // run to three lines, and a mark that centred itself on the box would
    // drift down the taller ones — a leading glyph belongs beside the first
    // line the way a bullet does. 11px Inter caps are ~8 tall and the first
    // baseline sits at y+17, so that centre is y+13 and an 11px mark starts
    // 5.5 above it. For a one-line note this is also the box's centre, which
    // is why the two used to look interchangeable.
    L.push(noteGlyph(x + 12, y + 8, warn, rc));
    // the first baseline 17 down, as it always was: 6 of padding and the 11px line
    drawProse(prose, x + 12 + NOTE_GUTTER, y + 6, noteFont(rc.t.font), t.ink, rc, L);
    L.push(`</g>`);
  }
  return ext;
}

// zone-kind → default hue (DESIGN §5: kind-tinted). The four hues here are the
// former zone tint tokens, verbatim, so no zone ever rendered changes a byte.
const ZONE_TINT: Record<ZoneKind, Hue> = {
  account: "red",
  region: "gray",
  vpc: "blue",
  subnet: "blue",
  network: "blue",
  cloud: "violet",
  onprem: "gray",
  custom: "gray",
};

const zoneColor = (z: { kind: ZoneKind; color?: Hue }, t: Theme) =>
  hueOf(t, z.color ?? ZONE_TINT[z.kind]);

/** One legend entry's swatch, centred on `cy` in a 28px slot from `x`. Each
 *  is the mark itself, drawn the way the diagram draws it — the arrow's own
 *  dash and heads, the ×n pill, the hatched and dashed cards — in the theme's
 *  default colour; a tag is a chip in its hue (a plain line would be `--`). */
const SWATCH_W = 28;
function swatch(sw: LegendSwatch, x: number, cy: number, rc: RC): string {
  const { t } = rc;
  switch (sw.kind) {
    case "arrow": {
      const async = sw.arrow === "~>";
      const col = async ? t.asyncEdge : t.edge;
      const pattern = sw.style === "dashed" ? DASHED : sw.style === "dotted" ? DOTTED : undefined;
      const dash = pattern ? ` stroke-dasharray="${pattern}"${DASHED_CAPS}` : "";
      const a = { x, y: cy }, b = { x: x + SWATCH_W, y: cy };
      const w = pattern === DOTTED ? 1.5 + DOTTED_EXTRA : 1.5;
      return `<line x1="${a.x}" y1="${cy}" x2="${b.x}" y2="${cy}" stroke="${col}" stroke-width="${w}"${dash}/>` +
        (sw.arrow === "--" ? "" : head(b, a, col, async)) +
        (sw.arrow === "<->" ? head(a, b, col, async) : "");
    }
    case "aggregated":
      return `<line x1="${x}" y1="${cy}" x2="${x + SWATCH_W}" y2="${cy}" stroke="${t.edge}" stroke-width="1.5"/>` +
        box(rc, x + 6, cy - 6, 16, 12, 2, t.surface, t.border, 1) +
        `<text x="${x + 14}" y="${cy + 3}" text-anchor="middle" font-size="${rc.fx(8.5)}" fill="${t.muted}">×n</text>`;
    case "external":
      return box(rc, x + 2, cy - 7, 24, 14, 2, t.surface, t.border, 1) + hatched(rc, x + 2, cy - 7, 24, 14, 2);
    case "context":
      return `<rect x="${x + 2}" y="${cy - 7}" width="24" height="14" rx="2" fill="${t.surface}" stroke="${t.border}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
    case "tag":
      return `<rect x="${x + 8}" y="${cy - 6}" width="12" height="12" rx="3" fill="${hueOf(t, sw.hue)}"/>`;
  }
}

/** The legend band under the drawing: the entries the author wrote that this
 *  view draws, in written order, wrapping into rows at the canvas width and
 *  never breaking inside an entry (SPEC §5, docs/notes/legend.md). Labels are
 *  the author's and are never cut, so an entry wider than the canvas widens
 *  it — the only way a legend changes the canvas. No title, no wordmark. */
const LEGEND_PAD = 18, LEGEND_GAP = 20, LEGEND_ROW = 24, LEGEND_TOP = 17;
function legendBand(entries: PLegendEntry[], rc: RC, top: number, width: number) {
  const f = rc.fx(11);
  const items = entries.map((e) => ({ e, w: SWATCH_W + 8 + Math.ceil(measure(e.label, f, "400", rc.fam)) }));
  const w = Math.max(width, ...items.map((it) => it.w + LEGEND_PAD * 2));
  const rows: (typeof items)[] = [[]];
  let used = 0;
  for (const it of items) {
    const need = (rows[rows.length - 1].length ? LEGEND_GAP : 0) + it.w;
    if (rows[rows.length - 1].length && used + need > w - LEGEND_PAD * 2) { rows.push([]); used = 0; }
    used += (rows[rows.length - 1].length ? LEGEND_GAP : 0) + it.w;
    rows[rows.length - 1].push(it);
  }
  const L: string[] = [];
  rows.forEach((row, r) => {
    const cy = top + LEGEND_TOP + r * LEGEND_ROW;
    let x = LEGEND_PAD;
    for (const { e, w: iw } of row) {
      L.push(swatch(e.swatch, x, cy, rc));
      L.push(`<text x="${x + SWATCH_W + 8}" y="${cy + 4}" font-size="${f}" fill="${rc.t.muted}">${esc(e.label)}</text>`);
      x += iw + LEGEND_GAP;
    }
  });
  return { markup: L.join(""), w, h: LEGEND_TOP * 2 + (rows.length - 1) * LEGEND_ROW };
}

/** Reserved keys the meta chip lays out in a fixed order, each in its own
 *  segment. Everything else an author writes follows in declaration order —
 *  nothing is dropped, because a titleblock is free-form by design and the
 *  corpus already carries `owner` and `status`. */
const META_ORDER = ["version", "commit", "date"];

/** The header block: name, subtitle, and a segmented meta chip. Top-left,
 *  where a drawing's identity belongs — it used to sit bottom-right, which put
 *  the two things a reader needs first (what is this, which version) in the
 *  last place they look. Returns the band's height so the body can shift. */
function headerDims(rc: RC, title: string | undefined, kv: Record<string, string>, bodyW: number) {
  if (!title && !Object.keys(kv).length) return { h: 0, segs: [] as [string, string][], chipW: 0, w: 0, lines: [] as string[] };
  // The title works like any name: the canvas widens to hold it, up to
  // VIEW_TITLE_W, then it takes a second line, and only then is it cut, with
  // the check warning and the whole title in a tooltip. A diagram wider than
  // that gives it its own width first. The titleblock's subtitle widens the
  // canvas the same way and is cut past the same width. `viewTitleCut` and
  // `viewSubtitleCut` measure the same room for the check.
  const room = (text: string, size: number, weight: "400" | "600") => headerRoom(text, size, weight, bodyW, rc.fam);
  const lines = title ? balancedLines(title, room(title, rc.fx(19), "600"), rc.fx(19), "600", rc.fam).lines : [];
  const sub = kv.subtitle ? fit(kv.subtitle, room(kv.subtitle, rc.fx(11.5), "400"), rc.fx(11.5), "400", rc.fam) : undefined;
  const w = Math.max(0,
    ...lines.map((l) => Math.ceil(measure(l, rc.fx(19), "600", rc.fam))),
    sub ? Math.ceil(measure(sub, rc.fx(11.5), "400", rc.fam)) : 0) + 36;
  const known = new Set([...META_ORDER, "subtitle"]);
  const segs: [string, string][] = [
    ...META_ORDER.filter((k) => kv[k]).map((k) => [k, kv[k]] as [string, string]),
    ...Object.entries(kv).filter(([k]) => !known.has(k)),
  ];
  // A reserved key's value speaks for itself — `v4.2`, `a41f0c2`, a date. An
  // arbitrary one does not: `platform` alone says nothing, so `owner platform`
  // is what goes in the segment. Losing the key would be losing the fact.
  const segW = (k: string, v: string) =>
    Math.ceil(measure(v, rc.fx(10.5), k === "commit" ? "400" : "500", k === "commit" ? "mono" : rc.fam)) +
    (META_ORDER.includes(k) ? 0 : Math.ceil(measure(`${k} `, rc.fx(10.5), "400", rc.fam))) + 14;
  const chipW = segs.length ? segs.reduce((a, [k, v]) => a + segW(k, v), 0) : 0;
  const h = (title ? 24 + (lines.length - 1) * TITLE_LINE : 0) + (kv.subtitle ? 16 : 0) + (segs.length ? 28 : 0);
  return { h, segs, chipW, w, lines, ...(sub ? { sub } : {}) };
}

/** Baseline to baseline when a view title takes two lines. */
const TITLE_LINE = 23;

function header(
  rc: RC, x: number, y: number, title: string | undefined, kv: Record<string, string>,
  dims: ReturnType<typeof headerDims>, L: string[],
): void {
  const { t } = rc;
  let ty = y;
  if (title) {
    // -.01em: at 19px the default tracking reads loose against the 11.5px
    // subtitle under it. Negative, so the measured width is an overestimate
    // and nothing it is fitted against can overflow.
    ty += 18;
    const cut = titleCut(dims.lines, title);
    L.push(
      (cut ? "<g>" : "") +
      dims.lines.map((l, i) =>
        `<text x="${x}" y="${ty + i * TITLE_LINE}" font-size="${rc.fx(19)}" font-weight="600" letter-spacing="-.01em" fill="${t.ink}">${esc(l)}</text>`).join("") +
      (cut ? `<title>${esc(title)}</title></g>` : ""),
    );
    rc.faces.add("inter:600");
    ty += 6 + (dims.lines.length - 1) * TITLE_LINE;
  }
  if (kv.subtitle) {
    ty += 12;
    const shown = dims.sub ?? kv.subtitle;
    L.push(
      `<text x="${x}" y="${ty}" font-size="${rc.fx(11.5)}" fill="${t.muted}">${esc(shown)}` +
      (shown !== kv.subtitle ? `<title>${esc(kv.subtitle)}</title>` : "") + `</text>`,
    );
    ty += 4;
  }
  if (!dims.segs.length) return;
  // The meta chip: one hairline-bordered strip, segments in alternating tints
  // so version / commit / date read as separate facts rather than a sentence.
  // Clipped to the strip's radius, so a bed at either end takes the corner.
  ty += 8;
  const clip = `sq-meta-${dims.chipW}`;
  L.push(def(rc, clip, `<clipPath id="${clip}"><rect x="0" y="0" width="${dims.chipW}" height="20" rx="3"/></clipPath>`));
  const inChip: string[] = [];
  let sx = 0;
  for (const [i, [k, v]] of dims.segs.entries()) {
    const mono = k === "commit";
    const named = !META_ORDER.includes(k);
    const keyW = named ? Math.ceil(measure(`${k} `, rc.fx(10.5), "400", rc.fam)) : 0;
    const w = Math.ceil(measure(v, rc.fx(10.5), mono ? "400" : "500", mono ? "mono" : rc.fam)) + keyW + 14;
    if (i % 2) inChip.push(`<rect x="${sx}" y="0" width="${w}" height="20" fill="${t.plate}"/>`);
    if (named)
      inChip.push(
        `<text x="${sx + 7}" y="14" font-size="${rc.fx(10.5)}" fill="${t.faint}">${esc(k)}</text>`,
      );
    // the date is the least urgent of the three reserved facts, and reads so
    const ink = k === "date" ? t.faint : t.muted;
    inChip.push(
      `<text x="${sx + 7 + keyW}" y="14" font-size="${rc.fx(10.5)}"` +
      (mono ? ` font-family="${MONO_CSS}"` : ` font-weight="500"`) +
      ` fill="${ink}">${esc(v)}</text>`,
    );
    if (mono) rc.faces.add("mono:400");
    sx += w;
  }
  L.push(
    `<g transform="translate(${x},${ty})">` +
    `<rect x="0" y="0" width="${dims.chipW}" height="20" rx="3" fill="${t.surface}"/>` +
    `<g clip-path="url(#${clip})">${inChip.join("")}</g>` +
    `<rect x="0" y="0" width="${dims.chipW}" height="20" rx="3" fill="none" stroke="${t.border}" stroke-width="1"/></g>`,
  );
}

/** How a view's `about` is set: a step larger than a note, on a comfortable
 *  pitch, at a reading measure that follows the canvas between two bounds. */
const ABOUT_MIN = 360, ABOUT_MAX = 560;
const aboutFont = (rc: RC): ProseFont => ({ size: rc.fx(12), pitch: rc.fx(12) + 7, gap: 7, indent: 14, fam: rc.fam });

/** Set prose drawn at (x, y), its first line's top at y. Plain text in `ink`,
 *  bold in ink at 600, code in mono on a bordered chip (the meta chip's
 *  treatment — a plate alone is the canvas's own tone), a link in the accent and
 *  underlined — a PNG has no hover, so a link must look like one at rest.
 *  A line of several runs is drawn unkerned: each is placed at its measured
 *  width, and the metrics carry advances alone, so a kerned run drew short of
 *  where the next began — a gap before every full stop after a bold word. A
 *  line of one run has nothing after it to miss, and is drawn as text always was. */
function drawProse(set: SetProse, x: number, y: number, f: ProseFont, ink: string, rc: RC, L: string[]): void {
  const { t } = rc;
  for (const line of set.lines) {
    const by = y + line.y, kern = line.segs.length > 1 ? ` font-kerning="none"` : "";
    if (line.bullet) L.push(`<circle cx="${x + 4}" cy="${by - Math.round(f.size * 0.33)}" r="1.75" fill="${t.faint}"/>`);
    for (const sg of line.segs) {
      const sx = x + sg.x;
      if (sg.style === "code") {
        L.push(`<rect x="${sx + 0.5}" y="${by - f.size + 0.5}" width="${Math.ceil(sg.w) - 1}" height="${f.size + 4}" rx="3" fill="${t.surface}" stroke="${t.border}" stroke-width="1"/>`);
        L.push(`<text x="${sx + CODE_PAD}" y="${by}" font-size="${f.size - 1}" font-family="${MONO_CSS}"${kern} fill="${ink}">${esc(sg.text)}</text>`);
        rc.faces.add("mono:400");
        continue;
      }
      const attrs = sg.style === "bold" ? ` font-weight="600"` : sg.style === "link" ? ` text-decoration="underline"` : "";
      if (sg.style === "bold") rc.faces.add("inter:600");
      const text = `<text x="${sx}" y="${by}" font-size="${f.size}"${attrs}${kern} fill="${sg.style === "link" ? t.accent : ink}">${esc(sg.text)}</text>`;
      L.push(sg.href ? `<a href="${esc(sg.href)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text);
    }
  }
}

interface Pill {
  x: number; y: number; w: number; h: number;
  mx: number; lines: string[]; sub?: string; dimmed: boolean;
  /** What the pill had to cut, whole, for its tooltip. */
  full?: string;
  edgeId?: string;
}

/** Anything with a box: a node, a pill, a badge, a chip, a note, a reserved
 *  band. The annotation layers all resolve collisions against each other, so
 *  they need one shared vocabulary rather than three that agree by accident. */
export interface Rect { x: number; y: number; w: number; h: number }

/** Overlap with a margin. 4 is the standing figure — `docs/notes/edge-labels.md`
 *  records relaxing it as tried and rejected ("the label then visually kisses
 *  the node border, and it loosens every tight placement everywhere"). */
const hits = (a: Rect, b: Rect, m = 4) =>
  a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;

/**
 * Compute all edge-label pills, then resolve collisions deterministically:
 * a pill overlapping a node or an earlier pill shifts down until clear
 * (DESIGN: a label never sits on another label — enforced, not hoped).
 */
function computePills(p: Positioned, rc: RC, edgeMatches: (e: PEdge) => boolean): Pill[] {
  // Until label-space reservation (2026-08) this function was a 116-line
  // placement search: obstacle lists, a nine-fraction candidate ladder over
  // segments ranked longest-first, an overhang allowance, a relocate fallback
  // and a shared baseline for detached labels — all machinery for finding room
  // in gutters that were never sized to hold a label. The room is now made at
  // layout time (docs/notes/edge-labels.md), every labelled edge carries
  // `labelRect`, and a pill cannot collide with anything because the space it
  // occupies exists on purpose. The invariant sweep asserts exactly that over
  // the whole corpus.
  const pills: Pill[] = [];
  for (const e of p.edges) {
    if (!e.label) continue;
    const dims = pillDims(e.label, { metrics: rc.fam, scale: rc.t.font.scale }, e.subtitle);
    // A labelled edge without a reservation cannot happen for engine-produced
    // layouts; the midpoint fallback keeps a hand-built `Positioned` (tests,
    // future tooling) drawing its label rather than silently dropping it.
    const r = e.labelRect ?? {
      x: Math.round((e.points[0].x + e.points[e.points.length - 1].x) / 2 - dims.w / 2),
      y: Math.round((e.points[0].y + e.points[e.points.length - 1].y) / 2 - dims.h / 2),
      w: dims.w, h: dims.h,
    };
    const py = r.y + Math.round((r.h - dims.h) / 2);
    const cut = dims.cut || !!e.labels;
    pills.push({
      x: r.x, y: py, w: r.w, h: dims.h, mx: r.x + Math.round(r.w / 2),
      lines: dims.lines, ...(dims.sub ? { sub: dims.sub } : {}), dimmed: !edgeMatches(e), edgeId: e.id,
      ...(cut ? { full: [...(e.labels ?? [e.label]), e.subtitle].filter(Boolean).join("\n") } : {}),
    });
  }
  return pills;
}


// Zone chip geometry is layout's (annotate.ts): the chip slides along its
// border to the least-crossed spot. The colour below is the renderer's.

/** Tints of the zone's own colour, as 8-digit hex. The chip is built from one
 *  hue at three strengths — border, label bed, detail bed — so a boundary's
 *  identity carries across every segment without a second colour entering the
 *  palette. Alpha in the fill (not `fill-opacity`) keeps the adaptive merge
 *  treating these as colour rather than geometry. */
const CHIP_BORDER_A = "59"; // 35%
const CHIP_LABEL_A = "1F"; // 12%
const CHIP_DETAIL_A = "33"; // 20%

function chipMarkup(c: Positioned["chips"][number], p: Positioned, rc: RC, t: Theme): string {
  const zone = (p.zones ?? []).find((z) => z.id === c.zone);
  const col = zone ? zoneColor(zone, t) : t.muted;
  // halo first: a canvas knockout 3px proud of the chip, so any edge the chip
  // must sit over reads as deliberately interrupted, never collided-with
  const haloRect = { x: c.x - 3, y: c.y - 3, w: c.w + 6, h: c.h + 6 };
  if (rc.background) rc.background.knock.push(haloRect);
  // Over a background the wires are cut instead (`knock`), but the chip keeps a
  // canvas plate of its own size: its beds are faint tints, and over a bright
  // patch of the background (a still one the camera pans across, above all) the
  // label would fade into it. A plate 3px proud would read as a dark ring.
  const halo = rc.background
    ? `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="3" fill="${t.canvas}"/>`
    : `<rect x="${haloRect.x}" y="${haloRect.y}" width="${haloRect.w}" height="${haloRect.h}" rx="4" fill="${t.canvas}"/>`;
  // Border only, and drawn last: the segment beds are painted underneath it,
  // so a filled chip rect here would erase them. The halo above already lays
  // the canvas knockout this sits on.
  const chip = `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="3" fill="none" stroke="${col}${CHIP_BORDER_A}" stroke-width="1"/>`;
  // the icon is a flush, full-height tab on the chip's left edge — the AWS
  // boundary-label convention — never a padded thumbnail floating in the pill.
  // Full-bleed artwork (k8s) is the exception: drawn edge-to-edge it collides
  // with the chip border, so it gets a small inset inside the same tab slot —
  // the text position never moves.
  const inset = c.icon && packFullBleed(c.icon.pack) ? 3 : 0;
  // A square tab, and the label bed starts where it ends — no gap. The tab
  // used to be `c.h + 4` wide while the artwork filled only `c.h`, so 4px of
  // the canvas knockout showed between icon and bed as a white sliver.
  const iconTab = c.icon ? c.h : 0;
  const icon = c.icon
    ? iconPlate(c.icon, c.x + inset, c.y + inset, c.h - 2 * inset, rc)
    : "";
  const tx = c.x + 8 + iconTab;
  // Segments are clipped to the chip's rounded rect so a bed reaching an end
  // takes the corner with it — a square bed inside a 3px radius shows as two
  // pale wedges at that end.
  const clip = `sq-chip-${c.x}-${c.y}-${c.w}-${c.h}`;
  const clipDef = def(rc, clip,
    `<clipPath id="${clip}"><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="3"/></clipPath>`);
  // clip-path on the rects themselves, not a wrapping <g>: the beds are plain
  // rects (the "clip a wrapping g" rule is about `<use>`), and a nested group
  // here would hide the icon from anything reading the chip as one element.
  const clipped = ` clip-path="url(#${clip})"`;
  // The tab is its own quiet step (docs/design): the icon sits on surface, not
  // on the canvas the chip floats over, so a transparent mark reads against a
  // plate rather than against whatever the chip happens to cover.
  const iconBed = c.icon
    ? `<rect x="${c.x}" y="${c.y}" width="${iconTab}" height="${c.h}"${clipped} fill="${t.surface}"/>`
    : "";
  const labelBed = `<rect x="${c.x + iconTab}" y="${c.y}" width="${c.w - iconTab - (c.detailW ?? 0)}" height="${c.h}"${clipped} fill="${col}${CHIP_LABEL_A}"/>`;
  const detail = c.detail
    ? `<rect x="${c.x + c.w - c.detailW!}" y="${c.y}" width="${c.detailW!}" height="${c.h}"${clipped} fill="${col}${CHIP_DETAIL_A}"/>` +
      // mono, because this segment is where digits live and a CIDR read in a
      // proportional face is a different width in every diagram
      `<text x="${c.x + c.w - c.detailW! + 8}" y="${c.y + 15}" font-size="${rc.fx(11)}" font-family="${MONO_CSS}" fill="${col}">${esc(c.detail)}</text>`
    : "";
  if (c.detail) rc.faces.add("mono:400");
  return (
    `${clipDef}<g data-kind="zone-chip" data-zone="${esc(c.zone)}">${halo}` +
    `${iconBed}${labelBed}${detail}${chip}${icon}` +
    `<text x="${tx}" y="${c.y + 15}" font-size="${rc.fx(11)}" font-weight="500" fill="${col}">${esc(c.label)}</text></g>`
  );
}

function pillMarkup(pill: Pill, rc: RC): string {
  const { t } = rc;
  const op = pill.dimmed ? ` opacity="${DIM}"` : "";
  return (
    `<g${op}>` + box(rc, pill.x, pill.y, pill.w, pill.h, 2, t.surface, t.border, 1) +
    pill.lines.map((l, i) =>
      `<text x="${pill.mx}" y="${pill.y + 13 + i * PILL_LINE}" text-anchor="middle" font-size="${rc.fx(11)}" fill="${t.muted}">${esc(l)}</text>`).join("") +
    (pill.sub
      ? `<text x="${pill.mx}" y="${pill.y + 13 + (pill.lines.length - 1) * PILL_LINE + PILL_SUB_LINE}" text-anchor="middle" font-size="${rc.fx(10)}" fill="${t.faint}">${esc(pill.sub)}</text>`
      : "") +
    (pill.full ? `<title>${esc(pill.full)}</title>` : "") +
    `</g>`
  );
}

/** Record a def, or emit it inline when nothing is collecting. Re-recording an
 *  id with different markup is a bug in whatever made it theme-dependent, not
 *  something to paper over — the export would silently draw one view with
 *  another's definition. */
function def(rc: RC, id: string, markup: string): string {
  if (!rc.collect) return markup;
  const seen = rc.collect.get(id);
  if (seen !== undefined && seen !== markup)
    throw new Error(
      `def \`${id}\` differs between renders sharing a document — it depends on ` +
      `something (theme?) that a shared definition cannot carry. Give it a defsScope.`,
    );
  rc.collect.set(id, markup);
  return "";
}

/** One <symbol> per distinct icon used in this render, in stable order. */
function iconDefs(p: Positioned, rc: RC): string {
  const icons: (IconRef | undefined)[] = [];
  for (const n of p.nodes) icons.push(n.icon, n.glyph, n.badge, ...n.preview);
  for (const z of p.zones ?? []) icons.push(z.icon);
  // an authored `icon:` no leaf uses would otherwise draw a blank <use>
  for (const f of p.frames) icons.push(f.icon);
  return iconSymbolDefs(icons, rc);
}

type IconRef = { pack: string; id: string };

/** The <symbol>s for any list of icons — `iconDefs` for a drawing that is not
 *  a laid-out architecture view. Stable order, one per distinct icon. */
function iconSymbolDefs(icons: readonly (IconRef | undefined)[], rc: RC): string {
  const used = new Map<string, IconRef>();
  for (const icon of icons) if (icon) used.set(`${icon.pack}/${icon.id}`, icon);
  const symbols: string[] = [];
  for (const key of [...used.keys()].sort()) {
    const { pack, id } = used.get(key)!;
    const asset = iconAsset(pack, id);
    if (!asset) continue;
    // artwork inlined verbatim inside the symbol; placement is ours, the asset is untouched
    symbols.push(
      `<symbol id="${symbolId(pack, id)}" viewBox="${asset.viewBox}">${asset.body}</symbol>`,
    );
  }
  if (rc.collect) {
    for (const sym of symbols) def(rc, /id="([^"]+)"/.exec(sym)![1], sym);
    return "";
  }
  return symbols.length ? `<defs>\n${symbols.join("\n")}\n</defs>` : "";
}

/** A node's main icon: one shell for every kind of mark — a PLATE-sized
 *  neutral tile with the artwork inset at ICON_ART (docs/design). The tile is
 *  what keeps pack art off the card surface: vendor artwork is drawn on white
 *  in its own guidelines, and against a gradient it reads as pasted on. A
 *  monochrome mark becomes `iconPlate`'s brand-coloured knockout chip in the
 *  same inset, so a GitHub chip and a Lambda have identical anatomy.
 *
 *  This replaced the ink-on-neutral-tile treatment (2026-08): drawing the mark
 *  in its brand colour needed a white bed in dark mode (`brandPlate`, now
 *  gone) because navy ink on a dark tile was a 1.4:1 smudge — while the chip's
 *  knockout ink carries its own contrast in either theme. It also ended the
 *  split where shelf chips were knockout and tiles were not. */
function iconTile(
  icon: { pack: string; id: string } | undefined,
  x: number, y: number, rc: RC, soften = false,
): string {
  const { t } = rc;
  const inset = Math.round((PLATE - ICON_ART) / 2);
  const tile = `<rect x="${x}" y="${y}" width="${PLATE}" height="${PLATE}" rx="6" fill="${t.plate}"${soften ? ` opacity="0.6"` : ""}/>`;
  return tile + iconPlate(icon, x + inset, y + inset, ICON_ART, rc, soften);
}

/** Perceived lightness of a `#rrggbb` chip, as the integer
 *  `2126·R + 7152·G + 722·B` (0…2,550,000). Deliberately NOT the WCAG
 *  formula: gamma correction runs through `pow()`, which carries no
 *  bit-identical guarantee across platforms, and the determinism contract
 *  byte-compares goldens on three OSes. A threshold needs a stable line with
 *  the right chips on each side, not colourimetric truth — integer multiply
 *  and add are exact everywhere. Validated against the WCAG measure over all
 *  installed packs: everything below 2.5:1 white-contrast lands above the
 *  line, and the only disagreements are borderline chips that flip to dark
 *  ink harmlessly early. */
const chipLightness = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 2126 * r + 7152 * g + 722 * b;
};
const LIGHT_CHIP = 1_500_000;
/** A `badge:` mark whose brand colour sits within this much of its plate's
 *  lightness draws in `ink` instead (`badgeMarkup`). Validated the same way
 *  over the logos pack, against each theme's surface: on the dark plate every
 *  brand under 2.5:1 lands inside the gap (the near-blacks, the navy banks,
 *  Elastic's teal at 1.9:1) and the first outside it is 2.7:1; on white only
 *  the three yellows under 1.4:1 fall inside, so Snowflake's and React's cyans
 *  keep their colour. The saturated reds at 2.7–3.6:1 (Target, Netflix,
 *  Ansible) read as close to the dark plate by this measure and flip to ink
 *  harmlessly early — the same kind of disagreement as `LIGHT_CHIP`'s. */
const BADGE_INK_GAP = 425_000;
const KNOCKOUT_DARK = "#1C1C1A";

function iconPlate(
  icon: { pack: string; id: string } | undefined,
  x: number, y: number, size: number, rc: RC, soften = false,
): string {
  const { t } = rc;
  const meta = icon ? iconMeta(icon.pack, icon.id) : undefined;
  const asset = icon ? iconAsset(icon.pack, icon.id) : undefined;
  const r = Math.max(2, Math.round(size / 10));
  if (asset && icon && (icon.pack === "builtin" || packMonochrome(icon.pack))) {
    // single-colour marks — our own glyphs and logo packs alike: a coloured
    // plate with the mark knocked out of it, so a wordless logo still reads.
    // The knockout ink follows the chip: white carries a dark chip, but 17 of
    // the logos hexes are light (JavaScript's yellow, React's cyan) where
    // white is a 1.2–1.6:1 ghost — and dark-on-colour is those brands' own
    // usage anyway. One deterministic threshold, no per-icon table.
    const pad = Math.round(size * 0.2);
    const chip = meta?.color ?? t.muted;
    const ink = chipLightness(chip) > LIGHT_CHIP ? KNOCKOUT_DARK : t.plateText;
    return (
      `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${r}" fill="${chip}"${soften ? ` opacity="0.6"` : ""}/>` +
      // `fill` as well as `color`: our own glyphs paint with currentColor, but
      // vendored marks (Simple Icons) carry no fill at all and would default to
      // black — invisible on a dark brand plate. fill is inherited, and any
      // glyph that sets its own fill still wins.
      `<g color="${ink}" fill="${ink}"${soften ? ` opacity="0.9"` : ""}>` +
      `<use href="#${symbolId(icon.pack, icon.id)}" x="${x + pad}" y="${y + pad}" width="${size - pad * 2}" height="${size - pad * 2}"/>` +
      `</g>`
    );
  }
  if (asset && icon) {
    // clip-path directly on <use> stops it instantiating in some renderers —
    // wrap instead, so the artwork still gets our rounded plate corners.
    const clip = `clip-${symbolId(icon.pack, icon.id)}-${x}-${y}-${size}`;
    return (
      def(rc, clip, `<clipPath id="${clip}"><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${r}"/></clipPath>`) +
      `<g clip-path="url(#${clip})"${soften ? ` opacity="0.6"` : ""}>` +
      `<use href="#${symbolId(icon.pack, icon.id)}" x="${x}" y="${y}" width="${size}" height="${size}"/>` +
      `</g>`
    );
  }
  const code = meta?.code ?? "?";
  return (
    `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${r}" fill="${meta?.color ?? t.muted}"${soften ? ` opacity="0.6"` : ""}/>` +
    (size >= 24
      ? `<text x="${x + size / 2}" y="${y + size / 2 + 4}" text-anchor="middle" font-size="${rc.fx(11)}" font-weight="500" fill="${t.plateText}">${esc(code)}</text>`
      : "")
  );
}

/** The emit context for one render: theme, font scale, the faces it used, the
 *  ids its shared definitions go by, and the background it sits on. Every
 *  view type draws through one (render/drawers.ts). */
function makeRC(t: Theme, opts: Pick<RenderOpts, "defsScope" | "collectDefs" | "background"> = {}): RC {
  const rc: RC = {
    t,
    fam: t.font.metrics,
    fx: (px) => Math.round(px * t.font.scale),
    faces: new Set<string>(),
    hatch: `${HATCH}${opts.defsScope ?? ""}`,
    grad: `${SURFACE_GRAD}${opts.defsScope ?? ""}`,
    actorGrad: `${ACTOR_GRAD}${opts.defsScope ?? ""}`,
    shadow: `${SHADOW}${opts.defsScope ?? ""}`,
    collect: opts.collectDefs,
  };
  if (opts.background) {
    const dark = lightness(t.canvas) < 0.5;
    rc.background = { name: opts.background, frame: frameFill(opts.background, t), knock: [], dark };
    rc.actorGrad = `${ACTOR_GLASS}${opts.defsScope ?? ""}`;
  }
  return rc;
}

export function renderSVG(p: Positioned, t: Theme, opts: RenderOpts = {}): string {
  const rc = makeRC(t, opts);
  const hl = opts.highlight ?? [];
  const byPath = new Map(p.nodes.map((n) => [n.path, n]));

  // Walking a flow (`flowStep`) dims by *progress* rather than by tag: an edge
  // is reached once one of its step numbers is due, and a node once an edge
  // touching it is. Both dimming rules compose — a highlighted view that also
  // steps a flow dims anything failing either test.
  const stepsOf = (e: PEdge): number[] => p.flow?.byEdge[e.id] ?? [];
  const walking = opts.flowStep !== undefined && !!p.flow;
  // the declared step numbers that render here, in order — the ordinal indexes
  // into this, so hop 1 is the first one on screen whatever it is called
  const visible = p.flow
    ? [...new Set(Object.values(p.flow.byEdge).flat())].sort((a, b) => a - b)
    : [];
  const step = walking
    ? visible[Math.min(Math.max(opts.flowStep!, 0), visible.length) - 1]
    : undefined;
  const edgeReached = (e: PEdge) =>
    !walking || (step !== undefined && stepsOf(e).some((s) => s <= step));
  const reachedNodes = new Set<string>();
  if (walking)
    for (const e of p.edges) if (edgeReached(e)) reachedNodes.add(e.from), reachedNodes.add(e.to);

  const nodeMatches = (n: PNode) =>
    (hl.length === 0 || n.tags.some((tag) => hl.includes(tag))) &&
    (!walking || reachedNodes.has(n.path));
  // An edge lights up when it carries the tag itself, or when both its endpoints
  // do. Edge-level `tags:` parse, are stored on the model, and are documented in
  // SKILL.md (`api -> create { tags: #hot-path }`) — but they never reached the
  // view graph, so `highlight #hot-path` dimmed the very edge it named. A
  // hot-path or a PCI wire is exactly the thing whose endpoints are often
  // ordinary, which is what makes tagging the edge worth doing at all.
  // An endpoint can be an expanded frame rather than a node (the edge attaches
  // to the compound border). A frame holds members of many tags, so it never
  // blocks its edge — the leaf end decides.
  const endpointMatches = (path: string) => {
    const n = byPath.get(path);
    return n ? nodeMatches(n) : true;
  };
  const edgeMatches = (e: PEdge) =>
    (hl.length === 0 ||
      e.tags.some((tag) => hl.includes(tag)) ||
      (endpointMatches(e.from) && endpointMatches(e.to))) &&
    edgeReached(e);

  const body: string[] = [];

  // zone boundaries first — the classic dashed deployment frame, behind
  // everything, outermost first (DESIGN §5). Kind picks the tint. The label
  // chips render LAST (top layer, after edges) so their canvas halo knocks
  // out anything they must sit over — see placeZoneChips below.
  const zoneMarkup = (z: PZone): string => {
    const col = zoneColor(z, t);
    const dash = ` stroke-dasharray="8 5"`;
    // No fill, deliberately: a tint compounds where zones nest, so a subnet
    // inside a VPC read darker than either — the boundary is the dashed line,
    // and nesting must not change its weight (docs/design).
    const boundary = `<rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="8" fill="none" stroke="${col}" stroke-width="1.5"${dash}/>`;
    return `<g data-kind="zone" data-zone="${esc(z.id)}" data-zone-kind="${z.kind}">${boundary}</g>`;
  };
  for (const z of [...(p.zones ?? [])].sort((a, b) => a.depth - b.depth)) body.push(zoneMarkup(z));

  // The frame's header: the container's own mark on a 24px chip, then its
  // name in ink — the identity its collapsed card has, kept when the card is
  // opened, so a dive lands on the face that was clicked. No tagline, no kind
  // chip: the full page is made of frames, and one small chip is what keeps
  // the header from multiplying into container soup (docs/notes/full-detail.md).
  // A container with no icon anywhere keeps the bare title. One routine for
  // the plain and the haloed (wire-crossed) case, so the geometry lives here
  // once; layout's `titleRect` mirrors it for the crossing test.
  const FRAME_CHIP = 24;
  const frameHeader = (f: PFrame, halo: boolean): string => {
    const cx = f.x + 12, cy = f.y + 9;
    const tx = f.icon ? cx + FRAME_CHIP + 8 : f.x + 14;
    const ty = f.icon ? f.y + 26 : f.y + 24;
    const out: string[] = [];
    if (halo) {
      // the zone-chip halo: a knockout in the frame's own surface 3px proud
      // of the header, so the wire passes visibly behind it
      const tw = Math.round(measure(f.label, rc.fx(13), "500", rc.fam));
      const hx = f.icon ? cx - 4 : tx - 4, hy = f.icon ? cy - 3 : ty - 16;
      const hw = tx + tw + 4 - hx, hh = f.icon ? FRAME_CHIP + 6 : 23;
      // Over a background the wire is cut away instead (see `RC.background`), and
      // the halo puts back the frame's own tint over the cut.
      if (rc.background) rc.background.knock.push({ x: hx, y: hy, w: hw, h: hh });
      out.push(
        `<rect x="${hx}" y="${hy}" width="${hw}" height="${hh}" rx="4" fill="${rc.background ? rc.background.frame : t.surfaceAlt}"/>`,
      );
    }
    if (f.icon) {
      out.push(
        `<rect x="${cx}" y="${cy}" width="${FRAME_CHIP}" height="${FRAME_CHIP}" rx="5" fill="${t.plate}" stroke="${t.border}" stroke-width="1"/>`,
      );
      out.push(iconPlate(f.icon, cx + 4, cy + 4, 16, rc));
    }
    out.push(
      `<text x="${tx}" y="${ty}" font-size="${rc.fx(13)}" font-weight="500" fill="${t.ink}">${esc(f.label)}</text>`,
    );
    // no data-path on the chip: the HTML runtime gives every `[data-path]` a
    // zoom cursor, and the frame's rect is the one that should carry it
    return halo ? `<g data-kind="frame-title" data-path="${esc(f.path)}">${out.join("")}</g>` : out.join("");
  };

  // container frames first — recessed surface behind everything (DESIGN §5),
  // outermost first so an `expand *` ladder paints parent-then-child. No fill
  // past depth 0, deliberately: surfaceAlt compounds where frames nest, and
  // the recession must say "opened" once rather than encode depth as darkness
  // — the zones rule, applied to frames (docs/notes/full-detail.md).
  for (const f of [...p.frames].sort((a, b) => a.depth - b.depth)) {
    const fill = f.depth === 0 ? (rc.background ? rc.background.frame : t.surfaceAlt) : "none";
    // data-depth only past depth 0: every existing render has only depth-0
    // frames, and the determinism contract keeps those byte-identical
    const depthAttr = f.depth > 0 ? ` data-depth="${f.depth}"` : "";
    body.push(
      `<rect data-path="${esc(f.path)}" data-kind="frame"${depthAttr} x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="8" fill="${fill}" stroke="${f.color ? hueOf(t, f.color) : t.border}" stroke-width="1"/>`,
    );
    // a title a wire runs through is drawn after the edges instead, on a halo
    if (f.titleCrossed) continue;
    body.push(frameHeader(f, false));
  }
  const crossedTitle = (f: PFrame): string => frameHeader(f, true);

  const hops = hopPoints(p.edges);
  const markedEnds = new Map<string, { weight: number; svg: string }>(); // wire end → the mark it carries
  for (const e of p.edges) {
    const dimmed = !edgeMatches(e);
    // the hop being narrated right now: accent-coloured and heavier, so the
    // eye lands on it without having to hunt for the badge
    const current = step !== undefined && stepsOf(e).includes(step);
    // the narrated hop outranks an authored hue: while a flow is being walked,
    // "where we are" is the one thing colour has to say
    const col = current ? t.accent : e.color ? hueOf(t, e.color) : e.async ? t.asyncEdge : t.edge;
    const weight = current ? 2.5 : 1.5;
    // The pattern is a presentation attribute, never CSS: resvg ignores
    // stylesheets, so the static dashes are what a PNG export shows. `packets`
    // draws its own sparse pattern; otherwise the resolved style decides
    // (async edges resolve to `dashed` by default, so their output here is
    // byte-identical to when this line only knew about `e.async`).
    const pattern = e.animate === "packets" ? PACKETS
      : e.style === "dashed" ? DASHED
      : e.style === "dotted" ? DOTTED : undefined;
    // every pattern has round caps: beads, dots and capsules
    const dash = pattern ? ` stroke-dasharray="${pattern}"${DASHED_CAPS}` : "";
    const strokeW = pattern === DOTTED ? weight + DOTTED_EXTRA : pattern === PACKETS ? weight + PACKETS_EXTRA : weight;
    // Animation: dashes drift at constant px/s (shared keyframes with a fixed
    // dash period, so long edges never "flow faster"); CSS only, and
    // prefers-reduced-motion turns it all off. One class per animate value.
    // comet animates a separate element, not the stroke: the wire keeps
    // whatever `style:` says and the dot rides it.
    const cls = e.animate ? ANIM_CLASS[e.animate] : undefined;
    const anim = cls ? ` class="${cls}"` : "";
    const op = dimmed ? ` opacity="${DIM}"` : "";
    // A ring is open: the wire begins at its far edge. The piece of wire
    // before that is skipped with a dash pattern that starts with a gap — a
    // marked edge is always solid, so the pattern is free — which leaves the
    // path, and its corners, exactly what every other wire has. A pattern
    // counts from the start of a path, so the run that reaches the `to` end
    // is drawn from that end. One run with a ring at both ends is drawn
    // twice over the same path, once from each end and each a little past
    // half-way: the two overlap in the middle, so there is no seam to show
    // at any scale, and no corner is recomputed from a shortened stretch.
    const gapFrom = e.marks ? markGap(e.marks.from) : 0, gapTo = e.marks ? markGap(e.marks.to) : 0;
    // A crossing hop right beside a ring would leave the ring with no wire
    // (the stretch between ring and hop is all gap) — there the wire runs
    // through the crossing instead.
    const near = (h: { x: number; y: number }, end: { x: number; y: number }, gap: number) => gap > 0 && Math.abs(h.x - end.x) + Math.abs(h.y - end.y) < gap + 12;
    const myHops = hops.get(e.id)?.filter((h) => !near(h, e.points[0], gapFrom) && !near(h, e.points[e.points.length - 1], gapTo));
    const runs = myHops?.length ? splitAtHops(e.points, myHops) : [e.points];
    body.push(`<g${op}>`);
    const pieces: { pts: { x: number; y: number }[]; skip?: string }[] = runs.map((pts) => ({ pts }));
    if (gapFrom || gapTo) {
      const back = [...runs[runs.length - 1]].reverse();
      if (runs.length === 1 && gapFrom && gapTo) {
        let len = 0;
        for (let i = 1; i < back.length; i++) len += Math.abs(back[i].x - back[i - 1].x) + Math.abs(back[i].y - back[i - 1].y);
        const half = Math.ceil(len / 2) + 4;
        pieces.splice(0, 1, { pts: runs[0], skip: `0 ${gapFrom} ${half - gapFrom} 100000` }, { pts: back, skip: `0 ${gapTo} ${half - gapTo} 100000` });
      } else {
        if (gapFrom) pieces[0].skip = `0 ${gapFrom} 100000`;
        if (gapTo) pieces[pieces.length - 1] = { pts: back, skip: `0 ${gapTo} 100000` };
      }
    }
    for (const { pts, skip } of pieces) {
      const d = edgePath(pts, p.lines);
      // packets ride a rail: the route itself, faint, under the capsules
      if (pattern === PACKETS)
        body.push(`<path d="${d}" fill="none" stroke="${col}" stroke-width="1" stroke-opacity="${RAIL_OPACITY}"/>`);
      body.push(
        `<path${anim} d="${d}" fill="none" stroke="${col}" stroke-width="${skip ? weight : strokeW}"${skip ? ` stroke-dasharray="${skip}"` : dash}/>`,
      );
    }
    if (e.animate === "comet") {
      // The dot rides the *unsplit* route. Hop splitting exists to break the
      // stroke where two edges cross; the traveller has no such problem, and a
      // dot sailing over the gap is what a reader expects.
      const road = edgePath(e.points, p.lines);
      // The duration carries the pace (see COMET_REF_PX): it grows with the
      // root of the route's length, so short and long comets look alike.
      // Polyline sum, deliberately ignoring corner rounding (it shortens a
      // corner by under half its radius). sqrt is exact per IEEE-754, so this
      // is the same number on every platform; the round keeps it the same
      // *string* too, which is what the byte-compare actually gates on.
      let len = 0;
      for (let i = 1; i < e.points.length; i++)
        len += Math.hypot(e.points[i].x - e.points[i - 1].x, e.points[i].y - e.points[i - 1].y);
      // The cycle is the trip plus a pause (COMET_TRAVEL).
      const travel = Math.max(COMET_MIN_S, COMET_REF_S * Math.sqrt(len / COMET_REF_PX));
      const secs = Math.round((travel / COMET_TRAVEL) * 100) / 100;
      // opacity as a presentation attribute, not CSS: resvg reads those and
      // ignores CSS, so a PNG export gets no stray dot parked at the origin.
      // The streak first, so the head is drawn on top. pathLength makes the
      // dash units the same fraction of the route that offset-distance moves
      // the head by, so the streak's leading end sits under the head on every
      // edge. The pattern opens with a zero dash and a long gap: sliding the
      // offset from 2000 to 1000 then carries the dash's end from the source
      // to the target whatever the dash's length, so one keyframe serves
      // every edge and only the length is per edge (a fixed number of px).
      for (let k = 0; k < COMET_STREAK_LAYERS; k++) {
        const f = k / (COMET_STREAK_LAYERS - 1);
        const px = COMET_STREAK_PX - 40 * f, w = (1.4 + 4 * f).toFixed(2);
        const T = Math.round(Math.min(900, (px / Math.max(len, 1)) * 1000) * 100) / 100;
        body.push(
          `<path d="${road}" fill="none" stroke="${col}" stroke-width="${w}" stroke-opacity="0.1" stroke-linecap="round"` +
            ` pathLength="1000" stroke-dasharray="0 ${Math.round((2000 - T) * 100) / 100} ${T} 3000" opacity="0"` +
            ` style="animation:sq-tail ${secs}s linear infinite"/>`,
        );
      }
      body.push(
        `<circle r="3.2" fill="${col}" opacity="0"` +
          ` style="offset-path:path('${road}');animation:sq-comet ${secs}s linear infinite"/>`,
      );
      // It lands: a thin ring opens at the end of the route as the head
      // arrives, on the same cycle so it stays in step with every trip.
      const end = e.points[e.points.length - 1];
      body.push(
        `<circle cx="${end.x}" cy="${end.y}" r="6" fill="none" stroke="${col}" stroke-width="1.5" opacity="0"` +
          ` style="transform-box:fill-box;transform-origin:center;animation:sq-land ${secs}s linear infinite"/>`,
      );
    }
    // pulse breathes the whole edge, arrowhead included; travel animations
    // stay off the head — a drifting chevron reads as the head detaching
    if (e.marks) {
      // One drawn end carries one mark: the wires of a trunk share a port,
      // and layout has checked that they agree on it. They may still differ
      // in colour and emphasis, so the mark goes to the one that stands out
      // most — the flow's current step, else one that is not dimmed.
      const n = e.points.length, weightOf = current ? 2 : dimmed ? 0 : 1;
      for (const [at, toward, kind] of [[e.points[0], e.points[1], e.marks.from], [e.points[n - 1], e.points[n - 2], e.marks.to]] as const) {
        const key = `${at.x},${at.y}`, had = markedEnds.get(key);
        if (!had || weightOf > had.weight) markedEnds.set(key, { weight: weightOf, svg: `${dimmed ? `<g opacity="${DIM}">` : ""}${markAt(at, toward, kind, col)}${dimmed ? "</g>" : ""}` });
      }
    } else body.push(arrow(e, t, p.lines, col, e.animate === "pulse" ? anim : ""));
    body.push(`</g>`);
  }
  // the marks, over every wire: one per drawn end, in the order the ends were first met
  for (const m of markedEnds.values()) body.push(m.svg);
  // zones, frames and wires end here: the layers a knockout cuts (`RC.background`)
  const underEnd = body.length;

  for (const n of p.nodes) {
    const dimmed = !nodeMatches(n);
    if (n.kind === "card" || n.kind === "context-card") card(n, rc, dimmed, body);
    else if (n.kind === "person") person(n, rc, dimmed, body);
    else leaf(n, rc, dimmed, body);
    // The ring stands 3 off the node, so its radius is the node's plus 3: a
    // concentric outline, never one sharper than the shape it rings.
    if (!dimmed && hl.length > 0)
      body.push(
        `<rect x="${n.x - 3}" y="${n.y - 3}" width="${n.w + 6}" height="${n.h + 6}" rx="${R_NODE + 3}" fill="none" stroke="${t.accent}" stroke-width="1.5" opacity="0.8"/>`,
      );
  }

  // frame titles a wire crossed: after the edges, on their halo
  for (const f of p.frames) if (f.titleCrossed) body.push(crossedTitle(f));

  // labels last, collision-resolved; canvas grows if a pill was pushed below
  const pills = computePills(p, rc, edgeMatches);
  for (const pill of pills) body.push(pillMarkup(pill, rc));
  // zone label chips last: slid clear of edges where possible, haloed always
  // Kept, not discarded: notes are placed after all of these and have to avoid
  // them. The ordering *is* the obstacle registry — each layer sees what came
  // before it — and notes are the end of the chain, so everything they need is
  // in scope here.
  const chips = p.chips ?? [];
  for (const chip of chips) body.push(chipMarkup(chip, p, rc, t));
  // flow step badges: numbered circles just after each edge leaves its
  // source, sliding further along the wire past pills, nodes and each other
  // Badges were reserved by layout for the FULL flow's text; walking a flow
  // draws the due subset right-aligned inside the reservation, so per-step
  // text changes never move a badge or collide with anything.
  const placedBadges: { x: number; y: number; w: number; h: number }[] = [];
  for (const b of p.badges ?? []) {
    const nums = b.nums.filter((s2) => !walking || (step !== undefined && s2 <= step));
    if (!nums.length) continue;
    const text = nums.join("·");
    const rWide = Math.max(9, Math.round(measure(text, rc.fx(10), "500", rc.fam) / 2) + 5);
    const cx = b.x + b.w - rWide;
    const cy = b.y + 9;
    placedBadges.push({ x: cx - rWide, y: cy - 9, w: rWide * 2, h: 18 });
    const done = walking && step !== undefined && !nums.includes(step);
    const halo = walking && !done
      ? `<rect x="${cx - rWide - 3}" y="${cy - 12}" width="${rWide * 2 + 6}" height="24" rx="12" fill="none" stroke="${t.accent}" stroke-width="1.5" opacity="0.45"/>`
      : "";
    body.push(
      `<g data-kind="flow-step"${done ? ` opacity="0.55"` : ""}>` +
        halo +
        (rWide > 9
          ? `<rect x="${cx - rWide}" y="${cy - 9}" width="${rWide * 2}" height="18" rx="9" fill="${t.accent}"/>`
          : `<circle cx="${cx}" cy="${cy}" r="9" fill="${t.accent}"/>`) +
        // beadText, not plateText: the dark theme's bead is a pale lavender
        // disc, and white-on-lavender is unreadable at 10px (docs/design)
        `<text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="${rc.fx(10)}" font-weight="500" fill="${t.beadText}">${esc(text)}</text></g>`,
    );
  }

  let height = Math.max(p.height, ...pills.map((pl) => pl.y + pl.h + 16));

  // A note anchored to a node on the edge of the diagram lands outside the
  // canvas: `above` on the top row and `below` on the bottom row always do, and
  // `left-of`/`right-of` do on the outer columns. It rendered, and was then
  // clipped away — three committed diagrams shipped with an invisible note.
  // Grow the canvas to fit, and shift everything right/down when a note went
  // negative, since an SVG cannot draw left of its own origin.
  let padX = 0, padY = 0, width = p.width;
  if (opts.notes?.length) {
    // Notes are placed on the body alone. The header and the legend band sit
    // outside it — the body shifts down under one, the other is appended below
    // the final content height, notes included — so neither is an obstacle.
    const ext = notes({ ...p, height }, rc, opts.notes, body);
    padX = Math.max(0, Math.ceil(-ext.minX) + (ext.minX < 0 ? 8 : 0));
    padY = Math.max(0, Math.ceil(-ext.minY) + (ext.minY < 0 ? 8 : 0));
    width = Math.max(width, Math.ceil(ext.maxX) + (ext.maxX > p.width ? 8 : 0)) + padX;
    height = Math.max(height, Math.ceil(ext.maxY) + (ext.maxY > height ? 8 : 0)) + padY;
  }


  let style: string | undefined;
  {
    // One rule per animate value in use, one keyframe per distinct motion, all
    // inside the single reduced-motion gate. Emission is by fixed order so the
    // string is deterministic.
    //
    // The drift offset must be a whole number of dash periods, or the pattern
    // visibly jumps each time the animation loops. One class carries every
    // pattern (a dashed edge and a dotted one can both be `animate: flow`), so
    // the offset is the least common multiple of the periods it has to serve:
    // dashed 4+7=11 and dotted 0.01+4.99=5 → 55. Shifting by five dashed periods
    // looks exactly like shifting by one, so the longer cycle is invisible;
    // what it buys is a seamless loop for both patterns from one keyframe.
    // Durations are then derived from the speed the vocabulary promises rather
    // than restated — px/s is the constant, so a long edge never appears to
    // flow faster than a short one. Adding a pattern means revisiting DRIFT.
    // `packets` keeps its own keyframe (period 24, its own sparse rhythm), and
    // `pulse` animates `opacity` (not stroke-opacity) because a sync arrowhead
    // is a filled path and has to breathe with its wire.
    const used = new Set(p.edges.map((e) => e.animate).filter(Boolean));
    if (used.size) {
      const rules: string[] = [];
      const frames = new Map<string, string>();
      const DRIFT = 55;
      /** seconds for one cycle at the given speed, rounded like every other
       *  float that reaches the string (2dp — CI byte-compares this) */
      const secs = (pxPerSec: number) => (Math.round((DRIFT / pxPerSec) * 100) / 100).toFixed(2);
      const flowKF = `@keyframes sq-flow{to{stroke-dashoffset:-${DRIFT}}}`;
      if (used.has("flow")) {
        rules.push(`.sq-flow{animation:sq-flow ${secs(16)}s linear infinite}`);
        frames.set("sq-flow", flowKF);
      }
      if (used.has("reverse")) {
        rules.push(`.sq-flow-r{animation:sq-flow-r ${secs(16)}s linear infinite}`);
        frames.set("sq-flow-r", `@keyframes sq-flow-r{to{stroke-dashoffset:${DRIFT}}}`);
      }
      if (used.has("slow")) {
        rules.push(`.sq-flow-s{animation:sq-flow ${secs(7)}s linear infinite}`);
        frames.set("sq-flow", flowKF);
      }
      if (used.has("fast")) {
        rules.push(`.sq-flow-f{animation:sq-flow ${secs(40)}s linear infinite}`);
        frames.set("sq-flow", flowKF);
      }
      if (used.has("packets")) {
        // one 24px period (PACKETS) every 0.8s: 30 px/s
        rules.push(`.sq-pk{animation:sq-pk .8s linear infinite}`);
        frames.set("sq-pk", `@keyframes sq-pk{to{stroke-dashoffset:-24}}`);
      }
      if (used.has("comet")) {
        // No rule — the per-edge inline style names this keyframe. Gating the
        // *definition* is what makes reduced-motion work: with the keyframe
        // undefined the inline animation resolves to nothing, and the dot stays
        // at opacity 0.
        // travel over the first COMET_TRAVEL (72%) of the cycle, fading in at
        // the source and out just short of the head, then rest unseen
        frames.set("sq-comet", `@keyframes sq-comet{0%{offset-distance:0%;opacity:0}4%{opacity:1}68%{opacity:1}72%{offset-distance:100%;opacity:0}to{offset-distance:100%;opacity:0}}`);
        // the streak's end rides with the head: 2000 → 1000 over the same 72%
        frames.set("sq-tail", `@keyframes sq-tail{0%{stroke-dashoffset:2000;opacity:0}4%{opacity:1}68%{opacity:1}72%{stroke-dashoffset:1000;opacity:0}to{stroke-dashoffset:1000;opacity:0}}`);
        // the landing ring: hidden and small until the head arrives (69%), then
        // it widens and fades out well before the next trip starts
        frames.set("sq-land", `@keyframes sq-land{0%,69%{opacity:0;transform:scale(.4);animation-timing-function:ease-out}71%{opacity:.8}90%,to{opacity:0;transform:scale(2.2)}}`);
      }
      if (used.has("pulse")) {
        // a heartbeat: two quick beats, then rest at half strength
        rules.push(`.sq-pulse{animation:sq-pulse 1.6s ease-out infinite}`);
        frames.set("sq-pulse", `@keyframes sq-pulse{0%{opacity:.5}6%{opacity:1}13%{opacity:.62}20%{opacity:1}40%,to{opacity:.5}}`);
      }
      style =
        `<style>@media (prefers-reduced-motion: no-preference){` +
          rules.join("") + [...frames.values()].join("") + `}</style>`;
    }
  }
  // Called back after the background's own definition, so a collecting
  // host's shared map takes them in the order it always has.
  const defs = (): string[] => {
    // only when something references it — a diagram of plain nodes should not
    // carry a gradient it never draws
    // A collected def comes back "" and lands in the caller's map instead; the
    // wrapping <defs> is only ours to emit when we are keeping them.
    const inline: string[] = [];
    if (p.nodes.some((n) => n.kind === "card" || n.kind === "context-card"))
      inline.push(def(rc, ACCENT_GRAD, accentGradient()));
    // Every lit surface shares one gradient and one shadow; a diagram of only
    // context cards draws neither, and pays for neither.
    const lit = p.nodes.some((n) => n.kind === "card" || n.kind === "leaf");
    if (lit) inline.push(def(rc, rc.grad, surfaceGradient(rc.t, rc.grad)));
    if (p.nodes.some((n) => n.kind === "person"))
      inline.push(def(rc, rc.actorGrad, rc.background ? actorGlass(rc.actorGrad, rc.background.dark) : actorGradient(rc.t, rc.actorGrad)));
    if (lit || p.nodes.some((n) => n.kind === "person") || (p.notes ?? []).length)
      inline.push(def(rc, rc.shadow, shadowFilter(rc.t, rc.shadow)));
    if (p.nodes.some((n) => n.external)) inline.push(def(rc, rc.hatch, hatchPattern(rc.t, rc.hatch)));
    if (p.nodes.some((n) => n.link)) inline.push(def(rc, "sq-link-css", LINK_CSS));
    const out = inline.filter(Boolean).map((d) => `<defs>${d}</defs>`);
    const icons = iconDefs(p, rc);
    if (icons) out.push(icons);
    return out;
  };
  const entries = p.legend && "entries" in p.legend ? p.legend.entries : [];
  return composeSVG(rc, {
    body, underEnd, bodyW: p.width, width, height, padX, padY, legend: entries, style, defs,
  }, opts);
}

/** A drawing's body and what the chrome needs to know about it. */
export interface Drawing {
  /** The body's markup, in its own coordinates (the header shifts it down). */
  body: string[];
  /** Where in `body` the drawing that a background's knock mask covers ends:
   *  the mask's group closes there, and whatever follows sits on top. */
  underEnd: number;
  /** The width the drawing laid itself out to, which the header measures its
   *  title against — before anything (a note) widened the canvas. */
  bodyW: number;
  /** The body's extent, including any shift for content drawn left of or
   *  above its origin. */
  width: number;
  height: number;
  padX: number;
  padY: number;
  /** The legend band's entries; none, no band. */
  legend: PLegendEntry[];
  /** A `<style>` the drawing needs, emitted after the fonts. */
  style?: string;
  /** The drawing's own definitions, already wrapped, in emission order.
   *  Called after the background's, so a shared defs map fills in a fixed
   *  order. */
  defs: () => string[];
}

/** The parts of a render every view type shares: the header and `about`, the
 *  legend band, the background and its knockouts, the fonts, the canvas and
 *  the version stamp. A view type draws its body; this sets it in the page,
 *  so a new type gets all of it, and every view of every type agrees on it.
 */
export function composeSVG(
  rc: RC,
  d: Drawing,
  opts: Pick<RenderOpts, "title" | "titleblock" | "about" | "embedFonts" | "defsScope" | "toolVersion" | "backgroundBehind">,
): string {
  const { t } = rc;
  const { body, underEnd, padX, padY } = d;
  let { width } = d;
  let height: number;
  // The header sits above everything, so the body shifts down by its height —
  // the same padY machinery notes already use for a diagram that grew upward.
  const hd = headerDims(rc, opts.title, opts.titleblock ?? {}, d.bodyW);
  let headerH = hd.h ? hd.h + 22 : 0;
  // Chrome — the header above the diagram, the footer band below it — is drawn
  // in canvas coordinates, not the body's. The body is translated (a note can
  // push it right and down), and chrome that rode along would slide with it: a
  // full-width band starting 8px in, a header 8px off the corner.
  const chrome: string[] = [];
  const contentH = d.height;
  if (headerH) {
    header(rc, 18, 14, opts.title, opts.titleblock ?? {}, hd, chrome);
    width = Math.max(width, hd.chipW + 36, hd.w);
  }
  // `about` sets under the header, at a measure that follows the canvas: the
  // canvas widens to the narrowest measure rather than squeezing the prose
  const about = opts.about ? parseProse(opts.about) : undefined;
  if (about?.blocks.length) {
    const f = aboutFont(rc), col = Math.min(ABOUT_MAX, Math.max(ABOUT_MIN, width - 36));
    const set = setProse(about, col, f), top = 14 + (hd.h ? hd.h + 12 : 0);
    drawProse(set, 18, top, f, t.muted, rc, chrome);
    width = Math.max(width, col + 36);
    headerH = top - 14 + set.height + 19;
  }

  // The legend band sits under the drawing, under a hairline, and only when
  // the view draws something its legend names. `legend auto` draws nothing
  // now (layout says so); a legend never earns its own entries.
  let bandH = 0;
  const entries = d.legend;
  if (entries.length) {
    const bandY = headerH + contentH;
    const lg = legendBand(entries, rc, bandY, width);
    width = lg.w;
    bandH = lg.h;
    // Unshifted so the band's ground lands under its entries, and the whole of
    // chrome lands over the body.
    chrome.unshift(
      // over a background the band is the background itself, under its hairline
      (rc.background ? "" : `<rect x="0" y="${bandY}" width="${width}" height="${bandH}" fill="${t.canvas}"/>`) +
      `<line x1="0" y1="${bandY}" x2="${width}" y2="${bandY}" stroke="${t.border}" stroke-width="1"/>` +
      lg.markup,
    );
  }
  height = headerH + contentH + bandH;

  // A view that resolves to nothing laid out to 0×0, and `<svg width="0">` is
  // not a picture — resvg rejects it outright ("SVG has an invalid size"), so
  // `render` returned ok and `render -o x.png` then failed. An empty system is
  // the easy way in: `system p "P" { }` is legal, gets an auto view, and that
  // view has nothing in it. Emit a real (if blank) canvas instead, so the
  // output is always a valid image and the *diagnostic* is what tells you the
  // view is empty.
  width = Math.max(width, 64);
  height = Math.max(height, 64);

  const L: string[] = [];
  // The stamp goes last: three scripts read `width="…" height="…"` as an
  // adjacent pair off this tag, and everything else reads through `<svg[^>]*`.
  // Appending leaves the unstamped prefix byte-identical.
  const stamp = opts.toolVersion ? ` data-squinch="${esc(opts.toolVersion)}"` : "";
  L.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${t.font.css}"${stamp}>`,
  );
  if (opts.embedFonts !== false) L.push(fontDefs(t, rc.faces));
  if (d.style) L.push(d.style);
  if (rc.background) {
    // Painted behind by the host (`backgroundBehind`), the canvas stays clear.
    if (!opts.backgroundBehind) {
      const g = paintBackground(rc.background.name, width, height, t, opts.defsScope ?? "");
      // One def per background, keyed by its own hashed id, so the HTML export's
      // shared map takes it like any other definition.
      const d = def(rc, `sq-bg-${hash8(g.defs)}`, g.defs);
      if (d) L.push(`<defs>${d}</defs>`);
      L.push(g.layer);
    }
    if (rc.background.knock.length) {
      // the cut, in the body's own coordinates (it is translated below)
      const ox = -padX, oy = -(padY + headerH);
      const holes = rc.background.knock.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="4" fill="#000000"/>`).join("");
      const shape = `<rect x="${ox}" y="${oy}" width="${width}" height="${height}" fill="#FFFFFF"/>${holes}`;
      const id = `sq-knock-${hash8(shape)}${opts.defsScope ?? ""}`;
      const m = def(rc, id, `<mask id="${id}" maskUnits="userSpaceOnUse" x="${ox}" y="${oy}" width="${width}" height="${height}">${shape}</mask>`);
      if (m) L.push(`<defs>${m}</defs>`);
      body.splice(underEnd, 0, `</g>`);
      body.unshift(`<g mask="url(#${id})">`);
    }
  } else L.push(`<rect width="${width}" height="${height}" fill="${t.canvas}"/>`);
  for (const x of d.defs()) L.push(x);
  if (padX || padY || headerH) L.push(`<g transform="translate(${padX}, ${padY + headerH})">`);
  L.push(...body);
  if (padX || padY || headerH) L.push(`</g>`);
  L.push(...chrome);
  L.push(`</svg>`);
  return L.join("\n") + "\n";
}

// The marks a view type other than architecture draws with (render/sequence.ts),
// so a head card, an arrowhead and a bead there are the very marks drawn here.
export {
  esc, box, head, iconTile, iconSymbolDefs, makeRC, def, hatched, hatchPattern,
  surfaceRect, actorGradient, actorGlass, surfaceGradient, shadowFilter,
  DASHED, DASHED_CAPS, DIM, R_NODE, R_CARD, PLATE,
};
export type { RC };
