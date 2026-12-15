// The sequence view type (`type sequence`, view/types.ts): one flow drawn as
// a C4 dynamic diagram in sequence form. Participants stand in a row, time
// runs down the page, and each step of the flow is one arrow.
//
// Its layout lives here rather than in layout/, because it shares nothing with
// the architecture layout: there is nothing to place and nothing to route. Its
// marks are the architecture view's own (render/svg.ts), and its page — header,
// `about`, legend band, background, fonts — is the one every view type gets
// from `composeSVG`.
//
// Anatomy (top to bottom):
//   bands       one recessed frame per system that owns a participant, spanning
//               the full height, so ownership stays visible as time runs down
//   heads       one card per participant: icon tile, name, subtitle
//   lifelines   dotted, from under each head to below the last step
//   messages    one arrow per flow step, in declared order, each with its bead
//               and its label pill (the step's own, else its edge's) above the line — set in a gap clear
//               of the lifelines it crosses, or beside a step's loop when a
//               participant calls itself. Arrows keep their edge's meaning:
//               `<->` points both ways, `--` neither, `~>` is dashed, and an
//               edge's own `color:` and `style:` are drawn.
import { fit, measure, titleCut, titleLines } from "../metrics.js";
import { hueOf, type Theme } from "../themes/index.js";
import type { Hue, SContainer, SEdge, SFlow, SModel, SNode, SView } from "../model/types.js";
import { pillDims, type PillDims } from "../layout/sizes.js";
import { PILL_LINE, PILL_SUB_LINE } from "../layout/layout.js";
import {
  esc, box, head, iconTile, iconSymbolDefs, makeRC, def, composeSVG, hatched, hatchPattern,
  surfaceRect, actorGradient, actorGlass, surfaceGradient, shadowFilter,
  DASHED, DASHED_CAPS, DIM, R_NODE, R_CARD, PLATE,
  type RC,
} from "./svg.js";
import type { LegendSwatch, PLegendEntry } from "../layout/positioned.js";
import type { Diagnostic, LegendKey } from "../model/types.js";
import { symbolId } from "../packs/registry.js";

export interface SequenceOpts {
  title?: string;
  titleblock?: Record<string, string>;
  about?: string;
  embedFonts?: boolean;
  /** Reveal this many steps, dimming the rest and picking out the current one. */
  flowStep?: number;
  collectDefs?: Map<string, string>;
  defsScope?: string;
  toolVersion?: string;
  background?: string;
  backgroundBehind?: boolean;
}

/** Geometry only, theme-free — so light and dark (and the adaptive pair) are
 *  drawn off one layout, as with every other view. */
export interface SequenceLayout {
  width: number;
  height: number;
  heads: SeqHead[];
  bands: { path: string; label: string; x: number; y: number; w: number; h: number }[];
  lifeTop: number;
  lifeBottom: number;
  messages: SeqMessage[];
  /** The author's legend entries this drawing has marks for. */
  legend: PLegendEntry[];
}
interface SeqHead {
  path: string; label: string; subtitle?: string;
  icon?: { pack: string; id: string };
  person: boolean; external: boolean;
  x: number; y: number; w: number; h: number; cx: number;
  lines: string[];
}
interface SeqMessage {
  n: number; from: string; to: string; y: number;
  x1: number; x2: number; async: boolean;
  /** The arrow the step's edge was declared with: its heads, and its legend key. */
  arrow: "->" | "~>" | "<->" | "--";
  /** The edge's own `color:` and resolved `style:`. */
  color?: Hue; style: "solid" | "dashed" | "dotted";
  label?: string; subtitle?: string;
  /** The bead-and-pill unit: its left edge and its top. */
  ux: number; uy: number;
  pill?: PillDims;
}

// ---- dimensions ------------------------------------------------------------

