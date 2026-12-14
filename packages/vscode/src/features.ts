// Editor intelligence, as pure functions over source text. The LSP server
// (src/server.ts) is a thin protocol shell around these — everything that can
// be wrong lives here, where vitest can reach it without a running editor.
import {
  buildProject, renderProject, allPackNames, backgroundList, iconIds, iconMeta, iconTitle, packExists, HUES, LEGEND_KEYS,
  VIEW_TYPES, VIEW_TYPE_SPECS,
  type Diagnostic as CoreDiagnostic,
} from "@squinch/core";

export interface Pos { line: number; character: number }
export interface Range { start: Pos; end: Pos }

export interface FeatureDiagnostic {
  range: Range;
  message: string;
  severity: "error" | "warning";
  /** the diagnostic's prose fix, verbatim from the compiler */
  fix?: string;
  /** the replacement a quick-fix would apply, when the fix names one */
  replacement?: string;
}

export interface Completion {
  label: string;
  kind: "icon" | "path" | "keyword" | "value";
  detail?: string;
  /** text to insert, when it differs from the label */
  insert?: string;
}

export interface Sym {
  name: string;
  detail?: string;
  kind: "system" | "container" | "node" | "view" | "zone" | "flow";
  range: Range;
  children?: Sym[];
}

// ── offsets ⇄ positions ───────────────────────────────────────────────────
export function posAt(src: string, offset: number): Pos {
  const clamped = Math.max(0, Math.min(offset, src.length));
  const before = src.slice(0, clamped);
  const line = before.split("\n").length - 1;
  return { line, character: clamped - (before.lastIndexOf("\n") + 1) };
}
export function offsetAt(src: string, pos: Pos): number {
  const lines = src.split("\n");
  let off = 0;
  for (let i = 0; i < pos.line && i < lines.length; i++) off += lines[i].length + 1;
  return off + pos.character;
}
const rangeOf = (src: string, from: number, to: number): Range => ({
  start: posAt(src, from),
  end: posAt(src, Math.max(to, from + 1)),
});

