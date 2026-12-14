// A view's `type:` — which drawing it is (SPEC §5 View types,
// docs/notes/view-types.md).
//
// A type names a drawing, never a C4 level. Altitude is `scope` and a filter
// is `only`; a C4 level word in `type:` is refused with the statement that
// does the job (`C4_LEVELS`), so the taxonomy Squinch replaced cannot come
// back through this door. `deployment` is deliberately not refused: a
// deployment map is a drawing of its own, and may yet be a type.
//
// This table is the registry. The checker (model/build.ts), navigation
// (view/navigate.ts), the diff, the CLI and editor completions read its rows
// and never name a type; the pipeline picks the type's drawing from its own
// table keyed on `ViewType` (render/drawers.ts), so a type with no drawing is
// a compile error rather than a silent fall-through to the architecture
// layout. Adding a type is a row here, a drawer, and its docs.

/** Every type, the default first. */
export const VIEW_TYPES = ["architecture", "sequence"] as const;
export type ViewType = (typeof VIEW_TYPES)[number];
export const DEFAULT_VIEW_TYPE: ViewType = "architecture";

/** A view statement, by the words an author writes. `show` splits in two
 *  because its two forms do unrelated things. */
export type ViewStatement =
  | "title" | "about" | "theme" | "titleblock" | "legend"
  | "scope" | "only" | "include" | "exclude" | "detail" | "expand" | "preview" | "context"
  | "highlight" | "color" | "note" | "layout" | "show flow" | "show descriptions";

export interface ViewTypeSpec {
  /** What the drawing is, in one line — completions and the refusal of an
   *  unknown type both show it. */
  summary: string;
  /** `optional`: a view may show one flow, numbered on its drawing. `one`: the
   *  drawing *is* a flow, so a view of this type must show exactly one. */
  flow: "optional" | "one";
  /** Whether the drawing has an altitude: a `scope` (or none, the top), cards
   *  that a reader dives into, a place on the zoom path. A view of a type
   *  without one is entered by name and left by a cut; it takes no `scope`,
   *  can't take a container's name (that is the container's own view, the
   *  one a click dives into), and is never home. */
  altitude: boolean;
  /** Whether the drawing draws an edge from a node to itself. Where none
   *  that shows it does, the check says the edge is not drawn. */
  selfEdges: boolean;
  /** The statements the drawing honours, or `all`. Any other written in a view
   *  of this type is a warning naming the type — never a silent no-op
   *  (SPEC §12) — and `skip` is that warning's fix. */
  draws: "all" | readonly ViewStatement[];
  /** Why a statement the type does not draw has nothing to act on, by
   *  statement; the fix the warning carries. */
  skip?: Partial<Record<ViewStatement, string>>;
}

const SEQUENCE_SELECTS =
  "a sequence draws exactly the participants its flow names — remove the line";

export const VIEW_TYPE_SPECS: Record<ViewType, ViewTypeSpec> = {
  architecture: {
    summary: "the model as boxes and wires, at the altitude `scope` sets (the default)",
    flow: "optional",
    altitude: true,
    selfEdges: false,
    draws: "all",
  },
  sequence: {
    summary: "one flow as a sequence diagram: a lifeline per participant, a numbered arrow per step",
    flow: "one",
    altitude: false,
    selfEdges: true,
    draws: ["title", "about", "theme", "titleblock", "legend", "show flow"],
    skip: {
      scope: SEQUENCE_SELECTS, only: SEQUENCE_SELECTS, include: SEQUENCE_SELECTS,
      exclude: SEQUENCE_SELECTS, detail: SEQUENCE_SELECTS, expand: SEQUENCE_SELECTS,
      preview: SEQUENCE_SELECTS, context: SEQUENCE_SELECTS,
      highlight: "a sequence colours its arrows by kind, not by tag — remove the line",
      color: "a sequence colours its arrows by kind, not by tag — remove the line",
      note: "a sequence has no boxes to pin a note to — say it in the view's `about`",
      layout:
        "a sequence lays itself out: participants in order of first appearance, " +
        "time down the page — remove the block",
      "show descriptions": "a sequence head shows the name and subtitle — remove the line",
    },
  },
};

/**
 * Words people bring from C4 and other tools that name a *level* or a
 * *selection*, not a drawing. Each is refused with the statement that does
 * that job in Squinch, written out.
 */
export const C4_LEVELS: ReadonlyMap<string, string> = new Map(Object.entries({
  landscape: "a landscape is the default drawing with every system: drop the line and write `include *`",
  context: "altitude is `scope`: drop the line — a view with no `scope` is the system context",
  systemcontext: "altitude is `scope`: drop the line — a view with no `scope` is the system context",
  container: "altitude is `scope`: drop the line and write `scope <system>` to draw its containers",
  containers: "altitude is `scope`: drop the line and write `scope <system>` to draw its containers",
  component: "altitude is `scope`: drop the line and write `scope <container>` to draw its components",
  components: "altitude is `scope`: drop the line and write `scope <container>` to draw its components",
  dynamic: "a dynamic view is a flow: `type: sequence` with `show flow <id>`, or `show flow <id>` alone to number it on the architecture",
  filtered: "a filter is `only`: drop the line and write `only #tag`",
}));

export const isViewType = (s: string): s is ViewType => (VIEW_TYPES as readonly string[]).includes(s);

/** Whether a view of this type honours a statement. */
export function draws(type: ViewType, stmt: ViewStatement): boolean {
  const d = VIEW_TYPE_SPECS[type].draws;
  return d === "all" || d.includes(stmt);
}

/** Whether views of this type have an altitude (`ViewTypeSpec.altitude`). */
export const hasAltitude = (type: ViewType): boolean => VIEW_TYPE_SPECS[type].altitude;
