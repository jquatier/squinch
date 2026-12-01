// The background registry: named backgrounds drawn behind a diagram in place of
// the flat canvas. A file opts in with `background <name>`; unset, nothing
// here runs and the render is byte-identical to one made before backgrounds
// existed. `docs/notes/backgrounds.md` has the design and the rules.
import type { Theme } from "../themes/index.js";
import { suggest } from "../model/suggest.js";
import { hash8, lightness, rgba } from "./num.js";
import { Painter } from "./paint.js";
import type { BackgroundSpec } from "./types.js";
import { blueprint, dusk, field, grid, halo, mark, paper, prism, ripple, tide } from "./set/early.js";
import { afterglow, aurora, bokeh, ecliptic, flare, frost, horizon, nebula, orbit, spectrum, studio, twilight } from "./set/light.js";
import { arches, circuit, contour, flow, hex, iso, traces } from "./set/lines.js";
import { constellation, facets, globe, pixels } from "./set/shapes.js";
import { watermark } from "./set/brand.js";
import { dotCamo, microCamo } from "./set/camo.js";

export type { BackgroundSpec } from "./types.js";

/** A background as a host lists it: the drawing, and the group a picker
 *  files it under. */
export interface Background extends BackgroundSpec {
  group: string;
}

/**
 * The picker's groups, and the order within each. Grouped by what a background
 * looks like, which is how one is chosen — the first grouping followed the
 * order the set was designed in, and its first group was called "Earlier".
 * Stated here and nowhere else: a spec does not know its group, and the
 * modules under `set/` are split by how a background is drawn, not by this.
 */
const GROUPS: readonly (readonly [group: string, specs: readonly BackgroundSpec[]])[] = [
  ["Squinch", [mark, prism, watermark]],
  ["Light and colour", [tide, halo, studio, frost, spectrum, flare, bokeh]],
  ["Sky and space", [dusk, afterglow, twilight, horizon, aurora, orbit, nebula, ecliptic]],
  ["Grids and paper", [grid, blueprint, field, paper, iso, hex]],
  ["Line work", [contour, flow, ripple, arches, circuit, traces, globe, constellation]],
  ["Pattern and texture", [pixels, facets, dotCamo, microCamo]],
];

/** Every background, in the order a picker lists them. */
export const BACKGROUNDS: readonly Background[] = GROUPS.flatMap(([group, specs]) => specs.map((s) => ({ ...s, group })));

/** What a host passes to turn a file's background off (a picker's "None").
 *  Not a name a source may write: there, no line is none. */
export const NO_BACKGROUND = "none";

/** What a host needs to list the set: everything but the drawing. */
export interface BackgroundInfo {
  name: string;
  label: string;
  group: string;
  kind: "pitch" | "field";
  blurb: string;
}

export function backgroundList(): BackgroundInfo[] {
  return BACKGROUNDS.map(({ name, label, group, kind, blurb }) => ({ name, label, group, kind, blurb }));
}

export function backgroundNames(): string[] {
  return BACKGROUNDS.map((b) => b.name);
}

export function findBackground(name: string): Background | undefined {
  return BACKGROUNDS.find((b) => b.name === name);
}

/**
 * The diagnostic for a name that is not in the set, worded once for every
 * place that can meet one: `check` on a file's `background` line, and `render`
 * on a name a host passed. The nearest name when there is one, the whole set
 * when there is not. `orNone` adds `none` to what may be given, which is true
 * of a host's option and not of a source (there, no line is none).
 */
export function unknownBackground(name: string, orNone = false): { message: string; fix: string } {
  const names = orNone ? [...backgroundNames(), NO_BACKGROUND] : backgroundNames();
  const s = suggest(name, names);
  return {
    message: `unknown background \`${name}\``,
    fix: s ? `did you mean \`${s}\`?` : `backgrounds: ${names.join(" | ")}`,
  };
}

/** A background drawn for one canvas and one theme. */
export interface PaintedBackground {
  name: string;
  /** id-bearing definitions: gradients, masks, patterns, filters */
  defs: string;
  /** the background itself, a `<g>` covering the whole canvas */
  layer: string;
}