const MARGIN = 32;     // canvas edge to the first band
const TOP = 8;         // under the header to the bands — a sequence always has one
const BAND_PAD = 12;   // band edge to its heads
const BAND_HEAD = 40;  // band top to the heads (room for the band's title)
const HEAD_GAP = 32;   // between two heads' cards
const HEAD_MIN_W = 128;
const HEAD_MAX_W = 168;
const HEAD_PAD = 12;
/** A person's round plate, in place of a leaf's square icon tile. */
const PERSON_R = 17;
const FIRST_STEP = 64; // under the heads to the first arrow
const STEP = 56;       // arrow to arrow
const TAIL = 36;       // last arrow to the end of the lifelines
const BEAD = 18;
const BEAD_GAP = 6;
const SELF_W = 36;     // a step from a participant to itself loops this far right
const SELF_H = 20;     // and this far down
const CLEAR = 14;      // between one step's marks and the next's
const LANE_CLEAR = 8;  // a bead or pill keeps this far off a lifeline it does not end on

/** The top-level system a participant sits in, else itself. Participants of
 *  one system stay side by side, so its band is one rectangle. */
function groupOf(path: string, model: SModel): string {
  const parts = path.split(".");
  for (let i = 1; i < parts.length; i++) {
    const p = parts.slice(0, i).join(".");
    if (model.containers.get(p)?.kind === "system") return p;
  }
  return parts.length > 1 ? parts[0] : path;
}

/** Participants in order of first appearance, with each system's members kept
 *  together (the system enters at its first member). */
export function participantOrder(flow: SFlow, model: SModel): string[] {
  const seen: string[] = [];
  for (const s of flow.steps) for (const p of [s.from, s.to]) if (!seen.includes(p)) seen.push(p);
  const groups: string[] = [];
  const members = new Map<string, string[]>();
  for (const p of seen) {
    const g = groupOf(p, model);
    if (!members.has(g)) { groups.push(g); members.set(g, []); }
    members.get(g)!.push(p);
  }
  return groups.flatMap((g) => members.get(g)!);
}

/** The edge a step walks: the exact `from -> to` declaration, preferring one
 *  that carries a label, and else a `<->` or `--` declared the other way round
 *  (a flow may walk those either way, SPEC §Flows). */
function edgeFor(step: { from: string; to: string }, model: SModel): SEdge | undefined {
  const pick = (all: SEdge[]) => all.find((e) => e.label) ?? all[0];
  return pick(model.edges.filter((e) => e.from === step.from && e.to === step.to))
    ?? pick(model.edges.filter((e) =>
      e.from === step.to && e.to === step.from && (e.arrow === "<->" || e.arrow === "--")));
}

/** Whether a node or any container around it is marked `external`. */
function isExternal(path: string, model: SModel): boolean {
  if (model.nodes.get(path)?.kinds.includes("external")) return true;
  const parts = path.split(".");
  for (let i = parts.length; i > 0; i--)
    if (model.containers.get(parts.slice(0, i).join("."))?.kinds.includes("external")) return true;
  return false;
}

/** The room a head's plate takes above its name: a person's round plate, a
 *  node's icon tile, or nothing for a container drawn with no icon of its own
 *  (a `?` tile would say the icon is missing, when there never was one). */
function plateH(h: { person: boolean; icon?: unknown }): number {
  return h.person ? PERSON_R * 2 + 10 : h.icon ? PLATE + 10 : 0;
}

/**
 * Where a step's bead-and-pill unit starts. Centred over its arrow when that
 * keeps it off every lifeline the arrow passes over; otherwise in the clear
 * gap nearest the centre, so a number never sits on a lane it isn't about.
 * Where no gap is wide enough it stays centred: its pill is opaque, and says
 * whose step it is by its arrow.
 */
function unitLeft(w: number, xa: number, xb: number, cxs: number[]): number {
  const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
  const mid = (lo + hi) / 2;
  const inner = cxs.filter((c) => c > lo && c < hi).sort((p, q) => p - q);
  const clear = (left: number) =>
    inner.every((c) => c < left - LANE_CLEAR || c > left + w + LANE_CLEAR);
  if (clear(mid - w / 2)) return Math.round(mid - w / 2);
  const stops = [lo, ...inner, hi];
  let best: number | undefined;
  for (let i = 0; i + 1 < stops.length; i++) {
    const [p, q] = [stops[i], stops[i + 1]];
    if (q - p - 2 * LANE_CLEAR < w) continue;
    const c = (p + q) / 2;
    if (best === undefined || Math.abs(c - mid) < Math.abs(best - mid)) best = c;
  }
  return Math.round((best ?? mid) - w / 2);
}

