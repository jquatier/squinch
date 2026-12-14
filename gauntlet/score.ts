// Gauntlet scorer (docs/ENGINEERING.md §Verification). Deterministic: builds each
// solution, renders every declared view in both themes, validates the SVG, and
// checks the prompt's structural expectations. Run from the repo root:
//
//   npx tsx gauntlet/score.ts [solutionsDir] [--deep] [--json]
//
// solutionsDir defaults to gauntlet/solutions — whatever the last `run.ts`
// round produced and the maintainer reviewed. Pass a directory to score a
// stashed run for comparison.
//
// --deep adds renderer coverage beyond "does it draw": every theme, a PNG
// through resvg, a determinism byte-compare, the auto views, and two structural
// probes (see below). `run.ts` always passes it; CI's per-push step does not,
// for speed.
//
// --json emits [{id, pass, problems}] so run.ts can merge results structurally
// rather than scraping PASS/FAIL text.
//
// **Exit 0 only when every prompt passes.** BAR is what a *run* is judged
// against — "did this cold round clear the Phase-3 bar" — but the committed
// corpus is the reviewed current state, so one silent failure in it is a
// regression, not an acceptable 19/20.
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildProject, renderProject, validateSVG, formatDiagnostics, themes, layoutView,
} from "../packages/core/dist/index.js";
import { svgToPng } from "../packages/cli/src/raster.js";

