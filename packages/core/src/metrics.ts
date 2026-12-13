// Text measurement from the committed metrics table ONLY (non-negotiable:
// layout never asks the environment how wide text is). Browser-safe.
import { METRICS } from "./metrics.generated.js";

/** Families the metrics table carries. `inter` is the document face; `mono`
 *  is IBM Plex Mono, used only where digits must line up in a chip segment. */
export type FontFamily = "inter" | "mono";
/** Weights the table carries. Not every family has every weight — mono ships
 *  400 alone — and asking for a missing one is a programming error, so the
 *  lookup below throws rather than silently measuring the wrong face. */
export type FontWeight = "400" | "500" | "600";

/** Can the bundled subset actually draw this character? `measure` answers a
 *  different question — it falls back to an average advance so layout never
 *  breaks — and the gap between the two is where a glyph goes missing from a
 *  render without anything failing. Space is drawable by definition. */
export function drawable(ch: string): boolean {
  return ch === " " || ch in METRICS.inter["400"]!.advances;
}

export function measure(
  text: string,
  sizePx: number,
  weight: FontWeight = "500",
  family: FontFamily = "inter",
): number {
  const m = METRICS[family]?.[weight];
  if (!m) throw new Error(`no metrics for ${family} ${weight} — regenerate with gen-metrics`);
  let em = 0;
  for (const ch of text) em += m.advances[ch] ?? m.fallback;
  return em * sizePx;
}

export function fit(
  text: string,
  maxPx: number,
  sizePx: number,
  weight: FontWeight = "500",
  family: FontFamily = "inter",
): string {
  if (measure(text, sizePx, weight, family) <= maxPx) return text;
  let s = text;
  while (s.length > 1 && measure(s + "…", sizePx, weight, family) > maxPx) s = s.slice(0, -1);
  return s.trimEnd() + "…";
}

/** A title on one line, or on two when it is wider than the box: broken at the
 *  last space or identifier separator that fits (`_ - . / :`, or before `(`),
 *  with the second line ellipsized if it still runs over. A name with nowhere
 *  to break stays on one line and is ellipsized. */
export function titleLines(
  text: string,
  maxPx: number,
  sizePx: number,
  weight: FontWeight = "500",
  family: FontFamily = "inter",
): string[] {
  if (measure(text, sizePx, weight, family) <= maxPx) return [text];
  let at = 0;
  for (let i = 1; i < text.length; i++) {
    if (!/[\s_\-./:]/.test(text[i - 1]) && text[i] !== "(") continue;
    if (measure(text.slice(0, i).trimEnd(), sizePx, weight, family) <= maxPx) at = i;
  }
  if (!at) return [fit(text, maxPx, sizePx, weight, family)];
  return [text.slice(0, at).trimEnd(), fit(text.slice(at).trimStart(), maxPx, sizePx, weight, family)];
}

/** Whether `titleLines` had to cut `text`. Not a comparison of the joined lines:
 *  a line broken at `_` has no space to put back. */
export function titleCut(lines: string[], text: string): boolean {
  return lines[lines.length - 1].endsWith("…") && !text.endsWith("…");
}

/** Text room at each kind's widest tier, for the check that warns when a label
 *  will really be cut. `test/long-labels.test.ts` holds them to what the renderer
 *  draws: a leaf or person is 320 less its plate and padding (a person's disc
 *  sits in the plate's column), a card 320 less its plate, inset and glyph
 *  chip. */
export const WIDEST_TITLE_ROOM = { leaf: 244, person: 244, card: 202 } as const;

/** Whether a label survives its kind's widest box: two lines for a leaf or
 *  person, one for a card. */
export function labelFits(label: string, kind: keyof typeof WIDEST_TITLE_ROOM): boolean {
  if (kind === "card") return measure(label, 15, "500") <= WIDEST_TITLE_ROOM.card;
  return !titleCut(titleLines(label, WIDEST_TITLE_ROOM[kind], 13), label);
}

/** Text room in an edge label at its widest: the 240px pill less its 12px of
 *  padding. A label wider than this wraps, a subtitle is cut. */
export const PILL_TEXT_W = 228;
/** A label on one line while it fits, else on two broken at the space that
 *  makes them most even (a long label reads as a block, not a full line and a
 *  stray word), and only then cut — `titleLines`' break, the tail ellipsized.
 *  `cut` says it was. Edge labels and view titles both set this way. */