/** Theme-free geometry in the body's own coordinates: the header, `about`
 *  and legend band are set around it by `composeSVG`. */
export function layoutSequence(
  model: SModel, view: SView, flow: SFlow, font: Theme["font"],
): SequenceLayout {
  const fx = (px: number) => Math.round(px * font.scale);
  const order = participantOrder(flow, model);
  // The checker refuses a sequence of an empty flow; this keeps any other
  // caller from a crash on one.
  if (!order.length)
    return { width: 64, height: 64, heads: [], bands: [], lifeTop: 0, lifeBottom: 0, messages: [], legend: [] };

  // heads: sized to their own text, between the two tiers
  const heads: SeqHead[] = order.map((path) => {
    const n: SNode | undefined = model.nodes.get(path);
    const c: SContainer | undefined = model.containers.get(path);
    const label = n?.label ?? c?.label ?? path;
    const subtitle = n?.subtitle;
    const person = !!n?.kinds.includes("person");
    // someone else's system: the node itself, or anything it sits in
    const external = isExternal(path, model);
    const iconRef = c?.attrs["icon"] ?? c?.attrs["glyph"];
    const icon = n?.icon ?? (iconRef?.includes("/") ? { pack: iconRef.split("/")[0], id: iconRef.split("/")[1] } : undefined);
    const textW = Math.max(
      measure(label, fx(13), "500", font.metrics),
      subtitle ? measure(subtitle, fx(11), "400", font.metrics) : 0,
    );
    const w = Math.min(HEAD_MAX_W, Math.max(HEAD_MIN_W, Math.ceil(textW) + HEAD_PAD * 2));
    const lines = titleLines(label, w - HEAD_PAD * 2, fx(13), "500", font.metrics);
    // A person draws every line of its name, as a leaf does: a long name
    // ("Personal Banking Customer") wraps rather than being cut to its first.
    const h = HEAD_PAD + plateH({ person, icon }) + lines.length * 16 + (subtitle ? 14 : 0) + HEAD_PAD;
    return { path, label, subtitle, icon, person, external, x: 0, y: 0, w, h, cx: 0, lines };
  });
  const rowH = Math.max(...heads.map((h) => h.h));

  // columns: heads side by side, with room for each band's padding where the
  // group changes
  const groupIx = order.map((p) => groupOf(p, model));
  const isBand = (g: string) => model.containers.has(g);
  let x = MARGIN;
  heads.forEach((h, i) => {
    const newGroup = i === 0 || groupIx[i] !== groupIx[i - 1];
    if (i > 0) x += newGroup ? HEAD_GAP + (isBand(groupIx[i - 1]) ? BAND_PAD : 0) : HEAD_GAP;
    if (newGroup && isBand(groupIx[i])) x += BAND_PAD;
    h.x = x;
    h.cx = x + Math.round(h.w / 2);
    x += h.w;
  });

  // messages: widen any gap a step's bead and pill do not fit in, narrowest
  // spans first so a long one sees the room the short ones already made. A
  // step to itself sets its unit right of its loop, so it needs the gap to
  // the next lifeline (or the canvas edge, after the last).
  const ix = new Map(order.map((p, i) => [p, i]));
  const steps = flow.steps.map((s, k) => {
    const e = edgeFor(s, model);
    // the step's own label first: one edge walked twice can be two things
    const label = s.label ?? e?.label;
    const subtitle = e?.attrs["subtitle"];
    const pill = label ? pillDims(label, font, subtitle) : undefined;
    const unitW = BEAD + (pill ? BEAD_GAP + pill.w : 0);
    const unitH = Math.max(BEAD, pill?.h ?? 0);
    const a = ix.get(s.from)!, b = ix.get(s.to)!;
    const self = a === b;
    const need = self ? SELF_W + 8 + unitW + LANE_CLEAR : unitW + 24;
    return { s, k, e, label, subtitle, pill, unitW, unitH, need, a, b, self };
  });
  const shift = (from: number, d: number) => {
    for (let i = from; i < heads.length; i++) { heads[i].x += d; heads[i].cx += d; }
  };
  for (const st of [...steps].sort((p, q) => Math.abs(p.a - p.b) - Math.abs(q.a - q.b))) {
    const lo = Math.min(st.a, st.b), hi = st.self ? st.a + 1 : Math.max(st.a, st.b);
    if (hi >= heads.length) continue; // the last lane's loop: the canvas makes room
    // a loop's unit must clear the next head's card too, not just its lifeline
    const have = st.self
      ? heads[hi].x - heads[lo].cx + Math.min(0, heads[hi].cx - heads[hi].x - LANE_CLEAR)
      : heads[hi].cx - heads[lo].cx;
    if (have < st.need) shift(hi, st.need - have);
  }

  const bandTop = TOP;
  const headTop = bandTop + BAND_HEAD;
  // Heads stand on one top line; each lifeline starts under its own card.
  for (const h of heads) h.y = headTop;
  const lifeTop = headTop + rowH;

  // Down the page: each step at least STEP below the last, and further when
  // its pill is tall or the last one looped, so no mark ever touches another.
  const cxs = heads.map((h) => h.cx);
  const span = (st: (typeof steps)[number]) => st.self
    ? { up: Math.max(SELF_H / 2, st.unitH / 2) + 2, down: Math.max(SELF_H / 2, st.unitH / 2) + 2 }
    : { up: 10 + st.unitH, down: 6 };
  const messages: SeqMessage[] = [];
  let y = lifeTop + FIRST_STEP, prevDown = 0;
  steps.forEach((st, k) => {
    const { up, down } = span(st);
    if (k > 0) y = Math.max(y + STEP, y + prevDown + CLEAR + up);
    else y = Math.max(y, lifeTop + CLEAR + up + 10);
    prevDown = down;
    const from = heads[st.a], to = heads[st.b];
    const right = to.cx >= from.cx;
    let ux: number, uy: number;
    if (st.self) {
      ux = from.cx + SELF_W + 8;
      uy = y - Math.round(st.unitH / 2);
    } else {
      ux = unitLeft(st.unitW, from.cx, to.cx, cxs);
      uy = y - 10 - st.unitH;
    }
    const style = (st.e?.attrs["style"] as SeqMessage["style"] | undefined)
      ?? (st.e?.arrow === "~>" ? "dashed" : "solid");
    messages.push({
      n: st.k + 1, from: st.s.from, to: st.s.to, y,
      x1: from.cx, x2: st.self ? from.cx : to.cx + (right ? -1 : 1),
      async: st.e?.arrow === "~>",
      arrow: st.e?.arrow ?? "->",
      style,
      ...(st.e?.color ? { color: st.e.color } : {}),
      ...(st.label ? { label: st.label } : {}),
      ...(st.subtitle ? { subtitle: st.subtitle } : {}),
      ux, uy,
      ...(st.pill ? { pill: st.pill } : {}),
    });
  });
  const lifeBottom = y + prevDown + TAIL - 6;

  // bands: one per system, from its first head to its last, full height
  const bands: SequenceLayout["bands"] = [];
  for (let i = 0; i < heads.length; i++) {
    const g = groupIx[i];
    if (!isBand(g) || (i > 0 && groupIx[i - 1] === g)) continue;
    let j = i;
    while (j + 1 < heads.length && groupIx[j + 1] === g) j++;
    const c = model.containers.get(g)!;
    const members = new Set(heads.slice(i, j + 1).map((h) => h.path));
    const loops = messages.filter((m) => m.from === m.to && members.has(m.from))
      .map((m) => m.ux + BEAD + (m.pill ? BEAD_GAP + m.pill.w : 0) + 8);
    const bx = heads[i].x - BAND_PAD;
    const bw = Math.max(heads[j].x + heads[j].w + BAND_PAD, ...loops) - bx;
    bands.push({ path: g, label: c.label ?? c.name, x: bx, y: bandTop, w: bw, h: lifeBottom + 12 - bandTop });
  }

  const last = heads[heads.length - 1];
  const width = Math.max(
    last.x + last.w + (isBand(groupIx[heads.length - 1]) ? BAND_PAD : 0) + MARGIN,
    ...bands.map((b) => b.x + b.w + MARGIN),
    // a loop's unit, wherever it reaches past everything else
    ...messages.map((m) => m.ux + BEAD + (m.pill ? BEAD_GAP + m.pill.w : 0) + MARGIN),
  );
  const height = lifeBottom + 12 + MARGIN;
  const legend = matchSequenceLegend(view, messages, heads);
  return { width, height, heads, bands, lifeTop, lifeBottom, messages, legend };
}

