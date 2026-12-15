// The pipeline itself: parse → model → layout → render. No host-specific I/O —
// see index.ts (Node) and browser.ts for how packs get registered.
import { buildModel, buildProject, formatDiagnostics, type ProjectFile } from "./model/build.js";
import { normalizeFiles } from "./model/source.js";
import { layoutView } from "./layout/layout.js";
import { renderSVG } from "./render/svg.js";
import { DRAWERS } from "./render/drawers.js";
import { DEFAULT_VIEW_TYPE } from "./view/types.js";
import { viewSubtitleCut, viewTitleCut } from "./metrics.js";
// the bundled face inventory — the HTML export hoists it, tests assert against it
export { allFaces, fontFaceCSS } from "./render/svg.js";
import { validateSVG } from "./render/validate.js";
import { mergeAdaptive } from "./render/adaptive.js";
import { themes, type Theme } from "./themes/index.js";
import { allPackNames, iconIds, iconMeta, iconExists, packExists, iconTitle } from "./model/packs.js";
import { packInfo } from "./packs/registry.js";
import { diffModels, formatDiff, formatDiffMarkdown } from "./diff/diff.js";
import { suggest } from "./model/suggest.js";
import { findBackground, NO_BACKGROUND, unknownBackground } from "./backgrounds/index.js";
import type { BuildResult, Diagnostic, Loc, SModel, SView } from "./model/types.js";
import { navViews, type NavView } from "./view/navigate.js";

export { buildModel, buildProject, formatDiagnostics, layoutView, renderSVG, validateSVG, themes };
export { DEFAULT_VIEW_TYPE, VIEW_TYPES, VIEW_TYPE_SPECS, type ViewType } from "./view/types.js";
// CRLF → LF, exported for hosts that map core's Loc offsets back into their own
// buffer: normalize that buffer first, or the positions are off by one per line
// on a Windows checkout (packages/vscode/src/features.ts is the one that does).
export { normalizeSource } from "./model/source.js";
// pack introspection — the editor tooling needs the same view of packs
// the compiler has (completion lists, hovers, validation).
export { allPackNames, iconIds, iconMeta, iconExists, packExists, iconTitle };
// semantic diff (SPEC §diff): model comparison, no layout involved
export { diffModels, formatDiff, formatDiffMarkdown };
// altitude navigation (DESIGN §11): scope arithmetic and the dive geometry.
// Pure, and shared — the playground and the interactive export must perform
// the same motion, so neither owns a copy of it.
export * from "./view/navigate.js";
export * from "./view/dive.js";
// the camera (docs/notes/pan-zoom.md): where pan and zoom put the picture. The
// arithmetic only — the DOM half is `attachCamera`, on the browser entry.
export * from "./view/camera.js";
// the interactive export: every view of a project in one self-contained file
export { exportHTML } from "./render/html.js";
export type { HTMLExportOpts, HTMLExportResult } from "./render/html.js";
export type { Change, ChangeKind, DiffResult, Weight } from "./diff/diff.js";

/**
 * The file a layout-stage diagnostic belongs to. The layouter sees one view,
 * not the files the model came from, so its diagnostics carried a loc and no
 * file: `check` printed `input:9:3`, and in a project of several files the
 * line alone named nothing. Their locs are the model's own objects — a
 * zone's, a system's `layout { }` block's, else something the view itself
 * declares — so the file is recovered by identity, not threaded through every
 * site that reports.
 */
function stampFile(model: SModel, view: SView): (d: Diagnostic) => Diagnostic {
  const byLoc = new Map<Loc, string | undefined>();
  for (const z of model.zones) byLoc.set(z.loc, z.file);
  for (const c of model.containers.values()) {
    if (!c.layout) continue;
    byLoc.set(c.layout.loc, c.file);
    for (const pl of c.layout.place) byLoc.set(pl.loc, c.file);
  }
  return (d) => {
    if (d.file !== undefined) return d;
    const file = byLoc.has(d.loc) ? byLoc.get(d.loc) : view.file;
    if (file === undefined) return d;
    const { loc, ...rest } = d;
    return { ...rest, file, loc };
  };
}

