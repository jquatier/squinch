import type { ViewType } from "../view/types.js";

export interface Loc {
  from: number;
  to: number;
  line: number;
  col: number;
}

export interface Diagnostic {
  severity: "error" | "warning";
  message: string;
  fix?: string; // "did you mean …?" — always actionable when present
  loc: Loc;
  file?: string; // set when built via buildProject
}

/** The one colour vocabulary (SPEC §3/§4/§Zones/§5): eight designed hues,
 *  each a light/dark pair in the theme, plus the brand `accent`. The same nine
 *  words apply to leaves, containers, edges, zones and a view's `color #tag`
 *  statement — never hex, because a literal cannot be right on both canvases
 *  and the adaptive merge swaps tokens, not values. Hue is annotation: shape
 *  and pattern stay the encoding (DESIGN §6), so a reader who cannot tell red
 *  from green loses emphasis, never meaning. */
export const HUES = [
  "red", "amber", "green", "teal", "blue", "violet", "pink", "gray", "accent",
] as const;
export type Hue = (typeof HUES)[number];

/** How many children a card's preview calls out — the shelf's icon chips, and
 *  the rows of a card a view draws detailed. One number for both, so the two
 *  altitudes of a card never disagree about what is inside. */
export const PREVIEW_MAX = 3;

/** How many fields a leaf shows under `preview` (docs/notes/fields.md). Its own
 *  number, not `PREVIEW_MAX`: a field row is one line of text, a card row is a
 *  child's whole face. At home altitude — a view scoped to the leaf's own
 *  container — every field draws and no cap applies. */
export const PREVIEW_FIELDS_MAX = 6;
/** …and how many an explicit `preview: [names]` list may hold. The automatic
 *  six is a guess at what matters; a list is the author saying so, up to the
 *  point a compact card stops being one. */
export const PREVIEW_FIELDS_PICK_MAX = 12;

/** One line of a leaf's `fields { }` block. The grammar hands the model a name
 *  and a run of words; build.ts assigns these roles. */
export interface SField {
  /** Dotted for nested document fields (`address.city`). */
  name: string;
  /** The first word, brackets and all (`numeric(10,2)`), whitespace collapsed. */
  type?: string;
  /** Free words after the type — `pk`, `hash`, `ttl` — in source order. */
  markers: string[];
  /** `ref <path>`: `target` is the node the longest prefix resolved to, `rest`
   *  what followed it (`.id`), kept as text. Never a wire. */
  ref?: { text: string; target?: string; rest?: string };
  /** A quoted string after the type. */
  caption?: string;
  /** Parsed for the next release; not drawn yet (the check says so). */
  tags: string[];
  loc: Loc;
}

export interface SNode {
  path: string; // full dotted path — the stable identity
  name: string; // last segment
  label: string;
  icon?: { pack: string; id: string };
  kinds: ("external" | "datastore" | "person")[];
  description?: string;
  /** `subtitle:` — a leaf's short second line, always drawn (DESIGN §3). Lifted
   *  out of `attrs` like `description`; a person or container never carries
   *  one (check warns). */
  subtitle?: string;
  /** `link:` — where the leaf's title goes. Only a valid http(s) URL lands here,
   *  so a rejected one cannot reach the SVG. */
  link?: string;
  tags: string[];
  attrs: Record<string, string>;
  /** `color:` — the node's spine, as a card's (DESIGN §3). Validated copy of `attrs.color`. */
  color?: Hue;
  /** `fields { }` — the schema. Unset when the block is absent, so a model
   *  without one is exactly what it was before the feature existed. */
  fields?: SField[];
  /** `preview:` on a leaf: which fields `preview` shows (names), or none. Unset
   *  means auto — the first PREVIEW_FIELDS_MAX declared. */
  preview?: string[] | "none";
  loc: Loc;
  file?: string;
}

export interface SContainer {
  path: string;
  name: string;
  kind: "system" | "container";
  /** `external` only — someone else's system, drawn with DESIGN §3's hatched
   *  card surface. The other two node kinds have no card treatment and are
   *  refused here. */
  kinds: ("external")[];
  label?: string;
  children: string[]; // child paths, declaration order
  attrs: Record<string, string>;
  tags: string[];
  /** `color:` — the card's spine, or the frame's stroke once expanded. */
  color?: Hue;
  /** `preview:` — which direct children the collapsed card calls out: the
   *  shelf's icon chips, and the rows of a card a view draws detailed. An
   *  explicit list is resolved to child paths, in the author's order; `"none"`
   *  draws no strip; absent means `auto`, the first PREVIEW_MAX children. */
  preview?: string[] | "none";
  /** The container's own `layout { }` (SPEC §3): how its direct interior lays
   *  out wherever that interior is opened — as an expanded frame in any view,
   *  and as the root of a view scoped to it. Paths are resolved, absolute, and
   *  direct children only. Accepts rows / cols / place / direction; the other
   *  layout statements describe a view and are refused here. A view's own
   *  hints replace this block for that container, all or nothing (SPEC §6). */
  layout?: {
    rows?: string[][];
    cols?: string[][];
    place: { node: string; relpos: RelPos; target: string; loc: Loc }[];
    direction?: "down" | "right";
    /** `wrap N` — no row of this container's interior holds more than N
     *  members, wherever it is opened. */
    wrap?: { n: number; loc: Loc };
    loc: Loc;
  };
  loc: Loc;
  file?: string;
}

