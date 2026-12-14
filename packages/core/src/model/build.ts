// Lezer trees → semantic model + diagnostics. Every diagnostic follows SPEC §9:
// location + problem + likely fix. A project is one or more files merging into a
// single model namespace: declarations are collected per file, resolution runs
// across all of them (SPEC §2 "Projects").
import type { SyntaxNode } from "@lezer/common";
import { drawable, edgeLabelFits, edgeSubtitleFits, labelFits } from "../metrics.js";
import { cardTagline, CARD_MAX_W } from "../layout/sizes.js";
// @ts-ignore generated
import { parser } from "../grammar/parser.js";
import { iconExists, packExists, iconIds, allPackNames } from "./packs.js";

/** Words an author reaches for instead of a legend key — today's legend
 *  labels (`sync`, `async`) first among them. */
const LEGEND_ALIASES: Record<string, string> = {
  sync: "->", request: "->", call: "->",
  async: "~>", event: "~>", events: "~>",
  "two-way": "<->", bidirectional: "<->", both: "<->",
  undirected: "--", line: "--",
  "third-party": "external", outside: "external",
};

/** What to say about an icon id nothing is one typo from: the real ids that
 *  carry the same word — in the pack that was asked first, then the others —
 *  and the search command for the rest. Round 34: `sys/download` and
 *  `sys/upload` were guessed, the fix was "run a search", and the answer
 *  (`sys/hard-drive-download`) was one command away instead of in the error. */
function searchHint(pack: string, id: string): string {
  const words = id.split("-").filter((w) => w.length > 2);
  const hit = (cand: string) => cand.includes(id) || words.some((w) => cand.split("-").includes(w));
  const near: string[] = [];
  for (const p of [pack, ...allPackNames().filter((x) => x !== pack).sort()])
    for (const cand of iconIds(p)) if (near.length < 3 && hit(cand)) near.push(`\`${p}/${cand}\``);
  const search = `run \`squinch icons search ${id}\``;
  return near.length ? `closest: ${near.join(", ")} — or ${search}` : search;
}
import { suggest } from "./suggest.js";
import { normalizeFiles, unquote } from "./source.js";
import { parseProse } from "../prose.js";
import { noteBox, NOTE_LINES } from "../layout/sizes.js";
import { themes } from "../themes/index.js";
import { backgroundNames, findBackground, NO_BACKGROUND, unknownBackground } from "../backgrounds/index.js";
import type {
  ArrowKind, BuildResult, Diagnostic, Hue, Loc, RelPos, SContainer, SEdge, SField, SModel, SNode, SNote, SView, Side, SFlow, SZone, ZoneKind, ZoneLabelPos,
} from "./types.js";
import { ZONE_KINDS, HUES, EDGE_STYLES, EDGE_ANIMATE, EDGE_MARKS, MARKS_ONE, PREVIEW_MAX, PREVIEW_FIELDS_PICK_MAX, LEGEND_KEYS } from "./types.js";
import type { EdgeMark, LegendEntry, LegendKey } from "./types.js";

import { resolveView } from "../view/resolve.js";
import {
  C4_LEVELS, DEFAULT_VIEW_TYPE, VIEW_TYPES, VIEW_TYPE_SPECS, draws, hasAltitude, isViewType,
  type ViewStatement, type ViewType,
} from "../view/types.js";

export interface ProjectFile {
  name: string;
  src: string;
}

interface Ctx {
  name: string;
  src: string;
  text: (n: SyntaxNode) => string;
  /** A string's text, on one line: a block string's line breaks read as
   *  spaces, because everything but prose is drawn on one line. */
  str: (n: SyntaxNode) => string;
  /** A string's text with its lines kept — for prose (`about`, a note). */
  prose: (n: SyntaxNode) => string;
  loc: (n: SyntaxNode) => Loc;
}

export function buildModel(src: string): BuildResult {
  return buildProject([{ name: "input", src }]);
}

/** Every author-written string that reaches the SVG as text, with where to
 *  point when something is wrong with it. Labels, descriptions, taglines,
 *  titles and titleblock values all render verbatim; ids never do. */
function textsInModel(model: SModel): [string, string, Loc, string | undefined][] {
  const out: [string, string, Loc, string | undefined][] = [];
  for (const n of model.nodes.values()) {
    out.push([`label \`${n.name}\``, n.label, n.loc, n.file]);
    if (n.description) out.push([`description of \`${n.name}\``, n.description, n.loc, n.file]);
    if (n.subtitle) out.push([`subtitle of \`${n.name}\``, n.subtitle, n.loc, n.file]);
    for (const f of n.fields ?? []) {
      out.push([`field \`${f.name}\` of \`${n.name}\``, f.name, f.loc, n.file]);
      if (f.type) out.push([`type of field \`${f.name}\``, f.type, f.loc, n.file]);
      if (f.caption) out.push([`caption of field \`${f.name}\``, f.caption, f.loc, n.file]);
    }
  }
  for (const c of model.containers.values()) {
    if (c.label) out.push([`label \`${c.name}\``, c.label, c.loc, c.file]);
    const d = c.attrs["description"];
    if (d) out.push([`description of \`${c.name}\``, d, c.loc, c.file]);
  }
  for (const e of model.edges) {
    if (e.label) out.push([`edge label`, e.label, e.loc, e.file]);
    if (e.attrs.subtitle) out.push([`edge subtitle`, e.attrs.subtitle, e.loc, e.file]);
  }
  for (const z of model.zones) {
    if (z.label) out.push([`zone \`${z.id}\``, z.label, z.loc, z.file]);
    if (z.detail) out.push([`detail of zone \`${z.id}\``, z.detail, z.loc, z.file]);
  }
  for (const v of model.views) {
    if (v.title) out.push([`title of view \`${v.name}\``, v.title, v.loc, v.file]);
    for (const [k, val] of Object.entries(v.titleblock ?? {}))
      out.push([`titleblock \`${k}\``, val, v.loc, v.file]);
    for (const note of v.notes) out.push([`note`, note.text, v.loc, v.file]);
    if (v.about) out.push([`\`about\` of view \`${v.name}\``, v.about, v.loc, v.file]);
  }
  return out;
}