/** The keys a sequence has marks for: the arrows its steps walk, each drawn
 *  as declared, and the hatch of someone else's system. Vocabulary order, like the
 *  architecture view's (view/legend.ts). */
function sequenceSwatches(messages: SeqMessage[], heads: SeqHead[]): Map<LegendKey, LegendSwatch> {
  const out = new Map<LegendKey, LegendSwatch>();
  if (messages.some((m) => m.arrow === "->")) out.set("->", { kind: "arrow", arrow: "->" });
  if (messages.some((m) => m.arrow === "~>")) out.set("~>", { kind: "arrow", arrow: "~>", style: "dashed" });
  if (messages.some((m) => m.arrow === "<->")) out.set("<->", { kind: "arrow", arrow: "<->" });
  if (messages.some((m) => m.arrow === "--")) out.set("--", { kind: "arrow", arrow: "--" });
  if (heads.some((h) => h.external)) out.set("external", { kind: "external" });
  return out;
}

/** As every view: the entries the author wrote that this drawing has marks
 *  for, in written order. One block pasted into every view still works. */
function matchSequenceLegend(view: SView, messages: SeqMessage[], heads: SeqHead[]): PLegendEntry[] {
  if (!view.legend || !("entries" in view.legend)) return [];
  const drawn = sequenceSwatches(messages, heads);
  return view.legend.entries.flatMap((e) => {
    const swatch = drawn.get(e.key);
    return swatch ? [{ key: e.key, label: e.label, swatch }] : [];
  });
}