const isDark = (t: Theme) => lightness(t.canvas) < 0.5;

function painter(spec: BackgroundSpec, w: number, h: number, t: Theme): Painter {
  const p = new Painter(w, h, isDark(t), t.canvas);
  spec.draw(p);
  p.finish();
  return p;
}

/** Colour-bearing attribute values, blanked: what is left is the shape of
 *  the markup, which a light and a dark render of one background share. */
const shapeOf = (s: string) => s.replace(/\b(fill|stroke|stop-color|color|flood-color)="[^"]*"/g, '$1=""');

/**
 * Draw a background over a `w`×`h` canvas.
 *
 * Ids are named after the markup's shape (`sq-bg-<name>-<hash>-…`), so a
 * light and a dark render of the same canvas agree on every id (the adaptive
 * merge needs that), and two views of different sizes in one HTML document
 * can never claim one id for two bodies. `scope` is the document scope a
 * multi-palette export appends to theme-dependent defs.
 */
export function paintBackground(name: string, w: number, h: number, t: Theme, scope = ""): PaintedBackground {
  const spec = findBackground(name);
  if (!spec) throw new Error(`unknown background \`${name}\``);
  const p = painter(spec, w, h, t);
  const defs = p.defs.join("");
  const layers = p.layers.join("");
  const prefix = `sq-bg-${spec.name}-${hash8(shapeOf(defs + layers))}-`;
  const named = (s: string) => s.replace(/@B([a-z]+\d+)/g, (_, k: string) => `${prefix}${k}${scope}`);
  return {
    name: spec.name,
    defs: named(defs),
    layer: `<g data-kind="background" data-background="${spec.name}">${named(layers)}</g>`,
  };
}

/** A background on its own, as a standalone SVG of the given size, for a host
 *  that paints it behind the diagram and keeps it still while the camera moves
 *  (the interactive export, the playground). It is laid out to that size, so
 *  a host paints it to the size of its window; `xMidYMid slice` lets it cover
 *  a box of another shape, the way CSS `cover` does. Deterministic like any
 *  render: the same name, size and theme give the same bytes. */
export function backdropSVG(name: string, w: number, h: number, t: Theme, scope = ""): string {
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
  const g = paintBackground(name, W, H, t, scope);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" ` +
    `preserveAspectRatio="xMidYMid slice">${g.defs ? `<defs>${g.defs}</defs>` : ""}${g.layer}</svg>`;
}

/** The two sizes a still backdrop is painted at: one for a window wider than
 *  it is tall, one for the other. A host shows the cut nearer its window's
 *  shape and lets it cover, so a pitch keeps its horizon or its planet. */
export const BACKDROP_CUTS = { wide: { w: 1600, h: 1000 }, tall: { w: 1000, h: 1600 } } as const;
export type BackdropCut = keyof typeof BACKDROP_CUTS;

/** `backdropSVG` for one cut, as a CSS `url("data:…")` — what a host sets as
 *  a background image. The interactive export and the playground both paint
 *  their still background with this, which is what makes one a preview of the
 *  other. Percent-encoded rather than base64: it is a third smaller, and the
 *  export's only `<svg>` elements stay the diagram bodies and the sprite. */
export function backdropURL(name: string, cut: BackdropCut, t: Theme, scope = ""): string {
  const { w, h } = BACKDROP_CUTS[cut];
  return `url("data:image/svg+xml,${backdropSVG(name, w, h, t, scope).replace(/[%#"<>\n]/g, encodeURIComponent)}")`;
}

/** What a depth-0 container frame is filled with over a background
 *  (`BackgroundSpec.frame`). Read off the spec: nothing is drawn. */
export function frameFill(name: string, t: Theme): string {
  const spec = findBackground(name);
  if (!spec) throw new Error(`unknown background \`${name}\``);
  const dark = isDark(t);
  if (!spec.frame) return dark ? rgba("#FFFFFF", 0.03) : rgba("#000000", 0.045);
  if (spec.frame === "veil") return rgba(t.surfaceAlt, 0.78);
  return rgba(spec.frame.veil[dark ? 1 : 0], 0.85);
}