interface Expect {
  minNodes?: number;
  minSystems?: number;
  minViews?: number;
  minAsync?: number;
  /** At least this many edges carry `subtitle:` — the prompt gave each call a
   *  verb and, as a lesser detail, what it runs over, and the second belongs
   *  on the quieter line rather than packed into the label. */
  minEdgeSubtitles?: number;
  minNotes?: number;
  minZones?: number;
  minFlows?: number;
  requirePerson?: boolean;
  requireExternal?: boolean;
  requireHighlight?: boolean;
  requireTag?: string;
  /** some declared view must show strictly fewer elements than the widest —
   *  i.e. a real lens exists, however the author chose to build it */
  requireNarrowerView?: boolean;
  /** a view must render a declared flow */
  requireFlowShown?: boolean;
  /** Some declared view is a sequence (`type sequence` with `show flow`,
   *  SPEC §5 View types) — the prompt asks for the drawing by its everyday
   *  name, never for the statement, so this tests that the agent found the
   *  view type (references/views.md) rather than numbering a flow on boxes. */
  requireSequenceView?: boolean;
  /** Some view draws a legend: a written `legend { }` with at least one
   *  entry the view has marks for (docs/notes/legend.md). `legend auto` draws
   *  nothing, so it does not count — its warning fails the run anyway. */
  requireLegend?: boolean;
  /** a view must use a channel trunk */
  requireChannel?: boolean;
  /** at least one node must use an icon from this pack */
  requirePack?: string;
  /** how many *distinct* `animate:` values the edges must carry — cadence as
   *  meaning only reads if the diagram contrasts two of them */
  requireAnimate?: number;
  /** some node must badge this `pack/id` — the licence-clean way to draw a
   *  platform that ships no icons (SPEC §nodes) */
  requireBadge?: string;
  /** a view must carry a titleblock */
  requireTitleblock?: boolean;
  /** The diagram draws on one of these backgrounds — the file's line, the
   *  only place one is set. The prompt asks by feel, never by name, so this tests
   *  that the agent found the set (references/backgrounds.md) and picked a
   *  fitting one; an unknown name already fails the build. */
  background?: string[];
  /** Some declared view carries `about` — the context section above the
   *  diagram (docs/notes/prose.md), rather than a note stretched to hold it
   *  or text added to the rendered file. */
  requireAbout?: boolean;
  /** Patterns (multiline) the `about` of one view must all match: the
   *  formatting the prompt asked for came through as prose formatting. */
  aboutMatches?: string[];
  /** A leaf's schema (docs/notes/fields.md). Each pair is [label pattern, n]:
   *  some leaf labelled like the first declares at least n fields. */
  fields?: [string, number][];
  /** Key columns carry their marker. Each triple is [label pattern, marker
   *  pattern, n]: the leaf has at least n fields with a marker like the
   *  second — a composite key marks every column of it, never one. */
  keyed?: [string, string, number][];
  /** Each pair is [field name pattern, target label pattern]: some field
   *  matching the first has a `ref` that resolved to something labelled like
   *  the second. */
  refs?: [string, string][];
  /** Some view — declared or a container's auto view — lays out a leaf with
   *  its field rows: the schema can be seen, not just written. */
  requireFieldsShown?: boolean;
  /** A declared view says `show descriptions`, and at least three leaves or
   *  people have one to draw: the prompt wanted each box's sentence printed
   *  on the diagram, where hover is no use. */
  requireDescriptionsShown?: boolean;
  /** No leaf may declare fields: the prompt asked for tables, not columns,
   *  and an unasked schema is noise (the negative half of the probe). */
  forbidFields?: boolean;
  /** Relationship marks (docs/notes/relationship-marks.md). Each entry is
   *  [from label, to label, from word, to word], all patterns: some edge from
   *  a leaf labelled like the first to one like the second carries marks like
   *  the last two — or runs the other way with the words the other way. */
  marks?: [string, string, string, string][];
  /** Some view lays out an edge with its marks: they can be seen. */
  requireMarksShown?: boolean;
  /** No edge may carry marks: the prompt gave no cardinality, and a guessed
   *  mark on a reviewed diagram reads as a fact. */
  forbidMarks?: boolean;
  /** No mark may state optionality (`exactly-one`, `zero-or-one`,
   *  `one-or-many`, `zero-or-many`): the prompt says which table belongs to
   *  which and nothing about required or optional. Plain `one` / `many` are
   *  a fair reading of "belongs to"; a ring or a second bar is a guess. */
  forbidOptionality?: boolean;
  icons?: string[][];
  /** Ownership, read off the model. Each pair is [container, thing]: something
   *  labelled like the second sits inside a container labelled like the first,
   *  at any depth — "the tables are in the database", however it was spelled.
   *  Named by label pattern, as `layout` does, since ids are the agent's. */
  inside?: [string, string][];
  /** Each pair shares a parent: both top-level, or both direct children of one
   *  container. The other half of `inside` — nothing was invented to hold one
   *  of them apart from the other. */
  siblings?: [string, string][];
  /** Something is labelled like each pattern — a thing or a container. For a
   *  prompt about real code: the services the code has are in the picture,
   *  however the agent grouped or named them. */
  labels?: string[];
  /** Each pair is a call the code makes: some edge runs from something
   *  labelled like the first to something labelled like the second. Either
   *  end may be matched by a container around the endpoint — a service drawn
   *  as a system holding its API and its store is the same service. `--` and
   *  `<->` count both ways. */
  edges?: [string, string][];
  /** Geometry, read off a laid-out view — a "does the picture say so" test
   *  that is construct-agnostic: however the author got there (a container's
   *  own layout block, interior paths in a view's rows, `wrap`, a
   *  hand-written fold), the arrangement asked for is what is checked. Nodes
   *  are named by a case-insensitive label pattern, never by id, since ids
   *  are the agent's to choose. */
  layout?: {
    /** which declared view; default: the one drawing the most nodes */
    view?: string;
    /** check every declared view, not just one — "this arrangement holds
     *  wherever the system is opened" */
    allViews?: boolean;
    /** a's bottom edge sits above b's top edge */
    above?: [string, string][];
    /** a and b share a row (vertical overlap), a to the left of b */
    beside?: [string, string][];
    /** every listed node on one row, left to right in that order */
    row?: string[][];
    /** the view's width ÷ height must fall in this band */
    aspect?: { min?: number; max?: number };
  };
}
interface Prompt { id: string; prompt: string; expect: Expect }

const here = dirname(fileURLToPath(import.meta.url));
const prompts: Prompt[] = JSON.parse(readFileSync(join(here, "prompts.json"), "utf8"));
const args = process.argv.slice(2);
const DEEP = args.includes("--deep");
const JSON_OUT = args.includes("--json");
const positional = args.find((a) => !a.startsWith("--"));
const solutionsDir = positional ? resolve(positional) : join(here, "solutions");