/** What a sequence says about itself once laid out: the retired `legend auto`,
 *  in the words the architecture view uses for it (layout/layout.ts). */
export function sequenceDiagnostics(view: SView, lay: SequenceLayout): Diagnostic[] {
  if (!view.legend || !("auto" in view.legend)) return [];
  const keys = [...sequenceSwatches(lay.messages, lay.heads).keys()].map((k) => `\`${k}\``);
  const list = keys.length > 1 ? `${keys.slice(0, -1).join(", ")} and ${keys[keys.length - 1]}` : keys[0];
  return [{
    severity: "warning",
    message: `a legend shows only the entries you write, so \`legend auto\` draws nothing — this view draws ${list}`,
    fix: "write a `legend { }` block with a line for each, saying what it means here, or delete the line",
    loc: view.legend.auto,
  }];
}

// ---- drawing ---------------------------------------------------------------

function headCard(h: SeqHead, rc: RC, dimmed: boolean, L: string[]) {
  const { t } = rc;
  L.push(`<g data-path="${esc(h.path)}" data-kind="${h.person ? "person" : "leaf"}"${dimmed ? ` opacity="${DIM}"` : ""}>`);
  if (h.person) {
    L.push(`<rect x="${h.x}" y="${h.y}" width="${h.w}" height="${h.h}" rx="${R_CARD}" fill="url(#${rc.actorGrad})" filter="url(#${rc.shadow})"/>`);
    if (h.external) L.push(hatched(rc, h.x, h.y, h.w, h.h, R_CARD));
    const cy = h.y + HEAD_PAD + PERSON_R;
    L.push(`<circle cx="${h.cx}" cy="${cy}" r="${PERSON_R}" fill="${t.plate}"/>`);
    if (h.icon)
      L.push(`<g color="${t.muted}"><use href="#${symbolId(h.icon.pack, h.icon.id)}" x="${h.cx - 10}" y="${cy - 10}" width="20" height="20"/></g>`);
  } else {
    L.push(surfaceRect(rc, h.x, h.y, h.w, h.h, R_NODE));
    if (h.external) L.push(hatched(rc, h.x, h.y, h.w, h.h, R_NODE));
    if (h.icon) L.push(iconTile(h.icon, h.cx - PLATE / 2, h.y + HEAD_PAD, rc));
  }
  let ty = h.y + HEAD_PAD + plateH(h) + 12;
  for (const l of h.lines) {
    L.push(`<text x="${h.cx}" y="${ty}" text-anchor="middle" font-size="${rc.fx(13)}" font-weight="500" fill="${t.ink}">${esc(l)}</text>`);
    ty += 16;
  }
  let subCut = false;
  if (h.subtitle) {
    const shown = fit(h.subtitle, h.w - HEAD_PAD * 2, rc.fx(11), "400", rc.fam);
    subCut = shown !== h.subtitle;
    L.push(`<text x="${h.cx}" y="${ty - 2}" text-anchor="middle" font-size="${rc.fx(11)}" fill="${t.faint}">${esc(shown)}</text>`);
  }
  // Whatever the head had to cut, the tooltip carries whole.
  if (titleCut(h.lines, h.label) || subCut)
    L.push(`<title>${esc(subCut ? `${h.label} — ${h.subtitle}` : h.label)}</title>`);
  L.push(`</g>`);
}