/** The suggestion inside a `did you mean \`x\`?` fix, if there is one. */
export function replacementIn(fix: string | undefined): string | undefined {
  if (!fix) return undefined;
  const m = /did you mean `([^`]+)`/.exec(fix);
  return m?.[1];
}

function convert(src: string, d: CoreDiagnostic): FeatureDiagnostic {
  return {
    range: rangeOf(src, d.loc.from, d.loc.to),
    message: d.message,
    severity: d.severity,
    fix: d.fix,
    replacement: replacementIn(d.fix),
  };
}

/** Parse/model diagnostics — synchronous, cheap enough for every keystroke. */
export function diagnosticsFor(src: string): FeatureDiagnostic[] {
  return buildProject([{ name: "doc.squinch", src }]).diagnostics.map((d) => convert(src, d));
}

/**
 * Everything `squinch check` would report, including what only surfaces once
 * a view is laid out (zones that overlap, a hint the layout could not give). Deduped by position+message, since one
 * model problem can resurface in several views.
 */
export async function allDiagnosticsFor(src: string): Promise<FeatureDiagnostic[]> {
  const built = buildProject([{ name: "doc.squinch", src }]);
  const out = built.diagnostics.map((d) => convert(src, d));
  if (built.ok) {
    // Every view the interactive export draws, auto views included — what
    // `squinch check` lays out. A system's own `layout { }` takes effect only
    // where that system is opened, and its auto view always opens it; the
    // declared views alone let the editor show a file clean that the export
    // then rejected (gauntlet round 29).
    const views = built.model.views.map((v) => v.name);
    for (const view of views.length ? views : [undefined]) {
      const r = await renderProject([{ name: "doc.squinch", src }], view ? { view } : {});
      for (const d of r.diagnostics) out.push(convert(src, d));
    }
  }
  const seen = new Set<string>();
  return out.filter((d) => {
    const key = `${d.range.start.line}:${d.range.start.character}:${d.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ── block context ─────────────────────────────────────────────────────────
const BLOCK_KEYWORDS = ["view", "layout", "system", "container", "zone", "flow", "fields", "legend"] as const;
export type BlockKind = (typeof BLOCK_KEYWORDS)[number] | "file" | "attrs";

/** Which `{ }` block the offset sits in — innermost last. Brace scanning, not
 *  parsing: completion has to work on text that does not parse yet. */
export function blockStack(src: string, offset: number): BlockKind[] {
  const stack: BlockKind[] = ["file"];
  let inString = false, inComment = false;
  for (let i = 0; i < offset && i < src.length; i++) {
    const ch = src[i];
    if (inComment) { if (ch === "\n") inComment = false; continue; }
    if (inString) { if (ch === '"' || ch === "\n") inString = false; continue; }
    // a block string runs over lines, and its prose may hold a brace
    if (src.startsWith('"""', i)) { const end = src.indexOf('"""', i + 3); if (end < 0 || end + 3 > offset) break; i = end + 2; continue; }
    if (ch === '"') { inString = true; continue; }
    if (ch === "/" && src[i + 1] === "/") { inComment = true; i++; continue; }
    if (ch === "{") {
      // the keyword that opened this block is the last word before it
      const head = src.slice(Math.max(0, i - 200), i);
      const words = head.match(/[a-zA-Z][\w-]*/g) ?? [];
      const kw = [...words].reverse().find((w) => (BLOCK_KEYWORDS as readonly string[]).includes(w));
      const sameLine = head.slice(head.lastIndexOf("\n") + 1);
      const kwOnLine = (sameLine.match(/[a-zA-Z][\w-]*/g) ?? [])
        .some((w) => (BLOCK_KEYWORDS as readonly string[]).includes(w));
      stack.push(kwOnLine && kw ? (kw as BlockKind) : "attrs");
      continue;
    }
    if (ch === "}") { if (stack.length > 1) stack.pop(); continue; }
  }
  return stack;
}

const LEGEND_DETAIL: Record<string, string> = {
  "->": "solid arrows", "~>": "async arrows", "<->": "two-way arrows", "--": "undirected lines",
  aggregated: "nothing (retired: arrows no longer merge into ×n)", external: "hatched (external) nodes", context: "context cards",
};
const TOP_KEYWORDS = ["pack", "person", "system", "container", "zone", "flow", "view", "theme", "background"];
const VIEW_KEYWORDS = [
  "title", "theme", "scope", "only", "include", "exclude", "detail", "expand", "preview", "context",
  "highlight", "color", "show", "legend", "titleblock", "about", "note", "layout",
];
const LAYOUT_KEYWORDS = ["direction", "density", "lines", "rows", "cols", "place", "align", "route", "channel", "wrap"];
/** A container's own `layout { }` arranges its interior: rows/cols/place and
 *  its direction (SPEC §3) — the rest of the layout vocabulary describes a view. */
const CONTAINER_LAYOUT_KEYWORDS = ["rows", "cols", "place", "direction"];
const CONTAINER_KEYWORDS = ["layout"];
const ZONE_KEYWORDS = ["contains", "icon", "label", "color"];

/** Completions for the cursor position. Order is deterministic. */
export function completionsAt(src: string, offset: number): Completion[] {
  const line = src.slice(src.lastIndexOf("\n", Math.max(0, offset - 1)) + 1, offset);
  const stack = blockStack(src, offset);
  const here = stack[stack.length - 1];

  // 0. a `fields { }` line is a name, a type and free words — no keyword, icon
  // or edge target belongs there, and a comma in `enum(a, b)` is not a fan-out.
  // The one thing to complete is the node a `ref` points at.
  if (here === "fields") {
    const ref = /\bref\s+([\w.]*)$/.exec(line);
    return ref ? pathCompletions(src, ref[1]) : [];
  }

  // 0b. a `legend { }` line starts with a key — an arrow, a mark, or a tag the
  // file colours — and the rest of it is a free label. `->` here is a key,
  // never an edge, so this has to run before the edge-target rule.
  if (here === "legend") {
    // inside a label (an odd count of quotes), nothing completes
    if ((line.match(/"/g) ?? []).length % 2) return [];
    const key = /(?:^|[;,]|"\s)\s*([#\w~<>-]*)$/.exec(line);
    if (!key) return [];
    const partial = key[1];
    const tags = [...new Set([...src.matchAll(/\bcolor\s+#([\w-]+)/g)].map((m) => `#${m[1]}`))].sort();
    return [
      ...LEGEND_KEYS.map((k) => ({ label: k, kind: "keyword" as const, detail: LEGEND_DETAIL[k] })),
      ...tags.map((t) => ({ label: t, kind: "value" as const, detail: "a tag this file colours" })),
    ].filter((c) => c.label.startsWith(partial)).map((c) => ({ ...c, insert: c.label.slice(partial.length) }));
  }

  // 1. icon reference: `aws/lam|`
  const iconRef = /(^|[\s=,])([a-zA-Z][\w-]*)\/([\w-]*)$/.exec(line);
  if (iconRef) {
    const [, , pack, partial] = iconRef;
    if (packExists(pack))
      return iconIds(pack)
        .filter((id) => id.startsWith(partial))
        .sort()
        .map((id) => ({
          label: `${pack}/${id}`,
          kind: "icon" as const,
          detail: iconTitle(pack, id),
          insert: id.slice(partial.length),
        }));
    return [];
  }

  // 2. pack prefix at an icon position: `db = a|`
  if (/=\s*[\w-]*$/.test(line)) {
    const partial = (/=\s*([\w-]*)$/.exec(line)?.[1] ?? "");
    return [
      ...allPackNames().filter((p) => p.startsWith(partial)).map((p) => ({
        label: `${p}/`, kind: "value" as const, detail: "icon pack",
        insert: `${p.slice(partial.length)}/`,
      })),
      ...(("box".startsWith(partial)) ? [{ label: "box", kind: "value" as const, detail: "no icon", insert: "box".slice(partial.length) }] : []),
    ];
  }

  // 3. edge target: `api -> |`
  if (/(->|~>|<->|--|,)\s*[\w.]*$/.test(line)) {
    const partial = /([\w.]*)$/.exec(line)?.[1] ?? "";
    return pathCompletions(src, partial);
  }

  // 4. `expand` / `preview` argument: `*` (every container, SPEC §5) or a
  // container path — the two verbs take the same targets at different altitudes
  const verb = /\b(expand|preview)\s+[\w.]*$/.exec(line)?.[1];
  if (here === "view" && verb) {
    const partial = /([\w.]*)$/.exec(line)?.[1] ?? "";
    const starDetail = verb === "expand"
      ? "open every container to leaf depth"
      : "draw every card detailed — its preview children as rows";
    const star: Completion[] = partial === ""
      ? [{ label: "*", kind: "value", detail: starDetail, insert: "*" }]
      : [];
    // `preview` also takes a leaf that has fields (docs/notes/fields.md)
    const { model } = buildProject([{ name: "doc.squinch", src }]);
    const keep = (p: string) => model.containers.has(p) || (verb === "preview" && !!model.nodes.get(p)?.fields?.length);
    return [...star, ...pathCompletions(src, partial, keep)];
  }

  // 4b. `preview: [` inside a leaf's braces names its fields
  const pick = /\bpreview:\s*\[[^\]]*?([\w.]*)$/.exec(line);
  if (here === "attrs" && pick) {
    const { model } = buildProject([{ name: "doc.squinch", src }]);
    const owner = [...model.nodes.values()].find((n) => n.fields && n.loc.from <= offset && offset <= n.loc.to);
    return (owner?.fields ?? [])
      .filter((f) => f.name.startsWith(pick[1]))
      .map((f) => ({ label: f.name, kind: "value" as const, detail: f.type ?? "field", insert: f.name.slice(pick[1].length) }));
  }

  // 4c. a view's `type` — a closed list, each with what it draws
  // (view/types.ts), so the choice is made from the editor, not the docs
  const typeAt = /^\s*type\s+([a-z]*)$/.exec(line);
  if (here === "view" && typeAt)
    return VIEW_TYPES.filter((t) => t.startsWith(typeAt[1]))
      .map((t) => ({ label: t, kind: "value" as const, detail: VIEW_TYPE_SPECS[t].summary, insert: t.slice(typeAt[1].length) }));

  // 4d. `show flow |` names a declared flow — the one thing a sequence view
  // cannot do without
  const flowAt = /\bshow\s+flow\s+([\w-]*)$/.exec(line);
  if (here === "view" && flowAt) {
    const { model } = buildProject([{ name: "doc.squinch", src }]);
    return model.flows.filter((f) => f.id.startsWith(flowAt[1])).map((f) => ({
      label: f.id, kind: "value" as const,
      detail: `${f.label ? `${f.label} · ` : ""}${f.steps.length} step${f.steps.length === 1 ? "" : "s"}`,
      insert: f.id.slice(flowAt[1].length),
    }));
  }

  // 5. a hue, after `color:` on any element or `color #tag` in a view — the
  // one closed value list the attr grammar has, so it is worth completing
  const hueAt = /\bcolor(?::|\s+#[\w-]+)\s+([a-z]*)$/.exec(line);
  if (hueAt)
    return HUES.filter((h) => h.startsWith(hueAt[1]))
      .map((h) => ({ label: h, kind: "value" as const, detail: "hue", insert: h.slice(hueAt[1].length) }));

  // 6. keywords by block
  const partial = /([a-zA-Z][\w-]*)?$/.exec(line)?.[1] ?? "";
  const outer = stack[stack.length - 2];
  const pool =
    here === "layout" ? (outer === "system" || outer === "container" ? CONTAINER_LAYOUT_KEYWORDS : LAYOUT_KEYWORDS) :
    here === "view" ? VIEW_KEYWORDS :
    here === "zone" ? ZONE_KEYWORDS :
    here === "system" || here === "container" ? CONTAINER_KEYWORDS :
    here === "file" ? TOP_KEYWORDS : [];
  const words: Completion[] = pool
    .filter((k) => k.startsWith(partial))
    .map((k) => ({ label: k, kind: "keyword" as const, insert: k.slice(partial.length) }));
  // `type` — a statement like the rest, listed with its values so the choice
  // is made from the editor
  if (here === "view" && "type".startsWith(partial))
    words.push({ label: "type", kind: "keyword", detail: `which drawing — ${VIEW_TYPES.join(" | ")}`, insert: "type ".slice(partial.length) });
  return words;
}

function pathCompletions(src: string, partial: string, keep?: (path: string) => boolean): Completion[] {
  const { model } = buildProject([{ name: "doc.squinch", src }]);
  const all = [
    ...[...model.containers.keys()].map((p) => ({ p, detail: "container" })),
    ...[...model.nodes.keys()].map((p) => {
      const n = model.nodes.get(p);
      const fields = n?.fields?.length;
      return { p, detail: `${n?.label ?? "node"}${fields ? ` · ${fields} field${fields === 1 ? "" : "s"}` : ""}` };
    }),
  ].filter(({ p }) => !keep || keep(p));
  const out: Completion[] = [];
  for (const { p, detail } of all) {
    const short = p.split(".").pop()!;
    if (p.startsWith(partial)) out.push({ label: p, kind: "path", detail, insert: p.slice(partial.length) });
    else if (short.startsWith(partial) && !p.includes(".") === false)
      out.push({ label: short, kind: "path", detail: `${detail} — ${p}`, insert: short.slice(partial.length) });
  }
  return out;
}

/** Hover markdown for the token under the cursor. */
export function hoverAt(src: string, offset: number): { markdown: string; range: Range } | undefined {
  const isWord = (c: string) => /[\w.\-/]/.test(c);
  let from = offset, to = offset;
  while (from > 0 && isWord(src[from - 1])) from--;
  while (to < src.length && isWord(src[to])) to++;
  const token = src.slice(from, to);
  if (!token) return undefined;
  const range = rangeOf(src, from, to);

  if (token.includes("/")) {
    const [pack, id] = token.split("/");
    if (iconMeta(pack, id))
      return { markdown: `**${iconTitle(pack, id) ?? id}**\n\npack \`${pack}\``, range };
  }
  const { model } = buildProject([{ name: "doc.squinch", src }]);
  const hit =
    model.nodes.get(token) ?? model.containers.get(token) ??
    [...model.nodes.values()].find((n) => n.name === token) ??
    [...model.containers.values()].find((c) => c.name === token);
  if (!hit) return undefined;
  const label = "label" in hit ? hit.label : undefined;
  const desc = "description" in hit ? hit.description : hit.attrs?.["description"];
  const subtitle = "subtitle" in hit ? hit.subtitle : undefined;
  const tags = hit.tags?.length ? `\n\ntags: ${hit.tags.map((t) => `#${t}`).join(" ")}` : "";
  // a schema's size, and where to see it drawn (docs/notes/fields.md)
  const nf = "fields" in hit ? hit.fields?.length : undefined;
  const fields = nf ? `\n\n${nf} field${nf === 1 ? "" : "s"} — drawn in a view scoped to its container, or under \`preview\`` : "";
  return {
    markdown: `**${label ?? hit.name}**${subtitle ? ` — ${subtitle}` : ""}\n\n\`${hit.path}\`${desc ? `\n\n${desc}` : ""}${tags}${fields}`,
    range,
  };
}

/** Outline: systems and their children, then views, zones, flows. */
export function symbolsOf(src: string): Sym[] {
  const { model } = buildProject([{ name: "doc.squinch", src }]);
  const symOf = (path: string): Sym | undefined => {
    const c = model.containers.get(path);
    if (c)
      return {
        name: c.name,
        detail: c.label,
        kind: c.kind,
        range: rangeOf(src, c.loc.from, c.loc.to),
        children: c.children.map(symOf).filter((s): s is Sym => !!s),
      };
    const n = model.nodes.get(path);
    if (n)
      return {
        name: n.name, detail: n.label, kind: "node",
        range: rangeOf(src, n.loc.from, n.loc.to),
      };
    return undefined;
  };
  const roots = [...model.containers.values()].filter((c) => !c.path.includes("."));
  const looseNodes = [...model.nodes.values()].filter((n) => !n.path.includes("."));
  return [
    ...roots.map((c) => symOf(c.path)).filter((s): s is Sym => !!s),
    ...looseNodes.map((n) => symOf(n.path)).filter((s): s is Sym => !!s),
    ...model.zones.map((z) => ({
      name: z.id, detail: z.label ?? z.kind, kind: "zone" as const,
      range: rangeOf(src, z.loc.from, z.loc.to),
    })),
    ...model.flows.map((f) => ({
      name: f.id, detail: f.label ?? `${f.steps.length} steps`, kind: "flow" as const,
      range: rangeOf(src, f.loc.from, f.loc.to),
    })),
    ...model.views.filter((v) => !v.auto).map((v) => ({
      name: v.name, detail: v.title, kind: "view" as const,
      range: rangeOf(src, v.loc.from, v.loc.to),
    })),
  ];
}

/**
 * HTML-escape a value interpolated into the preview webview. The panel runs with
 * `enableScripts: true` and inlines both the rendered SVG and user-authored view
 * names, so nothing user-derived goes in raw. Lives here rather than beside the
 * webview because everything in this file is pure and therefore testable —
 * `extension.ts` cannot be imported outside an extension host.
 */
export function esc(s: string): string {
  return s.replace(/[<>&"']/g, (c) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * The background the preview asks for, from the `squinch.preview.background`
 * setting: `file` (or anything unknown, such as a name a later release
 * dropped) leaves it to the file; `none` and a name override it.
 */
export function previewBackground(setting: string | undefined): string | undefined {
  if (setting === "none") return "none";
  return backgroundList().some((b) => b.name === setting) ? setting : undefined;
}
