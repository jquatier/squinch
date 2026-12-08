// SPEC §5 visibility resolution + edge lifting. Pure: (model, view) → ViewGraph.
// Rule order: scope children → expand → only → context neighbors → detail →
// include → exclude (exclude wins last) → edges/notes derive from what survived.
// `scope` is the view's *where*; `only` is its *which*. They are separate axes
// because a tag is a cross-cutting concern and can never be a place.
import type { Diagnostic, EdgeAnimate, EdgeMark, Hue, SEdge, SModel, SView } from "../model/types.js";
import { PREVIEW_MAX, PREVIEW_FIELDS_MAX } from "../model/types.js";

/** One row of a leaf's schema, as drawn (docs/notes/fields.md). */
export interface FieldRow {
  /** The last segment of a dotted name, drawn in ink. */
  name: string;
  /** What comes before it (`address.`), drawn faint. */
  prefix?: string;
  type?: string;
  markers: string[];
  /** The ref as written, drawn as `→ customers` — text, never a wire. */
  ref?: string;
  caption?: string;
}

export interface VNode {
  path: string;
  /** `person` is a leaf the restyle draws differently (a solid actor tile, no
   *  border): the initiating human is not a service, and the shape says so
   *  before the icon does. Context keeps the muted leaf treatment either way —
   *  a periphery card is scenery, and scenery does not need a second shape. */
  kind: "leaf" | "person" | "card" | "context-card" | "context-leaf";
  label: string;
  icon?: { pack: string; id: string };
  glyph?: { pack: string; id: string };
  /** Vendor mark composited onto the icon plate's corner (leaf nodes) — the
   *  licence-clean vocabulary for platforms with no icon pack (SPEC §nodes). */
  badge?: { pack: string; id: string };
  tagline?: string;
  /** A leaf's or person's description, drawn under its name: set only where the view says `show descriptions`. */
  shownDescription?: string;
  preview: { pack: string; id: string }[];
  /** Direct children beyond the ones `preview` shows — the shelf's `+N`. */
  more?: number;
  /** The view asked for this card detailed (`preview <path>` / `preview *`):
   *  the children in `preview` drawn as `rows` under the head, the shelf
   *  keeping only `+N more` and the domain chip. Still a card — wires land on
   *  it exactly as on the small one. Never set on a context card. */
  detailed?: boolean;
  /** One row per previewed child, in `preview:` order: its card face — a
   *  leaf's icon, label and subtitle; a container's card icon, label and
   *  description. */
  rows?: { icon?: { pack: string; id: string }; label: string; subtitle?: string }[];
  /** A short ownership label for the card's shelf: the team, domain or
   *  namespace a system belongs to (`domain: "payments"`). Free text. */
  domain?: string;
  tags: string[]; // effective (container-inherited)
  /** someone else's system — DESIGN §3's hatched surface. A property of the
   *  thing itself, so a container carries it for its whole card. */
  external?: boolean;
  description?: string;
  /** A leaf's own second line, always drawn (DESIGN §3). Leaves only: a
   *  person has no line under its name, and a card's is its tagline. */
  subtitle?: string;
  /** `link:` — where a leaf's or person's title goes. Never on a card, whose
   *  click zooms. */
  link?: string;
  frame?: string; // parent frame path when inside an expanded container
  /** Effective hue: the view's `color #tag` if one matches, else the element's
   *  own `color:`. Context cards ignore it — scenery stays muted. */
  color?: Hue;
  /** A leaf's schema rows: every field at home altitude (the view is scoped to
   *  the leaf's container), the `preview:` pick under `preview`. Never on a
   *  context leaf or a person. Unset when there are none. */
  fields?: FieldRow[];
  /** Fields `preview` left out — the last row's `+N more fields`. */
  moreFields?: number;
}

export interface VFrame {
  path: string;
  label: string;
  /** Immediate enclosing frame — same field, same meaning as `VNode.frame`.
   *  Only `expand *` produces it: explicit expands never nest (SPEC §5). */
  frame?: string;
  /** Same resolution as `VNode.color`; drawn as the frame's stroke. */
  color?: Hue;
  /** The container's own mark, by the collapsed card's rule (`containerIcon`):
   *  drawn on the frame's header chip so a dive keeps the face that was
   *  clicked. Absent only when nothing inside has an icon either. */
  icon?: { pack: string; id: string };
}

export interface VEdge {
  id: string; // original edge id, or agg:<from>|<to>
  from: string;
  to: string;
  label?: string;
  /** The edge's quieter second line — what the call runs over (SPEC §4). A
   *  merged arrow keeps it only when every member says the same. */
  subtitle?: string;
  /** Every label a crowded pair's one arrow stands for, its own first, when
   *  more than `MAX_ARROWS_PER_PAIR` would have drawn side by side. The pill
   *  says "+n more" and lists them all on hover. */
  labels?: string[];
  async: boolean;
  /** Which animation, if any (SPEC §edges). Async edges default to `flow`
   *  unless `animate: false`; sync edges are still unless they opt in. */
  animate?: EdgeAnimate;
  /** Dash pattern beyond each arrow's default: async is dashed already, so
   *  only `dotted` changes it; sync edges can declare either. */
  style?: "dashed" | "dotted";
  count: number; // >1 = lifted edges with one label, merged
  /** Effective tags. An aggregate carries the union of what it merged, so a
   *  lens over a tag still finds the trunk that hides a tagged edge inside it. */
  tags: string[];
  /** Effective hue (view `color #tag` over the edge's own `color:`). A trunk
   *  keeps one only when every member agrees, like `animate`/`style`. */
  color?: Hue;
  /** Which ends get an arrowhead: `->`/`~>` one, `<->` both, `--` none. The
   *  view graph used to reduce every arrow to `async: boolean`, so two of the
   *  four kinds the grammar accepts drew as a plain one-way arrow. */
  heads: "one" | "both" | "none";
  /** Relationship marks, one per end (SPEC §4). Only on an edge drawn between
   *  the two leaves it names: once either end lifts to an ancestor, the wire
   *  no longer ends on a table and both marks drop. */
  marks?: { from: EdgeMark; to: EdgeMark };
}

export interface ViewGraph {
  nodes: VNode[];
  edges: VEdge[];
  frames: VFrame[];
  /** `show flow` badges: edge id → step numbers (a lifted edge can carry
   *  several); numbering is the flow's own — steps hidden at this altitude
   *  keep their numbers out of the sequence, truthfully. */
  flow?: { label: string; byEdge: Record<string, number[]> };
  diagnostics: Diagnostic[];
}