const PATTERN = { solid: undefined, dashed: DASHED, dotted: "2 3" } as const;

function message(m: SeqMessage, rc: RC, state: "plain" | "dim" | "current", L: string[]) {
  const { t } = rc;
  // As on the architecture: the narrated step outranks an authored hue, and
  // is heavier, so the eye lands on it.
  const current = state === "current";
  const col = current ? t.accent : m.color ? hueOf(t, m.color) : m.async ? t.asyncEdge : t.edge;
  const w = current ? 2.5 : 1.5;
  const pattern = PATTERN[m.style];
  const dash = pattern ? ` stroke-dasharray="${pattern}"${pattern === DASHED ? DASHED_CAPS : ""}` : "";
  const ends = m.arrow === "--" ? 0 : m.arrow === "<->" ? 2 : 1;
  L.push(`<g data-kind="step" data-step="${m.n}"${state === "dim" ? ` opacity="${DIM}"` : ""}>`);
  if (m.x1 === m.x2) {
    // to itself: out to the right, down, and back in
    const x = m.x1, y = m.y - SELF_H / 2, r = x + SELF_W;
    L.push(`<path d="M ${x} ${y} L ${r} ${y} L ${r} ${y + SELF_H} L ${x + 1} ${y + SELF_H}" fill="none" stroke="${col}" stroke-width="${w}"${dash}/>`);
    if (ends >= 1) L.push(head({ x: x + 1, y: y + SELF_H }, { x: r, y: y + SELF_H }, col, m.async));
    if (ends === 2) L.push(head({ x: x + 1, y }, { x: r, y }, col, m.async));
  } else {
    L.push(`<line x1="${m.x1}" y1="${m.y}" x2="${m.x2}" y2="${m.y}" stroke="${col}" stroke-width="${w}"${dash}/>`);
    if (ends >= 1) L.push(head({ x: m.x2, y: m.y }, { x: m.x1, y: m.y }, col, m.async));
    if (ends === 2) {
      const back = m.x1 + (m.x2 > m.x1 ? 1 : -1);
      L.push(head({ x: back, y: m.y }, { x: m.x2, y: m.y }, col, m.async));
    }
  }
  // the bead and the label read as one unit, set where the layout found room
  const pill = m.pill;
  const unitH = Math.max(BEAD, pill?.h ?? 0);
  const by = m.uy + unitH - BEAD;
  L.push(`<circle cx="${m.ux + BEAD / 2}" cy="${by + BEAD / 2}" r="${BEAD / 2}" fill="${t.accent}"/>`);
  L.push(`<text x="${m.ux + BEAD / 2}" y="${by + BEAD / 2 + 4}" text-anchor="middle" font-size="${rc.fx(10)}" font-weight="500" fill="${t.beadText}">${m.n}</text>`);
  if (pill) {
    const px = m.ux + BEAD + BEAD_GAP, py = m.uy + unitH - pill.h;
    L.push(box(rc, px, py, pill.w, pill.h, 2, t.surface, current ? t.accent : t.border, 1));
    const mx = px + Math.round(pill.w / 2);
    pill.lines.forEach((l, i) =>
      L.push(`<text x="${mx}" y="${py + 13 + i * PILL_LINE}" text-anchor="middle" font-size="${rc.fx(11)}" fill="${t.muted}">${esc(l)}</text>`));
    if (pill.sub)
      L.push(`<text x="${mx}" y="${py + 13 + (pill.lines.length - 1) * PILL_LINE + PILL_SUB_LINE}" text-anchor="middle" font-size="${rc.fx(10)}" fill="${t.faint}">${esc(pill.sub)}</text>`);
    // a cut label keeps its whole words in the tooltip, as on the architecture
    if (pill.cut) L.push(`<title>${esc(m.subtitle ? `${m.label} — ${m.subtitle}` : m.label!)}</title>`);
  }
  L.push(`</g>`);
}