export type ArrowKind = "->" | "~>" | "<->" | "--";

/** Edge stroke styles (SPEC §edges). Sync edges default to solid, async to
 *  dashed; `solid` on an async edge is a check-time error — the dash IS the
 *  async convention. */
export const EDGE_STYLES = ["solid", "dashed", "dotted"] as const;
export type EdgeStyle = (typeof EDGE_STYLES)[number];

/** `animate:` vocabulary (SPEC §edges). `false` opts out; the travel values
 *  (flow/reverse/slow/fast) need a dash pattern to be visible, so on a sync
 *  edge they require `style: dashed|dotted`; `packets` draws its own pattern;
 *  `pulse` breathes and works on anything. One value per edge — no combos. */
export const EDGE_ANIMATE = ["false", "flow", "reverse", "slow", "fast", "packets", "pulse", "comet"] as const;
export type EdgeAnimate = Exclude<(typeof EDGE_ANIMATE)[number], "false">;

/** Relationship marks (SPEC §4): what `from:` / `to:` on an edge between two
 *  tables may say. Each counts the rows at its own end. `one` and `many` leave
 *  optionality unstated; the other four state it. */
export const EDGE_MARKS = ["one", "many", "exactly-one", "zero-or-one", "one-or-many", "zero-or-many"] as const;
export type EdgeMark = (typeof EDGE_MARKS)[number];
/** The marks that count one row, whatever they say about optionality. */
export const MARKS_ONE: readonly EdgeMark[] = ["one", "exactly-one", "zero-or-one"];

export interface SEdge {
  id: string; // e1, e2… declaration order after fan-out expansion
  from: string; // resolved path
  to: string;
  arrow: ArrowKind;
  label?: string;
  attrs: Record<string, string>;
  tags: string[];
  /** `color:` — stroke, head and comet. Survives lifting only when every
   *  aggregated member agrees, like `style`/`animate`. */
  color?: Hue;
  /** `from:` / `to:` — the crow's-foot mark at each end, both or neither. Set
   *  only on an edge that may carry them: two leaves, `->` or `--`, no
   *  `style:` or `animate:`. */
  marks?: { from: EdgeMark; to: EdgeMark };
  loc: Loc;
  file?: string;
}

export type Side = "north" | "south" | "east" | "west";
export type RelPos = "right-of" | "left-of" | "above" | "below";

export type NoteAnchor =
  | { kind: "relpos"; relpos: RelPos; target: string }
  | { kind: "edge"; from: string; to: string }
  | { kind: "corner"; corner: "top-left" | "top-right" | "bottom-left" | "bottom-right" };

export interface SNote {
  anchor: NoteAnchor;
  text: string;
  style?: string; // e.g. "warning"
  loc: Loc;
}

/** The whole legend vocabulary: the four arrows, three marks, and any tag a
 *  view colours (`#money`). Nothing else is keyed — zones and flows name
 *  themselves, and an element's own `color:` is decoration (SPEC §5). */
export const LEGEND_KEYS = ["->", "~>", "<->", "--", "aggregated", "external", "context"] as const;
export type LegendKey = (typeof LEGEND_KEYS)[number] | `#${string}`;
export interface LegendEntry { key: LegendKey; label: string; loc: Loc }