/** `->`/`~>` point one way, `<->` both, `--` neither. */
const headsOf = (a: string): "one" | "both" | "none" =>
  a === "<->" ? "both" : a === "--" ? "none" : "one";

/** Effective animation for a declared edge. Values were validated at build
 *  time, so anything present is trusted here. */
const animateOf = (e: SEdge): EdgeAnimate | undefined => {
  const a = e.attrs.animate;
  if (a === "false") return undefined;
  if (a) return a as EdgeAnimate;
  return e.arrow === "~>" ? "flow" : undefined;
};

/** Effective dash pattern. `packets` supplies its own, so it needs no style;
 *  `solid` normalizes to undefined (it is the sync default, and build errors
 *  it on async edges before this runs). */
const styleOf = (e: SEdge): "dashed" | "dotted" | undefined => {
  const s = e.attrs.style;
  if (s === "dashed" || s === "dotted") return s;
  return e.arrow === "~>" ? "dashed" : undefined;
};

/** An edge's subtitle, as a spread: absent when it has none. */
/** The most arrows one pair of cards draws side by side before they become
 *  one arrow naming the first label and counting the rest. */
export const MAX_ARROWS_PER_PAIR = 3;

const subOf = (e: SEdge): { subtitle?: string } =>
  e.attrs.subtitle ? { subtitle: e.attrs.subtitle } : {};

const parentOf = (p: string) => (p.includes(".") ? p.slice(0, p.lastIndexOf(".")) : "");
const topOf = (p: string) => p.split(".")[0];

/** An element's own tags and every enclosing container's — tags inherit to
 *  everything inside (SPEC §tags). Exported for the legend, which matches a
 *  `#tag` key on a frame the same way the colour lens painted it. */
export function effectiveTagsOf(model: SModel, path: string): string[] {
  const own = model.nodes.get(path)?.tags ?? model.containers.get(path)?.tags ?? [];
  const tags = [...own];
  let p = parentOf(path);
  while (p) {
    tags.push(...(model.containers.get(p)?.tags ?? []));
    p = parentOf(p);
  }
  return [...new Set(tags)];
}