/** Draw a laid-out sequence, in one theme. The page around it is
 *  `composeSVG`'s, exactly as for an architecture view. */
export function renderSequenceSVG(lay: SequenceLayout, t: Theme, opts: SequenceOpts = {}): string {
  const rc = makeRC(t, opts);
  const walking = opts.flowStep !== undefined;
  const step = walking ? Math.min(Math.max(opts.flowStep!, 0), lay.messages.length) : lay.messages.length;
  const reached = new Set<string>();
  for (const m of lay.messages) if (m.n <= step) reached.add(m.from), reached.add(m.to);

  const body: string[] = [];
  for (const b of lay.bands) {
    // over a background a band is the background's own frame fill, as a
    // container frame is in an architecture view
    const fill = rc.background ? rc.background.frame : t.surfaceAlt;
    body.push(`<rect data-path="${esc(b.path)}" data-kind="frame" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8" fill="${fill}" stroke="${t.border}" stroke-width="1"/>`);
    const shown = fit(b.label, b.w - 28, rc.fx(13), "500", rc.fam);
    const tip = shown !== b.label ? `<title>${esc(b.label)}</title>` : "";
    body.push(`<text x="${b.x + 14}" y="${b.y + 24}" font-size="${rc.fx(13)}" font-weight="500" fill="${t.ink}">${esc(shown)}${tip}</text>`);
  }
  for (const h of lay.heads)
    body.push(`<line data-kind="lifeline" x1="${h.cx}" y1="${h.y + h.h}" x2="${h.cx}" y2="${lay.lifeBottom}" stroke="${t.border}" stroke-width="1.5" stroke-dasharray="2 5" stroke-linecap="round"/>`);
  for (const h of lay.heads) headCard(h, rc, walking && !reached.has(h.path), body);
  for (const m of lay.messages)
    message(m, rc, !walking ? "plain" : m.n > step ? "dim" : m.n === step ? "current" : "plain", body);

  return composeSVG(rc, {
    body,
    // nothing in a sequence is cut out of a background: its pills and heads
    // are opaque, and draw over their own wires
    underEnd: body.length,
    bodyW: lay.width, width: lay.width, height: lay.height, padX: 0, padY: 0,
    legend: lay.legend,
    defs: () => {
      const out = [
        def(rc, rc.grad, surfaceGradient(t, rc.grad)),
        ...(lay.heads.some((h) => h.person)
          ? [def(rc, rc.actorGrad, rc.background ? actorGlass(rc.actorGrad, rc.background.dark) : actorGradient(t, rc.actorGrad))]
          : []),
        def(rc, rc.shadow, shadowFilter(t, rc.shadow)),
        ...(lay.heads.some((h) => h.external) ? [def(rc, rc.hatch, hatchPattern(t, rc.hatch))] : []),
      ].filter(Boolean).map((d) => `<defs>${d}</defs>`);
      const syms = iconSymbolDefs(lay.heads.map((h) => h.icon), rc);
      if (syms) out.push(syms);
      return out;
    },
  }, opts);
}