export interface SView {
  name: string;
  /** `type` — which drawing this view is (view/types.ts). Every view has
   *  one; a view that writes none is `architecture`. */
  type: ViewType;
  /** Where `type` was written, for the diagnostics that name the type. */
  typeLoc?: Loc;
  title?: string;
  /** Where `title` was written: render warns there when it is cut. */
  titleLoc?: Loc;
  /** Where `titleblock { }` was written, for the same warning on its subtitle. */
  titleblockLoc?: Loc;
  theme?: string;
  scope?: string; // container path
  /** Filter: keep only interior elements matching these ids/tags. Empty = no
   *  filter. This is the view's *which* axis; `scope` is its *where*. */
  only: (string | { tag: string })[];
  include: (string | { tag: string })[]; // "*" arrives as {star:true}? — "*" as literal path
  includeStar: boolean;
  exclude: (string | { tag: string })[];
  expand: string[];
  /** `expand *` — open every visible container to leaf depth, frames nesting
   *  as they go (SPEC §5). The depth counterpart of `includeStar`'s breadth. */
  expandStar: boolean;
  /** `preview <path>` — draw that card detailed: the children its `preview:`
   *  chose, as rows under the head. Still a card (wires land on it); the
   *  altitude between a card and an expanded frame. */
  preview: string[];
  /** `preview *` — every card this view shows, detailed. */
  previewStar: boolean;
  /** Outside elements to draw at their own depth instead of as their top-level
   *  card. Split out of `include`, which used to carry this second meaning. */
  detail: string[];
  context: "auto" | "off";
  highlight: string[]; // tag names, no '#'
  /** `color #tag <hue>` — colour everything visible that carries the tag.
   *  A lens, so it overrides an element's own `color:`; declaration order,
   *  last wins when two match one element (and that is a warning). */
  colors: { tag: string; hue: Hue; loc: Loc }[];
  /** `show flow <id>`: the flow this view walks. An architecture view numbers
   *  it on its edges (①②③); a sequence view draws nothing else. */
  showFlow?: string;
  /** `show descriptions` — leaves and people draw their description, wrapped, under the name */
  showDescriptions?: boolean;
  /** `legend { -> "Request" … }` — the author's key, entries in written order;
   *  a view draws the ones it has marks for. `{ auto }` is the retired
   *  `legend auto` (and a bare `legend`), kept so the diagnostic can name the
   *  keys this view draws. Off (`null`) by default. */
  legend: { entries: LegendEntry[]; loc: Loc } | { auto: Loc } | null;
  titleblock?: Record<string, string>; // drafting corner block key/values
  /** `about` — prose for the header, under the title (`prose.ts`); lines kept */
  about?: string;
  notes: SNote[];
  layout: {
    direction?: "down" | "right";
    density?: "compact" | "comfortable" | "spacious";
    lines?: "orthogonal" | "curved" | "straight";
    rows?: string[][]; // resolved paths — horizontal bands, top to bottom
    /** `wrap N` — fold the view's chain or fan-out into bands of N nodes.
     *  Synthesized into ranks at layout time (it needs the *view's* graph,
     *  which the model does not have); a graph that is neither shape warns. */
    wrap?: { n: number; loc: Loc };
    /** vertical bands, left to right: members share an axis exactly */
    cols?: string[][];
    place: { node: string; relpos: RelPos; target: string; loc: Loc }[];
    /** `align a b c` — b and c share a's axis exactly (a is the anchor). */
    align: { nodes: string[]; loc: Loc }[];
    routes: { from: string; to: string; label?: string; fromSide?: Side; toSide?: Side; loc: Loc }[];
    /** `channel a, b, c -> db` — those edges merge into one trunk (SPEC §6 Tier 2). */
    channels: { sources: string[]; target: string; loc: Loc }[];
  };
  loc: Loc;
  file?: string;
  /** Synthesized for a container that has no explicit view (SPEC §5). */
  auto?: boolean;
}

// Deployment boundaries (SPEC §Zones): cross-cutting membership, separate
// from the ownership hierarchy. Kind drives the frame styling.
export const ZONE_KINDS = [
  "account", "region", "vpc", "subnet", "network", "cloud", "onprem", "custom",
] as const;
export type ZoneKind = (typeof ZONE_KINDS)[number];

export type ZoneLabelPos = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export interface SZone {
  id: string;
  label?: string;
  kind: ZoneKind;
  members: string[]; // resolved node/container paths, declaration order
  icon?: { pack: string; id: string }; // optional chip icon (flush tab)
  labelPos: ZoneLabelPos; // which border corner the chip straddles
  /** outline/chip tint override; the default derives from `kind` (DESIGN §5) */
  color?: Hue;
  /** A second, monospaced chip segment for the boundary's hard fact — a CIDR
   *  block, an account number, a region. Free text: the engine never parses
   *  it, it just sets it in mono so digits line up between diagrams. */
  detail?: string;
  loc: Loc;
  file?: string;
}

// Numbered paths (SPEC §Flows): an ordered walk over EXISTING edges — flows
// annotate the model, they never create structure.
export interface SFlow {
  id: string;
  label?: string;
  /** Resolved, declaration order = numbering. `label` is the step's own
   *  (`a -> b "x"`), drawn by a sequence in place of the edge's label. */
  steps: { from: string; to: string; label?: string }[];
  loc: Loc;
  file?: string;
}

export interface SModel {
  packs: string[];
  nodes: Map<string, SNode>;
  containers: Map<string, SContainer>;
  edges: SEdge[];
  zones: SZone[];
  flows: SFlow[];
  views: SView[];
  fileTheme?: string;
  /** `background <name>` at file level — one per project, and no view sets its own */
  fileBackground?: string;
}

export interface BuildResult {
  model: SModel;
  diagnostics: Diagnostic[];
  ok: boolean; // no error-severity diagnostics
}