export function buildProject(input: ProjectFile[]): BuildResult {
  // LF space from here down: every Loc, label and description a caller gets
  // back is measured against normalized source (see model/source.ts).
  const files = normalizeFiles(input);
  const diagnostics: Diagnostic[] = [];
  const model: SModel = {
    packs: [],
    nodes: new Map(),
    containers: new Map(),
    edges: [],
    zones: [],
    flows: [],
    views: [],
  };

  const makeCtx = (name: string, src: string): Ctx => ({
    name,
    src,
    text: (n) => src.slice(n.from, n.to),
    str: (n) => unquote(src.slice(n.from, n.to)).replace(/\s*\n\s*/g, " "),
    prose: (n) => unquote(src.slice(n.from, n.to)),
    loc: (n) => {
      const before = src.slice(0, n.from);
      return {
        from: n.from,
        to: n.to,
        line: before.split("\n").length,
        col: n.from - before.lastIndexOf("\n"),
      };
    },
  });
  const error = (ctx: Ctx, at: SyntaxNode | Loc, message: string, fix?: string) =>
    diagnostics.push({
      severity: "error", message, fix, file: ctx.name,
      loc: "from" in at && "line" in at ? (at as Loc) : ctx.loc(at as SyntaxNode),
    });
  /** Prose (`about`, a note) takes a closed set of formatting (`prose.ts`).
   *  What falls outside it is drawn as typed — say so, rather than let a
   *  reader find the asterisks. */
  const checkProse = (ctx: Ctx, at: SyntaxNode, text: string, where: string) => {
    const p = parseProse(text);
    if (p.unsupported.length)
      warn(ctx, at, `${where} uses ${p.unsupported.join(" and ")}, which squinch draws as typed`,
        "prose takes **bold**, `code`, [text](https://…) links, `- ` bullets and a blank line between paragraphs");
    for (const url of p.badLinks)
      warn(ctx, at, `the link to \`${url}\` in ${where} is drawn as text`,
        "a link takes an absolute http or https URL: [text](https://…)");
  };
  const warn = (ctx: Ctx, at: SyntaxNode | Loc, message: string, fix?: string) =>
    diagnostics.push({
      severity: "warning", message, fix, file: ctx.name,
      loc: "from" in at && "line" in at ? (at as Loc) : ctx.loc(at as SyntaxNode),
    });

  /** A view's `legend` (SPEC §5): the author's key, one line per mark. What a
   *  view draws decides which entries show (`view/legend.ts`); everything that
   *  can be known from the source alone is checked here. */
  // `aggregated` still parses, to say it is retired, but is offered to nobody
  const liveLegendKeys = LEGEND_KEYS.filter((k) => k !== "aggregated");
  const legendKeys = `${liveLegendKeys.join(" ")} #tag`;
  const unknownLegendKey = (raw: string): [string, string] => {
    const alias = LEGEND_ALIASES[raw.toLowerCase()];
    if (alias) return [`unknown legend key \`${raw}\` — did you mean \`${alias}\`?`, `keys: ${legendKeys}`];
    if ((ZONE_KINDS as readonly string[]).includes(raw) || raw === "zone" || raw === "flow")
      return [`\`${raw}\` is not a legend key — zones and flows name themselves on the drawing`, `keys: ${legendKeys}`];
    if ((HUES as readonly string[]).includes(raw))
      return [`\`${raw}\` is not a legend key — a colour means something only through a tag`,
        `tag what it marks, colour the tag in the view (\`color #tag ${raw}\`) and key \`#tag\``];
    const s = suggest(raw, [...liveLegendKeys]);
    return [`unknown legend key \`${raw}\`${s ? ` — did you mean \`${s}\`?` : ""}`, `keys: ${legendKeys}`];
  };
  const readLegend = (ctx: Ctx, body: SyntaxNode, view: SView) => {
    const stmts = body.getChildren("LegendStmt");
    // a second statement used to be ignored without a word
    for (const extra of stmts.slice(1))
      error(ctx, extra, "a view takes one `legend` — this is the second",
        "move its entries into the first `legend { }` and delete this one");
    const stmt = stmts[0];
    if (!stmt) return;
    if (stmt.getChild("off")) {
      warn(ctx, stmt, "`legend off` does nothing — a view has no legend unless it writes one", "delete the line");
      return;
    }
    const block = stmt.getChild("LegendBlock");
    if (!block) { view.legend = { auto: ctx.loc(stmt) }; return; }
    const items = block.getChildren("LegendItem");
    if (!items.length) {
      error(ctx, stmt, "this `legend { }` is empty",
        `write a line for each mark to explain — a key, then what it means here in quotes (keys: ${legendKeys}) — or delete the line`);
      return;
    }
    const entries: LegendEntry[] = [];
    for (const it of items) {
      const keyNode = it.firstChild!;
      const raw = ctx.text(keyNode);
      let key: LegendKey;
      if (keyNode.name === "Arrow" || keyNode.name === "Tag") key = raw as LegendKey;
      else if ((LEGEND_KEYS as readonly string[]).includes(raw)) key = raw as LegendKey;
      else { const [m, f] = unknownLegendKey(raw); error(ctx, keyNode, m, f); continue; }
      // Retired when lifted edges stopped merging into a ×n pill: nothing is
      // drawn for it, so the line would be dropped in silence.
      if (key === "aggregated") {
        warn(ctx, it, "`aggregated` no longer marks anything — lifted edges keep their own labels",
          "delete this line");
        continue;
      }
      const labelNode = it.getChild("String");
      const label = labelNode ? ctx.str(labelNode) : "";
      if (!label.trim()) {
        error(ctx, it, `\`${raw}\` needs a label — what does it mean in this view?`,
          "write it after the key, in quotes — a legend says what a mark means, and nothing is labelled for you");
        continue;
      }
      if (entries.some((e) => e.key === key)) {
        error(ctx, it, `\`${raw}\` is in this legend twice`, "keep one line for it");
        continue;
      }
      entries.push({ key, label, loc: ctx.loc(it) });
    }
    view.legend = { entries, loc: ctx.loc(stmt) };
  };

  /**
   * A declared theme name is static — it can be checked the moment the model is
   * built. It used to be validated only inside `render`, and `check` renders
   * every view with an explicit `light`, so a typo'd `theme` passed `check`
   * with "1 file(s) OK" and then failed the very next `render`. For a tool
   * whose loop is check-then-render, check has to be the authority.
   */
  /** A background name is static too, and checked here for the same reason
   *  as a theme: so `check` catches the typo, not the first render. */
  const checkBackground = (ctx: Ctx, at: SyntaxNode, name: string) => {
    if (findBackground(name)) return;
    // `none` is what a host passes to turn a file's background off (the
    // playground's picker, the editor's setting). In a source it has nothing
    // to turn off: a file with no `background` line already draws none.
    if (name === NO_BACKGROUND)
      return error(ctx, at, "`background none` sets nothing — a file with no `background` line already draws on the flat canvas",
        "delete this line");
    const d = unknownBackground(name);
    error(ctx, at, d.message, d.fix);
  };
  // Which file set the project's background, so a second file disagreeing
  // can be told where the first one is. Theme is last-file-wins; a
  // background is not, because two files asking for two backgrounds is a
  // contradiction the check should name rather than settle by file order.
  let fileBackgroundIn: string | undefined;
  const checkTheme = (ctx: Ctx, at: SyntaxNode, name: string) => {
    if (name in themes) return;
    const s = suggest(name, Object.keys(themes));
    error(ctx, at, `unknown theme \`${name}\``,
      s ? `did you mean \`${s}\`?` : `themes: ${Object.keys(themes).join(" | ")}`);
  };

  /**
   * `color:` takes one of the nine hue words and nothing else. Hex is refused
   * with its own message rather than a did-you-mean: it is not a typo, it is
   * the one thing the vocabulary exists to keep out (a literal cannot be right
   * on both canvases, and the adaptive merge swaps tokens, not values).
   */
  const checkHue = (ctx: Ctx, at: SyntaxNode, value: string): Hue | undefined => {
    if ((HUES as readonly string[]).includes(value)) return value as Hue;
    if (/^(#|rgb|hsl)/i.test(value))
      error(ctx, at, `\`color\` takes a hue, never hex`, `one of: ${HUES.join(" | ")}`);
    else {
      const s = suggest(value, [...HUES]);
      error(ctx, at, `unknown color \`${value}\``,
        s ? `did you mean \`${s}\`?` : `one of: ${HUES.join(" | ")}`);
    }
    return undefined;
  };
  /**
   * A `link:` reaches the SVG as an `href`, and exported SVGs never carry JS, so
   * this allows http(s) and nothing else. A regex rather than `new URL()`: that
   * accepts `java\tscript:` and rewrites hosts, and a render must not depend on
   * whichever URL parser the host has. `user@` is refused because it makes
   * `https://good.example@evil.example` read as the wrong site.
   */
  const checkLink = (ctx: Ctx, at: SyntaxNode, value: string): string | undefined => {
    if (/^[\x21-\x7e]+$/.test(value) && /^https?:\/\/[^\\/?#@]+(?:[/?#][^\\]*)?$/i.test(value)) return value;
    error(ctx, at, `\`link\` must be an http or https URL, not \`${value}\``,
      `write it in quotes as "https://example.com/runbook": plain ASCII, no backslashes, nothing before an @ in the host`);
    return undefined;
  };

  const attrsOf = (ctx: Ctx, block: SyntaxNode | null) => {
    const attrs: Record<string, string> = {};
    const tags: string[] = [];
    let description: string | undefined;
    if (block)
      for (const a of block.getChildren("Attr")) {
        // Both halves are optional in a *partial* parse, which is the state the
        // editor is in for most of the time anyone is typing: `tags:` with the
        // value not written yet leaves an Attr with no Value, and `tags` with
        // no colon leaves one with no Ident. Asserting either non-null threw
        // `Cannot read properties of null`, killing the build — and with it the
        // language server, on a keystroke. Same class as the round-4 crash on
        // `scope`/`title`/`theme`; this pair was missed because nothing had
        // ever fed the builder a half-written attribute.
        const identNode = a.getChild("Ident");
        const v = a.getChild("Value");
        if (!identNode || !v) continue;
        const key = ctx.text(identNode);
        const tagNodes = v.getChildren("Tag");
        if (tagNodes.length) {
          // Only `tags:` collects. This used to key off the *value* having Tag
          // children, so `owner: #team` silently tagged the node — forgiving of
          // a typo'd key, but an accidental tag is a lie in every tag lens.
          if (key === "tags") {
            tags.push(...tagNodes.map((t) => ctx.text(t).slice(1)));
          } else {
            const list = tagNodes.map((t) => ctx.text(t)).join(" ");
            error(ctx, a, `\`${key}\` has a tag value — tags live in \`tags:\``,
              `write \`tags: ${list}\`, or quote it if \`${key}\` really means the text \`"${list}"\``);
          }
        }
        else if (key === "description") {
          if (description !== undefined)
            warn(ctx, a, `\`description\` appears twice — the second wins`,
              `keep one`);
          description = v.getChild("String") ? ctx.str(v.getChild("String")!) : ctx.text(v);
        } else {
          if (key in attrs)
            warn(ctx, a, `\`${key}\` appears twice — the second wins`,
              `keep one`);
          attrs[key] = v.getChild("String") ? ctx.str(v.getChild("String")!) : ctx.text(v);
        }
      }
    return { attrs, tags, description };
  };

  /** `ref <path>` on a field, resolved in phase B once every node exists —
   *  the order edges are resolved in, for the same reason. */
  const rawFieldRefs: { field: SField; text: string; scope: string; at: SyntaxNode; ctx: Ctx }[] = [];

  /**
   * A leaf's `fields { }` (docs/notes/fields.md). The grammar hands over a name
   * and a run of words per line; this assigns the roles. The first word is the
   * type — brackets and all, so `numeric(10,2)` and `array<map<k, v>>` are one
   * type — and a string in that place is a quoted type. After it: `ref <path>`
   * is a reference, a later string the caption, a `#tag` a tag, and every other
   * word a marker, in whatever order the author wrote them.
   */
  const FIELD_BLOCK_ALIASES = ["schema", "columns", "attributes", "props", "properties", "attrs"];
  // Words that mean a key or a constraint. One in the type's place means the
  // type was left out — `order_id pk` — and the line says so, rather than
  // drawing `pk` as the type.
  const MARKER_WORDS = new Set([
    "pk", "fk", "key", "unique", "nullable", "index", "partition", "sort", "hash",
    "range", "ttl", "ref", "primary", "required", "optional", "partition-key", "sort-key",
  ]);
  const readFields = (ctx: Ctx, nodeName: string, scope: string, blocks: SyntaxNode[]): SField[] | undefined => {
    let fields: SField[] | undefined;
    for (const block of blocks) {
      const nameNode = block.getChild("BlockName");
      const word = nameNode ? ctx.text(nameNode) : "fields";
      if (word !== "fields") {
        const alias = FIELD_BLOCK_ALIASES.includes(word.toLowerCase());
        error(ctx, nameNode ?? block,
          `\`${word} { }\` is not a block a leaf takes`,
          alias
            ? "did you mean `fields`? A leaf's schema is `fields { id uuid pk }`, one field per line"
            : "the one block inside a leaf's braces is `fields { }`; everything else is `key: value`");
        // `schema { }` is plainly a fields block under another name: read it
        // anyway, so the lines inside get their own diagnostics in this same
        // check rather than one round trip later
        if (!alias) continue;
      }
      if (fields) {
        error(ctx, block, `\`${nodeName}\` has a second \`fields\` block`,
          "one block holds every field — merge them");
        continue;
      }
      fields = [];
      const body = block.getChild("FieldsBody");
      const lines = body?.getChildren("FieldLine") ?? [];
      if (!lines.length)
        warn(ctx, block, `\`fields\` on \`${nodeName}\` is empty`,
          "write one field per line — `id uuid pk` — or drop the block");
      let endpoint: SyntaxNode | undefined;
      let tagged: SyntaxNode | undefined;
      for (const line of lines) {
        const fn = line.getChild("FieldName");
        if (!fn) continue;
        const str = fn.getChild("String");
        const name = str ? ctx.str(str) : ctx.text(fn);
        if (/[\s/]/.test(name)) endpoint ??= line;
        const field: SField = { name, markers: [], tags: [], loc: ctx.loc(line) };
        // the words after the name, in order; `:` after the name and commas
        // between words carry nothing
        const words: SyntaxNode[] = [];
        let sub: SyntaxNode | undefined;
        for (let c = fn.nextSibling; c; c = c.nextSibling) {
          if (c.type.isError || c.name === ":" || c.name === ",") continue;
          if (c.name === "FieldsBody") { sub = c; continue; }
          words.push(c);
        }
        const flat = (n: SyntaxNode) => ctx.text(n).replace(/\s+/g, " ");
        const bare = (n: SyntaxNode) => n.name === "Word" && !n.getChild("TypeArgs");
        let i = 0;
        const first = words[0];
        if (first && bare(first) && MARKER_WORDS.has(ctx.text(first))) {
          warn(ctx, first, `\`${name}\` has no type — \`${ctx.text(first)}\` is a marker`,
            `did you mean \`${name} <type> ${ctx.text(first)}\`? The type comes first: \`${name} uuid ${ctx.text(first)}\``);
        } else if (first && (first.name === "Word" || first.name === "Number")) {
          field.type = flat(first); i = 1;
        } else if (first && first.name === "String") {
          field.type = ctx.str(first); i = 1;
        }
        for (; i < words.length; i++) {
          const w = words[i];
          const text = ctx.text(w);
          if (bare(w) && (text === "ref" || text === "references")) {
            const target = words[i + 1];
            if (!target || target.name !== "Word") {
              error(ctx, w, `\`${text}\` needs the id it points at`, `write \`ref customers\` — the node this field refers to`);
              continue;
            }
            if (text === "references")
              warn(ctx, w, "a field reference is written `ref`",
                `write \`ref ${ctx.text(target)}\``);
            field.ref = { text: ctx.text(target) };
            i++;
          } else if (w.name === "Arrow") {
            const target = words[i + 1];
            if (text === "--") {
              const rest = ctx.src.slice(w.to, line.to).trim();
              error(ctx, w, "comments are `//` — `--` is an arrow here",
                `write \`${ctx.src.slice(line.from, w.from).trim()} // ${rest}\``);
              break;
            }
            if (text === "->" && target?.name === "Word") {
              warn(ctx, w, "a field reference is written `ref`, not an arrow",
                `write \`ref ${ctx.text(target)}\` — an arrow on a field line draws nothing`);
              field.ref = { text: ctx.text(target) };
              i++;
            } else {
              error(ctx, w, `\`${text}\` has no meaning in a field line`,
                "a field points at another node with `ref <id>`; edges go between nodes, outside the block");
            }
          } else if (w.name === "String") {
            if (field.caption !== undefined)
              warn(ctx, w, `\`${name}\` has two captions — the second wins`, "keep one quoted string per field");
            field.caption = ctx.str(w);
          } else if (w.name === "Tag") {
            field.tags.push(text.slice(1));
            tagged ??= w;
          } else if (w.name === "/") {
            endpoint ??= line;
          } else {
            field.markers.push(flat(w));
          }
        }
        if (sub) {
          const kids = sub.getChildren("FieldLine").slice(0, 3).map((l) => `\`${name}.${ctx.text(l).trim().replace(/\s+/g, " ")}\``);
          error(ctx, sub, `\`${name} { }\` nests fields — a nested field is a dotted name`,
            kids.length ? `write ${kids.join(", ")} as lines of their own` : `write \`${name}.child type\``);
        }
        if (fields.some((x) => x.name === name)) {
          error(ctx, line, `duplicate field \`${name}\` in \`${nodeName}\``, "each field appears once — merge the two lines");
          continue;
        }
        if (field.ref) rawFieldRefs.push({ field, text: field.ref.text, scope, at: line, ctx });
        fields.push(field);
      }
      if (endpoint)
        warn(ctx, endpoint, `\`${nodeName}\` lists something that reads as an endpoint`,
          "fields are data — columns, attributes, payload — not routes; put an API's paths in its description");
      if (tagged)
        warn(ctx, tagged, "field tags are parsed but not drawn yet",
          "they will light rows under `highlight` and `color`; until then they change nothing");
      if (fields.length > 30)
        warn(ctx, block, `\`${nodeName}\` lists ${fields.length} fields`,
          "list the ones a reader needs — keys, and what the diagram is about; the full schema lives in the repo");
    }
    return fields;
  };

  // ── phase A: declarations, per file ───────────────────────────────────────
  const rawEdges: { node: SyntaxNode; scope: string; ctx: Ctx }[] = [];
  /** Edges whose marks were refused, by id — a duplicate of one is not a
   *  second mistake. */
  const marksRefused = new Set<string>();
  /** `layout { }` blocks found inside container bodies, resolved after every
   *  node is declared — exactly as edges are. */
  const rawLayouts: { node: SyntaxNode; scope: string; ctx: Ctx }[] = [];
  const rawViews: { node: SyntaxNode; ctx: Ctx }[] = [];
  const rawZones: { node: SyntaxNode; ctx: Ctx }[] = [];
  const rawFlows: { node: SyntaxNode; ctx: Ctx }[] = [];

  for (const f of files) {
    const ctx = makeCtx(f.name, f.src);
    const tree = parser.parse(f.src);

    let sawSyntaxError = false;
    const errorLines = new Set<number>(); // one syntax error per line, not a cascade
    // String spans, so text hints below never fire on label text — a label may
    // legitimately read "Orders [US, EU]", and suppressing a real syntax error
    // because of one would be strictly worse than staying quiet.
    const strings: [number, number][] = [];
    // `fields { }` bodies. A field line is free text by design — `id: uuid pk`,
    // `a -> b` as a ref, `pk, fk` — and the heuristics below read source text
    // with regexes written for statements. Run over a field line, the
    // unquoted-space one matched `id: uuid pk` and deleted the real errors in
    // its range. Every heuristic skips these spans; the last one speaks for them.
    const fieldSpans: [number, number][] = [];
    tree.iterate({
      enter(n: any) {
        if (n.name === "String") strings.push([n.from, n.to]);
        if (n.name === "FieldsBlock" || n.name === "FieldsBody") fieldSpans.push([n.from, n.to]);
        // A fields block parses in any attr block — an edge's, a note's, a
        // titleblock's — and only a node reads one. Anywhere else it would be
        // dropped without a word, which the check contract forbids.
        if (n.name === "FieldsBlock") {
          const owner = n.node.parent?.parent;
          if (owner && owner.name !== "NodeDecl" && owner.name !== "PersonDecl") {
            const what = owner.name === "EdgeStmt" ? "an edge" : owner.name === "NoteStmt" ? "a note"
              : owner.name === "TitleBlockStmt" ? "a titleblock" : "this block";
            error(ctx, n.node, `\`fields\` on ${what} — a schema belongs to a leaf`,
              "put it in the braces of the table, topic or collection it describes");
          }
        }
        if (n.type.isError) {
          sawSyntaxError = true;
          const line = f.src.slice(0, n.from).split("\n").length;
          if (errorLines.has(line)) return;
          errorLines.add(line);
          const at = f.src.slice(Math.max(0, n.from - 12), n.from + 12).replace(/\n/g, "⏎");
          error(ctx, n.node, `syntax error near \`${at}\``);
        }
      },
    });
    const inFields = (at: number) => fieldSpans.some(([a, b]) => at >= a && at < b);
    if (sawSyntaxError) {
      // Two statements on one line: `view db { title "Schema"  scope shop.db }`.
      // Statements end at a newline or `;`, so the second keyword is garbage
      // to the parser — and agents write a short view on one line (round 36).
      // Whitespace cannot be the separator: after a label, a word may be a
      // kind (`datastore`) as well as the next statement.
      const STATEMENTS = new Set([
        "title", "theme", "background", "scope", "only", "include", "exclude", "detail", "expand", "preview", "context",
        "highlight", "color", "show", "legend", "titleblock", "about", "note", "layout",
        "direction", "lines", "density", "rows", "cols", "place", "align", "route", "channel", "wrap",
        "pack", "person", "system", "container", "zone", "flow", "view",
      ]);
      for (const d of diagnostics.filter((x) => x.file === ctx.name && x.message.startsWith("syntax error near"))) {
        const rest = f.src.slice(d.loc.from), lineStart = f.src.lastIndexOf("\n", d.loc.from - 1) + 1;
        const m = /^[ \t]*([a-z-]+)\b([^\n};]*)/.exec(rest);
        const before = f.src.slice(lineStart, d.loc.from).trimEnd();
        if (!m || !STATEMENTS.has(m[1]) || !before || /[{;]$/.test(before)) continue;
        const second = `${m[1]}${m[2]}`.trim(), first = before.replace(/^.*\{\s*/, "");
        diagnostics.splice(diagnostics.indexOf(d), 1);
        error(ctx, ctx.loc({ from: d.loc.from, to: d.loc.from + m[0].length } as SyntaxNode),
          `\`${m[1]}\` starts a second statement on this line — statements end at a newline or \`;\``,
          `put \`${second}\` on a line of its own, or write \`${first}; ${second}\``);
      }
      // An opening brace on its own line. The C#/Java habit; statements end
      // at newline, so `system s "S"` terminates and the lone `{` is noise.
      for (const m of f.src.matchAll(/^([ \t]*(?:system|container|zone|view|flow)\b[^{\n]*?)[ \t]*\n[ \t]*\{/gm)) {
        const at = m.index! + m[0].lastIndexOf("{");
        if (strings.some(([a2, b2]) => at >= a2 && at < b2) || inFields(at)) continue;
        error(ctx, ctx.loc({ from: at, to: at + 1 } as SyntaxNode),
          "the `{` must sit on the declaration's own line — statements end at newline",
          `write \`${m[1].trim()} {\``);
        for (let i = diagnostics.length - 1; i >= 0; i--) {
          const d = diagnostics[i];
          if (d.file === ctx.name && d.message.startsWith("syntax error near")
              && d.loc.from >= m.index! && d.loc.from <= at + 1)
            diagnostics.splice(i, 1);
        }
      }
      // `rows`/`cols` bands continued on the next line. Statements end at
      // newline, so the second line's `[…]` is garbage to the parser, and the
      // bare syntax error said nothing about why. Three of thirty-three
      // round-23 agents (and this author) wrote it — long band lists invite
      // wrapping.
      for (const m of f.src.matchAll(/^([ \t]*(?:rows|cols)\b[^\n]*\])[ \t]*\n(?:[ \t]*\n)*([ \t]*)\[/gm)) {
        if (strings.some(([a2, b2]) => m.index! >= a2 && m.index! < b2) || inFields(m.index!)) continue;
        const word = /rows|cols/.exec(m[1])![0];
        const at = m.index! + m[0].length - 1;
        error(ctx, ctx.loc({ from: at, to: at + 1 } as SyntaxNode),
          `\`${word}\` bands must sit on one line — the statement ends at newline`,
          `join the lines: \`${word} [a] [b c] [d]\`, however long it gets`);
        for (let i = diagnostics.length - 1; i >= 0; i--) {
          const d = diagnostics[i];
          if (d.file === ctx.name && d.message.startsWith("syntax error near")
              && d.loc.from >= m.index! && d.loc.from <= at + 1)
            diagnostics.splice(i, 1);
        }
      }
      // Fan-in. `a -> b, c` fans out, so `x, y -> z` is the guess the mirror
      // image invites — but an edge has one source, and the comma list on the
      // left parses as garbage.
      for (const m of f.src.matchAll(/^[ \t]*([\w.]+(?:[ \t]*,[ \t]*[\w.]+)+)[ \t]*(->|~>|<->|--)[ \t]*([\w.]+)/gm)) {
        if (strings.some(([a2, b2]) => m.index! >= a2 && m.index! < b2) || inFields(m.index!)) continue;
        const sources = m[1].split(",").map((x) => x.trim());
        error(ctx, ctx.loc({ from: m.index!, to: m.index! + m[0].length } as SyntaxNode),
          `an edge has one source — \`${m[1]}\` cannot fan in`,
          `write ${sources.map((x) => `\`${x} ${m[2]} ${m[3]}\``).join(", ")}; to draw them as one trunk, add \`channel ${m[1]} ${m[2]} ${m[3]}\` to the view's layout`);
        for (let i = diagnostics.length - 1; i >= 0; i--) {
          const d = diagnostics[i];
          if (d.file === ctx.name
              && (d.message.startsWith("syntax error near") || d.message.startsWith("unknown id"))
              && d.loc.from >= m.index! && d.loc.from <= m.index! + m[0].length + 20)
            diagnostics.splice(i, 1);
        }
      }
      // The two person forms, crossed. `person analyst "Analyst"` declares one
      // at the top level; `analyst = person "Analyst"` declares one inline.
      // Round 16: an agent wrote `analyst = person analyst "Analyst"` — both
      // at once — and got a bare syntax error. Either form alone is right.
      for (const m of f.src.matchAll(/^[ \t]*([\w-]+)[ \t]*=[ \t]*person[ \t]+([\w-]+)[ \t]+(?=")/gm)) {
        const at = m.index! + m[0].length - m[2].length - 1;
        if (strings.some(([a, b]) => at >= a && at < b) || inFields(at)) continue;
        error(ctx, ctx.loc({ from: at, to: at + m[2].length } as SyntaxNode),
          `\`${m[1]} = person ${m[2]}\` names the person twice`,
          `write \`${m[1]} = person\` and keep the label, or \`person ${m[2]}\` on its own`);
        for (let i = diagnostics.length - 1; i >= 0; i--) {
          const d = diagnostics[i];
          if (d.file === ctx.name && d.message.startsWith("syntax error near")
              && d.loc.from >= m.index! && d.loc.from <= m.index! + m[0].length + 40)
            diagnostics.splice(i, 1);
        }
      }
      // An unquoted attribute value with a space in it. `owner: team-orders`
      // parses, so `owner: payments team` is the natural next guess — and it
      // produced a bare syntax error pointing at the brace. Round 15 lost an
      // iteration to exactly this. Tags are the only legitimately multi-token
      // value and they start with `#`, so requiring a letter first keeps
      // `tags: #a #b` out of the match.
      for (const m of f.src.matchAll(
        /([\w-]+)[ \t]*:[ \t]*([A-Za-z][\w.-]*(?:[ \t]+[A-Za-z][\w.-]*)+)[ \t]*(?=[\n;,}])/g,
      )) {
        if (strings.some(([a, b]) => m.index! >= a && m.index! < b) || inFields(m.index!)) continue;
        error(ctx, ctx.loc({ from: m.index!, to: m.index! + m[0].length } as SyntaxNode),
          `\`${m[1]}\` has a space in its value, so it needs quotes`,
          `write \`${m[1]}: "${m[2]}"\``);
        const end = f.src.indexOf("\n}", m.index!);
        const stop = end === -1 ? f.src.length : end + 2;
        for (let i = diagnostics.length - 1; i >= 0; i--) {
          const d = diagnostics[i];
          if (d.file === ctx.name && d.message.startsWith("syntax error near")
              && d.loc.from >= m.index! && d.loc.from <= stop)
            diagnostics.splice(i, 1);
        }
      }
      // Commas splitting a tag *value* — `tags: #pci, #core`. Everywhere else
      // a comma is now an optional separator, but not here: after the comma an
      // LR(1) parser cannot tell another tag from the next attribute key, so
      // this one stays illegal and says so instead. (The rank-group version of
      // this diagnostic is gone — `rows [a, b]` parses now.)
      for (const m of f.src.matchAll(/[\w-]+[ \t]*:[ \t]*#[\w-]+(?:[ \t]*,[ \t]*#[\w-]+)+/g)) {
        if (strings.some(([a, b]) => m.index! >= a && m.index! < b) || inFields(m.index!)) continue;
        const comma = m.index! + m[0].indexOf(",");
        error(ctx, ctx.loc({ from: comma, to: comma + 1 } as SyntaxNode),
          "comma splits the tag list — tags separate with spaces",
          `write \`${m[0].replace(/[ \t]*,[ \t]*/g, " ")}\``);
        // One mistake, one diagnostic. A malformed attr block derails the parse
        // for the rest of its enclosing block, not just the matched text, so
        // the window runs to the block's close — same widening the stray-layout
        // case below needed, for the same reason.
        const end = f.src.indexOf("\n}", m.index!);
        const stop = end === -1 ? f.src.length : end + 2;
        for (let i = diagnostics.length - 1; i >= 0; i--) {
          const d = diagnostics[i];
          if (d.file === ctx.name && d.message.startsWith("syntax error near")
              && d.loc.from >= m.index! && d.loc.from <= stop)
            diagnostics.splice(i, 1);
        }
      }
      // The same mistake one level out: a `layout` block at the top of the
      // file, belonging to no view. It fell through to a bare syntax error
      // pointing at whatever preceded it, which names neither the problem nor
      // the fix. `layout` is legal inside a `view` or a container body, never at the top level.
      const containers = tree.topNode.getChildren("Container");
      const views = tree.topNode.getChildren("View");
      for (const m of f.src.matchAll(/^[ \t]*layout[ \t]*\{/gm)) {
        const at = m.index! + (m[0].length - m[0].trimStart().length);
        if ([...containers, ...views].some((n) => at >= n.from && at < n.to)) continue;
        // if the file already declares a view, put it there; otherwise name one
        const first = views[0]?.getChild("Path");
        const into = first ? ctx.text(first) : "main";
        error(ctx, ctx.loc({ from: at, to: at + "layout".length } as SyntaxNode),
          "`layout` block at the top level — layout hints live inside a view",
          first
            ? `move it inside \`view ${into}\``
            : `wrap it: view ${into} { include *  layout { … } }`);
        // One mistake, one diagnostic. The stray block derails the parser for
        // the rest of the file, so it also produced a bare `syntax error near`
        // for every line of itself — noise in front of the message that
        // actually names the cause.
        const end = f.src.indexOf("\n}", at);
        const stop = end === -1 ? f.src.length : end + 2;
        for (let i = diagnostics.length - 1; i >= 0; i--) {
          const d = diagnostics[i];
          if (d.file === ctx.name && d.message.startsWith("syntax error near")
              && d.loc.from >= at && d.loc.from <= stop)
            diagnostics.splice(i, 1);
        }
      }
      // A schema block somewhere the grammar does not take one. Inside a leaf's
      // `{ }` any `name {` parses and the model names the fix; on a container
      // `fields {` parses as StrayFields. What is left is a `schema` or
      // `columns` block at the top level or in a container body, and `fields:`
      // written as an attribute — the `key: value` line just above invites it.
      for (const m of f.src.matchAll(/^[ \t]*(schema|columns|attributes|fields)[ \t]*(:)?[ \t]*\{/gm)) {
        const at = m.index! + (m[0].length - m[0].trimStart().length);
        if (strings.some(([a, b]) => at >= a && at < b) || inFields(at)) continue;
        const word = m[1];
        error(ctx, ctx.loc({ from: at, to: at + word.length } as SyntaxNode),
          m[2]
            ? "`fields` is a block, not an attribute"
            : `\`${word} { }\` belongs inside a leaf — a table, topic or collection`,
          m[2]
            ? "drop the colon: `fields {`, one field per line"
            : `move it into the leaf's own braces: \`orders = sys/table "orders" { fields { id uuid pk } }\``);
        const end = f.src.indexOf("\n}", at);
        const stop = end === -1 ? f.src.length : end + 2;
        for (let i = diagnostics.length - 1; i >= 0; i--) {
          const d = diagnostics[i];
          if (d.file === ctx.name && d.message.startsWith("syntax error near")
              && d.loc.from >= at && d.loc.from <= stop)
            diagnostics.splice(i, 1);
        }
      }
      // Inside a fields block, the syntax errors that are left come from text
      // pasted out of another schema language. Each bare `syntax error near`
      // whose line sits in a fields span is replaced by what that line most
      // likely did, read off the characters the grammar has no token for.
      for (const d of diagnostics) {
        if (d.file !== ctx.name || !d.message.startsWith("syntax error near") || !inFields(d.loc.from)) continue;
        const ls = f.src.lastIndexOf("\n", d.loc.from - 1) + 1;
        const le = f.src.indexOf("\n", d.loc.from);
        const line = f.src.slice(ls, le === -1 ? f.src.length : le).trim();
        const opens = (line.match(/[(<[]/g) ?? []).length;
        const closes = (line.match(/[)>\]]/g) ?? []).length - (line.match(/->/g) ?? []).length;
        // the fix rewrites every foreign habit on the line at once, so pasting
        // it back parses; the message names the first one found
        let fixed = line;
        if (/\s--(\s|$)/.test(fixed)) fixed = fixed.replace(/\s--\s*/, " // ");
        const code = fixed.split(" // ")[0], note = fixed.slice(code.length);
        let body = code.replace(/'/g, '"').replace(/@id\b/g, "pk").replace(/@(\w+)/g, "$1");
        if (/\w\?/.test(body)) body = body.replace(/(\w)\?/g, "$1") + " nullable";
        fixed = body + note;
        const message =
          /(^|\s)--(\s|$)/.test(line) ? "comments are `//` — `--` is an arrow here"
          : line.includes("'") ? "a field line quotes with double quotes"
          : /\w\?/.test(line) ? "`?` is not squinch — an optional field says `nullable`"
          : /@\w/.test(line) ? "`@` attributes are not squinch — markers are bare words"
          : opens !== closes ? "a type's brackets must close on the same line"
          : "a field line is a name, a type, then words — `name type marker… \"caption\"`";
        d.message = message;
        d.fix = fixed !== line ? `write \`${fixed}\``
          : opens !== closes ? "keep the whole type on one line: `status enum(pending, paid, shipped)`"
          : "quote anything with punctuation the grammar does not take: `price \"decimal(10,2) unsigned\"`";
      }
    }

    /** Declare one node; works at any depth, including the file top level. */
    function declareNode(decl: SyntaxNode, parentPath: string) {
      const identNode = decl.getChild("Ident");
      if (!identNode) return; // partial node from error recovery
      const name = ctx.text(identNode);
      const path = parentPath ? `${parentPath}.${name}` : name;
      const clash = model.nodes.get(path) ?? model.containers.get(path);
      if (clash) {
        error(ctx, decl, `duplicate id \`${name}\` in ${parentPath || "file"}`,
          clash.file && clash.file !== ctx.name
            ? `already declared in ${clash.file}`
            : `ids must be unique within their container`);
        return;
      }
      const iconRef = decl.getChild("IconRef");
      let icon: SNode["icon"];
      if (!iconRef && decl.getChild("box")) icon = { pack: "builtin", id: "box" };
      if (iconRef && iconRef.getChildren("Ident").length === 2) {
        const [p, i] = iconRef.getChildren("Ident").map(ctx.text);
        if (!packExists(p)) {
          const s = suggest(p, allPackNames());
          error(ctx, iconRef, `unknown pack \`${p}\``, s ? `did you mean \`${s}\`?` : undefined);
        } else if (!iconExists(p, i)) {
          const s = suggest(i, iconIds(p));
          error(ctx, iconRef, `unknown icon \`${p}/${i}\``,
            s ? `did you mean \`${p}/${s}\`?` : searchHint(p, i));
        } else icon = { pack: p, id: i };
      }
      const meta = attrsOf(ctx, decl.getChild("AttrBlock"));
      // `subtitle:` is the leaf's own field, like `description`, not a bag entry
      const subtitle = meta.attrs["subtitle"];
      delete meta.attrs["subtitle"];
      const link = meta.attrs["link"] === undefined ? undefined : checkLink(ctx, decl, meta.attrs["link"]);
      delete meta.attrs["link"];
      // Attr keys, like the edge list at EDGE_ATTR_KEYS: a key nobody reads is
      // a silent no-op, which the check contract forbids. A warning, and the
      // key stays in `attrs` (hover cards still show it). The did-you-mean
      // carries the C4 prior — an agent that has written `technology` under a
      // container's name a thousand times reaches for it here first, and
      // levenshtein cannot get from there to `subtitle`.
      const NODE_ATTR_KEYS = ["description", "subtitle", "link", "tags", "color", "badge", "preview"];
      // `fields:` written as an attribute — `fields: [id name]` parses as a
      // Rank and would otherwise be one more unknown key. It is the block.
      if (meta.attrs["fields"] !== undefined) {
        error(ctx, decl, "`fields` is a block, not an attribute",
          "drop the colon: `fields {`, one field per line — `id uuid pk`");
        delete meta.attrs["fields"];
      }
      const SUBTITLE_ALIASES = ["tech", "technology", "stack", "caption", "tagline", "sub"];
      const LINK_ALIASES = ["url", "href", "hyperlink"];
      for (const key of Object.keys(meta.attrs)) {
        if (NODE_ATTR_KEYS.includes(key)) continue;
        const sug = SUBTITLE_ALIASES.includes(key) ? "subtitle"
          : LINK_ALIASES.includes(key) ? "link" : suggest(key, NODE_ATTR_KEYS);
        warn(ctx, decl, `unknown node attribute \`${key}\``,
          sug ? `did you mean \`${sug}\`?` : `one of: ${NODE_ATTR_KEYS.join(", ")}`);
      }
      // `badge:` is an icon reference like `glyph:` and gets the same two
      // errors — an unchecked ref would draw a blank plate, exit 0, and leave
      // the typo to be noticed by eye. The value is in practice a `logos/*`
      // brand mark composited onto the icon plate (SPEC §nodes): the sanctioned
      // way to say "this thing is Databricks'" for vendors that publish no
      // icon grant.
      if (meta.attrs["badge"]) {
        const [p, i] = meta.attrs["badge"].split("/");
        if (!p || !i || !packExists(p)) {
          const s = p && suggest(p, allPackNames());
          error(ctx, decl, `unknown pack \`${p ?? meta.attrs["badge"]}\` in badge`,
            s ? `did you mean \`${s}/${i ?? ""}\`?` : `use \`badge: <pack>/<id>\``);
        } else if (!iconExists(p, i)) {
          const s = suggest(i, iconIds(p));
          error(ctx, decl, `unknown icon \`${p}/${i}\` in badge`,
            s ? `did you mean \`${p}/${s}\`?` : searchHint(p, i));
        }
      }
      const kinds = decl.getChildren("NodeKind").map((k) => ctx.text(k)) as SNode["kinds"];
      // `= person "Name"` is the same node the top-level `person id "Label"`
      // form builds. Only a direct child matches here — a `person` used as a
      // kind sits inside a `NodeKind`, so the two never collide.
      if (!iconRef && decl.getChild("person")) {
        icon = { pack: "builtin", id: "person" };
        if (!kinds.includes("person")) kinds.push("person");
      }
      // An actor tile has a name and nothing under it (DESIGN §3); a subtitle
      // written there would vanish, and the check contract says so instead.
      if (subtitle !== undefined && kinds.includes("person"))
        warn(ctx, decl, "`subtitle` is a leaf attribute",
          "a person has no subtitle line; put it in `description:`");
      // `fields { }` may sit in any of the node's attr blocks (the grammar takes
      // several), so every one is read; `attrsOf` above only reads the first.
      const fieldBlocks = decl.getChildren("AttrBlock").flatMap((b) => b.getChildren("FieldsBlock"));
      let fields: SField[] | undefined;
      if (fieldBlocks.length && kinds.includes("person"))
        error(ctx, fieldBlocks[0], `\`fields\` on a person — a schema belongs to a store`,
          "put it on the table, topic or collection the person uses");
      else if (fieldBlocks.length) fields = readFields(ctx, name, parentPath, fieldBlocks);
      // `preview:` on a leaf names the fields `preview` shows — the container
      // attr of the same name, pointed at the leaf's own rows (SPEC §3).
      let preview: SNode["preview"];
      const raw = meta.attrs["preview"];
      if (raw !== undefined) {
        delete meta.attrs["preview"];
        const previewAttr = decl.getChildren("AttrBlock").flatMap((b) => b.getChildren("Attr"))
          .find((a) => { const k = a.getChild("Ident"); return k && ctx.text(k) === "preview"; })!;
        const rank = previewAttr.getChild("Value")?.getChild("Rank");
        const names = (fields ?? []).map((x) => x.name);
        if (!fields)
          warn(ctx, previewAttr, `\`preview\` on \`${name}\` picks fields, and it has none`,
            "add a `fields { }` block, or drop the line");
        else if (rank) {
          const picks: string[] = [];
          for (const p of rank.getChildren("Path")) {
            const pick = ctx.text(p);
            if (!names.includes(pick)) {
              const sug = suggest(pick, names);
              error(ctx, p, `preview names \`${pick}\`, which is not a field of \`${name}\``,
                sug ? `did you mean \`${sug}\`?` : `one of: ${names.join(", ")}`);
              continue;
            }
            if (!picks.includes(pick)) picks.push(pick);
          }
          if (picks.length > PREVIEW_FIELDS_PICK_MAX)
            warn(ctx, previewAttr,
              `preview lists ${picks.length} fields — a compact table shows ${PREVIEW_FIELDS_PICK_MAX}; ` +
                `${picks.slice(PREVIEW_FIELDS_PICK_MAX).map((n) => `\`${n}\``).join(", ")} fold into +N`,
              `keep the ${PREVIEW_FIELDS_PICK_MAX} worth showing; a view scoped to \`${name}\`'s container shows every field`);
          preview = picks.slice(0, PREVIEW_FIELDS_PICK_MAX);
        } else if (raw === "none") preview = "none";
        else if (raw !== "auto")
          error(ctx, previewAttr, "`preview` is none, auto or a list of fields",
            `preview: [${names.slice(0, 3).join(" ")}]`);
      }
      const labelNode = decl.getChild("String");
      // `#tag` written in kind position (grammar: NodeDecl). Merged with any
      // block `tags:` and de-duped, so both spellings compose on one node.
      const headTags = decl.getChildren("Tag").map((t) => ctx.text(t).slice(1));
      model.nodes.set(path, {
        path, name,
        label: labelNode ? ctx.str(labelNode) : name,
        icon, kinds,
        description: meta.description,
        subtitle: kinds.includes("person") ? undefined : subtitle,
        link,
        tags: [...new Set([...headTags, ...meta.tags])],
        attrs: meta.attrs,
        color: meta.attrs["color"] ? checkHue(ctx, decl, meta.attrs["color"]) : undefined,
        // both unset when absent: a model without them is the model before them
        ...(fields ? { fields } : {}),
        ...(preview ? { preview } : {}),
        loc: ctx.loc(decl),
        file: ctx.name,
      });
      model.containers.get(parentPath)?.children.push(path);
    }

    function walkContainer(body: SyntaxNode, parentPath: string) {
      for (const decl of body.getChildren("NodeDecl")) declareNode(decl, parentPath);
      for (const sub of body.getChildren("Container")) walkContainerDecl(sub, parentPath);
      for (const e of body.getChildren("EdgeStmt")) rawEdges.push({ node: e, scope: parentPath, ctx });
      for (const lb of body.getChildren("LayoutBlock")) rawLayouts.push({ node: lb, scope: parentPath, ctx });
      for (const sf of body.getChildren("StrayFields"))
        error(ctx, sf, `\`fields\` on \`${parentPath.split(".").pop()}\` — a schema belongs to a leaf`,
          `move the block into the table's own braces: \`orders = sys/table "orders" { fields { id uuid pk } }\``);
      const meta = attrsOf(ctx, body);
      const c = model.containers.get(parentPath);
      if (c) {
        // a card's line under the name is its description, and a frame's
        // header carries none — so this would draw nothing, silently
        if (meta.attrs["subtitle"] !== undefined)
          warn(ctx, body, "`subtitle` is a leaf attribute",
            "on a container the line under the name is `description:`");
        if (meta.attrs["link"] !== undefined)
          warn(ctx, body, "`link` is a leaf attribute",
            "clicking a card zooms into it; put the link on a leaf");
        // Attr keys, like the leaf and edge lists: a key nobody reads is a
        // silent no-op. `owner`/`team` are what people write for the shelf's
        // ownership chip, whose name is `domain:`; edit distance cannot get
        // there, so the alias map does.
        const CONTAINER_ATTR_KEYS = ["description", "icon", "glyph", "domain", "preview", "tags", "color"];
        const DOMAIN_ALIASES = ["owner", "team", "squad"];
        for (const key of Object.keys(meta.attrs)) {
          if (CONTAINER_ATTR_KEYS.includes(key) || key === "subtitle" || key === "link") continue;
          const sug = DOMAIN_ALIASES.includes(key) ? "domain" : suggest(key, CONTAINER_ATTR_KEYS);
          warn(ctx, body, `unknown container attribute \`${key}\``,
            sug ? `did you mean \`${sug}\`?` : `one of: ${CONTAINER_ATTR_KEYS.join(", ")}`);
        }
        Object.assign(c.attrs, meta.attrs);
        if (meta.description) c.attrs["description"] = meta.description;
        c.tags.push(...meta.tags);
        if (meta.attrs["color"]) c.color = checkHue(ctx, body, meta.attrs["color"]);
        // `preview:` — none | auto | [a b c]. SPEC promised the list from v0 and
        // the parser never carried it: the strip always showed the first three
        // leaf icons, whatever the author wrote. The names are the container's
        // *direct* children, in the author's order — a child container is a
        // legal pick and appears as its own card face — and what they choose
        // is what both the shelf chips and a detailed card's rows show.
        const previewAttr = body.getChildren("Attr").find((a) => {
          const k = a.getChild("Ident");
          return k && ctx.text(k) === "preview";
        });
        if (previewAttr) {
          const v = previewAttr.getChild("Value");
          const rank = v?.getChild("Rank");
          const raw = meta.attrs["preview"];
          const childNames = c.children.map((p) => p.slice(c.path.length + 1));
          if (rank) {
            const picks: string[] = [];
            for (const p of rank.getChildren("Path")) {
              const name = ctx.text(p);
              if (!childNames.includes(name)) {
                const s = suggest(name, childNames);
                error(ctx, p, `preview names \`${name}\`, which is not a direct child of \`${c.name}\``,
                  s ? `did you mean \`${s}\`?` : `one of: ${childNames.join(", ") || "(no children)"}`);
                continue;
              }
              if (!picks.includes(name)) picks.push(name);
            }
            if (picks.length > PREVIEW_MAX)
              warn(ctx, previewAttr,
                `preview lists ${picks.length} children — a card calls out ${PREVIEW_MAX}; ` +
                  `${picks.slice(PREVIEW_MAX).map((n) => `\`${n}\``).join(", ")} fold into +N`,
                `keep the ${PREVIEW_MAX} worth calling out`);
            c.preview = picks.slice(0, PREVIEW_MAX).map((n) => `${c.path}.${n}`);
          } else if (raw === "none") {
            c.preview = "none";
          } else if (raw !== "auto") {
            error(ctx, previewAttr, `\`preview\` is none, auto or a list of children`,
              `preview: [${childNames.slice(0, PREVIEW_MAX).join(" ")}]`);
          }
        }
        // `glyph:` used to be the one icon reference nobody checked: the view
        // layer splits it on `/` and shrugs, so a typo drew a `?` plate, exited
        // 0, and left you to notice by eye. Same two errors as a zone `icon:`.
        // The container's own `icon:` was then the one left — round 26's agents
        // grouped services into areas, reached for `icon: sys/shopping-cart`,
        // which does not exist, and got a clean check and a `?` tile.
        for (const key of ["glyph", "icon"] as const) {
          const ref = meta.attrs[key];
          if (!ref) continue;
          const [p, i] = ref.split("/");
          if (!p || !i || !packExists(p)) {
            const s = p && suggest(p, allPackNames());
            error(ctx, body, `unknown pack \`${p ?? ref}\` in ${key}`,
              s ? `did you mean \`${s}/${i ?? ""}\`?` : `use \`${key}: <pack>/<id>\``);
          } else if (!iconExists(p, i)) {
            const s = suggest(i, iconIds(p));
            error(ctx, body, `unknown icon \`${p}/${i}\` in ${key}`,
              s ? `did you mean \`${p}/${s}\`?` : searchHint(p, i));
          }
        }
      }
    }

    function walkContainerDecl(decl: SyntaxNode, parentPath: string) {
      const identNode = decl.getChild("Ident");
      if (!identNode) return; // partial node from error recovery; syntax error already reported
      const name = ctx.text(identNode);
      const path = parentPath ? `${parentPath}.${name}` : name;
      const clash = model.nodes.get(path) ?? model.containers.get(path);
      if (clash) {
        error(ctx, decl, `duplicate id \`${name}\``,
          clash.file && clash.file !== ctx.name ? `already declared in ${clash.file}` : undefined);
        return;
      }
      const labelNode = decl.getChild("String");
      const kind = decl.getChild("system") ? "system" : "container";
      // Only `external` means anything on a container: DESIGN §3 gives it the
      // hatched card surface, and "someone else's system" is a fact about the
      // whole system. `datastore` and `person` describe a single node and have
      // no card treatment, so they are refused rather than quietly kept.
      const kinds: SContainer["kinds"] = [];
      for (const k of decl.getChildren("NodeKind")) {
        const word = ctx.text(k);
        if (word === "external") { if (!kinds.length) kinds.push("external"); }
        else
          error(ctx, k, `\`${word}\` on \`${kind} ${name}\` — only \`external\` applies to a ${kind}`,
            `\`${word}\` describes one node: put it on a node inside \`${name}\`, or drop it`);
      }
      model.containers.set(path, {
        path, name, kind: kind as SContainer["kind"], kinds,
        label: labelNode ? ctx.str(labelNode) : undefined,
        // Head tags (`system s "S" #core {`); a body `tags:` pushes on top of
        // these in walkContainer, and effectiveTags de-dupes downstream.
        children: [], attrs: {},
        tags: decl.getChildren("Tag").map((t) => ctx.text(t).slice(1)),
        loc: ctx.loc(decl), file: ctx.name,
      });
      model.containers.get(parentPath)?.children.push(path);
      const body = decl.getChild("ContainerBody");
      if (body) walkContainer(body, path);
    }

    const top = tree.topNode;
    for (const p of top.getChildren("PackStmt")) {
      const identNode = p.getChild("Ident"); // `pack` alone, mid-typing
      if (!identNode) continue;
      const name = ctx.text(identNode);
      // A local pack (`pack corp from "./icons"`) is not built: the clause
      // parses so the warning can name it, and the path is never read.
      if (p.getChild("from"))
        warn(ctx, p, `\`pack ${name} from …\` — local packs are not built yet, so the path is not read`,
          "drop `from …`; only the installed packs resolve");
      if (!packExists(name)) {
        const s = suggest(name, allPackNames());
        error(ctx, p, `unknown pack \`${name}\``, s ? `did you mean \`${s}\`?` : undefined);
      } else if (!model.packs.includes(name)) model.packs.push(name);
    }
    const ft = top.getChildren("FileTheme")[0];
    const ftIdent = ft?.getChild("Ident");
    if (ft && !ftIdent) error(ctx, ft, "`theme` needs a theme name", "theme dark");
    else if (ftIdent) {
      model.fileTheme = ctx.text(ftIdent);
      checkTheme(ctx, ftIdent, model.fileTheme);
    }
    const [fb, ...fbMore] = top.getChildren("FileBackground");
    const fbIdent = fb?.getChild("Ident");
    if (fb && !fbIdent) error(ctx, fb, "`background` needs a background name", `background ${backgroundNames()[0]}`);
    else if (fbIdent) {
      const name = ctx.text(fbIdent);
      checkBackground(ctx, fbIdent, name);
      if (model.fileBackground !== undefined && model.fileBackground !== name)
        error(ctx, fb, `\`background ${name}\` disagrees with \`background ${model.fileBackground}\` in ${fileBackgroundIn}`,
          "a project has one background — keep one of the two lines");
      else { model.fileBackground = name; fileBackgroundIn = ctx.name; }
    }
    for (const m of fbMore)
      error(ctx, m, "this file already sets a `background`", "keep one `background` line");
    // `person id "Label"` is `id = person "Label"` with the words in the
    // other order (SPEC §3), so it goes through the same declaration: the
    // `person` keyword is a direct child of both shapes, there is no icon ref,
    // and the attr block — which this form used to lack, so that a
    // `description:` on a top-level actor was a syntax error (round 30) —
    // is read, checked and stored exactly as on any node. A duplicate id is
    // now an error here too, where it used to overwrite silently.
    for (const p of top.getChildren("PersonDecl")) declareNode(p, "");
    for (const decl of top.getChildren("NodeDecl")) declareNode(decl, "");
    for (const decl of top.getChildren("Container")) walkContainerDecl(decl, "");
    for (const e of top.getChildren("EdgeStmt")) rawEdges.push({ node: e, scope: "", ctx });
    for (const z of top.getChildren("ZoneDecl")) rawZones.push({ node: z, ctx });
    for (const fl of top.getChildren("FlowDecl")) rawFlows.push({ node: fl, ctx });
    for (const v of top.getChildren("View")) rawViews.push({ node: v, ctx });
  }

  // ── phase B: resolution across all files ─────────────────────────────────
  const allPaths = () => [...model.nodes.keys(), ...model.containers.keys()];
  // id → the names it lists, read straight off the parse tree rather than from
  // `model.zones`, which is not built until phase C: the outer boundary is
  // normally written first, so by the time its `contains` is resolved the inner
  // zone it names has not been seen yet, and a fix that cannot list the members
  // to copy is barely a fix.
  const zoneMemberNames = new Map<string, string[]>();
  for (const { node, ctx } of rawZones) {
    const i = node.getChild("Ident");
    const body = node.getChild("ZoneBody");
    if (!i) continue;
    // A zone sharing a name with a node or container is legal to the parser
    // and poison to everything downstream: both are addressable in `rows`, so
    // `rows [vpc]` would rank one of them without saying which, and "a zone id
    // is an error where a node is meant" presumes the names never collide.
    const zid = ctx.text(i);
    if (model.nodes.has(zid) || model.containers.has(zid))
      error(ctx, i, `zone \`${zid}\` has the same id as a ${model.nodes.has(zid) ? "node" : "system"}`,
        `rename one — \`rows\`, \`place\` and edges could name either, and the pick would be silent`);
    zoneMemberNames.set(
      ctx.text(i),
      (body?.getChildren("ContainsStmt") ?? []).flatMap(
        (c) => c.getChild("PathList")?.getChildren("Path").map((p) => ctx.text(p)) ?? [],
      ),
    );
  }

  /** `zones: true` for the three ranking hints. A zone is one unit for layout —
   *  SPEC §5: "ranks apply to the zone as a whole … `rows` can pin a zone by its
   *  id" — and `unitOf` has always mapped a zone id to itself, so the engine
   *  could rank one all along. Only this function said otherwise, which made a
   *  documented capability a hard error and cost agents a `check` in three
   *  separate rounds. Everywhere else a zone id is still wrong: you cannot draw
   *  an edge to a boundary, and `contains` takes nodes. */
  /** The scope walk alone: the innermost declaration `ref` names from `scope`,
   *  or undefined — no diagnostics, so a caller can try several spellings
   *  (a field `ref` tries its longest prefix first) before reporting one. */
  function lookup(ref: string, scope: string): string | undefined {
    for (let s = scope; ; s = s.includes(".") ? s.slice(0, s.lastIndexOf(".")) : "") {
      const candidate = s ? `${s}.${ref}` : ref;
      if (model.nodes.has(candidate) || model.containers.has(candidate)) return candidate;
      if (!s) return undefined;
    }
  }

  function resolve(
    ref: string, scope: string, at: SyntaxNode, ctx: Ctx,
    opts: { zones?: boolean } = {},
  ): string | undefined {
    if (opts.zones && zoneMemberNames.has(ref)) return ref;
    const hit = lookup(ref, scope);
    if (hit) return hit;
    // Naming a zone where a node belongs is the one wrong guess that reads as
    // right: zones nest by *sharing members*, so the outer one repeats the
    // inner one's leaves rather than naming it. Two of twenty round-5 agents
    // wrote `zone account { contains gw, vnet }` with `vnet` a zone of its own,
    // and "unknown id `vnet`" — with no suggestion, since no node is remotely
    // like it — told them nothing about which of the two ideas was wrong.
    // Every zone id, not just the ones declared above this point: zone order in
    // the file is free, and the outer boundary is usually written first.
    // An "id" containing a comma is never a real reference — idents cannot
    // hold one — it is error-recovery debris from a malformed statement (a
    // fan-in like `x, y -> z`), and that line already carries a targeted
    // syntax diagnostic. Reporting `unknown id \`x, y\`` on top adds a second
    // error that reads as a second mistake.
    if (ref.includes(",")) return undefined;
    if (zoneMemberNames.has(ref)) {
      const inner = zoneMemberNames.get(ref)!;
      error(ctx, at, `\`${ref}\` is a zone, not a node`,
        `zones nest by containing the same members — list ${
          inner.length ? `\`${inner.join("`, `")}\`` : `\`${ref}\`'s own members`
        } here too, rather than naming \`${ref}\``);
      return undefined;
    }
    // suggest full paths: a bare `create` that only exists as `a.b.create`
    // must be shown with its path, or the fix reads as a no-op.
    const leaf = ref.split(".").pop()!;
    const candidates = allPaths();
    const sameLeaf = candidates.filter((p) => p.split(".").pop() === leaf && p !== ref);
    const sug = sameLeaf[0] ?? suggest(ref, candidates) ?? suggest(leaf, candidates.map((p) => p.split(".").pop()!));
    const shown = sug && !candidates.includes(sug)
      ? candidates.find((p) => p.split(".").pop() === sug) ?? sug
      : sug;
    error(ctx, at, `unknown id \`${ref}\``, shown ? `did you mean \`${shown}\`?` : undefined);
    return undefined;
  }

  /** SPEC §6: one `rows` line assigns every band. A second one in the same
   *  block used to be read as `[0]` and silently dropped. */
  const secondStatement = (ctx: Ctx, at: SyntaxNode, type: string) => {
    const word = ctx.text(at).split(/\s/)[0];
    error(ctx, at, `\`${word}\` appears twice in this block — one \`${word}\` line ${type === "DirectionStmt" ? "sets the direction" : type === "WrapStmt" ? "sets the band width" : "assigns every band"}`,
      type === "RowsStmt" || type === "ColsStmt" ? "merge the bands into one line" : "keep one");
  };
  const kindOf = (path: string) => model.containers.get(path)?.kind ?? "system";
  /** The band-vs-`place` agreement rules (SPEC §6: contradictions are errors,
   *  never silent), shared by a view's layout block and a container's. */
  const hintAgreement = (
    layout: { rows?: string[][]; cols?: string[][]; place: SView["layout"]["place"] },
    ctx: Ctx,
  ) => {
  // hint-conflict checks (SPEC §6: contradictions are errors, never silent)
  for (const pl of layout.place) {
    const opposite = layout.place.find(
      (o) => o !== pl && o.node === pl.target && o.target === pl.node,
    );
    if (opposite)
      diagnostics.push({
        severity: "error",
        message: `contradictory place hints: \`${pl.node}\` vs \`${pl.target}\` reference each other`,
        fix: "remove one of the two place statements",
        loc: pl.loc, file: ctx.name,
      });
    // A node in a band already has a position, so a `place` on it is a second
    // opinion — but a second opinion is only a *conflict* when it disagrees.
    //
    // This check has been wrong twice, in opposite directions. It first read
    // `(rows && relpos === "right-of") || relpos === "left-of"`, which bound
    // the wrong way and listed only the horizontal directions, so `place x
    // above y` on a banded node sailed through with one hint silently
    // ignored. Widening it to "in a band at all" then went too far the other
    // way: four of twenty cold agents wrote `rows [db bus]` alongside `place
    // bus right-of db` and were refused, though the two say the same thing.
    // Restating a band's own order is how people reinforce intent, not how
    // they contradict it, and no amount of documentation stopped them — the
    // rate held across two rounds of skill fixes, because they were right.
    const bands = layout.rows
      ? { kind: "rows" as const, at: layout.rows }
      : layout.cols
        ? { kind: "cols" as const, at: layout.cols }
        : undefined;
    const where = (n: string) => {
      const b = bands?.at.findIndex((band) => band.includes(n)) ?? -1;
      return b < 0 ? undefined : { band: b, pos: bands!.at[b].indexOf(n) };
    };
    const node = where(pl.node);
    if (bands && node) {
      // In `rows`, bands run top to bottom and members left to right; in
      // `cols` it is the transpose. So one axis is the band index and the
      // other the position within it, and which is which flips with `kind`.
      const target = where(pl.target);
      const along = bands.kind === "rows" ? ["right-of", "left-of"] : ["below", "above"];
      const agrees =
        target &&
        (along.includes(pl.relpos)
          ? // same band, and immediately beside — `place` means adjacent
            node.band === target.band &&
            node.pos === target.pos + (pl.relpos === "right-of" || pl.relpos === "below" ? 1 : -1)
          : // the perpendicular axis: the neighbouring band, on the right side
            node.pos === target.pos &&
            node.band ===
              target.band + (pl.relpos === "below" || pl.relpos === "right-of" ? 1 : -1));
      if (!agrees)
        diagnostics.push({
          severity: "error",
          message: !target
            ? `\`${pl.node}\` is listed in \`${bands.kind}\` but is placed relative to \`${pl.target}\`, which is not`
            : `\`${pl.node}\` is placed \`${pl.relpos} ${pl.target}\`, but \`${bands.kind}\` puts it somewhere else`,
          fix: !target
            ? `add \`${pl.target}\` to ${bands.kind} too, or drop \`${pl.node}\` from ${bands.kind}`
            : `${bands.kind} already positions both; make them agree, or drop \`${pl.node}\` from ${bands.kind}`,
          loc: pl.loc, file: ctx.name,
        });
    }
  }
  };

  // ── container-scoped layout blocks (SPEC §3) ─────────────────────────────
  // Paths resolve from inside the container, so members are written by their
  // short name, and only direct children qualify — the block says how *this*
  // interior lays out, not where the container sits and not how a child's
  // interior does. Resolved after every node is declared, exactly as edges are.
  for (const { node: lb, scope, ctx } of rawLayouts) {
    const c = model.containers.get(scope);
    if (!c) continue;
    if (c.layout) {
      error(ctx, lb, `\`${c.name}\` already has a \`layout\` block`, "merge the two blocks into one");
      continue;
    }
    const layout: NonNullable<SContainer["layout"]> = { place: [], loc: ctx.loc(lb) };
    /** A member of *this* interior: resolved from inside the container, and a
     *  direct child of it. Deeper paths belong to the child container's own
     *  block; outside paths belong to a view — each error names where. */
    const inside = (ref: string, at: SyntaxNode): string | undefined => {
      const r = resolve(ref, scope, at, ctx);
      if (!r) return undefined;
      if (!r.startsWith(`${scope}.`)) {
        error(ctx, at, `\`${ref}\` is outside \`${c.name}\` — a container's layout block only arranges its own members`,
          `rank \`${c.name}\` against \`${ref}\` in the view's layout instead: \`rows [${ref}] [${c.name}]\``);
        return undefined;
      }
      const rel = r.slice(scope.length + 1);
      if (rel.includes(".")) {
        const child = rel.slice(0, rel.indexOf("."));
        error(ctx, at, `\`${ref}\` is inside \`${child}\`, not a direct member of \`${c.name}\``,
          `arrange it in \`${child}\`'s own layout block: \`${kindOf(`${scope}.${child}`)} ${child} { … layout { rows [${rel.slice(rel.indexOf(".") + 1)}] } }\``);
        return undefined;
      }
      return r;
    };
    const seenStmt = new Set<string>();
    for (let child = lb.firstChild; child; child = child.nextSibling) {
      const t = child.type.name;
      if (t === "RowsStmt" || t === "ColsStmt" || t === "DirectionStmt" || t === "WrapStmt") {
        if (seenStmt.has(t)) { secondStatement(ctx, child, t); continue; }
        seenStmt.add(t);
      }
      if (t === "WrapStmt") {
        // a container too wide for its row folds wherever it is opened — the
        // fact belongs to the container, as its rows and direction do
        const num = child.getChild("Number");
        const n = num ? Number(ctx.text(num)) : NaN;
        if (!Number.isInteger(n) || n < 2)
          error(ctx, child, `\`wrap ${num ? ctx.text(num) : ""}\` — the band width must be a whole number of at least 2`,
            "wrap 5 puts up to five nodes in each band");
        else layout.wrap = { n, loc: ctx.loc(child) };
      } else if (t === "RowsStmt" || t === "ColsStmt") {
        const bands: string[][] = [];
        const placed = new Set<string>();
        for (const rank of child.getChildren("Rank")) {
          const band: string[] = [];
          for (const pathNode of rank.getChildren("Path")) {
            const r = inside(ctx.text(pathNode), pathNode);
            if (!r) continue;
            if (placed.has(r)) {
              error(ctx, pathNode, `\`${ctx.text(pathNode)}\` appears in \`${t === "RowsStmt" ? "rows" : "cols"}\` twice`,
                "a node can hold only one rank position; remove one occurrence");
              continue;
            }
            placed.add(r);
            band.push(r);
          }
          bands.push(band);
        }
        if (t === "RowsStmt") layout.rows = bands; else layout.cols = bands;
      } else if (t === "PlaceStmt") {
        const [a, b] = child.getChildren("Path");
        const n = a && inside(ctx.text(a), a);
        const tg = b && inside(ctx.text(b), b);
        const relposNode = child.getChild("RelPos");
        if (n && tg && relposNode)
          layout.place.push({ node: n, target: tg, relpos: ctx.text(relposNode) as RelPos, loc: ctx.loc(child) });
      } else if (t === "DirectionStmt") {
        // the container's interior flows this way wherever it is opened —
        // as an expanded frame (the engine lays each container out in its own
        // direction, layout/plan.ts) or as the root of
        // a view scoped to it
        layout.direction = ctx.text(child.lastChild!) as "down" | "right";
      } else if (t.endsWith("Stmt")) {
        const word = ctx.text(child).split(/\s/)[0];
        error(ctx, child, `\`${word}\` describes a view, not a container's interior`,
          `move it to the view's \`layout { }\`; inside \`${c.name}\` only rows, cols, place, direction and wrap apply`);
      }
    }
    // `wrap` *is* a rows statement, written by the engine (as in a view)
    if (layout.wrap && (layout.rows || layout.cols))
      diagnostics.push({
        severity: "error",
        message: `\`wrap ${layout.wrap.n}\` and \`${layout.rows ? "rows" : "cols"}\` both assign bands in \`${c.name}\``,
        fix: "keep one: `wrap` folds the row for you; `rows`/`cols` spell the bands by hand",
        loc: layout.wrap.loc, file: ctx.name,
      });
    hintAgreement(layout, ctx);
    c.layout = layout;
  }

  let edgeN = 0;
  // Field refs: `ref customers.mongo.customers._id` names a node and then,
  // perhaps, one of its fields. The longest prefix that resolves is the target;
  // what follows is kept as text. Nothing is drawn between them — a ref is a
  // fact on the row, never a wire (docs/notes/preview-card.md).
  for (const { field, text, scope, at, ctx } of rawFieldRefs) {
    const segs = text.split(".");
    let k = segs.length;
    for (; k > 0; k--) {
      const target = lookup(segs.slice(0, k).join("."), scope);
      if (target) {
        field.ref = { text, target, ...(k < segs.length ? { rest: segs.slice(k).join(".") } : {}) };
        break;
      }
    }
    // nothing resolved: report the path without its last segment when there is
    // one — `orders.id` is a node and a field, and the node is what is missing
    if (!k) resolve(segs.length > 1 ? segs.slice(0, -1).join(".") : text, scope, at, ctx);
  }

  for (const { node, scope, ctx } of rawEdges) {
    const pathNode = node.getChild("Path");
    const arrowNode = node.getChild("Arrow");
    if (!pathNode || !arrowNode) continue; // partial node from error recovery
    // Chains. A `flow` chains hops (`a -> b -> c`), and agents write a
    // pipeline the same way as edges (rounds 24 and 36). The grammar parses
    // the chain so its recovery cannot run wild; the statement is refused
    // whole — drawing its first hop would half-honour it — with the lines to
    // write instead.
    const arrows = node.getChildren("Arrow");
    if (arrows.length > 1) {
      const hops = node.getChildren("PathList").map((l) => ctx.text(l));
      const kinds = arrows.map((a) => ctx.text(a));
      const lines = [ctx.text(pathNode), ...hops].slice(0, -1).map((h, i) => `\`${h} ${kinds[i]} ${hops[i]}\``);
      const chain = [ctx.text(pathNode), ...hops.flatMap((h, i) => [kinds[i], h])].join(" ");
      error(ctx, node, `edges do not chain — \`${chain}\` is one statement per hop`,
        `write ${lines.join(", ")} on their own lines; a \`flow\` is where hops chain`);
      continue;
    }
    const fromPath = resolve(ctx.text(pathNode), scope, node, ctx);
    const arrow = ctx.text(arrowNode) as ArrowKind;
    const labelNode = node.getChild("String");
    const meta = attrsOf(ctx, node.getChild("AttrBlock"));
    // an edge mid-typing (`a -> `) parses without a PathList — the editor
    // asks us to build on every keystroke, so partial trees must not throw
    const targets = node.getChild("PathList")?.getChildren("Path") ?? [];
    // Attr validation, once per statement. Attrs used to be stored verbatim
    // with no checking, so `animate: banana` rendered as ordinary flow and
    // `animte: false` was a silent no-op — exactly the dropped-hint class the
    // check contract forbids. Values follow the zone-colour pattern; keys get
    // a warning because SPEC names an attr (`description`) that parses ahead
    // of being wired.
    const EDGE_ATTR_KEYS = ["description", "subtitle", "animate", "style", "color", "from", "to"];
    // what a call runs over is the edge's subtitle, as it is a leaf's; the C4
    // word for it (and the leaf's own aliases) point there
    const EDGE_SUBTITLE_ALIASES = ["tech", "technology", "protocol", "stack", "caption", "sub"];
    const color = meta.attrs.color ? checkHue(ctx, node, meta.attrs.color) : undefined;
    // one attribute for both ends is the other natural spelling of a
    // relationship; it is answered with the marks, below
    const relKey = meta.attrs.cardinality !== undefined ? "cardinality" : undefined;
    for (const key of Object.keys(meta.attrs)) {
      if (EDGE_ATTR_KEYS.includes(key) || key === relKey) continue;
      // `to` is two letters: offered as a did-you-mean it would claim every
      // short unknown key (`tls`, `on`, `ttl`)
      const sug = EDGE_SUBTITLE_ALIASES.includes(key) ? "subtitle" : suggest(key, EDGE_ATTR_KEYS.filter((k) => k !== "to"));
      warn(ctx, node, `unknown edge attribute \`${key}\``,
        sug ? `did you mean \`${sug}\`?` : `one of: ${EDGE_ATTR_KEYS.join(", ")}`);
    }
    const style = meta.attrs.style;
    if (style !== undefined && !(EDGE_STYLES as readonly string[]).includes(style)) {
      const sug = suggest(style, [...EDGE_STYLES]);
      error(ctx, node, `unknown edge style \`${style}\``,
        sug ? `did you mean \`${sug}\`?` : `one of: ${EDGE_STYLES.join(", ")}`);
    }
    const animate = meta.attrs.animate;
    if (animate !== undefined && !(EDGE_ANIMATE as readonly string[]).includes(animate)) {
      const sug = suggest(animate, [...EDGE_ANIMATE]);
      error(ctx, node, `unknown animate value \`${animate}\``,
        sug ? `did you mean \`${sug}\`?` : `one of: ${EDGE_ANIMATE.join(", ")}`);
    }
    if (arrow === "~>" && style === "solid")
      error(ctx, node, "async edges are dashed by design — `style: solid` would erase the convention",
        "use `style: dotted` for a different pattern, or a sync arrow `->` if the call is synchronous");
    // `comet` is deliberately absent: it rides a separate element rather than
    // the stroke, so it needs no dash pattern to be visible. That makes it the
    // only way to animate a synchronous edge without inventing a dash the
    // author never asked for — a feature, not an oversight in this list.
    const travels = animate === "flow" || animate === "reverse" || animate === "slow" || animate === "fast";
    if (arrow !== "~>" && travels && style !== "dashed" && style !== "dotted")
      error(ctx, node, `\`animate: ${animate}\` needs a visible pattern to travel, and this edge is solid`,
        "add `style: dashed` (or `dotted`), or use `animate: pulse`, which works on solid lines");
    if (animate === "packets" && style !== undefined)
      error(ctx, node, "`animate: packets` draws its own sparse pattern — `style:` has nothing to add",
        "drop the `style:` attribute");
    // Relationship marks: `from:` / `to:`, a crow's-foot mark at each end
    // (SPEC §4). Checked once per statement, one diagnostic per statement: an
    // edge that may not carry them gets an error with the whole line to write
    // — a line that itself checks clean — never a mark quietly dropped.
    let marks: SEdge["marks"];
    const ends = (["from", "to"] as const).filter((k) => meta.attrs[k] !== undefined);
    const wantsMarks = ends.length > 0 || relKey !== undefined;
    const edgeLine = (marksText: string) => {
      const keep = Object.entries(meta.attrs)
        .filter(([k]) => k !== "from" && k !== "to" && k !== "cardinality"
          && !(marksText && (k === "style" || k === "animate")))
        .map(([k, v]) => `${k}: ${/^[\w.-]+$/.test(v) ? v : JSON.stringify(v)}`);
      const attrs = [marksText, ...keep, meta.tags.length ? `tags: ${meta.tags.map((t) => `#${t}`).join(" ")}` : ""]
        .filter(Boolean).join(" ");
      const list = node.getChild("PathList");
      return `${ctx.text(pathNode)} ${marksText && arrow !== "->" && arrow !== "--" ? "->" : arrow} ${list ? ctx.text(list) : "…"}`
        + `${labelNode ? ` ${ctx.text(labelNode)}` : ""}${attrs ? ` { ${attrs} }` : ""}`
        + node.getChildren("Tag").map((t) => ` ${ctx.text(t)}`).join("");
    };
    if (wantsMarks) {
      const isMark = (v: string | undefined): v is EdgeMark => v !== undefined && (EDGE_MARKS as readonly string[]).includes(v);
      const word = (k: "from" | "to") => {
        const v = meta.attrs[k];
        if (v === undefined || isMark(v)) return v;
        // `zero-or-more` is the one near word agents wrote; nearest-spelling
        // alone would offer `zero-or-one` for it
        const more = v.replace(/-or-more$/, "-or-many");
        return isMark(more) ? more : (suggest(v, [...EDGE_MARKS]) as EdgeMark | undefined);
      };
      // `many-to-one`: the two ends one attribute meant, where both are words
      const rel = ((v: string | undefined): [EdgeMark, EdgeMark] | undefined => {
        for (let at = v?.indexOf("-to-") ?? -1; v && at > 0; at = v.indexOf("-to-", at + 1)) {
          const a = v.slice(0, at), b = v.slice(at + 4);
          if (isMark(a) && isMark(b)) return [a, b];
        }
        return undefined;
      })(relKey && meta.attrs[relKey]);
      const bad = ends.filter((k) => !isMark(meta.attrs[k]));
      const line = (f: string = word("from") ?? rel?.[0] ?? "many", t: string = word("to") ?? rel?.[1] ?? "one") =>
        edgeLine(`from: ${f} to: ${t}`);
      const words = `each end is one of: ${EDGE_MARKS.join(", ")}`;
      const SIDES = ["north", "south", "east", "west"];
      const style = meta.attrs.style, anim = meta.attrs.animate;
      if (relKey) {
        error(ctx, node, `\`${relKey}:\` is not an edge attribute — a relationship is marked at each end`,
          rel ? `write \`${line()}\`` : `write \`from:\` and \`to:\` instead — ${words}`);
      } else if (bad.length && bad.every((k) => SIDES.includes(meta.attrs[k]))) {
        const k = bad[0], v = meta.attrs[k];
        error(ctx, node, `\`${k}: ${v}\` — \`${v}\` is a side, and \`${k}:\` on an edge counts rows`,
          `to choose the wall a wire leaves by, write \`route ${fromPath ?? ctx.text(pathNode)} ${arrow} ${targets[0] ? lookup(ctx.text(targets[0]), scope) ?? ctx.text(targets[0]) : "…"}`
          + `${bad.map((b) => ` ${b} ${meta.attrs[b]}`).join("")}\` in the view's \`layout { }\`; a relationship is \`${line("many", "one")}\``);
      } else if (bad.length) {
        const k = bad[0], v = meta.attrs[k];
        error(ctx, node, `unknown relationship mark \`${k}: ${v}\``,
          bad.every((b) => word(b)) ? `write \`${line()}\`${ends.length === 2 ? "" : ` — ${words}`}` : words);
      } else if (ends.length === 1) {
        const have = ends[0], miss = have === "from" ? "to" : "from";
        error(ctx, node, `\`${have}:\` without \`${miss}:\` — a relationship is marked at both ends or neither`,
          `write \`${line()}\`, with the word that counts the ${miss === "from" ? "source" : "target"}'s rows: ${EDGE_MARKS.join(", ")}`);
      } else if (arrow !== "->" && arrow !== "--") {
        error(ctx, node, `relationship marks replace the arrowhead, and \`${arrow}\` ${arrow === "~>" ? "is an async call" : "has two"}`,
          `write \`${line()}\`, or \`--\` when neither table holds the key`);
      } else if ((style !== undefined && style !== "solid") || (anim !== undefined && anim !== "false")) {
        const what = style !== undefined && style !== "solid" ? `style: ${style}` : `animate: ${anim}`;
        error(ctx, node, `relationship marks sit on a plain solid edge — \`${what}\` cannot share it`,
          `write \`${line()}\`, or drop \`from:\` and \`to:\` to keep \`${what}\``);
      } else {
        marks = { from: meta.attrs.from as EdgeMark, to: meta.attrs.to as EdgeMark };
      }
    }
    let endSaid = false;
    for (const target of targets) {
      const toPath = resolve(ctx.text(target), scope, target, ctx);
      edgeN++;
      if (!fromPath || !toPath) continue;
      // marks sit between two tables: a container has no rows to count, and a
      // person is not a table
      let edgeMarks = marks;
      if (marks)
        for (const end of [fromPath, toPath]) {
          const isContainer = model.containers.has(end);
          if (!isContainer && !model.nodes.get(end)?.kinds.includes("person")) continue;
          if (!endSaid)
            error(ctx, node, `relationship marks sit between two tables, and \`${end}\` is a ${isContainer ? model.containers.get(end)!.kind : "person"}`,
              isContainer
                ? `name the table inside \`${end}\` that holds the rows, or drop the marks: \`${edgeLine("")}\``
                : `drop the marks: \`${edgeLine("")}\``);
          endSaid = true;
          edgeMarks = undefined;
          break;
        }
      if (wantsMarks && !edgeMarks) marksRefused.add(`e${edgeN}`);
      model.edges.push({
        id: `e${edgeN}`,
        from: fromPath, to: toPath, arrow,
        label: labelNode ? ctx.str(labelNode) : undefined,
        attrs: meta.attrs,
        // trailing `#tag`s merge with any in the attr block, same as a node's
        tags: [...new Set([...node.getChildren("Tag").map((t) => ctx.text(t).slice(1)), ...meta.tags])],
        color,
        ...(edgeMarks ? { marks: edgeMarks } : {}),
        loc: ctx.loc(node), file: ctx.name,
      });
    }
  }

  // A dashed sync edge in a model with (default-dashed) async edges wears the
  // async convention: same pattern, and the same stroke once `color:` is on
  // both. `dotted` is the sanctioned alternative, so the fix is one word.
  if (model.edges.some((e) => e.arrow === "~>" && e.attrs.style !== "dotted"))
    for (const e of model.edges)
      if (e.arrow !== "~>" && e.attrs.style === "dashed")
        diagnostics.push({
          severity: "warning",
          message: "a dashed sync edge is indistinguishable from an async one — dashes are the async convention",
          fix: "use `style: dotted`, or `~>` if the call really is asynchronous",
          loc: e.loc, file: e.file,
        });

  // duplicate edges (same endpoints + label) merge with a warning
  const seen = new Map<string, SEdge>();
  model.edges = model.edges.filter((e) => {
    const key = `${e.from}|${e.arrow}|${e.to}|${e.label ?? ""}`;
    const first = seen.get(key);
    // on `--` the same two tables written the other way round are the same
    // relationship; they are not merged (they never were), only compared
    const back = e.arrow === "--" ? seen.get(`${e.to}|--|${e.from}|${e.label ?? ""}`) : undefined;
    const say = (m: SEdge["marks"]) => (m ? `from: ${m.from} to: ${m.to}` : "no marks");
    const differ = (o: SEdge, flip: boolean) =>
      !marksRefused.has(o.id) && !marksRefused.has(e.id)
      && say(o.marks) !== say(flip && e.marks ? { from: e.marks.to, to: e.marks.from } : e.marks);
    const other = first ?? back;
    // merging would have to pick one line's marks and drop the other's
    if (other && (other.marks || e.marks) && differ(other, !first))
      diagnostics.push({
        severity: "error",
        message: `${e.from} ${e.arrow} ${e.to}${e.label ? ` "${e.label}"` : ""} is declared twice with different relationship marks — \`${say(other.marks)}\` on line ${other.loc.line}${other.file !== e.file && other.file ? ` of ${other.file}` : ""}, \`${say(e.marks)}\` here${first ? "" : ", written the other way round"}`,
        fix: "keep one of the two lines; two relationships between the same tables need different labels",
        loc: e.loc, file: e.file,
      });
    else if (first && !marksRefused.has(first.id) && !marksRefused.has(e.id))
      diagnostics.push({
        severity: "warning",
        message: `duplicate edge ${e.from} ${e.arrow} ${e.to} merged`,
        loc: e.loc, file: e.file,
      });
    if (first) return false;
    seen.set(key, e);
    return true;
  });

  // Marks against the column. When the label names a column of the source
  // table whose `ref` is the target, the row already says which end holds the
  // key and whether it may be empty. Nothing is inferred from it — the marks
  // are the author's — but two contradictions are worth a warning. Plain `one`
  // never contradicts, and a column without `nullable` proves nothing.
  for (const e of model.edges) {
    if (!e.marks || !e.label) continue;
    const col = model.nodes.get(e.from)?.fields?.find((f) => f.name === e.label && f.ref?.target === e.to);
    if (!col) continue;
    const { from, to } = e.marks;
    const src = e.from.split(".").pop()!, tgt = e.to.split(".").pop()!;
    if (MARKS_ONE.includes(from) && !MARKS_ONE.includes(to))
      diagnostics.push({
        severity: "warning",
        message: `\`from: ${from} to: ${to}\` reads backwards against the column — \`${src}.${col.name}\` refs \`${tgt}\`, so many \`${src}\` rows point at one \`${tgt}\``,
        fix: `swap the ends: \`{ from: ${to} to: ${from} }\` — \`from:\` counts \`${src}\`'s rows, \`to:\` counts \`${tgt}\`'s`,
        loc: e.loc, file: e.file,
      });
    else if (col.markers.includes("nullable") && (to === "exactly-one" || to === "one-or-many"))
      diagnostics.push({
        severity: "warning",
        message: `\`to: ${to}\` says every \`${src}\` row has a \`${tgt}\`, and \`${src}.${col.name}\` is \`nullable\``,
        fix: `write \`to: ${to === "exactly-one" ? "zero-or-one" : "zero-or-many"}\`, or drop \`nullable\` from the column if it is always set`,
        loc: e.loc, file: e.file,
      });
  }

  // An edge a node draws to itself is never drawn (a loop is a layout project
  // of its own). Said here, once, on the edge's own line: it used to be said
  // by every view at the view's line, including views that never showed the
  // node. A table says it on the row instead — `ref` is the self-reference.
  // A drawing that does draw one (a sequence draws a step to itself as a
  // loop on its lifeline) silences it: the edge is only reported when no
  // such view shows a flow that walks it. Views are read below, so the
  // reports wait for them.
  const selfEdges: { node: string; d: Diagnostic }[] = [];
  for (const e of model.edges) {
    if (e.from !== e.to) continue;
    const id = e.from.split(".").pop()!;
    selfEdges.push({ node: e.from, d: {
      severity: "warning",
      message: `\`${e.from}\` connects to itself — a self-edge is not drawn`,
      fix: model.nodes.get(e.from)?.fields?.length
        ? `the edge stays in the model; say it on the row, where it is drawn: \`${e.label ?? "column"} … ref ${id}\` in \`${id}\`'s \`fields\``
        : `say it on the node instead: a \`note right-of ${e.from} "${e.label ?? "…"}"\`, `
          + `or fold it into the label`,
      loc: e.loc, file: e.file,
    } });
  }

  // A label that outgrows its widest box is cut, and the picture alone no longer
  // says what the thing is. Measured, because a count cannot tell: 40 characters
  // missed a card cut at 27, and warned on leaves that fit two lines whole.
  const cutLabel = (label: string, kind: "leaf" | "person" | "card", loc: Loc, file?: string) => {
    if (labelFits(label, kind)) return;
    warn(
      { name: file ?? "input" } as Ctx, loc,
      `label is ${label.length} characters — it will be cut off`,
      kind === "card"
        ? "a card's name is one line: shorten it and put the detail in `description:`"
        : "a name gets a wider box, then two lines: shorten it and put the detail in `description:`",
    );
  };
  for (const n of model.nodes.values()) cutLabel(n.label, n.kinds.includes("person") ? "person" : "leaf", n.loc, n.file);
  for (const c of model.containers.values()) cutLabel(c.label ?? c.name, "card", c.loc, c.file);
  // A card's description takes two lines, and the card widens to its widest
  // tier to keep them whole; past that it is cut. Measured with an icon plate,
  // which nearly every card has (a card with none has more room, not less).
  for (const c of model.containers.values()) {
    const d = c.attrs["description"];
    if (!d || !cardTagline(d, CARD_MAX_W, true, !!c.attrs["glyph"], { metrics: "inter", scale: 1 }).cut) continue;
    warn(
      { name: c.file ?? "input" } as Ctx, c.loc,
      `description of \`${c.name}\` is ${d.length} characters — it will be cut off on its card`,
      "a card's description gets two lines: say what the system is for in one sentence; the whole text stays in hover",
    );
  }
  // The same nudge for a subtitle. It is one line, never wrapped, ellipsized
  // past the widest leaf tier — and it widens the tier to fit, so a long one
  // costs the whole diagram width. The field exists to be short: a runtime,
  // an owner, a region. 24 is what the top tier holds at 11px with room over.
  const SUBTITLE_MAX = 24;
  for (const n of model.nodes.values()) {
    if (!n.subtitle || n.subtitle.length <= SUBTITLE_MAX) continue;
    warn(
      { name: n.file ?? "input" } as Ctx, n.loc,
      `subtitle is ${n.subtitle.length} characters — it will be cut off`,
      "keep it to a few words; put the rest in `description:`",
    );
  }

  // An edge label wraps to two lines before it is cut, and its subtitle is
  // one line: the same nudge as a name, measured the same way. A subtitle
  // draws under its label, so on an unlabelled edge there is nothing to hang
  // it from.
  // A fan-out (`a -> b, c "…"`) is one statement and several edges: say it once.
  const edgeStmtsSeen = new Set<string>();
  for (const e of model.edges) {
    const at = `${e.file ?? ""}:${e.loc.from}`;
    if (edgeStmtsSeen.has(at)) continue;
    edgeStmtsSeen.add(at);
    const ctx = { name: e.file ?? "input" } as Ctx;
    if (e.label && !edgeLabelFits(e.label))
      warn(ctx, e.loc, `edge label is ${e.label.length} characters — it will be cut off`,
        "a label gets two lines: shorten it, and put what the call runs over in `subtitle:` or the rest in `description:`");
    const sub = e.attrs.subtitle;
    if (sub && !e.label)
      warn(ctx, e.loc, "`subtitle:` on an edge without a label is not drawn — it is the line under the label",
        "give the edge a label in quotes before the `{`, or delete the `subtitle:`");
    else if (sub && !edgeSubtitleFits(sub))
      warn(ctx, e.loc, `edge subtitle is ${sub.length} characters — it will be cut off`,
        "a subtitle is one line: keep it to what the call runs over, and put the rest in `description:`");
  }

  // Text the bundled faces cannot draw. `measure` falls back to an average
  // advance for an unknown character, so layout stays sane and nothing errors
  // — but the glyph is not in the subset, so it renders as *nothing*. A
  // committed lookbook title read "Payments — money path" and drew "Payments
  // money path" for as long as the em dash sat outside the repertoire, and no
  // gate noticed, because the SVG was valid and deterministic either way.
  //
  // The repertoire covers ASCII plus the punctuation people type; anything
  // past it (an accented name, a CJK label) is a real limitation of a
  // subsetted bundle and the author deserves to hear it here rather than find
  // a hole in the render.
  const undrawable = (text: string) =>
    [...new Set([...text])].filter((ch) => ch !== "\n" && !drawable(ch));
  for (const [where, text, loc, file] of textsInModel(model)) {
    const missing = undrawable(text);
    if (!missing.length) continue;
    warn(
      { name: file ?? "input" } as Ctx, loc,
      `${where} uses ${missing.map((c) => `\`${c}\``).join(", ")}, which the bundled font cannot draw`,
      `it renders as a gap, not a glyph — use an ASCII equivalent, or open an issue to add ` +
        `${missing.length === 1 ? "it" : "them"} to the subset`,
    );
  }

  // An empty container is legal but almost never meant. It still gets an auto
  // view (SPEC §5), and that view has nothing in it — which used to render a
  // 0×0 SVG that `render` called ok and resvg then refused. A cold agent wrote
  // `system partner "Partner System" external { }` as a stand-in for someone
  // else's estate, which is a node, not a system: you are not modelling its
  // insides, so there is no altitude to descend to.
  for (const c of model.containers.values()) {
    if (c.children.length) continue;
    const label = c.label ? `"${c.label}"` : `"${c.name}"`;
    warn(
      { name: c.file ?? "input" } as Ctx, c.loc,
      `\`${c.kind} ${c.name}\` is empty`,
      `a ${c.kind} you are not breaking down is a node: `
        + `\`${c.name} = box ${label}${c.kinds.includes("external") ? " external" : ""}\``,
    );
  }

  // ── phase C: views ────────────────────────────────────────────────────────
  // flows: chains resolve against the finished namespace AND must walk
  // existing edges — a flow annotates structure, it never creates it
  for (const { node: fl, ctx } of rawFlows) {
    const identNode = fl.getChild("Ident");
    const bodyNode = fl.getChild("FlowBody");
    if (!identNode || !bodyNode) continue; // partial node from error recovery
    const id = ctx.text(identNode);
    if (model.flows.some((f) => f.id === id)) {
      error(ctx, fl, `duplicate flow \`${id}\``);
      continue;
    }
    const labelNode = fl.getChild("String");
    // flows read best with bare ids (SPEC example: api -> create -> db) — a
    // bare ref binds when exactly one node path ends with it
    const resolveFlowPath = (ref: string, at: SyntaxNode): string | undefined => {
      if (model.nodes.has(ref) || model.containers.has(ref)) return ref;
      if (!ref.includes(".")) {
        const matches = [...model.nodes.keys()].filter((k) => k.endsWith(`.${ref}`));
        if (matches.length === 1) return matches[0];
        if (matches.length > 1) {
          error(ctx, at, `ambiguous flow step \`${ref}\``,
            `use a full path: ${matches.join(" | ")}`);
          return undefined;
        }
      }
      return resolve(ref, "", at, ctx);
    };
    const steps: SFlow["steps"] = [];
    for (const chain of bodyNode.getChildren("FlowChain")) {
      // In order: a string labels the hop that ends at the path before it.
      const paths: (string | undefined)[] = [];
      const labels: (string | undefined)[] = [];
      for (let c = chain.firstChild; c; c = c.nextSibling) {
        if (c.name === "Path") { paths.push(resolveFlowPath(ctx.text(c), c)); labels.push(undefined); }
        else if (c.name === "String") labels[labels.length - 1] = ctx.str(c);
      }
      for (let i = 0; i < paths.length - 1; i++) {
        const from = paths[i], to = paths[i + 1];
        if (!from || !to) continue;
        const exists = model.edges.some(
          (e) =>
            (e.from === from && e.to === to) ||
            (e.arrow === "<->" && e.from === to && e.to === from),
        );
        if (!exists) {
          error(ctx, chain, `flow \`${id}\` step ${steps.length + 1}: no edge \`${from}\` → \`${to}\``,
            `flows number existing edges — declare \`${from} -> ${to}\` first`);
          continue;
        }
        const label = labels[i + 1];
        steps.push(label === undefined ? { from, to } : { from, to, label });
      }
    }
    if (steps.length === 0)
      warn(ctx, fl, `flow \`${id}\` has no steps`);
    model.flows.push({
      id, steps,
      label: labelNode ? ctx.str(labelNode) : undefined,
      loc: ctx.loc(fl), file: ctx.name,
    });
  }

  // zones: members resolve against the finished namespace (SPEC §Zones)
  for (const { node: z, ctx } of rawZones) {
    const identNode = z.getChild("Ident");
    const bodyNode = z.getChild("ZoneBody");
    if (!identNode || !bodyNode) continue; // partial node from error recovery
    const id = ctx.text(identNode);
    if (model.zones.some((existing) => existing.id === id)) {
      error(ctx, z, `duplicate zone \`${id}\``,
        `zone ids are global — rename one of the declarations`);
      continue;
    }
    const labelNode = z.getChild("String");
    const kindNode = z.getChild("ZoneKind");
    let kind: ZoneKind = "custom";
    if (kindNode) {
      const raw = ctx.text(kindNode);
      if ((ZONE_KINDS as readonly string[]).includes(raw)) kind = raw as ZoneKind;
      else {
        const sug = suggest(raw, [...ZONE_KINDS]);
        error(ctx, kindNode, `unknown zone kind \`${raw}\``,
          sug ? `did you mean \`${sug}\`?` : `one of: ${ZONE_KINDS.join(", ")}`);
        continue;
      }
    }
    const members: string[] = [];
    // `contains <zone-id>` is sugar for the inner zone's own members. Zones
    // nest by *sharing* leaves, and agents reach for naming the inner zone
    // instead — the diagnostic below `resolve` teaches the expansion, and this
    // just performs it, which is what that fix text already tells them to type.
    // Recursive, because the inner zone may itself be written that way; `seen`
    // makes a cycle (or a zone naming itself) terminate as an empty expansion,
    // caught downstream by the has-no-members warning.
    const expandZone = (ref: string, seen: Set<string>): string[] => {
      if (seen.has(ref)) return [];
      seen.add(ref);
      return (zoneMemberNames.get(ref) ?? []).flatMap((m) =>
        zoneMemberNames.has(m) ? expandZone(m, seen) : [m],
      );
    };
    const viaSugar = new Set<string>();
    for (const c of bodyNode.getChildren("ContainsStmt")) {
      const list = c.getChild("PathList");
      if (!list) continue;
      for (const p of list.getChildren("Path")) {
        const raw = ctx.text(p);
        const sugar = zoneMemberNames.has(raw);
        for (const ref of sugar ? expandZone(raw, new Set([id])) : [raw]) {
          const resolved = resolve(ref, "", p, ctx);
          if (!resolved) continue;
          if (members.includes(resolved)) {
            // an expansion overlapping something listed by hand is nesting
            // working as designed, not a mistake — only warn when the author
            // wrote the same leaf twice themselves
            if (!sugar && !viaSugar.has(resolved))
              warn(ctx, p, `\`${resolved}\` listed twice in zone \`${id}\``);
          } else {
            members.push(resolved);
            if (sugar) viaSugar.add(resolved);
          }
        }
      }
    }
    if (members.length === 0)
      warn(ctx, z, `zone \`${id}\` has no members`, `add \`contains <path>, …\``);
    // optional chip attrs: icon (pack/id, validated like node icons) and
    // label (which border corner the chip straddles)
    const zAttrs = attrsOf(ctx, bodyNode);
    // Same key check as every other attr block. `description` is the one
    // attrsOf lifts out of the bag, so it is named here by hand: a zone's
    // chip holds a label and a mono `detail:`, and prose it would drop.
    const ZONE_ATTR_KEYS = ["icon", "label", "color", "detail"];
    for (const key of Object.keys(zAttrs.attrs)) {
      if (ZONE_ATTR_KEYS.includes(key)) continue;
      const sug = suggest(key, ZONE_ATTR_KEYS);
      warn(ctx, z, `unknown zone attribute \`${key}\``,
        sug ? `did you mean \`${sug}\`?` : `one of: ${ZONE_ATTR_KEYS.join(", ")}`);
    }
    if (zAttrs.description !== undefined)
      warn(ctx, z, "unknown zone attribute `description`",
        "a zone's chip holds its label and a mono `detail:`; put prose in a `note`");
    let icon: SZone["icon"];
    if (zAttrs.attrs.icon) {
      const [p, i] = zAttrs.attrs.icon.split("/");
      if (!p || !i || !packExists(p)) {
        const s = p && suggest(p, allPackNames());
        error(ctx, z, `unknown pack \`${p ?? zAttrs.attrs.icon}\` in zone icon`,
          s ? `did you mean \`${s}/${i ?? ""}\`?` : `use \`icon: <pack>/<id>\``);
      } else if (!iconExists(p, i)) {
        const s = suggest(i, iconIds(p));
        error(ctx, z, `unknown icon \`${p}/${i}\``,
          s ? `did you mean \`${p}/${s}\`?` : searchHint(p, i));
      } else icon = { pack: p, id: i };
    }
    // Zones took theme *roles* before the hue vocabulary existed (`account`,
    // `network`, …). Those words now describe what a zone IS, and the kind
    // already tints it; saying so beats a Levenshtein guess that would map
    // `account` to nothing useful.
    const LEGACY_ROLE: Record<string, Hue> = {
      account: "red", network: "blue", cloud: "violet", neutral: "gray", ink: "gray", muted: "gray",
    };
    let color: Hue | undefined;
    if (zAttrs.attrs.color) {
      const v = zAttrs.attrs.color;
      if (v in LEGACY_ROLE)
        error(ctx, z, `\`${v}\` is not a color — zones are tinted by kind`,
          `to override the tint, use a hue: \`color: ${LEGACY_ROLE[v]}\` (one of: ${HUES.join(" | ")})`);
      else color = checkHue(ctx, z, v);
    }
    const LABEL_POS: ZoneLabelPos[] = ["top-left", "top-right", "bottom-left", "bottom-right"];
    let labelPos: ZoneLabelPos = "top-left";
    if (zAttrs.attrs.label) {
      if ((LABEL_POS as string[]).includes(zAttrs.attrs.label)) labelPos = zAttrs.attrs.label as ZoneLabelPos;
      else {
        const s = suggest(zAttrs.attrs.label, LABEL_POS);
        error(ctx, z, `unknown zone label position \`${zAttrs.attrs.label}\``,
          s ? `did you mean \`${s}\`?` : `one of: ${LABEL_POS.join(", ")}`);
      }
    }
    model.zones.push({
      id, kind, members, icon, labelPos, color,
      detail: zAttrs.attrs.detail,
      label: labelNode ? ctx.str(labelNode) : undefined,
      loc: ctx.loc(z), file: ctx.name,
    });
  }

  /**
   * A view's `type` — which drawing it is (SPEC §5 View types). A statement,
   * like `theme dark`: a view body is a list of statements and takes no
   * `key: value` line at all. The attribute form still parses, so that it can
   * be refused with the statement written out — the colon is the one thing
   * between an author and a working line, and a bare syntax error would not
   * say so.
   */
  const VIEW_STATEMENT_WORDS = [
    "type", "title", "about", "theme", "titleblock", "legend", "scope", "only", "include", "exclude",
    "detail", "expand", "preview", "context", "highlight", "color", "show", "note", "layout",
  ];
  /** The words a view's `layout { }` takes: a colon line with one of these
   *  belongs inside the block, and the fix says so. */
  const VIEW_LAYOUT_WORDS = ["direction", "density", "lines", "rows", "cols", "place", "align", "route", "channel", "wrap"];
  const readViewType = (ctx: Ctx, body: SyntaxNode, view: SView) => {
    let typeAt: SyntaxNode | undefined;
    for (const t of body.getChildren("TypeStmt")) {
      const valueNode = t.getChild("Ident") ?? t.getChild("String");
      if (!valueNode) continue; // half-typed: `type` with no word yet
      const value = ctx.text(valueNode);
      // Two answers to which drawing this is: refused, as two `show flow`
      // lines are, rather than letting the second win silently.
      if (typeAt) {
        error(ctx, t, "`type` appears twice in this view", "keep one `type` line");
        continue;
      }
      typeAt = t;
      if (isViewType(value)) { view.type = value; view.typeLoc = ctx.loc(t); continue; }
      const bare = value.replace(/^"(.*)"$/, "$1");
      if (bare !== value && isViewType(bare)) {
        error(ctx, t, `\`type ${value}\` — a view type is a word, not a string`, `drop the quotes: \`type ${bare}\``);
        continue;
      }
      const level = C4_LEVELS.get(value.toLowerCase().replace(/[-_ ]/g, ""));
      if (level) {
        error(ctx, t, `\`type ${value}\` names a C4 level, and a view's type is a drawing`, level);
        continue;
      }
      // An error, not a warning: a misspelt type that only warned would still
      // render — as a different drawing.
      const sug = suggest(value, [...VIEW_TYPES]);
      error(ctx, t, `unknown view type \`${value}\``,
        sug ? `did you mean \`${sug}\`?` : `one of: ${VIEW_TYPES.map((t) => `\`${t}\` — ${VIEW_TYPE_SPECS[t].summary}`).join("; ")}`);
    }
    // `key: value` in a view body. Every key is refused; the fix writes the
    // statement, names the layout block for a layout word, or says what the
    // one key an agent reaches for (`description:`) is called here.
    for (const a of body.getChildren("Attr")) {
      const keyNode = a.getChild("Ident");
      const valueNode = a.getChild("Value");
      if (!keyNode || !valueNode) continue; // half-typed: `title:` with no value yet
      const key = ctx.text(keyNode);
      const value = ctx.text(valueNode);
      const sug = suggest(key, VIEW_STATEMENT_WORDS);
      error(ctx, a, `\`${key}:\` — a view's settings are statements, not attributes`,
        VIEW_STATEMENT_WORDS.includes(key) ? `drop the colon: \`${key} ${value}\``
          : VIEW_LAYOUT_WORDS.includes(key) ? `drop the colon and put it in the view's layout block: \`layout { ${key} ${value} }\``
            : key === "description" ? `a view's prose is \`about\`: \`about ${value}\``
              : sug ? `did you mean \`${sug} ${value}\`?`
                : `which drawing a view is is \`type ${VIEW_TYPES.join(" | ")}\`; everything else it says is a statement — \`title\`, \`scope\`, \`show flow\`, …`);
    }
  };

  /** The words a view statement node was written with, for the warnings
   *  that name it. */
  const STATEMENT_OF: Record<string, ViewStatement> = {
    TitleStmt: "title", AboutStmt: "about", ThemeStmt: "theme", TitleBlockStmt: "titleblock",
    LegendStmt: "legend", ScopeStmt: "scope", OnlyStmt: "only", IncludeStmt: "include",
    ExcludeStmt: "exclude", DetailStmt: "detail", ExpandStmt: "expand", PreviewStmt: "preview",
    ContextStmt: "context", HighlightStmt: "highlight", ColorStmt: "color", NoteStmt: "note",
    LayoutBlock: "layout",
  };

  /**
   * What a view's type asks of it (view/types.ts): the flow it needs, and a
   * warning on every statement it does not draw — each would otherwise be a
   * line that does nothing, which the check never allows (SPEC §12).
   */
  const checkViewType = (ctx: Ctx, body: SyntaxNode, view: SView) => {
    const type: ViewType = view.type;
    const spec = VIEW_TYPE_SPECS[type];
    if (spec.flow === "one" && view.showFlow === undefined) {
      const flows = model.flows.map((f) => f.id);
      // A `show flow` that failed to resolve has already said why; a second
      // error here would only repeat it.
      const tried = body.getChildren("ShowStmt").some((s) => s.getChild("flow"));
      if (!tried)
        error(ctx, view.typeLoc ?? view.loc,
          `a ${type} view draws one flow, and \`${view.name}\` shows none`,
          flows.length === 1
            ? `add \`show flow ${flows[0]}\``
            : flows.length
              ? `add \`show flow <id>\` — one of: ${flows.join(", ")}`
              : "declare the flow at the top level, `flow checkout { customer -> web -> api }`, then add `show flow checkout`");
    }
    // A drawing that *is* its flow has nothing to draw when the flow is empty.
    // Elsewhere an empty flow only warns (at the flow); here it is the view
    // that cannot be drawn, so the view says so, at its `show flow`.
    if (spec.flow === "one" && view.showFlow !== undefined) {
      const f = model.flows.find((x) => x.id === view.showFlow);
      if (f && f.steps.length === 0) {
        const show = body.getChildren("ShowStmt").find((st) => st.getChild("flow"));
        error(ctx, show ?? view.loc, `flow \`${f.id}\` has no steps, so a ${type} view has nothing to draw`,
          `give the flow its steps, \`flow ${f.id} { a -> b }\`, or show another flow`);
      }
    }
    if (!spec.altitude) {
      // `view orders { … }` is how an author customizes the container's own
      // view, the one a reader zooms into. A drawing with no altitude under
      // that name would leave two views called `orders`, one unreachable.
      if (model.containers.has(view.name))
        error(ctx, view.loc, `a ${type} view can't take the name \`${view.name}\` — it is the container's own view`,
          `name it for what it shows, \`${view.name}-${type}\` say; \`view ${view.name}\` is the drawing a reader zooms into`);
      // Neither a zoom target nor an altitude: a `scope` line was warned
      // about (or will be, below), and must not reach navigation.
      view.scope = undefined;
    }
    if (spec.draws === "all") return;
    for (const stmt of childrenOf(body)) {
      const word: ViewStatement | undefined = stmt.name === "ShowStmt"
        ? (stmt.getChild("flow") ? "show flow" : "show descriptions")
        : STATEMENT_OF[stmt.name];
      if (!word || draws(type, word)) continue;
      warn(ctx, stmt, `\`${word}\` has no effect in a ${type} view`,
        spec.skip?.[word] ?? `remove the line, or drop \`type ${type}\``);
    }
    // What was warned about is also not part of what the view shows: cleared,
    // so nothing downstream (the diff, the legend check) counts a line that
    // draws nothing as if it did.
    if (!draws(type, "only")) view.only = [];
    if (!draws(type, "include")) { view.include = []; view.includeStar = false; }
    if (!draws(type, "exclude")) view.exclude = [];
    if (!draws(type, "detail")) view.detail = [];
    if (!draws(type, "expand")) { view.expand = []; view.expandStar = false; }
    if (!draws(type, "preview")) { view.preview = []; view.previewStar = false; }
    if (!draws(type, "highlight")) view.highlight = [];
    if (!draws(type, "color")) view.colors = [];
    if (!draws(type, "note")) view.notes = [];
  };
  const childrenOf = (node: SyntaxNode): SyntaxNode[] => {
    const out: SyntaxNode[] = [];
    for (let c = node.firstChild; c; c = c.nextSibling) out.push(c);
    return out;
  };

  for (const { node: v, ctx } of rawViews) {
    const nameNode = v.getChild("Path");
    const bodyNode = v.getChild("ViewBody");
    if (!nameNode || !bodyNode) continue; // partial node from error recovery
    const name = ctx.text(nameNode);
    const body = bodyNode;
    const view: SView = {
      name, type: DEFAULT_VIEW_TYPE,
      only: [], include: [], includeStar: false, exclude: [], expand: [], expandStar: false,
      preview: [], previewStar: false, detail: [],
      context: "auto", highlight: [], colors: [], legend: null, notes: [],
      layout: { place: [], routes: [], align: [], channels: [] },
      loc: ctx.loc(v), file: ctx.name,
    };
    readViewType(ctx, body, view);
    // These three took their operand with a `!`, and every one of them threw a
    // raw `Cannot read properties of null` — exit 2, no location, no fix — the
    // moment the operand was missing or the wrong shape. That is any keystroke
    // between typing `title` and typing its string, so it crashed the language
    // server too, and it is what a cold agent hit by writing `scope *` (which
    // parses as a ScopeStmt with no Path). Same class as the `layout`-inside-a-
    // system crash from round 2: a `!` on a node that invalid input makes null.
    const scopeStmt = body.getChildren("ScopeStmt")[0];
    const scopePath = scopeStmt?.getChild("Path");
    if (scopeStmt && !scopePath)
      error(ctx, scopeStmt, "`scope` needs a single container path",
        "scope narrows a view to one container; to widen a view to everything use `include *`");
    else if (scopePath) {
      view.scope = resolve(ctx.text(scopePath), "", scopeStmt!, ctx);
      // A view stands *inside* a container. Scoped to a leaf it used to draw an
      // empty page with a "nothing to draw" warning. One probe agent wrote
      // exactly this to show a table's columns — which is what scoping the
      // table's container does (docs/notes/fields.md) — so the error names it.
      const leaf = view.scope ? model.nodes.get(view.scope) : undefined;
      if (leaf) {
        const parent = leaf.path.includes(".") ? leaf.path.slice(0, leaf.path.lastIndexOf(".")) : "";
        error(ctx, scopePath, `\`scope ${ctx.text(scopePath)}\` names a leaf — a view stands inside a container`,
          parent
            ? `write \`scope ${parent}\`${leaf.fields ? ` — \`${leaf.name}\` draws every field there` : ""}`
            : `drop the line — \`${leaf.name}\` sits at the top level${leaf.fields ? `; \`preview ${leaf.name}\` shows its fields` : ""}`);
        view.scope = parent || undefined;
      }
    }
    // auto: `view <container>` customizes that container's own view — an
    // architecture drawing. A view of another type named like a container is
    // just a name: it must not stand in for the container's zoom target.
    else if (model.containers.has(name) && hasAltitude(view.type)) view.scope = name;
    const title = body.getChildren("TitleStmt")[0];
    const titleStr = title?.getChild("String");
    if (title && !titleStr) error(ctx, title, "`title` needs a quoted string", 'title "My Diagram"');
    else if (titleStr) {
      view.title = ctx.str(titleStr);
      // whether it is cut depends on the diagram's width: render says so
      view.titleLoc = ctx.loc(title);
    }
    // `about`: one per view. A second would have to be joined to the first or
    // dropped, and choosing silently is the dropped-hint class the check forbids.
    const [about, ...more] = body.getChildren("AboutStmt");
    const aboutStr = about?.getChild("String");
    if (about && !aboutStr) error(ctx, about, "`about` needs a quoted string", 'about """What this view shows, and why"""');
    else if (aboutStr) { view.about = ctx.prose(aboutStr); checkProse(ctx, about, view.about, "`about`"); }
    for (const m of more)
      error(ctx, m, `view \`${view.name}\` already has an \`about\``, "a view has one `about` — join the two into one block string, a blank line between them");
    const theme = body.getChildren("ThemeStmt")[0];
    const themeIdent = theme?.getChild("Ident");
    if (theme && !themeIdent) error(ctx, theme, "`theme` needs a theme name", "theme dark");
    else if (themeIdent) {
      view.theme = ctx.text(themeIdent);
      checkTheme(ctx, themeIdent, view.theme);
    }
    // A background is the project's, never a view's: one background under every
    // view, so moving between them never swaps it and the interactive export
    // (which paints it once, behind them all) shows what each render shows.
    // The statement is parsed so this can say where the line goes.
    for (const bg of body.getChildren("BackgroundStmt")) {
      const id = bg.getChild("Ident");
      const name = id ? ctx.text(id) : undefined;
      error(ctx, bg, `\`background\` is set once for the whole project, not per view`,
        model.fileBackground !== undefined
          ? `delete this line — the file's \`background ${model.fileBackground}\` is drawn behind every view`
          : name === NO_BACKGROUND
            ? "delete this line — with no `background` line in the file, every view already draws on the flat canvas"
            : `move it to the top of the file, beside \`theme\`: \`background ${name && findBackground(name) ? name : backgroundNames()[0]}\``);
    }
    const inScope = view.scope ?? "";

    // `only` is the view's filter — the *which* axis, where `scope` is *where*.
    for (const on of body.getChildren("OnlyStmt")) {
      for (const t of on.getChild("TargetList")?.getChildren("Target") ?? []) {
        const tag = t.getChild("Tag");
        if (tag) view.only.push({ tag: ctx.text(tag).slice(1) });
        else {
          const path = t.getChild("Path");
          const r = path && resolve(ctx.text(path), inScope, t, ctx);
          if (r) view.only.push(r);
        }
      }
    }
    for (const inc of body.getChildren("IncludeStmt")) {
      if (inc.getChild("Star")) view.includeStar = true;
      for (const t of inc.getChild("TargetList")?.getChildren("Target") ?? []) {
        const tag = t.getChild("Tag");
        if (tag) view.include.push({ tag: ctx.text(tag).slice(1) });
        else {
          const path = t.getChild("Path");
          const r = path && resolve(ctx.text(path), inScope, t, ctx);
          if (r) view.include.push(r);
        }
      }
    }
    for (const exc of body.getChildren("ExcludeStmt")) {
      for (const t of exc.getChild("TargetList")?.getChildren("Target") ?? []) {
        const tag = t.getChild("Tag");
        if (tag) view.exclude.push({ tag: ctx.text(tag).slice(1) });
        else {
          const path = t.getChild("Path");
          const r = path && resolve(ctx.text(path), inScope, t, ctx);
          if (r) view.exclude.push(r);
        }
      }
    }
    // `detail` carries what `include` used to smuggle: draw an outside element
    // at its own depth rather than as its top-level context card.
    // The three altitude verbs take a comma list (grammar: PathList), and
    // `detail a, b` builds the same view as `detail a` over `detail b` — one
    // entry per path, in source order, so nothing downstream can tell the
    // spellings apart. Each path is resolved at its own location, so an
    // unknown id in a list points at the id, not the statement.
    const paths = (stmt: SyntaxNode) => stmt.getChild("PathList")?.getChildren("Path") ?? [];
    for (const d of body.getChildren("DetailStmt")) {
      const list = paths(d);
      if (!list.length) {
        error(ctx, d, "`detail` needs a path", "detail web.app");
        continue;
      }
      for (const path of list) {
        const r = resolve(ctx.text(path), inScope, path, ctx);
        if (r) view.detail.push(r);
      }
    }
    for (const ex of body.getChildren("ExpandStmt")) {
      if (ex.getChild("Star")) { view.expandStar = true; continue; }
      for (const path of paths(ex)) {
        const r = resolve(ctx.text(path), inScope, path, ctx);
        if (r) view.expand.push(r);
      }
    }
    // `preview` reads exactly as `expand` does; what it means of the target is
    // the view layer's call, beside the expand diagnostics it mirrors.
    for (const pv of body.getChildren("PreviewStmt")) {
      if (pv.getChild("Star")) { view.previewStar = true; continue; }
      for (const path of paths(pv)) {
        const r = resolve(ctx.text(path), inScope, path, ctx);
        if (r) view.preview.push(r);
      }
    }
    const ctxStmt = body.getChildren("ContextStmt")[0];
    if (ctxStmt) view.context = ctxStmt.getChild("off") ? "off" : "auto";
    for (const h of body.getChildren("HighlightStmt"))
      view.highlight.push(...h.getChildren("Tag").map((t) => ctx.text(t).slice(1)));
    for (const c of body.getChildren("ColorStmt")) {
      // `color #x` with the hue not yet typed is the editor's state on most
      // keystrokes — skip, never throw
      const tagNode = c.getChild("Tag");
      const hueNode = c.getChildren("Ident").pop();
      if (!tagNode || !hueNode) continue;
      const hue = checkHue(ctx, c, ctx.text(hueNode));
      if (!hue) continue;
      const tag = ctx.text(tagNode).slice(1);
      const prior = view.colors.find((x) => x.tag === tag);
      if (prior && prior.hue !== hue)
        warn(ctx, c, `color #${tag} is stated twice with different hues — the last wins`,
          `keep one \`color #${tag}\` line`);
      view.colors.push({ tag, hue, loc: ctx.loc(c) });
    }
    for (const show of body.getChildren("ShowStmt")) {
      const flowKw = show.getChild("flow");
      if (!flowKw) {
        // `show descriptions`: draw each leaf's description (not a table's)
        // under its name and subtitle in this view. Retired in 2026-09, when it squeezed a
        // description into the one caption line (now `subtitle:`'s) and cut it
        // at about thirty characters; it came back in 0.26.0 as its own block
        // of up to three wrapped lines, so the caption slot still belongs to
        // `subtitle:`.
        view.showDescriptions = true;
        continue;
      }
      const idNode = show.getChildren("Ident").pop();
      if (!idNode) continue;
      const flowId = ctx.text(idNode);
      if (!model.flows.some((f) => f.id === flowId)) {
        const s = suggest(flowId, model.flows.map((f) => f.id));
        error(ctx, show, `unknown flow \`${flowId}\``,
          s ? `did you mean \`${s}\`?` : `declare it: flow ${flowId} { a -> b -> c }`);
        continue;
      }
      // One flow per view. A second line used to win silently, which drew a
      // different numbering than half the source said. Where the drawing
      // *is* its flow, there is nothing a second one could mean: an error.
      // Elsewhere it warns and the last still wins, so a file that rendered
      // before view types still renders.
      if (view.showFlow !== undefined) {
        if (VIEW_TYPE_SPECS[view.type].flow === "one") {
          error(ctx, show, `\`show flow ${flowId}\` is the second flow in this view — a view shows one`,
            `keep one \`show flow\` line, and draw \`${flowId}\` in a view of its own`);
          continue;
        }
        warn(ctx, show, `\`show flow ${flowId}\` is the second flow in this view — a view shows one`,
          `keep one \`show flow\` line — this one wins today — and draw the other in a view of its own`);
      }
      view.showFlow = flowId;
    }
    readLegend(ctx, body, view);
    const tb = body.getChildren("TitleBlockStmt")[0];
    if (tb) {
      view.titleblock = attrsOf(ctx, tb.getChild("AttrBlock")).attrs;
      view.titleblockLoc = ctx.loc(tb);
    }
    for (const n of body.getChildren("NoteStmt")) {
      // half-typed `note` — anchor and text both arrive later
      const anchorNode = n.getChild("NoteAnchor");
      const textNode = n.getChild("String");
      if (!anchorNode || !textNode) continue;
      const noteText = ctx.prose(textNode);
      checkProse(ctx, n, noteText, "this note");
      // drawn whole, however long — but a note is a callout on one thing, and
      // past a few lines it is context for the whole view, which has a place
      const lines = noteBox(noteText, { metrics: "inter", scale: 1 }).prose.lines.length;
      if (lines > NOTE_LINES)
        warn(ctx, n, `this note runs to ${lines} lines`,
          `a note is a callout on one thing — what the whole view needs said goes in the view's \`about\`, under its title`);
      const meta = attrsOf(ctx, n.getChild("AttrBlock"));
      // A note takes one attr, with one value. `style: warn` used to draw a
      // plain note and say nothing — the dropped-hint class the check forbids.
      for (const key of Object.keys(meta.attrs))
        if (key !== "style")
          warn(ctx, n, `unknown note attribute \`${key}\``, "a note takes only `style: warning`");
      const NOTE_STYLES = ["warning"];
      if (meta.attrs.style !== undefined && !NOTE_STYLES.includes(meta.attrs.style)) {
        // `warn` is one edit past the did-you-mean budget, so a prefix reaches it
        const sug = suggest(meta.attrs.style, NOTE_STYLES) ?? NOTE_STYLES.find((v) => v.startsWith(meta.attrs.style));
        warn(ctx, n, `unknown note style \`${meta.attrs.style}\``,
          sug ? `did you mean \`${sug}\`?` : "the one style is `warning`; leave it off for a plain note");
      }
      let anchor: SNote["anchor"] | undefined;
      const relpos = anchorNode.getChild("RelPos");
      const corner = anchorNode.getChild("Corner");
      if (relpos) {
        const pathNode = anchorNode.getChild("Path");
        if (!pathNode) continue; // `note right-of` with the target unwritten
        const r = resolve(ctx.text(pathNode), inScope, anchorNode, ctx);
        if (r) anchor = { kind: "relpos", relpos: ctx.text(relpos) as any, target: r };
      } else if (corner) {
        anchor = { kind: "corner", corner: ctx.text(corner) as any };
      } else {
        const [a, b] = anchorNode.getChildren("Path");
        const from = resolve(ctx.text(a), inScope, a, ctx);
        const to = resolve(ctx.text(b), inScope, b, ctx);
        if (from && to) anchor = { kind: "edge", from, to };
      }
      if (anchor)
        view.notes.push({ anchor, text: noteText, style: meta.attrs["style"], loc: ctx.loc(n) });
    }

    for (const lb of body.getChildren("LayoutBlock")) {
      for (const t of ["DirectionStmt", "RowsStmt", "ColsStmt", "WrapStmt"])
        for (const extra of lb.getChildren(t).slice(1)) secondStatement(ctx, extra, t);
      const dir = lb.getChildren("DirectionStmt")[0];
      if (dir) view.layout.direction = ctx.text(dir.lastChild!) as "down" | "right";
      const den = lb.getChildren("DensityStmt")[0];
      const denIdent = den?.getChild("Ident");
      if (denIdent) {
        const val = ctx.text(denIdent);
        if (val === "compact" || val === "comfortable" || val === "spacious")
          view.layout.density = val;
        else error(ctx, den, `unknown density \`${val}\``, "use compact | comfortable | spacious");
      }
      const wrapStmt = lb.getChildren("WrapStmt")[0];
      const wrapNum = wrapStmt?.getChild("Number");
      if (wrapNum) {
        const n = Number(ctx.text(wrapNum));
        if (!Number.isInteger(n) || n < 2)
          error(ctx, wrapStmt, `\`wrap ${ctx.text(wrapNum)}\` — the band width must be a whole number of at least 2`,
            "wrap 5 puts up to five nodes in each band");
        else view.layout.wrap = { n, loc: ctx.loc(wrapStmt) };
      }
      const lin = lb.getChildren("LinesStmt")[0];
      const linIdent = lin?.getChild("Ident");
      if (linIdent) {
        const val = ctx.text(linIdent);
        if (val === "orthogonal" || val === "curved" || val === "straight")
          view.layout.lines = val;
        else error(ctx, lin, `unknown lines style \`${val}\``, "use orthogonal | curved | straight");
      }
      for (const al of lb.getChildren("AlignStmt")) {
        const nodes = al.getChildren("Path")
          .map((pathNode) => resolve(ctx.text(pathNode), inScope, pathNode, ctx))
          .filter((r): r is string => !!r);
        if (nodes.length >= 2) view.layout.align.push({ nodes, loc: ctx.loc(al) });
        else if (nodes.length === 1)
          warn(ctx, al, "`align` needs at least two elements", "align a b — b takes a's axis");
      }
      const rowsStmt = lb.getChildren("RowsStmt")[0];
      if (rowsStmt) {
        const rows: string[][] = [];
        const placed = new Set<string>();
        for (const rank of rowsStmt.getChildren("Rank")) {
          const row: string[] = [];
          for (const pathNode of rank.getChildren("Path")) {
            const r = resolve(ctx.text(pathNode), inScope, pathNode, ctx, { zones: true });
            if (!r) continue;
            if (placed.has(r)) {
              error(ctx, pathNode, `\`${ctx.text(pathNode)}\` appears in \`rows\` twice`,
                "a node can hold only one rank position; remove one occurrence");
              continue;
            }
            placed.add(r);
            row.push(r);
          }
          rows.push(row);
        }
        view.layout.rows = rows;
      }
      const colsStmt = lb.getChildren("ColsStmt")[0];
      if (colsStmt) {
        const cols: string[][] = [];
        const placed = new Set<string>();
        for (const rank of colsStmt.getChildren("Rank")) {
          const col: string[] = [];
          for (const pathNode of rank.getChildren("Path")) {
            const r = resolve(ctx.text(pathNode), inScope, pathNode, ctx, { zones: true });
            if (!r) continue;
            if (placed.has(r)) {
              error(ctx, pathNode, `\`${ctx.text(pathNode)}\` appears in \`cols\` twice`,
                "a node can hold only one column position; remove one occurrence");
              continue;
            }
            placed.add(r);
            col.push(r);
          }
          cols.push(col);
        }
        view.layout.cols = cols;
      }
      for (const ch of lb.getChildren("ChannelStmt")) {
        const list = ch.getChild("PathList");
        const targetNode = ch.getChildren("Path").at(-1);
        if (!list || !targetNode) continue; // partial node from error recovery
        const target = resolve(ctx.text(targetNode), inScope, targetNode, ctx);
        const sources = list.getChildren("Path")
          .filter((p) => p !== targetNode)
          .map((p) => resolve(ctx.text(p), inScope, p, ctx))
          .filter((r): r is string => !!r);
        if (!target) continue;
        if (sources.length < 2) {
          warn(ctx, ch, "`channel` needs at least two sources",
            "one source is just an edge — use `route` to steer it");
          continue;
        }
        view.layout.channels.push({ sources, target, loc: ctx.loc(ch) });
      }
      for (const pl of lb.getChildren("PlaceStmt")) {
        const [a, b] = pl.getChildren("Path");
        const node = resolve(ctx.text(a), inScope, a, ctx, { zones: true });
        const relposNode = pl.getChild("RelPos");
        const target = b ? resolve(ctx.text(b), inScope, b, ctx, { zones: true }) : undefined;
        if (node && target && relposNode)
          view.layout.place.push({
            node, target,
            relpos: ctx.text(relposNode) as RelPos,
            loc: ctx.loc(pl),
          });
      }
      for (const rt of lb.getChildren("RouteStmt")) {
        const [a, b] = rt.getChildren("Path");
        const from = resolve(ctx.text(a), inScope, a, ctx);
        const to = resolve(ctx.text(b), inScope, b, ctx);
        // a side belongs to the keyword before it — `to west` alone is the entry side, not the exit —
        // and the two may come in either order; a second `from` (or `to`) is a contradiction
        let fromNode: SyntaxNode | undefined, toNode: SyntaxNode | undefined, kw = "";
        for (let c = rt.firstChild; c; c = c.nextSibling) {
          if (c.name === "from" || c.name === "to") kw = c.name;
          if (c.name !== "Side") continue;
          if (kw === "from" ? fromNode : toNode)
            error(ctx, c, `\`route\` gives two \`${kw}\` sides`, `an edge ${kw === "from" ? "leaves" : "enters"} by one side — keep one \`${kw} <side>\``);
          else if (kw === "from") fromNode = c; else toNode = c;
        }
        const labelNode = rt.getChild("String");
        if (from && to)
          view.layout.routes.push({
            from, to,
            label: labelNode ? ctx.str(labelNode) : undefined,
            fromSide: fromNode ? (ctx.text(fromNode) as Side) : undefined,
            toSide: toNode ? (ctx.text(toNode) as Side) : undefined,
            loc: ctx.loc(rt),
          });
      }
    }

    // `wrap` *is* a rows statement, written by the engine; two rank
    // assignments for one view is the same contradiction as two `rows` lines.
    if (view.layout.wrap && (view.layout.rows || view.layout.cols))
      diagnostics.push({
        severity: "error",
        message: `\`wrap ${view.layout.wrap.n}\` and \`${view.layout.rows ? "rows" : "cols"}\` both assign bands in this view`,
        fix: "keep one: `wrap` folds the chain or fan-out for you; `rows`/`cols` spell the bands by hand",
        loc: view.layout.wrap.loc, file: ctx.name,
      });
    hintAgreement(view.layout, ctx);
    checkViewType(ctx, body, view);
    if (model.views.some((other) => other.name === view.name))
      error(ctx, view.loc, `duplicate view \`${view.name}\``,
        `\`render --view ${view.name}\` would pick one of them silently — rename or merge`);
    model.views.push(view);
  }

  for (const { node, d } of selfEdges) {
    const drawn = model.views.some((v) => {
      if (!VIEW_TYPE_SPECS[v.type].selfEdges || !v.showFlow) return false;
      const f = model.flows.find((x) => x.id === v.showFlow);
      return !!f?.steps.some((st) => st.from === node && st.to === node);
    });
    if (!drawn) diagnostics.push(d);
  }

  // SPEC §5: every container gets a default view, so zoom navigation always has
  // somewhere to land. Declaring `view <path>` explicitly customizes that view.
  const scoped = new Set(model.views.filter((v) => hasAltitude(v.type)).map((v) => v.scope).filter(Boolean) as string[]);
  for (const path of model.containers.keys()) {
    if (scoped.has(path)) continue;
    model.views.push({
      name: path,
      type: DEFAULT_VIEW_TYPE,
      scope: path,
      auto: true,
      only: [], include: [], includeStar: false, exclude: [], expand: [], expandStar: false,
      preview: [], previewStar: false, detail: [],
      context: "auto", highlight: [], colors: [], legend: null, notes: [],
      layout: { place: [], routes: [], align: [], channels: [] },
      loc: model.containers.get(path)!.loc,
      file: model.containers.get(path)!.file,
    });
  }

  // A `#tag` legend key shows the hue a view's `color #tag` line gives it. A
  // view that does not colour the tag simply leaves the entry out — one block
  // is meant to be pasted into every view — but a tag no view colours can
  // never show anywhere, which is a typo or a missing line.
  const coloured = [...new Set(model.views.flatMap((v) => v.colors.map((c) => c.tag)))];
  for (const v of model.views)
    if (v.legend && "entries" in v.legend)
      for (const e of v.legend.entries) {
        if (!e.key.startsWith("#") || coloured.includes(e.key.slice(1))) continue;
        // Round 37: an agent keyed the tag its view highlighted. A highlight
        // dims everything else and needs no key; a legend keys a colour.
        if (model.views.some((x) => x.highlight.includes(e.key.slice(1)))) {
          diagnostics.push({
            severity: "error",
            message: `\`${e.key}\` is highlighted, not coloured — a legend keys a colour, and a highlight needs no key`,
            fix: `drop the entry, or colour the tag: add a \`color ${e.key}\` line, with the hue you want, to the views it should colour`,
            loc: e.loc, file: v.file,
          });
          continue;
        }
        const s = suggest(e.key.slice(1), coloured);
        diagnostics.push({
          severity: "error",
          message: `\`${e.key}\` is coloured in no view, so its legend entry can never show`,
          fix: s ? `did you mean \`#${s}\`?`
            : `add a \`color ${e.key}\` line, with the hue you want, to the views it should colour`,
          loc: e.loc, file: v.file,
        });
      }

  // One mistake, one diagnostic — the rule the syntax pass and the align/cols
  // collapse already follow, applied to the loudest class there is. Round 16:
  // an agent declared nine nodes inside `system warehouse` and then referenced
  // them unqualified from a zone and a layout, and `check` answered with
  // twenty-eight `unknown id`s. Each one named its own fix, so the agent did
  // recover — but a wall of twenty-eight errors hides that it is a single
  // misunderstanding about scope, which is the thing worth telling them.
  collapseUnknownIds(diagnostics);

  // Fields nothing can ever show. A schema inside a container is always drawn
  // by that container's own view — the auto one counts, which is what lets an
  // author record a schema without changing a picture — so this fires only
  // where no view reaches the leaf's rows at all: a top-level leaf nobody
  // previews, `preview: none` on a leaf with no container, or a leaf its
  // container's declared view filters out. Resolved, not guessed: the rule
  // stack decides what draws. Only on a clean build, and only when some leaf
  // has fields, so every other project pays nothing.
  const fielded = [...model.nodes.values()].filter((n) => n.fields?.length);
  if (fielded.length && !diagnostics.some((d) => d.severity === "error")) {
    const drawn = new Set<string>();
    for (const v of model.views)
      for (const n of resolveView(model, v).nodes) if (n.fields) drawn.add(n.path);
    for (const n of fielded) {
      if (drawn.has(n.path)) continue;
      const parent = n.path.includes(".") ? n.path.slice(0, n.path.lastIndexOf(".")) : "";
      diagnostics.push({
        severity: "warning",
        message: `\`${n.name}\`'s fields are never drawn — no view shows them`,
        fix: !parent
          ? n.preview === "none"
            ? `\`preview: none\` keeps rows to a container's own view, and \`${n.name}\` has no container — drop it, then \`preview ${n.path}\` in a view`
            : `add \`preview ${n.path}\` to a view that shows \`${n.name}\` — a top-level leaf draws its fields only on request`
          : `the view of \`${parent}\` leaves \`${n.name}\` out (\`only\` or \`exclude\`) — its fields draw wherever \`${parent}\` is scoped or expanded with \`${n.name}\` in it`,
        loc: n.loc, file: n.file,
      });
    }
  }

  return {
    model,
    diagnostics,
    ok: !diagnostics.some((d) => d.severity === "error"),
  };
}

/** Fold N `unknown id` errors that all want the same container prefix into one.
 *  Conservative on purpose: only when every one of them agrees on the prefix,
 *  and only from three up — two is not yet a pattern, and naming the ids
 *  individually is more useful at that size. */
function collapseUnknownIds(diagnostics: Diagnostic[]): void {
  const byPrefix = new Map<string, { idx: number; ref: string }[]>();
  diagnostics.forEach((d, idx) => {
    if (d.severity !== "error") return;
    const ref = /^unknown id `([^`]+)`$/.exec(d.message)?.[1];
    const sug = d.fix && /^did you mean `([^`]+)`\?$/.exec(d.fix)?.[1];
    if (!ref || !sug || !sug.endsWith(`.${ref}`)) return;
    const prefix = sug.slice(0, -(ref.length + 1));
    if (!byPrefix.has(prefix)) byPrefix.set(prefix, []);
    byPrefix.get(prefix)!.push({ idx, ref });
  });
  for (const [prefix, hits] of byPrefix) {
    if (hits.length < 3) continue;
    const ids = [...new Set(hits.map((h) => h.ref))];
    const shown = ids.slice(0, 3).map((r) => `\`${r}\``).join(", ");
    const more = ids.length > 3 ? `, and ${ids.length - 3} more` : "";
    diagnostics[hits[0].idx] = {
      ...diagnostics[hits[0].idx],
      message: `${ids.length} ids are missing their \`${prefix}\` prefix — ${shown}${more}`,
      fix: `ids declared inside \`${prefix}\` are written \`${prefix}.<id>\` from outside it`,
    };
    for (const h of hits.slice(1)) diagnostics[h.idx] = null as unknown as Diagnostic;
  }
  for (let i = diagnostics.length - 1; i >= 0; i--)
    if (!diagnostics[i]) diagnostics.splice(i, 1);
}

export function formatDiagnostics(diags: Diagnostic[], file = "input"): string {
  return diags
    .map((d) => {
      const fix = d.fix ? `\n  ${d.fix}` : "";
      return `${d.file ?? file}:${d.loc.line}:${d.loc.col}  ${d.severity}: ${d.message}${fix}`;
    })
    .join("\n");
}