/** Diff two projects by source — the common entry point. */
export function diffProjects(before: ProjectFile[], after: ProjectFile[]) {
  return diffModels(buildProject(before).model, buildProject(after).model);
}

/** Every icon a source references — preload these before rendering in a browser. */
export function iconsUsedBy(files: ProjectFile[] | string): { pack: string; id: string }[] {
  const project = typeof files === "string" ? [{ name: "input", src: files }] : files;
  const { model } = buildProject(project);
  const refs = new Map<string, { pack: string; id: string }>();
  for (const n of model.nodes.values()) {
    if (n.icon) refs.set(`${n.icon.pack}/${n.icon.id}`, n.icon);
    const b = n.attrs["badge"];
    if (b?.includes("/")) refs.set(b, { pack: b.split("/")[0], id: b.split("/")[1] });
  }
  for (const z of model.zones) if (z.icon) refs.set(`${z.icon.pack}/${z.icon.id}`, z.icon);
  for (const c of model.containers.values()) {
    // Both of a card's marks: the kind glyph in its chip, and its own `icon:`
    // on the tile — which a detailed card's rows also draw for a nested
    // container. The icon was missing here from the day `icon:` was added, so
    // every `icon: sys/store` card was a bare plate in the playground while
    // the CLI, which loads packs from disk, drew it.
    for (const key of ["glyph", "icon"] as const) {
      const ref = c.attrs[key];
      if (ref?.includes("/")) refs.set(ref, { pack: ref.split("/")[0], id: ref.split("/")[1] });
    }
  }
  return [...refs.values()];
}

/** Icon search across installed packs — powers `squinch icons search`.
 *
 *  Matches every whitespace-separated word of the query against the id *and*
 *  the human title, treating `-` as a space. A raw substring test against the
 *  id alone is what shipped, and it failed on the most natural query anyone
 *  types: "front door", "key vault", "api management", "container registry"
 *  and "data factory" all returned nothing while the icons were right there.
 *
 *  A canonical id and its alias never both appear — one icon, one row. Callers
 *  that want to *show* the short forms (the CLI does, because SKILL.md teaches
 *  them and a result of only `azure/key-vaults` reads as proof that
 *  `azure/key-vault` doesn't exist) can look them up via `packInfo`. */
export function searchIcons(query: string, pack?: string): string[] {
  return searchIconsDetailed(query, pack).hits;
}

/** The same search, saying how it matched. `relaxed: true` means no icon
 *  matched every word, so the hits are the closest partial matches instead —
 *  callers that print for an agent loop label them (`no exact match —
 *  closest:`), because near-misses answer the question and an empty list
 *  forces a second pass with different words. Measured before ranking
 *  existed: `rag` returned eighteen sto*rag*e rows with `sys/rag` dead last,
 *  and "message queue" / "object storage" returned nothing at all. */