export function balancedLines(
  text: string, maxPx: number, sizePx: number, weight: FontWeight = "400", family: FontFamily = "inter",
): { lines: string[]; cut: boolean } {
  const w = (t: string) => measure(t, sizePx, weight, family);
  if (w(text) <= maxPx) return { lines: [text], cut: false };
  let best: [string, string] | undefined, widest = Infinity;
  for (let i = text.indexOf(" "); i >= 0; i = text.indexOf(" ", i + 1)) {
    const a = text.slice(0, i).trimEnd(), b = text.slice(i + 1).trimStart();
    const m = Math.max(w(a), w(b));
    if (a && b && m <= maxPx && m < widest) { best = [a, b]; widest = m; }
  }
  if (best) return { lines: best, cut: false };
  const lines = titleLines(text, maxPx, sizePx, weight, family);
  return { lines, cut: titleCut(lines, text) };
}

/** Prose wrapped word by word into at most `maxLines` lines of `maxPx`, the
 *  last ellipsized when the text runs past them. `cut` says it was. */
export function wrapLines(
  text: string, maxPx: number, sizePx: number, maxLines: number, weight: FontWeight = "400", family: FontFamily = "inter",
): { lines: string[]; cut: boolean } {
  const w = (t: string) => measure(t, sizePx, weight, family);
  const words = text.split(/\s+/).filter(Boolean), lines: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const next = cur ? cur + " " + words[i] : words[i];
    if (w(next) <= maxPx || !cur) { cur = next; continue; }
    lines.push(cur); cur = words[i];
    if (lines.length === maxLines) {
      const rest = [lines.pop()!, ...words.slice(i)].join(" ");
      lines.push(fit(rest, maxPx, sizePx, weight, family));
      return { lines, cut: true };
    }
  }
  if (cur) lines.push(cur);
  const last = lines[lines.length - 1];
  if (lines.length && w(last) > maxPx) { lines[lines.length - 1] = fit(last, maxPx, sizePx, weight, family); return { lines, cut: true }; }
  return { lines, cut: false };
}

/** An edge label's lines: `balancedLines` in the pill's text room at 11px. */
export function pillLines(
  text: string, sizePx: number, family: FontFamily = "inter", maxPx: number = PILL_TEXT_W,
): { lines: string[]; cut: boolean } {
  return balancedLines(text, maxPx, sizePx, "400", family);
}

/** A view title's widest line: the canvas widens this far for a title before
 *  the title takes a second line. */
export const VIEW_TITLE_W = 600;

/** The measure a view title (or the titleblock's subtitle) is set at over a
 *  body `bodyW` wide: the body's width less the header's margins, else as
 *  much as the text needs up to `VIEW_TITLE_W` — a narrow diagram's canvas
 *  widens that far for it. */
export function headerRoom(
  text: string, sizePx: number, weight: FontWeight, bodyW: number, family: FontFamily = "inter",
): number {
  return Math.max(bodyW - 36, Math.min(Math.ceil(measure(text, sizePx, weight, family)), VIEW_TITLE_W));
}

/** Whether a view title is cut over a body `bodyW` wide: two lines of 19px
 *  semibold at its `headerRoom`. Measured off the finished layout, so the
 *  warning is exact: a wide diagram gives its title more than 600. */
export function viewTitleCut(title: string, bodyW: number, scale = 1, family: FontFamily = "inter"): boolean {
  const px = Math.round(19 * scale);
  return balancedLines(title, headerRoom(title, px, "600", bodyW, family), px, "600", family).cut;
}

/** Whether a titleblock's `subtitle:` is cut: one line of 11.5px (drawn at
 *  the rounded size) at its `headerRoom`. */
export function viewSubtitleCut(subtitle: string, bodyW: number, scale = 1, family: FontFamily = "inter"): boolean {
  const px = Math.round(11.5 * scale);
  return measure(subtitle, px, "400", family) > headerRoom(subtitle, px, "400", bodyW, family);
}

/** Whether an edge label draws whole: two lines of an edge pill at 11px. */
export function edgeLabelFits(label: string): boolean {
  return !pillLines(label, 11).cut;
}

/** Whether an edge subtitle draws whole: one line of an edge pill at 10px. */
export function edgeSubtitleFits(subtitle: string): boolean {
  return measure(subtitle, 10, "400") <= PILL_TEXT_W;
}

/** Greedy word-wrap against the committed metrics tables, ellipsizing the last
 *  line — for one-face text drawn in a fixed number of lines. Prose (a note,
 *  a view's `about`) is never cut and wraps in `prose.ts` instead; it moved
 *  there when notes gained formatting. */
export function wrapText(
  text: string, maxPx: number, sizePx: number, fam: FontFamily, maxLines: number,
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const attempt = cur ? `${cur} ${w}` : w;
    if (measure(attempt, sizePx, "400", fam) <= maxPx) cur = attempt;
    else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (lines.length < maxLines) lines.push(cur);
  const consumed = lines.join(" ").length;
  if (consumed < text.length) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = fit(`${last}${text.slice(consumed)}`, maxPx, sizePx, "400", fam);
  }
  return lines;
}