export function resolveView(model: SModel, view: SView): ViewGraph {
  const diagnostics: Diagnostic[] = [];
  const scope = view.scope ?? "";

  const effectiveTags = (path: string): string[] => effectiveTagsOf(model, path);

  // a tag target expands to every element whose EFFECTIVE tags match —
  // inherited tags count (SPEC: tags inherit to everything inside).
  // Deterministic order: containers in declaration order, then nodes.
  const tagMatches = (tag: string): string[] => [
    ...[...model.containers.keys()].filter((p) => p && effectiveTags(p).includes(tag)),
    ...[...model.nodes.keys()].filter((p) => effectiveTags(p).includes(tag)),
  ];

  // ── 1. scope children ────────────────────────────────────────────────────
  let visible: string[] = scope
    ? [...(model.containers.get(scope)?.children ?? [])]
    : [
        ...[...model.nodes.keys()].filter((p) => !p.includes(".")),
        ...[...model.containers.keys()].filter((p) => !p.includes(".")),
      ];

  // expand: inline the container's children inside a rendered frame.
  // One level only, by the rule-stack design (§5 rule 1): frames do not nest —
  // unless the view says `expand *`, the one deliberate ladder, which opens
  // every visible container to leaf depth and lets the frames it creates nest.
  // For explicit expands the rule stands: the layout's single-level flattening
  // of a *partial* ladder would leave "which levels am I looking at?"
  // ambiguous, so the depth an author wants piecemeal is a deeper view.
  const frames: VFrame[] = [];
  const frameOf = new Map<string, string>(); // child path → frame path
  const leafDescendants = (path: string): string[] => {
    const c = model.containers.get(path);
    if (!c) return [path];
    return c.children.flatMap(leafDescendants);
  };
  const leafIcons = (path: string) =>
    leafDescendants(path)
      .map((l) => model.nodes.get(l)?.icon)
      .filter((i): i is NonNullable<typeof i> => !!i);
  // The container's own mark — on its collapsed card, and in its frame's
  // header once opened. Authored `icon:` wins; otherwise the first leaf icon
  // stands in, so a system that never named one still gets a plate instead of
  // a bare label — the same icon the preview strip leads with, which is what
  // a reader already associates with that card.
  const containerIcon = (path: string): { pack: string; id: string } | undefined => {
    const iconRef = model.containers.get(path)?.attrs["icon"];
    return iconRef?.includes("/")
      ? { pack: iconRef.split("/")[0], id: iconRef.split("/")[1] }
      : leafIcons(path)[0];
  };
  // What a collapsed card calls out (SPEC §3 `preview:`): the author's list,
  // else the first PREVIEW_MAX direct children, else nothing. Direct children
  // on purpose — a card previews *what is inside it*, and a nested container
  // is one of those things, shown by its own card face.
  const previewChildren = (path: string): string[] => {
    const c = model.containers.get(path);
    if (!c || c.preview === "none") return [];
    if (c.preview) return c.preview;
    // `children` lists leaves before nested containers (the builder walks
    // NodeDecls first); "the first three declared" means source order, so sort
    // by where each was written. Same file: containers and their children are
    // one block.
    const at = (p: string) => (model.nodes.get(p) ?? model.containers.get(p))?.loc.from ?? 0;
    return [...c.children].sort((a, b) => at(a) - at(b)).slice(0, PREVIEW_MAX);
  };
  /** The mark a child shows on its parent's card: a leaf's own icon, a
   *  container's card icon. */
  const childIcon = (path: string) =>
    model.nodes.has(path) ? model.nodes.get(path)!.icon : containerIcon(path);
  if (view.expandStar) {
    if (view.expand.length)
      diagnostics.push({
        severity: "warning",
        message: "`expand *` already opens every container — the explicit `expand` lines are redundant",
        fix: "drop the explicit expand lines",
        loc: view.loc,
      });
    // Recursively open everything. An empty container stays a card: a
    // childless frame has nothing to size it — the 0×0 rect the one-level
    // rule was built against — and the "everything" view must never silently
    // drop an element.
    const opened: string[] = [];
    const open = (path: string, parent?: string) => {
      const c = model.containers.get(path);
      if (!c || c.children.length === 0) {
        opened.push(path);
        return;
      }
      frames.push({ path, label: c.label ?? c.name, frame: parent, color: c.color, icon: containerIcon(path) });
      for (const child of c.children) {
        frameOf.set(child, path);
        open(child, path);
      }
    };
    for (const p of visible) open(p);
    visible = opened;
    if (frames.length === 0)
      diagnostics.push({
        severity: "warning",
        message: "`expand *` opened nothing — no containers are visible here",
        fix: "drop the line; every element is already at full depth",
        loc: view.loc,
      });
  } else {
    const expandSet = new Set(view.expand);
    for (const ex of view.expand) {
      let outer: string | undefined;
      for (let p = parentOf(ex); p; p = parentOf(p)) if (expandSet.has(p)) outer = p;
      if (outer) {
        diagnostics.push({
          severity: "error",
          message: `expand \`${ex}\` sits inside \`${outer}\`, which this view also expands — a view opens one level of depth`,
          fix: `give the inner container its own view: \`scope ${outer}\` + \`expand ${ex.slice(outer.length + 1)}\` — its card here dives there. Or open every level at once with \`expand *\``,
          loc: view.loc,
        });
        continue;
      }
      const i = visible.indexOf(ex);
      const c = model.containers.get(ex);
      if (i >= 0 && c) {
        frames.push({ path: ex, label: c.label ?? c.name, color: c.color, icon: containerIcon(ex) });
        for (const child of c.children) frameOf.set(child, ex);
        visible.splice(i, 1, ...c.children);
      } else if (!c && model.nodes.has(ex)) {
        diagnostics.push({
          severity: "warning",
          message: `expand \`${ex}\` targets a leaf — only containers open`,
          // someone who wrote this on a table wants its fields, and those draw
          // where its container is open, not by opening the table
          fix: !model.nodes.get(ex)?.fields ? `drop the line; a leaf is already drawn at full depth`
            : parentOf(ex) ? `drop the line; \`${ex.split(".").pop()}\`'s fields draw in a view scoped to \`${parentOf(ex)}\`, or wherever \`${parentOf(ex)}\` is expanded`
            : `drop the line; \`preview ${ex}\` shows its fields`,
          loc: view.loc,
        });
      } else if (c && ex === view.scope) {
        // the view is named after the container, so it *is* that container's
        // own view (SPEC §5) — its members are already the picture. Round 23
        // (and this author, twice) wrote `view platform { expand platform }`
        // meaning "the landscape with platform opened up".
        diagnostics.push({
          severity: "warning",
          message: `expand \`${ex}\` inside \`${ex}\`'s own view — this view stands inside \`${ex}\` already, so nothing opens`,
          fix: `a view named \`${ex}\` is that container's own view (SPEC §5). To show \`${ex}\` opened up among its neighbours, name the view something else — \`view overview { expand ${ex} }\``,
          loc: view.loc,
        });
      } else if (c) {
        diagnostics.push({
          severity: "warning",
          message: `expand \`${ex}\` is not among the scope's direct children — nothing opens`,
          fix: `\`expand\` opens the scope's own children; an outside element is drawn at depth with \`detail ${ex}\``,
          loc: view.loc,
        });
      }
    }
  }

  // ── 2a. the scope as a drawn boundary ───────────────────────────────────
  // A view scoped to a container stands inside it, so it draws that container
  // as the outermost frame around its interior, C4-style, with the context it
  // earns outside. The frame is drawn but is not a lift target, so edges
  // naming the scope behave exactly as they do without it. A view with
  // nothing outside drops it again (step 4½): a box around the whole picture
  // separates nothing.
  const scopeC = scope ? model.containers.get(scope) : undefined;
  // Layout nests zones ⊃ frames, never the other way, so a zone drawn around
  // part of the scope's interior (a VPC holding some of its services) keeps
  // the view unframed: the zone already says where the line runs.
  const zoneWithin = scopeC !== undefined &&
    model.zones.some((z) => z.members.some((m) => m.startsWith(`${scope}.`)));
  let scopeFrame = scopeC && !zoneWithin ? scope : undefined;
  if (scopeFrame && scopeC) {
    for (const f of frames) if (!f.frame) f.frame = scopeFrame;
    for (const child of scopeC.children) if (!frameOf.has(child)) frameOf.set(child, scopeFrame);
    frames.unshift({ path: scopeFrame, label: scopeC.label ?? scopeC.name, color: scopeC.color, icon: containerIcon(scopeFrame) });
  }

  // ── 2b. preview: a card drawn detailed ──────────────────────────────────
  // The altitude between a card and a frame. `expand` opens a container and
  // its wires de-aggregate; `preview` keeps the card and the wires, and draws
  // the children `preview:` chose as readable rows under the head — a callout
  // of what is inside, never a claim about which part a wire reaches. Runs
  // after expand (an opened container has no card to detail) and before
  // `only`/context, which never see it: a detailed card is one visible unit.
  const detailedSet = new Set<string>();
  /** Leaves with fields that `preview` named. Their rows are decided at the
   *  leaf, after every visibility rule has run — rows never change what is
   *  visible, and `only`/context/`include` never narrow rows. */
  const fieldAsk = new Set<string>();
  // hosts and tests build SView literals by hand; a view written before the
  // verb existed simply previews nothing
  const previews = view.preview ?? [];
  if (view.previewStar) {
    if (previews.length)
      diagnostics.push({
        severity: "warning",
        message: "`preview *` already details every card — the explicit `preview` lines are redundant",
        fix: "drop the explicit preview lines",
        loc: view.loc,
      });
    for (const p of visible) if (model.containers.has(p)) detailedSet.add(p);
    // Whether the star did anything is only known once the leaves are
    // materialized: it also reaches a leaf with fields that nothing else
    // draws rows for (below, `starIdle`).
  } else {
    for (const p of previews) {
      const c = model.containers.get(p);
      // Containers only. This ran for every target once, so `preview <table>`
      // beside `expand *` was refused as "preview and expand `<table>`" — an
      // expand nobody wrote, on a thing that cannot open.
      if (c && (view.expandStar || view.expand.includes(p))) {
        const how = view.expand.includes(p) ? `expand \`${p}\`` : "`expand *`";
        diagnostics.push({
          severity: "error",
          message: `preview \`${p}\` and ${how} in one view — a card is collapsed or open, not both`,
          fix: view.expand.includes(p)
            ? `keep one: \`preview ${p}\` shows the card with its parts named, \`expand ${p}\` opens it` +
              (c.children.some((ch) => model.nodes.get(ch)?.fields) ? " — and opened, its tables draw their fields with no `preview`" : "")
            : `\`expand *\` opens every container, \`${p}\` included: drop \`preview ${p}\`, or name the containers to open instead of \`*\``,
          loc: view.loc,
        });
      } else if (!c && model.nodes.get(p)?.fields) {
        fieldAsk.add(p);
      } else if (!c && model.nodes.has(p)) {
        diagnostics.push({
          severity: "warning",
          message: `preview \`${p}\` targets a leaf with no fields — only a container or a leaf with \`fields\` has rows to preview`,
          fix: "drop the line; a leaf is already drawn whole",
          loc: view.loc,
        });
      } else if (c && visible.includes(p)) {
        detailedSet.add(p);
      } else if (c) {
        diagnostics.push({
          severity: "warning",
          message: `preview \`${p}\` is not among the cards this view shows — nothing to detail`,
          fix: `\`preview\` details a card the view already draws; name one of the scope's children, or \`preview *\` for all of them`,
          loc: view.loc,
        });
      }
    }
  }
  // A card with one thing inside has nothing to preview: its one row repeats
  // the card, and opening it shows a single box. Warned rather than skipped,
  // because the better fix is usually in the model — the part, not a system
  // wrapped around it — and only the author can say whether the boundary is
  // meant (a vendor system, an area that will grow).
  for (const p of detailedSet) {
    const c = model.containers.get(p)!;
    if (c.children.length !== 1) continue;
    const only = c.children[0];
    diagnostics.push({
      severity: "warning",
      message: view.previewStar
        ? `\`preview *\` details \`${p}\`, which holds only \`${only}\` — its preview row repeats the card`
        : `preview \`${p}\`: it holds only \`${only}\` — its preview row repeats the card`,
      fix: view.previewStar
        ? `move \`${only}\` up a level rather than wrapping it in a system of its own, or name the ` +
          `cards worth detailing with \`preview\` lines instead of \`preview *\``
        : `drop the line, or move \`${only}\` up a level rather than wrapping it in a system of its own`,
      loc: view.loc,
    });
  }
  /** A previewed child's card face, for the detailed card's rows. */
  const rowOf = (child: string) => {
    const n = model.nodes.get(child);
    if (n) return { icon: n.icon, label: n.label, subtitle: n.subtitle };
    const c = model.containers.get(child)!;
    return { icon: containerIcon(child), label: c.label ?? c.name, subtitle: c.attrs["description"] };
  };

  const visSet = () => new Set(visible);
  /** Lift targets: the visible set plus expanded frames that still hold at
   *  least one visible member. An expanded container is spliced out of
   *  `visible`, but its frame is a real drawable entity — an edge naming the
   *  container attaches to the frame border (the planner hands the engine a
   *  wire whose end is the container's own box). A frame `only` or
   *  `exclude` has emptied is dead: it must neither render nor catch lifts. */
  const liveFramePaths = () =>
    frames.filter((f) => f.path !== scopeFrame && visible.some((p) => p.startsWith(`${f.path}.`))).map((f) => f.path);

  // ── 3. only: the view's filter ───────────────────────────────────────────
  // `scope` answers *where I stand*; `only` answers *which of that I keep*.
  // The language had no second axis, so a cross-cutting concern — the entire
  // reason tags exist — could not be selected at all: `include #pci` adds to a
  // set that already contains it, `highlight` decorates without removing, and
  // an auditor was left enumerating the complement by id.
  //
  // It runs after `expand` so it filters an expanded interior too, and before
  // context so neighbours are earned against the *reduced* interior. That
  // second ordering is not a special case — it is the existing rule that
  // derived content follows visibility. Shrink the interior and fewer edges
  // cross, so fewer neighbours qualify, automatically.
  //
  // A container survives if it or anything beneath it matches: at a high
  // altitude the tagged things are usually leaves inside the cards, and a
  // filter that dropped every card because the card itself is untagged would
  // render an empty diagram for the most natural way to ask the question.
  if (view.only?.length) {
    const keep = new Set<string>();
    for (const on of view.only) {
      const targets = typeof on === "string" ? [on] : tagMatches(on.tag);
      if (targets.length === 0)
        diagnostics.push({
          severity: "warning",
          message: typeof on === "string"
            ? `only \`${on}\`: no such element`
            : `only #${on.tag}: nothing is tagged #${on.tag}`,
          loc: view.loc,
        });
      // a match keeps itself, every visible ancestor holding it, and every
      // visible descendant inside it — naming a container in an expanded view
      // must keep its opened interior, not strand an empty frame
      for (const t of targets)
        for (const p of visible)
          if (p === t || t.startsWith(`${p}.`) || p.startsWith(`${t}.`)) keep.add(p);
    }
    const dropped = visible.filter((p) => !keep.has(p));
    visible = visible.filter((p) => keep.has(p));
    if (!visible.length)
      diagnostics.push({
        severity: "warning",
        message: "`only` filtered out everything — this view renders empty",
        fix: "check the ids and tags; `only` keeps matches, it does not add them",
        loc: view.loc,
      });
    else if (!dropped.length)
      diagnostics.push({
        severity: "warning",
        message: "`only` changed nothing — everything here already matches",
        fix: "drop the line, or narrow it further",
        loc: view.loc,
      });
  }

  /** Nearest visible ancestor-or-self, given the current visible set. */
  const liftIn = (path: string, v: Set<string>): string | undefined => {
    let p = path;
    while (p) {
      if (v.has(p)) return p;
      p = parentOf(p);
    }
    return undefined;
  };

  // ── 4. context neighbors (top-level lift, earned against the filtered interior) ──────────────────
  const contextSet = new Set<string>();
  if (view.context === "auto") {
    // frames count as inside: `client -> cluster` with the cluster expanded
    // must still earn `client` its context card, exactly as a leaf target would
    const v = new Set([...visible, ...liveFramePaths()]);
    for (const e of model.edges) {
      const fIn = liftIn(e.from, v);
      const tIn = liftIn(e.to, v);
      if (!!fIn === !!tIn) continue; // both in or both out
      const outside = fIn ? e.to : e.from;
      const candidate = liftIn(outside, v) ?? topOf(outside);
      // Context shows how the scope connects *outward*, so the scope itself can
      // never be its own neighbour. Before `only` this was unreachable: the one
      // way to lose a sibling was `exclude`, which runs after this. Filtering
      // the interior makes it reachable — an edge to a filtered-out sibling
      // lifts to the container we are standing in, and the view would draw a
      // muted card of itself. A sibling removed on purpose is simply gone.
      if (scope && (candidate === scope || scope.startsWith(`${candidate}.`))) continue;
      if (!v.has(candidate)) contextSet.add(candidate);
    }
  }
  visible.push(...contextSet);

  // Explicitly named elements are exempt from the context rules below: they
  // never have to EARN their spot, and edges among them render even though both
  // endpoints are context-styled — the user asked for them.
  const explicitSet = new Set<string>();

  // ── 5. detail: draw an outside element at its own depth ──────────────────
  // This was `include`'s second, unadvertised job. One verb meaning both "add
  // this element" and "…and redraw its whole branch at a different altitude" is
  // why `include` could never be redefined to narrow: flipping it would have
  // turned every altitude override into "delete the rest of the diagram". Split
  // out, each verb has exactly one job and `only` above became possible.
  for (const d of view.detail ?? []) {
    if (!visible.includes(d)) {
      visible.push(d);
      if (!scope || !d.startsWith(`${scope}.`)) contextSet.add(d);
    }
    explicitSet.add(d);
    const top = topOf(d);
    if (contextSet.has(top) && top !== d) {
      contextSet.delete(top);
      visible = visible.filter((p) => p !== top);
    }
  }

  // ── 6. include: purely additive ──────────────────────────────────────────
  for (const inc of view.include) {
    const targets = typeof inc === "string" ? [inc] : tagMatches(inc.tag);
    if (typeof inc !== "string" && targets.length === 0)
      diagnostics.push({
        severity: "warning",
        message: `include #${inc.tag}: nothing is tagged #${inc.tag}`,
        loc: view.loc,
      });
    let added = 0;
    for (const target of targets) {
      explicitSet.add(target);
      if (visible.includes(target)) {
        // A context card it already was, but naming it makes it explicit: it
        // no longer has to earn its spot, and its edges to other named
        // outsiders now draw (`include customer, email` brings back the e-mail
        // the service sends its customer). That is a change, so no warning.
        if (contextSet.has(target)) added++;
        continue;
      }
      added++;
      visible.push(target);
      if (!scope || !target.startsWith(`${scope}.`)) contextSet.add(target);
      // The element is now drawn *and* so is the top-level card standing in for
      // its branch — two cards for one thing. That is what `detail` is for.
      const top = topOf(target);
      if (contextSet.has(top) && top !== target)
        diagnostics.push({
          severity: "warning",
          message: `\`${target}\` is included, but \`${top}\` is already here as a context card`,
          fix: `use \`detail ${target}\` to draw it at that depth instead of \`${top}\``,
          loc: view.loc,
        });
    }
    // `include` ADDS to a view (SPEC §5 rule stack); it cannot narrow one.
    // Reading it as a filter is the natural mistake — a cold-run agent wrote
    // `include #pci` for "show only the PCI parts", got a clean check and an
    // unfiltered diagram. Silence there is the bug.
    if (added === 0 && targets.length > 0)
      diagnostics.push({
        severity: "warning",
        message: typeof inc === "string"
          ? `include \`${inc}\` changed nothing — it is already visible here`
          : `include #${inc.tag} changed nothing — every match is already visible here`,
        fix: typeof inc === "string"
          ? "`include` adds elements to a view; drop the line, or did you mean `exclude`?"
          : `\`include\` adds elements, it cannot narrow a view. For only the ` +
            `#${inc.tag} parts use \`only #${inc.tag}\`; to keep the whole picture with ` +
            `those emphasised use \`highlight #${inc.tag}\``,
        loc: view.loc,
      });
  }

  // ── 7. exclude wins last (removes whole subtrees) ─────────────────────────
  for (const exc of view.exclude) {
    const targets = typeof exc === "string" ? [exc] : tagMatches(exc.tag);
    if (typeof exc !== "string" && targets.length === 0)
      diagnostics.push({
        severity: "warning",
        message: `exclude #${exc.tag}: nothing is tagged #${exc.tag}`,
        loc: view.loc,
      });
    for (const target of targets) {
      visible = visible.filter((p) => p !== target && !p.startsWith(`${target}.`));
      contextSet.delete(target);
    }
  }

  // ── 4½. a boundary needs an outside ────────────────────────────────────
  // Checked again after step 5 prunes context cards no edge reached: an
  // outside that only `exclude` emptied of its wires is no outside either.
  const dropLoneBoundary = () => {
    if (!scopeFrame || visible.some((p) => !p.startsWith(`${scopeFrame}.`))) return;
    const sf = scopeFrame;
    frames.splice(frames.findIndex((f) => f.path === sf), 1);
    for (const f of frames) if (f.frame === sf) f.frame = undefined;
    for (const [child, fr] of frameOf) if (fr === sf) frameOf.delete(child);
    scopeFrame = undefined;
  };
  dropLoneBoundary();

  // ── 5. edge lifting + aggregation over the final visible set ─────────────
  // Native edges (endpoints unchanged by lifting) always render individually —
  // parallel edges are legal and distinct at their own altitude. Only LIFTED
  // edges merge, and only where they say the same thing.
  let liveFrames = frames.filter((f) => visible.some((p) => p.startsWith(`${f.path}.`)));
  const frameSet = new Set(liveFrames.filter((f) => f.path !== scopeFrame).map((f) => f.path));
  const v = new Set([...visible, ...frameSet]);
  interface Group { edges: typeof model.edges; from: string; to: string }
  const groups = new Map<string, Group>();
  const edges: VEdge[] = [];
  const groupSlot = new Map<string, number>(); // key → index in edges[]
  // A native edge between two visible elements speaks for that pair at this
  // altitude: edges that lift onto the same (source, target) are the detail
  // it summarises, so they fold into it instead of drawing beside it (`customer -> banking "Uses"` over `customer -> banking.ui`).
  const nativeKeys = new Set<string>();
  for (const e of model.edges) {
    const f = liftIn(e.from, v);
    const t = liftIn(e.to, v);
    // (a self-edge lands here too; the build said so once, on its own line)
    if (!f || !t || f === t) continue;
    // One end is an expanded frame and the other lifted to something inside
    // it: internal at this altitude — the same silent drop as both ends
    // lifting into one card (SPEC §5 lifting), just with the card held open.
    if (frameSet.has(f) && t.startsWith(`${f}.`)) continue;
    if (frameSet.has(t) && f.startsWith(`${t}.`)) continue;
    const lifted = f !== e.from || t !== e.to;
    if (!lifted) {
      nativeKeys.add(`${f}|${t}`);
      edges.push({
        id: e.id, from: f, to: t, label: e.label, ...subOf(e), async: e.arrow === "~>",
        animate: animateOf(e), style: styleOf(e), count: 1,
        tags: e.tags, color: e.color, heads: headsOf(e.arrow),
        ...(e.marks ? { marks: e.marks } : {}),
      });
      continue;
    }
    const key = `${f}|${t}`;
    if (!groups.has(key)) {
      groups.set(key, { edges: [], from: f, to: t });
      groupSlot.set(key, edges.push(null as any) - 1); // reserve slot in declaration order
    }
    groups.get(key)!.edges.push(e);
  }
  const folded = new Set<number>();
  // Extra arrows a group splits into, by the slot they follow, so they land
  // beside their pair's first arrow in declaration order.
  const after = new Map<number, VEdge[]>();
  for (const [key, g] of groups) {
    const slot = groupSlot.get(key)!;
    if (nativeKeys.has(key)) {
      folded.add(slot);
      continue;
    }
    // Lifted edges on one pair draw one arrow per thing they say: the same
    // label merges into one arrow carrying it, different labels draw side by
    // side, each with its own. A merged arrow keeps only the
    // styling every member agrees on (SPEC §lifting rule 4).
    const byLabel = new Map<string, typeof g.edges>();
    for (const e of g.edges) {
      const k = e.label ?? "";
      if (!byLabel.has(k)) byLabel.set(k, []);
      byLabel.get(k)!.push(e);
    }
    // An unlabelled edge says only that the two talk, which a labelled arrow
    // on the pair already says: it rides along on the first of those — its
    // tags still reach a lens — but has no say in what that arrow looks like,
    // so a bare wire never strips another arrow's async, colour or subtitle.
    const bare = byLabel.size > 1 ? byLabel.get("") ?? [] : [];
    if (bare.length) byLabel.delete("");
    // Past a few labels the arrows stop reading as separate statements —
    // seven parallel wires a few pixels apart, each pill over its neighbours'
    // lines. The pair then draws one arrow that names the first and counts
    // the rest, every label in its tooltip.
    let groupsOf = [...byLabel.values()];
    let labels: string[] | undefined;
    if (groupsOf.length > MAX_ARROWS_PER_PAIR) {
      labels = groupsOf.map((es) => es[0].label!);
      groupsOf = [groupsOf.flat()];
    }
    const arrows = groupsOf.map((es, i): VEdge => {
      const riders = i === 0 ? bare : [];
      if (es.length === 1 && !riders.length && !labels) {
        const e = es[0];
        return {
          id: e.id, from: g.from, to: g.to, label: e.label, ...subOf(e), async: e.arrow === "~>",
          animate: animateOf(e), style: styleOf(e), count: 1,
          tags: e.tags, color: e.color, heads: headsOf(e.arrow),
        };
      }
      const agreedAnimate = animateOf(es[0]);
      const agreedStyle = styleOf(es[0]);
      return {
        id: `agg:${g.from}|${g.to}${i ? `#${i}` : ""}`,
        from: g.from, to: g.to,
        label: labels ? `${labels[0]} +${labels.length - 1} more` : es[0].label,
        ...(labels ? { labels } : {}),
        ...(es.every((e) => e.attrs.subtitle === es[0].attrs.subtitle) ? subOf(es[0]) : {}),
        async: es.every((e) => e.arrow === "~>"),
        animate: es.every((e) => animateOf(e) === agreedAnimate) ? agreedAnimate : undefined,
        style: es.every((e) => styleOf(e) === agreedStyle) ? agreedStyle : undefined,
        count: es.length + riders.length,
        tags: [...new Set([...es, ...riders].flatMap((e) => e.tags))],
        color: es.every((e) => e.color === es[0].color) ? es[0].color : undefined,
        // only a shape every member agrees on; a mix falls back to the plain
        // arrow rather than asserting something false
        heads: es.every((e) => e.arrow === "<->") ? "both"
          : es.every((e) => e.arrow === "--") ? "none" : "one",
      };
    });
    edges[slot] = arrows[0];
    if (arrows.length > 1) after.set(slot, arrows.slice(1));
  }
  // Drop the slots reserved for folded groups and insert the side-by-side
  // arrows after their pair's first, last slot first so indices hold.
  for (const i of [...new Set([...folded, ...after.keys()])].sort((a, b) => b - a)) {
    if (folded.has(i)) edges.splice(i, 1);
    else edges.splice(i + 1, 0, ...after.get(i)!);
  }

  // Context exists to show how the scope connects outward. An edge between two
  // *outsiders* is their business, not this view's — suppress it, or zooming
  // into one service drags in the whole neighbourhood's wiring.
  const scopeEdges = edges.filter(
    (e) =>
      !(
        contextSet.has(e.from) && contextSet.has(e.to) &&
        !explicitSet.has(e.from) && !explicitSet.has(e.to)
      ),
  );

  // context cards must earn their spot: drop any without a surviving edge —
  // except explicit includes, which were asked for by name
  for (const c of [...contextSet]) {
    if (explicitSet.has(c)) continue;
    if (!scopeEdges.some((e) => e.from === c || e.to === c)) {
      contextSet.delete(c);
      visible = visible.filter((p) => p !== c);
    }
  }
  if (scopeFrame) {
    const sf = scopeFrame;
    dropLoneBoundary();
    if (!scopeFrame) liveFrames = liveFrames.filter((f) => f.path !== sf);
  }
  // Everything drawn inside the scope sits inside its boundary, not only its
  // direct children: a leaf `detail` brought up from deeper sits in the
  // nearest frame around it.
  if (scopeFrame) {
    const live = new Set(liveFrames.map((f) => f.path));
    for (const p of visible) {
      if (!p.startsWith(`${scopeFrame}.`) || frameOf.has(p)) continue;
      let up = parentOf(p);
      while (up && !live.has(up)) up = parentOf(up);
      if (up) frameOf.set(p, up);
    }
  }
  // frames are drawable endpoints too — an edge lifted to an expanded
  // container attaches to its frame border
  const drawable = new Set([...visible, ...frameSet]);
  const finalEdges = scopeEdges.filter((e) => drawable.has(e.from) && drawable.has(e.to));

  // ── 6. materialize nodes ──────────────────────────────────────────────────
  /**
   * A leaf's schema rows (docs/notes/fields.md, SPEC §5). Where the leaf is:
   *   - the view is scoped to its container → every field;
   *   - a direct member of an expanded frame → the compact list, no verb;
   *   - anywhere else it is drawn at its own depth (top level, or brought in
   *     by `detail`) → the compact list, only when `preview` names it;
   *   - auto context, a person → nothing.
   * Compact is the leaf's `preview:` list as written, else the first
   * PREVIEW_FIELDS_MAX declared — and one field over that cap shows them all,
   * since a "+1 more field" row costs the row it hides. `preview: none` keeps
   * rows to the scoped view. Returns nothing at all when there are no rows, so
   * a leaf without them is the object it always was.
   */
  const fieldPlace = (path: string): "scoped" | "frame" | "elsewhere" =>
    scope !== "" && parentOf(path) === scope ? "scoped"
      : frameOf.get(path) === parentOf(path) && parentOf(path) !== "" ? "frame" : "elsewhere";
  const fieldRows = (path: string, kind: VNode["kind"]): Pick<VNode, "fields" | "moreFields"> => {
    const node = model.nodes.get(path);
    const all = node?.fields;
    if (!all?.length) return {};
    // `detail` draws an outside leaf at its own depth, as a context leaf; an
    // explicit `preview` reaches it. Context the view earned on its own is
    // scenery and stays plain.
    const detailed = kind === "context-leaf" && fieldAsk.has(path) && (view.detail ?? []).includes(path);
    if (kind !== "leaf" && !detailed) return {};
    const place = fieldPlace(path);
    const pick = node!.preview;
    let shown = all;
    if (place !== "scoped") {
      if (pick === "none") return {};
      if (place === "elsewhere" && !(view.previewStar || fieldAsk.has(path))) return {};
      shown = pick ? pick.map((name) => all.find((f) => f.name === name)!).filter(Boolean)
        : all.length <= PREVIEW_FIELDS_MAX + 1 ? all : all.slice(0, PREVIEW_FIELDS_MAX);
    }
    const rows = shown.map((f): FieldRow => {
      const dot = f.name.lastIndexOf(".");
      return {
        name: dot < 0 ? f.name : f.name.slice(dot + 1),
        ...(dot < 0 ? {} : { prefix: f.name.slice(0, dot + 1) }),
        ...(f.type ? { type: f.type } : {}),
        markers: f.markers,
        ...(f.ref ? { ref: f.ref.text } : {}),
        ...(f.caption ? { caption: f.caption } : {}),
      };
    });
    const more = all.length - rows.length;
    return { fields: rows, ...(more > 0 ? { moreFields: more } : {}) };
  };
  const nodes: VNode[] = visible.map((path) => {
    const isContext = contextSet.has(path);
    const container = model.containers.get(path);
    if (container) {
      const leaves = leafDescendants(path);
      // The strip shows the children `preview:` chose (SPEC §3) — direct
      // children, so a nested container is one chip, not its leaves spilled
      // out. `+N` counts the direct children left out, whether or not they
      // have an icon: the number answers "how much more is in here".
      const shown = previewChildren(path);
      const preview = shown.map(childIcon).filter((i): i is NonNullable<typeof i> => !!i);
      const more = container.preview === "none" ? 0 : container.children.length - shown.length;
      const glyphRef = container.attrs["glyph"];
      const glyph = glyphRef?.includes("/")
        ? { pack: glyphRef.split("/")[0], id: glyphRef.split("/")[1] }
        : undefined;
      const icon = containerIcon(path);
      // scenery is never detailed: a context card is a muted stand-in, and
      // rows would make it the most talkative thing in the picture
      const detailed = !isContext && detailedSet.has(path) && shown.length > 0;
      return {
        path,
        kind: isContext ? "context-card" : "card",
        label: container.label ?? container.name,
        glyph,
        icon,
        more: more || undefined,
        detailed: detailed || undefined,
        rows: detailed ? shown.map(rowOf) : undefined,
        domain: container.attrs["domain"],
        tagline:
          container.attrs["description"] ??
          `${leaves.length} component${leaves.length === 1 ? "" : "s"}`,
        preview,
        tags: effectiveTags(path),
        external: container.kinds.includes("external") || undefined,
        frame: frameOf.get(path),
        color: container.color,
      };
    }
    const n = model.nodes.get(path)!;
    // Lenient like the container glyph split: validation happened at check
    // time, and a half-typed value in the editor must not throw here.
    const badgeRef = n.attrs["badge"];
    const badge = badgeRef?.includes("/")
      ? { pack: badgeRef.split("/")[0], id: badgeRef.split("/")[1] }
      : undefined;
    // A person is drawn as a person at every altitude: context mutes what
    // belongs to another part of the system, and a person belongs to none —
    // the C4 container view draws its users as they are in the context view.
    const kind = n.kinds.includes("person") ? "person" : isContext ? "context-leaf" : "leaf";
    return {
      path,
      kind,
      label: n.label,
      icon: n.icon,
      badge,
      preview: [],
      tags: effectiveTags(path),
      external: n.kinds.includes("external") || undefined,
      description: n.description,
      shownDescription: view.showDescriptions && n.description ? n.description : undefined,
      // a context leaf is scenery and drops its subtitle the way a context
      // card drops its shelf — except an external one, whose subtitle is
      // usually what it is ("Software System"), true from any altitude;
      // a person never had one
      subtitle: kind === "leaf" || (kind === "context-leaf" && n.kinds.includes("external")) ? n.subtitle : undefined,
      // kept on a context leaf: where it points is still true from out here
      link: n.link,
      frame: frameOf.get(path),
      color: n.color,
      ...fieldRows(path, kind),
    };
  });
  // a `preview <leaf>` that drew nothing, or nothing new, says so — the same
  // contract as a container preview that misses
  for (const p of fieldAsk) {
    const drawn = nodes.find((x) => x.path === p);
    const short = p.split(".").pop();
    const place = fieldPlace(p);
    if (!drawn || (drawn.kind !== "leaf" && !drawn.fields))
      diagnostics.push({
        severity: "warning",
        message: `preview \`${p}\` is not among the leaves this view draws — no rows to show`,
        fix: parentOf(p)
          ? `its fields draw in a view scoped to \`${parentOf(p)}\`, or wherever \`${parentOf(p)}\` is expanded; \`detail ${p}\` brings it into this view at its own depth`
          : `\`${short}\` is not in this view — \`include ${p}\` first`,
        loc: view.loc,
      });
    else if (place !== "scoped" && model.nodes.get(p)?.preview === "none")
      diagnostics.push({
        severity: "warning",
        message: `preview \`${p}\` shows nothing — \`${short}\` says \`preview: none\``,
        fix: parentOf(p)
          ? `\`preview: none\` keeps a leaf's rows to the view scoped to \`${parentOf(p)}\`; drop one of the two lines`
          : `\`preview: none\` keeps a leaf's rows to its container's own view, and \`${short}\` has no container — drop it`,
        loc: view.loc,
      });
    else if (place !== "elsewhere")
      diagnostics.push({
        severity: "warning",
        message: place === "scoped"
          ? `preview \`${p}\` is redundant — this view stands in its container, where every field already draws`
          : `preview \`${p}\` is redundant — its container is open here, where its fields already draw`,
        fix: "drop the line",
        loc: view.loc,
      });
  }
  // `preview *` that changed nothing: no card to detail, and no leaf whose
  // rows it — rather than an open container — is the reason for.
  if (view.previewStar && detailedSet.size === 0
      && !nodes.some((x) => x.fields && fieldPlace(x.path) === "elsewhere"))
    diagnostics.push({
      severity: "warning",
      message: "`preview *` detailed nothing — no cards are visible here",
      fix: "drop the line; a table in an open container already draws its fields, a leaf without `fields` has no rows, and an opened container is a frame",
      loc: view.loc,
    });

  // ── view colour lens (`color #tag hue`) ───────────────────────────────────
  // A lens over the model, so it wins over an element's own `color:`; among
  // statements, declaration order and the last one wins — but two different
  // hues landing on one element is almost always two tags that were meant to
  // be disjoint, so it is said once per element rather than resolved silently.
  // tolerant of a hand-built SView with no `colors` (tests, older callers)
  const colorStmts = view.colors ?? [];
  const viewHue = (tags: string[], subject: string): Hue | undefined => {
    const hits = colorStmts.filter((c) => tags.includes(c.tag));
    if (!hits.length) return undefined;
    const hues = new Set(hits.map((h) => h.hue));
    if (hues.size > 1) {
      const last = hits[hits.length - 1];
      const other = hits.find((h) => h.hue !== last.hue)!;
      diagnostics.push({
        severity: "warning",
        message: `${subject} is tagged #${other.tag} (${other.hue}) and #${last.tag} (${last.hue}) — #${last.tag} wins`,
        fix: `give both tags the same hue, or narrow one of them`,
        loc: last.loc,
      });
    }
    return hits[hits.length - 1].hue;
  };
  if (colorStmts.length) {
    for (const n of nodes) n.color = viewHue(n.tags, `\`${n.path}\``) ?? n.color;
    for (const e of finalEdges) e.color = viewHue(e.tags, `${e.from} → ${e.to}`) ?? e.color;
    for (const f of frames) f.color = viewHue(effectiveTags(f.path), `\`${f.path}\``) ?? f.color;
    for (const c of colorStmts)
      if (!nodes.some((n) => n.tags.includes(c.tag))
          && !finalEdges.some((e) => e.tags.includes(c.tag))
          && !frames.some((f) => effectiveTags(f.path).includes(c.tag)))
        diagnostics.push({
          severity: "warning",
          message: `color #${c.tag}: nothing visible here is tagged #${c.tag}`,
          fix: `nothing would take the colour — check the tag, or the view's \`include\`/\`only\``,
          loc: c.loc,
        });
  }

  // ── flow badges (SPEC §Flows): map each step onto the edge that renders
  // it at this altitude — steps whose endpoints lift into the same card
  // simply don't appear here.
  let flow: ViewGraph["flow"];
  if (view.showFlow) {
    const f = model.flows.find((fl) => fl.id === view.showFlow);
    if (f) {
      const v = visSet();
      const byEdge: Record<string, number[]> = {};
      f.steps.forEach((step, i) => {
        const from = liftIn(step.from, v);
        const to = liftIn(step.to, v);
        if (!from || !to || from === to) return;
        const edge = finalEdges.find(
          (e) => (e.from === from && e.to === to) || (e.from === to && e.to === from),
        );
        if (!edge) return;
        (byEdge[edge.id] ??= []).push(i + 1);
      });
      flow = { label: f.label ?? f.id, byEdge };
    }
  }

  // `highlight` never came through here. `include`, `exclude` and `only` each
  // warn when a tag matches nothing — the same typo, caught three times out of
  // four — but `highlight` is collected by the parser and handed straight to
  // the renderer, so `highlight #pcii` dimmed the whole diagram and emphasised
  // nothing, silently. Match against what this view can actually see: a tag
  // that exists elsewhere in the model is still useless here.
  // Edges count. `highlight #hot-path` on an edge-only tag is a documented and
  // working idiom — `api -> create { tags: #hot-path }` — and the first cut of
  // this warning checked nodes alone, so it fired on a correct diagram the very
  // next gauntlet round. A guard that is narrower than the thing it guards is
  // worse than none.
  for (const tag of view.highlight)
    if (!nodes.some((n) => n.tags.includes(tag))
        && !finalEdges.some((e) => e.tags.includes(tag)))
      diagnostics.push({
        severity: "warning",
        message: `highlight #${tag}: nothing visible here is tagged #${tag}`,
        fix: `everything would dim and nothing would stand out — check the tag, or the view's \`include\`/\`only\``,
        loc: view.loc,
      });

  // A view that resolves to nothing renders a blank canvas. The empty-container
  // case is caught at build time, but that is one cause of many: excluding
  // everything, scoping to something that isn't there, or a filter that keeps
  // nothing all land here too.
  if (!nodes.length)
    diagnostics.push({
      severity: "warning",
      message: `view \`${view.name}\` has nothing to draw`,
      fix: "every element is filtered out — check `scope`, `include`, `only` and `exclude`",
      loc: view.loc,
    });

  // liveFrames, not frames: a frame `exclude`/`only` emptied has no members
  // to size it and would reach layout as an empty container — a 0×0 rect.
  return { nodes, edges: finalEdges, frames: liveFrames, flow, diagnostics };
}