export function searchIconsDetailed(
  query: string,
  pack?: string,
): { hits: string[]; relaxed: boolean } {
  // Vendors are inconsistent about number — Azure has "Container Registries"
  // and "Data Factories" where everyone searches "container registry" and
  // "data factory" — so both sides are singularized before comparing.
  // Short words are left alone: stemming `sqs` to `sq` makes it match the `sq`
  // inside `postgresql`, and acronyms are exactly what people search by.
  const stem = (w: string) =>
    w.length < 5 ? w
      : w.endsWith("ies") ? `${w.slice(0, -3)}y`
      : w.endsWith("s") ? w.slice(0, -1)
      : w;
  const norm = (s: string) => s.toLowerCase().split(/[\s-]+/).filter(Boolean).map(stem).join(" ");
  // A query word that names an installed pack is a filter, not a search term:
  // `sys` should list the sys glyphs and `logos stripe` should look inside
  // logos — matching the literal letters instead surfaced azure's
  // `defender-…-system` rows while the pack itself stayed invisible, which
  // read as "there are no sys icons". Detected on the raw words, before
  // stemming turns `logos` into `logo`; an explicit `pack` argument wins, and
  // the word then stays an ordinary term. With no terms left, every icon in
  // the pack matches — the browsing listing that motivated this.
  let packFilter = pack;
  let rawWords = query.toLowerCase().split(/[\s-]+/).filter(Boolean);
  if (!packFilter) {
    const packWord = rawWords.find((w) => allPackNames().includes(w));
    if (packWord) {
      packFilter = packWord;
      rawWords = rawWords.filter((w) => w !== packWord);
    }
  }
  const words = rawWords.map(stem);
  const joined = words.join(" ");
  // Every icon in scope, scored. Ranking is what keeps the signal above the
  // substring noise: an id that IS the query outranks a whole-word match,
  // which outranks a substring hit — `rag` lists `sys/rag` first and the
  // sto*rag*e rows after, instead of eighteen rows deep. The row model is
  // unchanged from before ranking existed: aliases are ids too, and an alias
  // row is dropped only when its canonical also matched (`sqs` still answers
  // `aws/sqs`, one row per icon either way).
  type Scored = { hit: string; exact: number; whole: number; matched: number };
  const scored: Scored[] = [];
  for (const name of allPackNames()) {
    if (packFilter && name !== packFilter) continue;
    const haystack = (id: string) => norm(`${id} ${iconTitle(name, id) ?? ""}`);
    const matchedIds = new Set(
      iconIds(name).filter((id) => words.some((w) => haystack(id).includes(w)) || !words.length),
    );
    for (const id of matchedIds) {
      const hay = haystack(id);
      const hayWords = new Set(hay.split(" "));
      scored.push({
        hit: `${name}/${id}`,
        exact: joined && norm(id) === joined ? 1 : 0,
        whole: words.length && words.every((w) => hayWords.has(w)) ? 1 : 0,
        matched: words.filter((w) => hay.includes(w)).length,
      });
    }
  }
  // One row per icon: an alias row is dropped only when its canonical is in
  // the SAME result list. Checking the broader matched set instead deduped
  // `sys/vector-search` (a full match) against a canonical that had only
  // matched one word and was not being returned at all.
  const dedupe = (list: Scored[]) => {
    const present = new Set(list.map((s) => s.hit));
    return list.filter((s) => {
      const name = s.hit.slice(0, s.hit.indexOf("/"));
      const id = s.hit.slice(s.hit.indexOf("/") + 1);
      const canonical = (packInfo(name)?.aliases ?? {})[id];
      return !(canonical && present.has(`${name}/${canonical}`)); // canonical covers it
    });
  };
  const rank = (list: Scored[]) =>
    dedupe(list)
      .sort((a, b) => b.exact - a.exact || b.whole - a.whole || b.matched - a.matched || (a.hit < b.hit ? -1 : 1))
      .map((s) => s.hit);
  const full = scored.filter((s) => s.matched === words.length);
  if (full.length || !words.length) return { hits: rank(full), relaxed: false };
  // Nothing matched every word: fall back to partial matches, best first.
  // Capped — the point is a next move, not a directory listing.
  return { hits: rank(scored).slice(0, 12), relaxed: true };
}
export type { ProjectFile };
export type * from "./model/types.js";
// the one colour vocabulary, for editors that complete it and tests that sweep it
export { HUES, LEGEND_KEYS } from "./model/types.js";
export { hueOf } from "./themes/index.js";
// the background set, for hosts that list it (the playground picker) and
// paint it still behind a moving diagram
export {
  backdropSVG, backdropURL, BACKDROP_CUTS, backgroundList, NO_BACKGROUND,
  type BackdropCut, type BackgroundInfo,
} from "./backgrounds/index.js";
export type { Positioned } from "./layout/layout.js";
export type { Theme } from "./themes/index.js";

export interface RenderResult {
  svg?: string;
  diagnostics: Diagnostic[];
  ok: boolean;
  /** Present when the view shows a flow. `steps` counts the hops that actually
   *  render *at this altitude* — a step whose endpoints both lift into one card
   *  has nothing to draw — so it is the real length of the story, and the bound
   *  a viewer should step to. */
  flow?: { label: string; steps: number };
  /** The background the render drew, after the option, the view and the
   *  file were resolved; absent when it drew none. */
  background?: string;
}

/** Views a source declares, with the container each one scopes to (zoom targets). */
export function viewIndex(src: string): NavView[] {
  return navViews(buildModel(src).model);
}