/** The bar a cold *run* is judged against: the original 8/10, kept at 80%
 *  of however many prompts there are. Not the exit condition — see the header. */
const BAR = Math.ceil(prompts.length * 0.8);
let passed = 0;
const lines: string[] = [];
const results: { id: string; pass: boolean; problems: string[] }[] = [];

for (const p of prompts) {
  const file = join(solutionsDir, `${p.id}.squinch`);
  const problems: string[] = [];

  if (!existsSync(file)) {
    lines.push(`FAIL  ${p.id}  no solution file`);
    results.push({ id: p.id, pass: false, problems: ["no solution file"] });
    continue;
  }
  const src = readFileSync(file, "utf8");
  const built = buildProject([{ name: `${p.id}.squinch`, src }]);
  const errors = built.diagnostics.filter((d) => d.severity === "error");
  if (errors.length) {
    lines.push(`FAIL  ${p.id}  check errors:\n${formatDiagnostics(errors)}`);
    results.push({ id: p.id, pass: false, problems: errors.map((d) => d.message) });
    continue;
  }
  // A warning is a failure here, and this is the only place that can enforce it:
  // `squinch check` exits 0 on warnings by design, so nothing downstream of the
  // agent notices. Every warning the engine emits means "this file is valid but
  // probably not the diagram that was asked for" — an inert hint, a lens that
  // filtered nothing, a zone that vanished. A corpus entry carrying one is a
  // diagram nobody would want, sitting in the set we point at as the standard.
  //
  // This was computed and then only ever printed, while a comment below claimed
  // warnings were already a failure and used that to justify deleting the
  // hint-effectiveness probe. They were not.
  const warnings = built.diagnostics.filter((d) => d.severity === "warning");
  for (const w of warnings) problems.push(`warning: ${w.message}`);

  // render every explicitly declared view (or the sole auto view). Shallow does
  // light+dark, which is the CI gate; --deep sweeps every theme the engine
  // declares — read off `themes` rather than a literal, so a sixth is covered
  // the day it lands.
  const explicit = built.model.views.filter((v) => !v.auto);
  const views = (explicit.length ? explicit : built.model.views.slice(0, 1)).map((v) => v.name);
  const sweep = DEEP ? Object.keys(themes) : ["light", "dark"];
  const render = (view: string, opts: Record<string, unknown> = {}) =>
    renderProject([{ name: `${p.id}.squinch`, src }], { view, theme: "light", ...opts });

  // Layout-stage warnings only exist once a view is laid out, so `buildProject`
  // above cannot see them — and they are exactly the "silent construct" class:
  // an inert hint, a zone that vanished, sides ignored on a same-rank edge.
  // Deduped, because the same warning repeats for every theme.
  const seenWarnings = new Set<string>();
  for (const view of views)
    for (const theme of sweep) {
      const r = await render(view, { theme });
      if (!r.ok) problems.push(`render failed: ${view}/${theme}`);
      else {
        const valid = validateSVG(r.svg!);
        if (!valid.ok) problems.push(`invalid SVG (${view}/${theme}): ${valid.error}`);
      }
      for (const d of r.diagnostics)
        if (d.severity === "warning" && !seenWarnings.has(d.message)) {
          seenWarnings.add(d.message);
          problems.push(`warning (${view}): ${d.message}`);
        }
    }

  if (DEEP) {
    // Auto views: the SPA zooms into them and nothing else in CI draws one.
    for (const v of built.model.views.filter((x) => x.auto)) {
      const r = await render(v.name);
      if (!r.ok) problems.push(`render failed: auto view ${v.name}`);
      else if (!validateSVG(r.svg!).ok) problems.push(`invalid SVG: auto view ${v.name}`);
    }

    // Determinism is the product's premise; asserted elsewhere only on
    // synthetic input. Here it runs over 20 real diagrams for free.
    const a = await render(views[0]);
    const b = await render(views[0]);
    if (a.ok && b.ok && a.svg !== b.svg) problems.push("non-deterministic render");

    // resvg *panics* rather than throwing when it dislikes geometry, and these
    // are the most varied real inputs available to point at it.
    if (a.ok)
      try {
        svgToPng(a.svg!);
      } catch (err) {
        problems.push(`png rasterize failed: ${(err as Error).message.slice(0, 80)}`);
      }

    // There is deliberately no "do the layout hints change the render" probe
    // here, though round 3's finding #1 was exactly that. Tried and removed: a
    // render-diff cannot tell a *discarded* hint from a merely *redundant* one,
    // and redundant is the common case — `rows [fd] [app] [sql cache kv ai]`
    // over a fan-out describes what the layout already does, so the SVGs match and the
    // hint is still honoured. It fired on 6 of 20 good solutions.
    //
    // The real defect has a real detector instead: the engine warns on hints it
    // drops, and warnings are a failure — which is true as of the loop above,
    // and was not true when this comment first claimed it. The probe was
    // deleted in favour of a gate that did not yet exist.

    // Probe — view distinctness. Two declared views drawing the same picture
    // means one of them is inert; generalises `requireNarrowerView`.
    if (views.length > 1) {
      const svgs = await Promise.all(views.map(async (v) => (await render(v)).svg));
      const seen = new Map<string, string>();
      for (let i = 0; i < views.length; i++) {
        const prev = svgs[i] && seen.get(svgs[i]!);
        if (prev) problems.push(`views \`${prev}\` and \`${views[i]}\` render identically`);
        else if (svgs[i]) seen.set(svgs[i]!, views[i]);
      }
    }
  }

  // structural expectations
  const e = p.expect;
  const m = built.model;
  const nodes = [...m.nodes.values()];
  const systems = [...m.containers.values()].filter((c) => c.kind === "system");
  const asyncEdges = m.edges.filter((ed) => ed.arrow === "~>");
  // edges carry tags too — `api -> create { tags: #hot-path }` — and leaving
  // them out reported "missing tag" for a diagram that tags only its edges,
  // which is a perfectly good way to answer "mark the sensitive paths"
  const allTags = new Set([
    ...nodes.flatMap((n) => n.tags),
    ...[...m.containers.values()].flatMap((c) => c.tags),
    ...m.edges.flatMap((e) => e.tags),
  ]);
  // A container's authored `icon:` is drawn on its card, so an agent that
  // models "an AKS cluster running the new services" as a system with
  // `icon: azure/aks` and services inside has used the icon the prompt asked
  // for — round 25 scored that as missing, and the diagram was the better one.
  const iconIdsUsed = new Set([
    ...nodes.map((n) => n.icon?.id),
    ...[...m.containers.values()].map((c) => c.attrs["icon"]?.split("/")[1]),
  ].filter(Boolean) as string[]);

  // Every declared entity is drawn as something — a leaf as a node, a
  // container as a card — so a prompt's "at least N things" counts both.
  const drawn = nodes.length + m.containers.size;
  if (e.minNodes && drawn < e.minNodes)
    problems.push(`nodes ${drawn} < ${e.minNodes}`);
  if (e.minSystems && systems.length < e.minSystems)
    problems.push(`systems ${systems.length} < ${e.minSystems}`);
  if (e.minViews && explicit.length < e.minViews)
    problems.push(`views ${explicit.length} < ${e.minViews}`);
  if (e.minAsync && asyncEdges.length < e.minAsync)
    problems.push(`async edges ${asyncEdges.length} < ${e.minAsync}`);
  if (e.minEdgeSubtitles) {
    const subtitled = m.edges.filter((ed) => ed.attrs.subtitle).length;
    if (subtitled < e.minEdgeSubtitles)
      problems.push(`edges with a subtitle ${subtitled} < ${e.minEdgeSubtitles}`);
  }
  if (e.requireDescriptionsShown) {
    const described = nodes.filter((n) => n.description).length;
    if (described < 3) problems.push(`descriptions ${described} < 3`);
    if (!m.views.some((v) => !v.auto && v.showDescriptions))
      problems.push("no declared view draws descriptions (`show descriptions`)");
  }
  if (e.minNotes) {
    const notes = m.views.reduce((acc, v) => acc + v.notes.length, 0);
    if (notes < e.minNotes) problems.push(`notes ${notes} < ${e.minNotes}`);
  }
  if (e.requirePerson && !nodes.some((n) => n.kinds.includes("person") || n.icon?.id === "person"))
    problems.push("no person");
  // a whole `system … external` counts: since containers can carry the kind,
  // checking leaf nodes alone reported "no external node" for a diagram whose
  // external thing was the system card
  if (
    e.requireExternal
    && !nodes.some((n) => n.kinds.includes("external"))
    && ![...m.containers.values()].some((c) => c.kinds.includes("external"))
  )
    problems.push("no external node");
  if (e.requireHighlight && !m.views.some((v) => v.highlight.length > 0))
    problems.push("no highlight view");
  if (e.requireTag && !allTags.has(e.requireTag)) problems.push(`missing tag #${e.requireTag}`);
  if (e.minZones && m.zones.length < e.minZones)
    problems.push(`zones ${m.zones.length} < ${e.minZones}`);
  if (e.minFlows && m.flows.length < e.minFlows)
    problems.push(`flows ${m.flows.length} < ${e.minFlows}`);
  if (e.requireFlowShown && !m.views.some((v) => v.showFlow))
    problems.push("no view renders a flow (`show flow <id>`)");
  if (e.requireSequenceView && !m.views.some((v) => !v.auto && v.type === "sequence" && v.showFlow))
    problems.push("no sequence view (`type sequence` with `show flow <id>`)");
  if (e.requireLegend) {
    let drawn = false;
    for (const v of m.views.filter((x) => x.legend && "entries" in x.legend)) {
      const { positioned } = await layoutView(m, v);
      if (positioned.legend && "entries" in positioned.legend && positioned.legend.entries.length) { drawn = true; break; }
    }
    if (!drawn) problems.push("no view draws a legend (`legend { -> \"…\" }`, an entry for a mark it draws)");
  }
  if (e.requireChannel && !m.views.some((v) => v.layout.channels.length))
    problems.push("no channel trunk");
  if (e.requireNarrowerView) {
    const counts = await Promise.all(
      explicit.map(async (v) => {
        const r = await renderProject([{ name: `${p.id}.squinch`, src }], { view: v.name });
        return r.ok ? (r.svg!.match(/data-kind="(leaf|card)"/g) ?? []).length : 0;
      }),
    );
    if (counts.length < 2 || Math.min(...counts) >= Math.max(...counts))
      problems.push("no view narrows the picture — every view shows the same elements");
  }
  if (e.requireAnimate) {
    // distinct values, not edge count: ten edges all `flow` is one statement
    // about the system, and the prompt asked for a contrast. Counted as the
    // reader sees them: a `~>` edge drifts unless told otherwise, and
    // `animate: false` holds one still — round 37's agent contrasted drifting
    // streams, a still nightly batch and a pulsing poll, and the old count
    // (written values only, `false` skipped) saw one. A sync edge that says
    // nothing states nothing, so defaults alone never make a contrast.
    const motion = (x: (typeof m.edges)[number]) =>
      x.attrs["animate"] === "false" ? "still" : x.attrs["animate"] ?? (x.arrow === "~>" ? "flow" : undefined);
    const kinds = new Set(m.edges.map(motion).filter((v) => v));
    if (kinds.size < e.requireAnimate)
      problems.push(`animate: ${kinds.size} distinct value(s) < ${e.requireAnimate}`);
  }
  if (e.requireBadge && !nodes.some((n) => n.attrs["badge"] === e.requireBadge))
    problems.push(`no node badged \`${e.requireBadge}\``);
  if (e.requireTitleblock && !m.views.some((v) => v.titleblock))
    problems.push("no view carries a titleblock");
  if (e.background) {
    if (!m.fileBackground || !e.background.includes(m.fileBackground))
      problems.push(`background: ${m.fileBackground ?? "none set"}, wanted one of ${e.background.join(" | ")}`);
  }
  if ((e.requireAbout || e.aboutMatches) && !m.views.some((v) => !v.auto && v.about))
    problems.push("no view carries an `about`");
  else if (e.aboutMatches) {
    const missing = (v: (typeof m.views)[number]) => e.aboutMatches!.filter((p) => !new RegExp(p, "m").test(v.about ?? ""));
    const best = m.views.filter((v) => v.about).map(missing).sort((a, b) => a.length - b.length)[0];
    for (const p of best) problems.push(`\`about\` does not match /${p}/`);
  }
  if (e.requirePack && !nodes.some((n) => n.icon?.pack === e.requirePack))
    problems.push(`no icon from the \`${e.requirePack}\` pack`);
  for (const anyOf of e.icons ?? [])
    if (!anyOf.some((id) => iconIdsUsed.has(id)))
      problems.push(`missing icon: ${anyOf.join(" | ")}`);

  if (e.inside || e.siblings) {
    const named = (x: { label?: string; name: string }) => x.label ?? x.name;
    const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf(".")));
    const entities = [...nodes, ...m.containers.values()];
    const like = <T extends { label?: string; name: string }>(xs: T[], pat: string, what = "nothing") => {
      const re = new RegExp(pat, "i");
      const hits = xs.filter((x) => re.test(named(x)));
      // one line per pattern: four tables missing one database is one finding
      const miss = `${what} labelled like /${pat}/i`;
      if (!hits.length && !problems.includes(miss)) problems.push(miss);
      return hits;
    };
    for (const [a, b] of e.inside ?? []) {
      const A = like([...m.containers.values()], a, "no container"), B = like(entities, b);
      if (A.length && B.length && !A.some((c) => B.some((x) => x.path.startsWith(`${c.path}.`))))
        problems.push(`\`${named(B[0])}\` is not inside \`${named(A[0])}\``);
    }
    for (const [a, b] of e.siblings ?? []) {
      const A = like(entities, a), B = like(entities, b);
      if (
        A.length && B.length
        && !A.some((x) => B.some((y) => x.path !== y.path && parentOf(x.path) === parentOf(y.path)))
      )
        problems.push(`\`${named(A[0])}\` and \`${named(B[0])}\` do not share a parent`);
    }
  }

  if (e.fields || e.keyed || e.refs || e.requireFieldsShown || e.forbidFields) {
    const withFields = nodes.filter((n) => n.fields?.length);
    if (e.forbidFields && withFields.length)
      problems.push(`fields written unasked on ${withFields.map((n) => n.label ?? n.name).join(", ")}`);
    for (const [pat, min] of e.fields ?? []) {
      const re = new RegExp(pat, "i");
      const hit = withFields.find((n) => re.test(n.label ?? n.name));
      if (!hit) problems.push(`no leaf labelled like /${pat}/i declares fields`);
      else if (hit.fields!.length < min) problems.push(`\`${hit.label ?? hit.name}\` declares ${hit.fields!.length} fields < ${min}`);
    }
    for (const [pat, markPat, min] of e.keyed ?? []) {
      const re = new RegExp(pat, "i"), M = new RegExp(markPat, "i");
      const hit = withFields.find((n) => re.test(n.label ?? n.name));
      const got = hit ? hit.fields!.filter((f) => f.markers.some((x) => M.test(x))).length : 0;
      if (hit && got < min)
        problems.push(`\`${hit.label ?? hit.name}\` marks ${got} field${got === 1 ? "" : "s"} like /${markPat}/i < ${min}`);
    }
    for (const [fieldPat, targetPat] of e.refs ?? []) {
      const F = new RegExp(fieldPat, "i"), T = new RegExp(targetPat, "i");
      const ok = withFields.some((n) => n.fields!.some((f) => {
        const t = f.ref?.target && (m.nodes.get(f.ref.target) ?? m.containers.get(f.ref.target));
        return F.test(f.name) && !!t && T.test(t.label ?? t.name);
      }));
      if (!ok) problems.push(`no field like /${fieldPat}/i refs something like /${targetPat}/i`);
    }
    if (e.requireFieldsShown) {
      let shown = false;
      for (const v of m.views) {
        const { positioned } = await layoutView(m, v);
        if (positioned.nodes.some((n) => n.fields?.length)) { shown = true; break; }
      }
      if (!shown) problems.push("fields are written but no view draws them");
    }
  }

  if (e.marks || e.requireMarksShown || e.forbidMarks || e.forbidOptionality) {
    const label = (path: string) => { const x = m.nodes.get(path); return x ? (x.label ?? x.name) : ""; };
    const marked = m.edges.filter((ed) => ed.marks);
    if (e.forbidMarks && marked.length)
      problems.push(`relationship marks written unasked on ${marked.map((ed) => `${label(ed.from)} → ${label(ed.to)}`).join(", ")}`);
    const guessed = marked.filter((ed) => ![ed.marks!.from, ed.marks!.to].every((w) => w === "one" || w === "many"));
    if (e.forbidOptionality && guessed.length)
      problems.push(`optionality stated unasked on ${guessed.map((ed) => `${label(ed.from)} ${ed.marks!.from} → ${ed.marks!.to} ${label(ed.to)}`).join(", ")}`);
    for (const [a, b, fw, tw] of e.marks ?? []) {
      const A = new RegExp(a, "i"), B = new RegExp(b, "i"), F = new RegExp(fw), T = new RegExp(tw);
      const between = m.edges.filter((ed) => (A.test(label(ed.from)) && B.test(label(ed.to))) || (B.test(label(ed.from)) && A.test(label(ed.to))));
      const ok = between.some((ed) => ed.marks && (A.test(label(ed.from)) && B.test(label(ed.to))
        ? F.test(ed.marks.from) && T.test(ed.marks.to) : F.test(ed.marks.to) && T.test(ed.marks.from)));
      if (!ok) {
        const got = between.map((ed) => (ed.marks ? `${label(ed.from)} ${ed.marks.from} → ${ed.marks.to} ${label(ed.to)}` : `${label(ed.from)} → ${label(ed.to)} unmarked`));
        problems.push(`no edge between /${a}/i and /${b}/i marked /${fw}/ … /${tw}/${got.length ? ` (found: ${got.join("; ")})` : " (no edge between them)"}`);
      }
    }
    // the marks are the statement; a label that repeats them is the placement
    // probe's artefact ("book_id · many to exactly one", "0..* loans : 1 book", "N:1")
    const COUNT = "(?:exactly[ -])?(?:zero|one|many|[01nm*])(?:[ -]or[ -](?:one|many|more))?";
    const ECHO = new RegExp(`\\b${COUNT}\\s*(?::|-to-|\\bto\\b)\\s*${COUNT}\\b|\\b[01]\\.\\.[1nm*]`, "i");
    const echo = marked.filter((ed) => ed.label && ECHO.test(ed.label));
    if (echo.length) problems.push(`cardinality repeated in a label: ${echo.map((ed) => `"${ed.label}"`).join(", ")}`);
    if (e.requireMarksShown) {
      let shown = false;
      for (const v of m.views) {
        const { positioned } = await layoutView(m, v);
        if (positioned.edges.some((ed) => ed.marks)) { shown = true; break; }
      }
      if (!shown) problems.push("relationship marks are written but no view draws them");
    }
  }

  if (e.labels || e.edges) {
    const all = [...nodes, ...m.containers.values()];
    const labelOf = (path: string) => {
      const x = m.nodes.get(path) ?? m.containers.get(path);
      return x ? (x.label ?? x.name) : "";
    };
    /** the endpoint and every container around it, innermost first */
    const around = (path: string) => {
      const out: string[] = [];
      for (let q = path; q; q = q.slice(0, Math.max(0, q.lastIndexOf(".")))) out.push(labelOf(q));
      return out;
    };
    for (const pat of e.labels ?? []) {
      const re = new RegExp(pat, "i");
      if (!all.some((x) => re.test(x.label ?? x.name))) problems.push(`nothing labelled like /${pat}/i`);
    }
    for (const [a, b] of e.edges ?? []) {
      const A = new RegExp(a, "i"), B = new RegExp(b, "i");
      const runs = (from: string, to: string) =>
        around(from).some((l) => A.test(l)) && around(to).some((l) => B.test(l));
      const hit = m.edges.some((ed) =>
        runs(ed.from, ed.to) || ((ed.arrow === "--" || ed.arrow === "<->") && runs(ed.to, ed.from)));
      if (!hit) problems.push(`no edge from /${a}/i to /${b}/i`);
    }
  }

  if (e.layout) {
    const L = e.layout;
    const declared = m.views.filter((v) => !v.auto);
    // a flat project has no views at all; the renderer draws it through an
    // implicit "everything" view (api.ts), and so does this check
    const implicit = {
      name: "default", scope: undefined,
      only: [], include: [], includeStar: false, exclude: [], expand: [], expandStar: false, detail: [],
      context: "auto", highlight: [], colors: [], legend: null, notes: [],
      layout: { place: [], routes: [], align: [], channels: [] },
      loc: { from: 0, to: 0, line: 1, col: 1 },
    } as unknown as (typeof m.views)[number];
    const laid: { name: string; P: Awaited<ReturnType<typeof layoutView>>["positioned"] }[] = [];
    const candidates = L.view
      ? m.views.filter((v) => v.name === L.view)
      : declared.length ? declared : m.views.length ? [m.views[0]] : [implicit];
    if (L.view && !candidates.length) problems.push(`no view named \`${L.view}\``);
    for (const v of candidates) laid.push({ name: v.name, P: (await layoutView(m, v)).positioned });
    const targets = L.allViews
      ? laid
      : laid.length ? [laid.reduce((a, b) => (b.P.nodes.length > a.P.nodes.length ? b : a))] : [];
    for (const { name, P } of targets) {
      const find = (pat: string) => {
        const re = new RegExp(pat, "i");
        const hit = P.nodes.find((n) => re.test(n.label));
        if (!hit) problems.push(`no node in \`${name}\` labelled like /${pat}/i`);
        return hit;
      };
      const label = (n: { label: string }) => `\`${n.label}\``;
      const beside = (a: string, b: string) => {
        const A = find(a), B = find(b);
        if (!A || !B) return;
        const overlap = A.y < B.y + B.h && B.y < A.y + A.h;
        if (!overlap || A.x + A.w > B.x)
          problems.push(`${label(A)} is not beside-and-left-of ${label(B)} in \`${name}\``);
      };
      for (const [a, b] of L.above ?? []) {
        const A = find(a), B = find(b);
        if (A && B && !(A.y + A.h <= B.y)) problems.push(`${label(A)} is not above ${label(B)} in \`${name}\``);
      }
      for (const [a, b] of L.beside ?? []) beside(a, b);
      for (const row of L.row ?? []) for (let i = 0; i + 1 < row.length; i++) beside(row[i], row[i + 1]);
      if (L.aspect) {
        const ratio = P.width / P.height;
        if (L.aspect.min !== undefined && ratio < L.aspect.min)
          problems.push(`\`${name}\` is ${P.width}×${P.height} — taller than the ${L.aspect.min}:1 asked for`);
        if (L.aspect.max !== undefined && ratio > L.aspect.max)
          problems.push(`\`${name}\` is ${P.width}×${P.height} — wider than the ${L.aspect.max}:1 asked for`);
      }
    }
  }

  results.push({ id: p.id, pass: problems.length === 0, problems });
  if (problems.length) {
    lines.push(`FAIL  ${p.id}  ${problems.join("; ")}`);
  } else {
    passed++;
    lines.push(
      `PASS  ${p.id}  (${nodes.length} nodes, ${views.length} view(s)` +
        (warnings.length ? `, ${warnings.length} warning(s)` : "") +
        `)`,
    );
  }
}

if (JSON_OUT) {
  console.log(JSON.stringify(results, null, 2));
} else {
  console.log(lines.join("\n"));
  console.log(
    `\nGauntlet: ${passed}/${prompts.length}` +
      (passed >= BAR ? ` (clears the Phase-3 bar of ${BAR})` : ` (below the Phase-3 bar of ${BAR})`) +
      (DEEP ? " — deep" : ""),
  );
}
// Every prompt, not the bar: the committed corpus is the reviewed current
// state, so one silent failure in it is a regression rather than an
// acceptable 19/20. BAR judges a *run*; this judges the corpus.
process.exit(passed === prompts.length ? 0 : 1);