/** One-call pipeline: source → SVG for a view (default: first/implicit view). */
export async function render(
  src: string,
  opts: {
    view?: string;
    theme?: string;
    embedFonts?: boolean;
    flowStep?: number;
    /** Emit one file carrying both palettes, switched by `prefers-color-scheme`
     *  — for embedding somewhere you do not control the background. Requires a
     *  theme with a `pairsWith` counterpart. */
    adaptive?: boolean;
    /** Stamp the root with `data-squinch` — see `RenderOpts.toolVersion`. */
    toolVersion?: string;
    /** A named background (`backgroundList()`), or `none`; overrides the
     *  file's own `background`. */
    background?: string;
    /** Leave the background out of the SVG for a host that paints it behind
     *  the diagram with `backdropSVG` — see `RenderOpts.backgroundBehind`. */
    backgroundBehind?: boolean;
  } = {},
): Promise<RenderResult> {
  return renderProject([{ name: "input", src }], opts);
}

/** Multi-file project pipeline: files merge into one model namespace (SPEC §2). */
export async function renderProject(
  input: ProjectFile[],
  opts: {
    view?: string;
    theme?: string;
    embedFonts?: boolean;
    flowStep?: number;
    /** Emit one file carrying both palettes, switched by `prefers-color-scheme`
     *  — for embedding somewhere you do not control the background. Requires a
     *  theme with a `pairsWith` counterpart. */
    adaptive?: boolean;
    /** Hoist shared definitions out of this SVG — see `RenderOpts.collectDefs`.
     *  Used by the interactive HTML export, where every view shares a document
     *  and therefore one set of defs. */
    collectDefs?: Map<string, string>;
    defsScope?: string;
    /** Stamp the root with `data-squinch` — see `RenderOpts.toolVersion`. */
    toolVersion?: string;
    /** A named background (`backgroundList()`), or `none`; overrides the
     *  file's own `background`. */
    background?: string;
    /** Leave the background out of the SVG for a host that paints it behind
     *  the diagram with `backdropSVG` — see `RenderOpts.backgroundBehind`. */
    backgroundBehind?: boolean;
  } = {},
): Promise<RenderResult> {
  // Normalized here as well as inside buildProject: this is a public entry
  // point, so anything it derives from the source text — today the model, and
  // whatever a later render option reads — sees LF regardless of how the file
  // was checked out (model/source.ts). Idempotent, so the second pass is free.
  const files = normalizeFiles(input);
  const built: BuildResult = buildProject(files);
  if (!built.ok) return { diagnostics: built.diagnostics, ok: false };

  let view: SView | undefined = opts.view
    ? built.model.views.find((v) => v.name === opts.view)
    : built.model.views[0];
  // A view name that doesn't exist used to fall through to the implicit default
  // below: a *different* diagram, rendered successfully, exit 0. In an agent
  // loop driven by exit codes that is the worst possible failure — a typo buys
  // you a plausible picture with none of your view's settings.
  if (opts.view && !view) {
    const names = built.model.views.map((v) => v.name);
    return {
      diagnostics: [
        ...built.diagnostics,
        {
          severity: "error",
          message: `unknown view \`${opts.view}\``,
          fix: names.length
            ? ((m) => (m ? `did you mean \`${m}\`? ` : "") + `views: ${names.join(", ")}`)(
                suggest(opts.view, names),
              )
            : "this project declares no views",
          loc: { from: 0, to: 0, line: 1, col: 1 },
        },
      ],
      ok: false,
    };
  }
  if (!view) {
    // implicit default view: everything (auto view of sole top-level container)
    const first = [...built.model.containers.keys()][0];
    view = {
      name: first ?? "default", type: DEFAULT_VIEW_TYPE, scope: first,
      only: [], include: [], includeStar: false, exclude: [], expand: [], expandStar: false,
      preview: [], previewStar: false, detail: [],
      context: "auto", highlight: [], colors: [], legend: null, notes: [],
      layout: { place: [], routes: [], align: [], channels: [] },
      loc: { from: 0, to: 0, line: 1, col: 1 },
    };
  }

  // Dark is the default render. The one exception is an adaptive render with
  // no theme named anywhere: an adaptive file is a light render carrying a
  // dark override (the media query is `prefers-color-scheme: dark`), so its
  // base has to be light — naming `dark` for it is still the error below.
  const themeName = opts.theme ?? view.theme ?? built.model.fileTheme ?? (opts.adaptive ? "light" : "dark");
  const theme: Theme | undefined = themes[themeName];
  const diagnostics = [...built.diagnostics];
  if (!theme)
    return {
      diagnostics: [...diagnostics, {
        severity: "error",
        message: `unknown theme \`${themeName}\``,
        fix: `available: ${Object.keys(themes).join(", ")}`,
        loc: view.loc,
      }],
      ok: false,
    };

  // The background: the caller's choice, else the file's. A view has none of
  // its own. `none` from the caller turns the file's off.
  const bgName = opts.background ?? built.model.fileBackground;
  const background = bgName && bgName !== NO_BACKGROUND ? bgName : undefined;
  if (background && !findBackground(background))
    // a file's own line was checked by the build; this is a host's option
    return {
      diagnostics: [...diagnostics, { severity: "error", ...unknownBackground(background, true), loc: view.loc }],
      ok: false,
    };

  // Laid out once, by the view's type, and drawn per palette below.
  const prepared = await DRAWERS[view.type](built.model, view, theme.font, {
    embedFonts: opts.embedFonts,
    flowStep: opts.flowStep,
    collectDefs: opts.collectDefs,
    defsScope: opts.defsScope,
    toolVersion: opts.toolVersion,
    background,
    backgroundBehind: opts.backgroundBehind,
  });
  diagnostics.push(...prepared.diagnostics.map(stampFile(built.model, view)));
  // The header's room follows the drawing's width, so whether its title or
  // subtitle is cut is known only now: a wide diagram sets a long title whole.
  const font = [theme.font.scale, theme.font.metrics] as const;
  if (prepared.title && viewTitleCut(prepared.title, prepared.width, ...font))
    diagnostics.push(stampFile(built.model, view)({
      severity: "warning", loc: view.titleLoc ?? view.loc,
      message: `title of view \`${view.name}\` is ${prepared.title.length} characters — it will be cut off`,
      // A title the view did not write (a sequence takes its flow's label)
      // is not the view's to shorten: the fix is a title of its own.
      fix: view.title
        ? "a title gets two lines: shorten it, and say the rest in the view's `about`"
        : `the title comes from the flow's label: give the view a shorter one, \`title "…"\``,
    }));
  const tbSub = view.titleblock?.["subtitle"];
  if (tbSub && viewSubtitleCut(tbSub, prepared.width, ...font))
    diagnostics.push(stampFile(built.model, view)({
      severity: "warning", loc: view.titleblockLoc ?? view.loc,
      message: `titleblock subtitle of view \`${view.name}\` is ${tbSub.length} characters — it will be cut off`,
      fix: "the subtitle is one line: shorten it, and say the rest in the view's `about`",
    }));
  if (diagnostics.some((d) => d.severity === "error")) return { diagnostics, ok: false };
  const { flow, draw } = prepared;
  // One geometry, drawn once per palette. Layout depends on the theme only
  // through its font, and an adaptive pair shares that font — so both draws
  // come off the same layout and cannot disagree about anything but colour.
  // That is what makes folding them into one file safe.

  let svg = draw(theme);
  if (opts.adaptive) {
    const pair = theme.pairsWith ? themes[theme.pairsWith] : undefined;
    if (!pair) {
      const pairable = Object.values(themes).filter((x) => x.pairsWith).map((x) => x.name);
      return {
        diagnostics: [...diagnostics, {
          severity: "error",
          message: `theme \`${themeName}\` has no dark counterpart to pair with`,
          fix:
            "an adaptive SVG is a light theme carrying a dark override; " +
            `render one of: ${pairable.join(", ")}`,
          loc: view.loc,
        }],
        ok: false,
      };
    }
    svg = mergeAdaptive(svg, draw(pair));
  }

  return { svg, diagnostics, ok: true, ...(flow ? { flow } : {}), ...(background ? { background } : {}) };
}
