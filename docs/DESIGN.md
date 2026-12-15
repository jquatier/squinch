# Squinch — Diagram Design Language

> How rendered diagrams look, and the rules that keep them looking that way.
> Companion to [SPEC.md](SPEC.md) (the DSL) and [ENGINEERING.md](ENGINEERING.md)
> (budgets, verification). Numbers below were tuned against the
> lookbook — but the *rules* are non-negotiable.

## 1. Principles

1. **The default theme is the brand.** Most people will only ever see a screenshot of
   the default render. `light`/`dark` are the flagship product surface, not a base to
   customize away from.
2. **The app is the frame; the diagram is the art.** App chrome recedes so the canvas
   owns the screen (see §10). Diagram themes have their own language, independent of
   the app skin.
3. **Uniformity beats fit.** Nodes have fixed heights and snapped width tiers; text
   adapts to the box (wrap → ellipsis → hover for full), never the reverse. No
   ransom-note diagrams.
4. **Nothing almost-aligned.** Elements share an axis *exactly* or are clearly
   apart — a 3px offset reads as a mistake, 40px reads as a decision. Exactness is
   enforced where the author asks for it (`align`, `cols`) and everywhere else
   by the layout engine: every box's **centre line** stands on one 8px grid, in
   every container and across them, so two boxes are on one line or a clear
   step apart; no wire jogs by less than 16px; a wall's only wire meets it in
   the middle. Positions are whole pixels everywhere (§8). It is centres that
   sit on the grid, deliberately not corners: node widths step by 40, so
   half-widths alternate on and off the grid, and two boxes of different width
   on one centre line cannot both have gridded edges. Exactness of the shared
   axis is the one that matters.
   The same eye that wants exactness wants **balance**: a box whose wires fan
   out stands over the middle of them, and is never moved off that place to
   make one wire straight — a symmetric fan with two bent wires reads better
   than a parent hanging over one child on a dead-straight wire
   (docs/notes/layout-engine.md records the engine that tried the opposite).
5. **Quiet structure, loud meaning.** Neutrals carry structure; color is spent only on
   semantics (status, `highlight`, flows, async). Provider icons supply the color;
   our chrome stays out of the way.
6. **Deterministic beauty.** Every rule here produces identical pixels from identical
   input.

## 2. Tokens

- **Grid**: base unit `8px`, and it governs the numbers *we* choose: node
  dimensions (tiers `120/160/200/240`, plus `280/320` a leaf's label can earn, and `200/240/280/320`, plus `360/400` a card's description can earn, heights `64` leaf,
  `96` card, `56` actor), padding, radii, stroke widths, and the `16` minimum
  edge stub. Positions are the layout engine's — centre lines on the same
  8px grid, corners whole pixels; see §1.4.
  Two deliberate exceptions, both container paddings, both holding a label
  against a border: zone padding is `28` top / `20` sides, and frame padding is
  `44` top. Each is tuned to seat its label, and rounding them onto the grid only
  adds slack — 32/16 doubles the zone's top-to-side gap and the boundary reads
  top-heavy; 48 pushes a frame's contents down without moving its title. Where
  the grid and a proportion disagree, the proportion wins; the grid exists to
  serve the drawing, not the reverse.
- **Radii**: `2 / 3 / 4 / 5 / 6 / 8` — label pill / chips / notes, row
  plates and frame tabs / badge and glyph chip / icon tile / every node and
  boundary (leaf, actor, card, frame, zone). A shape's radius says how big it
  is, which is why a chip and a card never share one — and every node is one
  size class, so a leaf and a card never differ by corner either. One rule
  governs nesting: an inner shape is never rounder than the shape it sits in
  (the 6 tile inside an 8 leaf, the 5 glyph chip inside an 8 card). Leaves
  were 4 until 2026-12, which put a rounder tile inside a sharper leaf. A shape
  drawn *around* another at an offset takes the inner radius plus the offset,
  so the two curves stay concentric: the highlight ring, 3 off the node, is 11.
- **Strokes**: `1 / 1.5 / 2` (hairline dividers / edges & node borders / emphasis).
  Odd widths get half-pixel alignment (§8).
- **Type scale**: `10.5 / 11 / 11.5 / 13 / 15 / 19` — chip segments /
  taglines, pills, shelf / header subtitle / node labels / card titles / the
  header's diagram name. Weights 400/500, plus 600 for the header name alone.
  Labels never bold; hierarchy comes from size and colour, not weight shouting.
  One mono face (IBM Plex Mono 400) exists for the places where characters
  have to line up — a commit hash, a zone's `detail:`, a field's type and
  markers, and `code` in prose.
- **Depth**: a 4% top-to-bottom gradient on every lit surface, over a 1px
  contact shadow. It is the whole of the depth system: no elevation ladder, no
  blur beyond `stdDeviation="1"`. Two details are load-bearing rather than
  incidental. The alpha lives in the shadow's `flood-color` rather than an
  opacity, because the adaptive merge only rewrites colour-valued attributes
  (§6). And the filter carries `color-interpolation-filters="sRGB"`: SVG
  filters default to linearRGB, so a filtered element round-trips through
  linear space at 8 bits — near white that costs nothing, near black it
  flattens a 4% ramp into a handful of wide steps with a visible cliff. A
  subtle gradient and a drop shadow on the same element is exactly the
  combination that exposes it.
- **Colour roles**: see `themes/index.ts`, which is the list — every theme
  defines every role, and the doc comment on each says what it is for. Diagrams
  reference roles, never hex (already a SPEC rule). One role is deliberately
  not theme-relative: the brand ramp `#C441FE → #15B6FF`, identical in both
  themes as the logo is.
- **Author hues**: the eight `hue*` tokens are the whole vocabulary an author's
  `color:` can reach (plus `accent`, the ninth word), each designed as a pair —
  darker and more saturated on paper, lifted on the dark canvas — and spaced so
  no two collapse at 1.5px. Four of them are the zone tints the kinds default
  to; the other four were set beside them. They are a palette, not a
  picker: adding a hue is a design decision against both canvases.

## 3. Node anatomy

Every node is the same surface — a rounded rect with the 4% ramp, a hairline
border and the contact shadow — and the parts hung on it say what kind of thing
it is. Nothing carries an affordance it cannot honour: a leaf has no inside, so
it gets none of the marks that imply one.

- **Icon tile**: `40×40`, radius 6, in the neutral `plate` tone, holding the
  artwork at `26` — one shell for every kind of mark. The ring of tile is the
  point: vendor art is drawn against white in its own guidelines and reads as
  pasted on when it touches a gradient. A single-colour mark becomes a
  **knockout chip** in the same inset — the chip filled with the mark's own
  colour (a trademark keeps its hue; `sys`/`builtin` take the theme's muted
  ink) and the mark knocked out of it. The knockout ink follows the chip's
  lightness: white on a dark chip, near-black on a light one (JavaScript's
  yellow, React's cyan — which is those brands' own usage), by one
  deterministic integer threshold. This is what makes the chip legible in both
  themes with no per-theme machinery, and it is the same treatment at every
  size — tile, shelf chip, and badge are one drawing routine.
- **Leaf node**: height `64`, width snapped to tiers. Tile left-aligned at
  padding `12`, label 13/500, and under it one optional line at 11: the leaf's
  own `subtitle:` in `faint` — a caption (runtime, owner, region), always
  drawn. A description draws here only under `show descriptions`: prose at
  11 in `muted`, wrapped to three lines under the name and subtitle, the text
  set from the top so the plate stays at its corner. The leaf takes the first
  tier from 240 that holds it in two whole lines, then three, and grows down
  past 64; past 320 the last line cuts, with the whole in a `<title>`. A
  person draws its description the same way, the disc moved up beside the
  name. Without the switch the description is the hover card's text. A subtitle widens the tier the way a card's
  tagline does, which is why the check nudges past 24 characters. A `link:`
  draws nothing at rest; hovering the title shows a pointer and underlines it,
  and the rest of the leaf stays grabbable. An optional
  **node badge** (`badge:`) sits on the tile's bottom-right corner: `22×22`,
  radius 5, surface fill + border stroke, holding a `14×14` mark in its own
  brand colour, inset so it clears the card edge by 5. When that colour would
  vanish into the plate — Kafka's and GitHub's near-blacks on the dark
  surface, the yellows on white — the mark draws in `ink` instead, by the same
  deterministic integer lightness threshold as the knockout chip. The plate
  never changes: it is the inverse of the chip on purpose, so it is the mark
  that yields.
- **Actor tile** (`person`): height `56`, filled rather than outlined and with
  no border at all, holding a `34` round avatar centred in the column a leaf's
  `40` tile takes, so its name starts where a leaf's does and an actor over a
  service reads as one column of marks and one of names. The human who starts the story
  should read as a different sort of thing before the icon is read, and shape
  is the fastest way to say so.
- **System card** (collapsed container): height `96`. A `3px` spine down the
  left edge in the brand ramp, clipped to the card's own radius — it is the
  "divable" mark, containers only. The tile, then title 15/500 and tagline 11
  muted, their baselines hung off the tile's centre line. A `26×26` bordered
  chip top-right holds the kind glyph, whose column is reserved whether or not
  one is drawn. Along the bottom, a `30` **shelf** continuing the gradient's
  lower tone under a hairline: child icons at `16`, a `+N` overflow count, and
  an optional `domain:` chip right-aligned. The shelf is drawn only when it has
  something to hold, and a card without one centres its header rather than
  leaving the bottom half empty.
- **Detailed card** (`preview <path>`, SPEC §5): the same card, taller, never
  wider. The head keeps its `66`, so the two altitudes of one card line up
  head to head in a rank. Under it, one `32` row per previewed child (up to
  three), each under a hairline in the shelf's tone: a `22` plate in the head's
  own icon column, holding the child's mark at `16`, its name at 12/500 in ink, then its caption at 11
  in `faint` on the same baseline — a leaf's `subtitle:`, a container's
  `description:`. The shelf stays — `+N more`, in the rows' column, and the domain chip when there
  are any, a bare base when not, so a rank of detailed cards lines up along the
  bottom — and carries no chips: the rows have named them. Three rows and the
  shelf make `192`, exactly twice the small card. Wires
  land on the card, never on a row — the rows are a callout of what is inside,
  not a claim about which part a wire reaches (docs/notes/preview-card.md).
- **Detailed leaf** (a leaf's `fields`, SPEC §3, §5): the leaf's own head,
  unchanged at `64`, with one `24` row per field hung under it — a field row
  is one line of text with no plate, a third shorter than a card's. Per row,
  under a hairline in the shelf's tone: the name at 12/500 in ink (a dotted
  prefix — `address.` — in `faint`), the markers as chips (mono 10 in `muted`
  on a `14`-tall `plate`, radius 3), a drawn arrow and the `ref` at 11 in
  `muted`, the caption at 11 in `faint` when it fits whole, and the type
  right-aligned in mono 11, `faint`. Every marker draws alike: the
  renderer reads no word list. `+N more fields` is a last row at 11/500, not a shelf: `64 + 24·n` is on the
  8px grid for every n, and a 30px shelf would take it off. Width takes the
  `280` and `320` tiers. Nothing leaves the card: past 320 a row gives up, in
  order, its caption, its ref, its type (to 48px, then whole), its trailing
  markers (folded into a `+N` chip) and last its name — and whatever it could
  not show goes in the row's `<title>`. The arrow is a path, not `→`: the
  bundled subsets do not carry the glyph, and text from a system font is
  environment in the output. **Wires land on the head, never on a row**, on
  every wall: a wire that meets a row reads as pointing at that field
  (docs/notes/coplanar.md; the layout engine is told the head as the box's
  `face`).
- **Stacked sheets**: two solid sheets peeking out below every container, each
  `6` further down and `12` further in on both sides than the one in front, on
  the same contact shadow. "There is more inside", said by the shape before
  anyone clicks. Straight down only, so nothing bleeds right, where `direction
  right` wires leave; and only the strip that shows is drawn, so a dimmed card
  (translucent) has nothing under it to ghost through. They bleed past the
  card rather than being sized into it — inflating the node would put its
  ports on the inflated face and every edge would stop short of the card it
  points at — so the `12` below is reserved another way: the layout engine is
  told of it as something drawn below the box that nothing may be placed over
  (the box's `bleed`), so a label on a wire leaving the card lands below the
  sheets, not in them. A corpus invariant asserts the bleed lands in empty space, labels
  included (`test/invariants.ts`). They are emitted *outside* the node's own
  group, because the playground styles the group's first rect on hover and
  measures its bounding box for the dive.
- **Context** cards and leaves keep the flat surface and a dashed border: they
  are scenery, and scenery is not lit, lifted, or advertised as divable. A
  context card keeps a muted spine, so subject and scenery never read alike.
- **`external`** — someone else's — takes a hatched overlay across the whole
  card, shelf included: a texture rather than a colour, since colour is already
  spoken for, and it has to survive print and a colour-blind reader.
- Three things here are called badges and they are distinct: a **card glyph**
  is the identity of a collapsed system, a **flow badge** is a step number on
  an edge, a **node badge** is whose platform a leaf belongs to.
- **Labels**: a leaf's label earns a wider tier (`280`, `320`), then two lines,
  then an ellipsis; a card's name is one line, then an ellipsis. Anything cut
  keeps its full text in a `<title>`. Lint warns when a label will really be
  cut, measured rather than counted, and a second lint names any character the bundled font subset cannot
  draw — it renders as a gap rather than a glyph, and nothing else would catch
  it (the SVG stays valid and deterministic either way).

## 4. Edge craft (where diagrams are won)

- **Orthogonal, rounded** (radius `8`) by default; `curved`/`straight` per view.
- **Stubs**: an edge leaves and enters perpendicular to the node side, running ≥ `16`
  before its first turn. No diagonal escapes from a box edge.
- **Port distribution**: multiple edges on one side spread evenly about the
  side's middle, `16` apart where it has room and never within `8` of a corner
  — never stacked into a single point. A port may slide along its side to
  where its wire then runs straight, keeping its order. A side's only edge
  meets it in the middle. Order chosen to minimize crossings, deterministically.
- **Crossing hops**: where two edges cross, the minor edge takes a small gap (`8`)
  — the strongest "drawn by a person who cared" signal there is.
- **Arrowheads**: filled chevron `8×6`, matched to stroke color; open chevron for
  `~>` async. Small, sharp, consistent — never SVG default markers.
- **Relationship marks** (crow's foot, between tables): drawn on the stub, in
  place of the head, read from the table outward — a bar is one, a foot is
  many, a second bar or a ring says whether there must be one. Stroke `1.5`
  in the wire's colour, round caps; `10` across (a foot's toes are `10` apart
  at the wall) and never more than `12` out from it, so the whole mark sits
  on the straight part of the shortest stub and the wire keeps the same
  radius-`8` corner as every other. The ring (radius `2.5`) is **open**: the
  wire starts at its far edge, so a ring needs to know nothing about the
  canvas or frame fill behind it. A port moved to straighten its wire keeps
  `16` from a marked neighbour, and a label band stands `4` clear of the mark.
  A table's 64px head holds four marked wires `16` apart; from five they
  touch, and the view says so. Never rotated: where
  lines are `straight` there is no stub and no mark. One drawn end, one mark —
  a trunk's shared port carries it once.
- **Async dashes** are `4 7` with round caps — beads on a string rather than
  chopped line. Each cap adds half the stroke to a dash, so at 1.5px the beads
  read as about 5.5 on, 5.5 off. Every pattern is round-capped: dotted is
  `0.01 4.99` at 2px, so each near-zero dash draws as a round dot, and
  `packets` are `5 19` capsules at 2.4px riding a faint 1px rail (the route at
  28% opacity). The drift animation's offset must then be a whole number of
  dash *periods* (4+7 = 11 — caps do not move the period) or the pattern jumps
  each time it loops, so one shared keyframe uses the LCM of the periods it
  serves (dashed 11, dotted 5 → 55) and the durations are derived from the px/s
  the vocabulary promises: `flow`/`reverse` 16, `slow` 7, `fast` 40. `packets`
  has its own keyframe, one 24px period every 0.8s (30 px/s). Adding a pattern
  means revisiting those numbers.
- **Edge labels**: pill chips (11px, surface bg, radius 2, 1px border) with a canvas
  halo — a label never sits raw on a line, and never collides with another chip.
  Placement: space is **reserved at layout** — a label is an item in the row
  or the gap its wire passes, half-way along the wire — and the pill draws in
  its reservation. A label can never collide with a node or another label, or
  detach; the corpus invariant sweep enforces it geometrically. The policy and
  the rejected approaches: `docs/notes/edge-labels.md`.
- **Aggregate edges** (from lifting): one arrow per thing the lifted edges say —
  the same label merges into one arrow carrying it, different labels draw side
  by side, and past three one arrow names the first and counts the rest
  (`+6 more`), every label in its tooltip. There is no ×n count pill.
- **Animation** (`~>`, and opted-in sync edges): CSS `stroke-dashoffset`,
  constant speed in px/s (not per-edge duration — long edges must not "flow
  faster"), subtle: motion you notice peripherally, not a marquee.
  `prefers-reduced-motion` always respected. The vocabulary stays inside that
  bar: `reverse` (a response flowing against the arrow), `slow`/`fast`
  (cadence as meaning), `packets` (sparse dashes — discrete messages, not a
  stream), `pulse` (the whole edge breathes; a heartbeat or healthcheck), and
  `comet` (a `3.2`px dot in the edge colour with a smooth tapering streak rides
  the route, and a thin ring opens at the target as it lands — a single request
  making its way through, and the only motion available to a plain solid call).
  `pulse` is a heartbeat: two quick beats over 1.6s, then rest at half strength.
  The comet is the one motion that does not hold a constant px/s. At constant
  speed a short hop was a blink and a long loop a crawl, so two comets on one
  diagram read as different animations. Its trip time grows with the square
  root of the route's length instead: `2`s at `300`px (`150`px/s), so a 4x
  longer edge takes 2x as long, every comet reads as the same unhurried trip,
  and a long edge still visibly covers more ground. It cannot get that from a
  shared keyframe, so the duration is per edge. The trip takes the first 72%
  of the cycle and the rest is a pause, so each trip reads as one request. The streak is ten stacked dashes of the
  route itself (`pathLength` 1000, so dash units match the head's
  offset-distance), longest thinnest, all ending under the head: it bends with
  every corner and never steps the way a row of dots does. The ring runs on the
  same cycle so it stays in step. A floor of `0.4`s guards a route of a few px
  (60px already takes `0.89`s), so a comet is never silently dropped where the
  author asked for one.
  One value per edge; anything marquee-like stays out.

## 5. Containers, zones, notes, chrome

- **Expanded frames**: a recessed surface behind their children, radius `8`,
  with a header at their top-left: the container's own mark on a `24` chip
  (radius 5, the plate tone under a hairline) and its name in ink — the face
  its collapsed card has, kept when the card is opened, so a dive lands on the
  thing that was clicked. No tagline and no kind chip: the full page is made
  of frames, and one small chip is what keeps a header from multiplying into
  container soup (docs/notes/full-detail.md). Depth is one step, not a ladder —
  except `expand *`, the one deliberate ladder (SPEC §5), where frames do nest.
  Nested frames carry **no fill**, only the 1px border and the label: the zones
  argument applies verbatim — surfaceAlt compounds where frames nest, and the
  recession must say "opened" once rather than encode depth as darkness
  (docs/notes/full-detail.md).
- **Zones** (deployment boundaries): a dashed outline, radius `8`, in the kind's
  hue (`account` red, the network kinds blue, `cloud` violet, the rest gray —
  or the author's `color:`) — and **no fill, ever**. A tint compounds where zones nest, so a subnet
  inside a VPC read darker than either and the boundary's weight encoded depth
  rather than kind.
- **Zone chips** straddle their boundary's border and are built from one hue at
  three strengths: a square icon tab on a quiet plate, a label bed at 12%, an
  optional mono `detail:` segment at 20%, and a 35% border. Segments are flush —
  a gap between them shows the canvas through and reads as a mistake. The
  `detail:` segment is all-or-nothing: a clipped `10.0.0.0/16` is not a
  shortened label, it is a different network, so on a boundary too narrow for
  both the segment goes and the name keeps its room. Placement slides along the
  border to the spot clear of edges and pills (`docs/notes/note-placement.md`).
- **Flow badges**: a numbered disc in the accent, its ink chosen so the number
  reads on it in both themes — the dark theme's bead is a pale lavender, and
  white on lavender is unreadable at 10px.
- **Notes**: the same neutral plate as everything else, radius `4`, with a
  contact shadow and a dotted leader to their anchor. They open with an 11px
  glyph — a circle-i, or a triangle for `style: warning`. The glyph is what
  carries "this is commentary, not a diagram object"; an amber fill used to,
  and it was the only third hue in a two-hue palette, reading as a sticky note
  stuck onto the drawing rather than part of it. Max width `200`, as many lines
  as the text takes — never cut — in the prose set (§5 Chrome, `about`).
  Placement: the anchor's own side, in room the layout reserved for it — so a
  note on a node inside an expanded container or a zone stays inside it, beside
  its node, and the container grows to hold it. Where that room is taken, it
  slides past every obstacle (nodes, wires, pills, chips, badges, the footer
  band, notes already placed) before standing further off, and never straddles
  a frame or zone border; a corner note hugs its corner and grows the canvas
  rather than overlapping (`docs/notes/note-placement.md`).

### Chrome — what frames the drawing

- **Header**, top-left: the diagram's name at 19/600, an optional subtitle at
  11.5, and a meta chip whose segments alternate tints. `version`, `commit` and
  `date` are reserved and their values speak for themselves; any other key an
  author writes keeps its key beside its value, because `platform` alone says
  nothing. Nothing is derived — no git, no clock — because a render is a pure
  function of its source (§1.6).
- **`about`**, under the header: the view's prose at 12px in the subtitle's
  muted ink, on a 19px pitch, aligned with the title. The measure follows the
  canvas between 360 and 560px — past 560 a line is too long to read — and the
  canvas widens to the narrow end rather than squeeze it. Bullets are a 1.75px
  dot in `faint`. Bold is Inter 600; code is the bundled mono at one size down
  on the meta chip's treatment (surface, hairline border, radius 3) — a plate
  alone is the canvas's own tone and vanished; a link is the accent,
  underlined, because a PNG has no hover. Runs of different faces on one line
  are drawn unkerned at their measured widths: the metrics carry advances only,
  and a kerned run fell short of where the next began.
- **Legend band**, full width under a hairline, only when the view writes a
  legend and draws something it names: the author's entries in written order,
  each a 28px swatch (the mark itself, in the theme's colour; a tag is a 12px
  chip in its hue) and an 11px label in `muted`, wrapping into 24px rows at the
  canvas width. No title and no wordmark — the drawing is the author's, and a
  signature in it said otherwise (`docs/notes/legend.md`).
- Both are drawn in canvas coordinates, never inside the body's transform. A
  note can push the diagram right and down, and chrome that rode along would
  slide with it.
- A diagram with no title, no `about`, no legend and no titleblock gets no
  chrome at all.

## 6. Themes

Every theme is the full token set of §2 — never a palette swap on top of light.

- **`light` / `dark`** — the shipping pair, and the whole set. Near-neutral
  surfaces, restrained accent, AAA-contrast ink. Dark is designed, not inverted:
  icon plates lighten, borders drop contrast, canvas is near-black not gray.
- Meaning never rests on hue: async is dashed with an open chevron, context is
  dashed, zones are dashed and kind-tinted. Colour is reinforcement; shape and pattern are the
  encoding. That rule is what made a dedicated high-contrast theme redundant.
  An author's `color:` (SPEC §3) lives inside the same rule: it paints the part
  of an element that is already its mark — a node's spine, an edge
  stroke, a zone outline — and never replaces a shape or a pattern, so a
  coloured diagram read in greyscale still says everything it said in colour,
  minus the emphasis.
- Retired with the docs/design restyle (2026-08): `sketch` / `sketch-dark`
  (rough.js + hand-lettered Caveat) and `contrast` (WCAG-first). The restyle's
  card anatomy — gradient ramps, contact shadows, stacked sheets, the segmented
  chip grammar — has no hand-drawn or pure-black translation, and three
  unreviewed palettes riding every geometry change cost more than they returned.
  A new theme is a design exercise against docs/design, not a token swap.

### Backgrounds

A background (SPEC §7) sits behind the drawing and is not a theme: it swaps no
token, and the cards, edges, chips and labels on top of it are exactly what
they are on the flat canvas. That is why a set of 36 is fine where three extra
themes were not.

- **It never rides a geometry change.** A theme repaints every card, so each
  restyle has to be redone in every palette. A background draws only behind
  the cards, which stay opaque over it, so a change to card anatomy needs
  nothing from it.
- **It never carries meaning.** Nothing on a background says anything about the
  system: no colour on it maps to a kind, a zone or a status, and a diagram
  read without it says everything it said with it. It is the same rule as
  "colour is reinforcement", one step further: the background is not even
  reinforcement.
- **It is curated and checked, not open.** The set is fixed and each one was
  reviewed by eye in both themes. Tests hold the promises that matter: the
  two themes differ only in colour (so the adaptive file carries it),
  secondary text on the payments example keeps 4.5:1 against the background
  under every word, the markup
  stays small, and a PNG costs at most a few times the bare diagram.
- **What it touches is small and fixed.** Depth-0 frames turn into a light
  tint so the background reads through them; context and dimmed cards get an
  opaque underlay so they still read as faded rather than see-through; chips
  and frame titles keep a clean surface. Everything else is the flat-canvas
  drawing.

Unset, a render is byte-for-byte the flat canvas, which stays the default:
a backdrop is something an author asks for, for a deck or a README, never
something a diagram needs.

## 7. Design references

Study: Stripe docs diagrams (restraint, edge craft), AWS official reference
architectures (zone framing, icon discipline), Linear (geometry, spacing rhythm), Vercel/Geist
docs (typography in technical drawings), Railway's canvas (dark-theme depth).
Failure modes to design against, wherever they appear: auto-fit box sizing (the
ransom-note effect), unmanaged edge crossings and spline chaos, container soup at
deep nesting, gradient-era chrome.

## 8. Rendering crispness

- Odd stroke widths on half-pixel offsets; positions and sizes integer after layout.
- `shape-rendering: geometricPrecision`; consistent join/cap (`round`).
- Text: bundled font, `text-rendering: optimizeLegibility`; no synthetic bold.
  Exports embed the subsetted faces via `@font-face` data-URIs, so text renders
  identically in sandboxed viewers (GitHub `<img>`) and on machines without the
  font installed — what layout measured is what every viewer draws.
- Export parity: SVG and PNG (resvg) must be visually identical; the playground
  exports PNG at 2x, the CLI at the diagram's own size unless `--scale` or
  `--width` says otherwise.
- **The interactive export carries the altitudes, not just one of them.** A
  single self-contained HTML file with every view pre-rendered and the same
  anchored dive between them (§11) — because a diagram you can only zoom in the
  playground makes the view system unshareable. Shared defs are hoisted once, so
  the file is the drawings plus one font, not one font per drawing.

## 9. Quality gates (how "very good" stays true)

- **The lookbook**: 47 curated reference diagrams (small, dense, deep-nested,
  zone-heavy, flow-heavy, worst-case labels) rendered in every theme. Each release is
  eyeballed against it; snapshots lock it. The lookbook is the beauty bar the same
  way the agent gauntlet is the correctness bar — and it ships in the repo as the
  example gallery, so the marketing *is* the test suite.
- **Beauty checklist** for renderer PRs: no near-misses, no label collisions, no
  port pile-ups, no raw label-on-line, stubs respected, recession correct at 3 deep.
- **Anti-regression**: any lookbook diff must be an intentional, named improvement
  (`label: "tighter-ports"`), never drift.

## 10. App chrome (SPA / VSCode webview)

Direction: **precision instrument** — Linear/Geist-grade professional, not playful,
not loud. The bar: a staff engineer screenshots the whole app and it looks like a
product that costs money.

- Near-neutral chrome (grays with one restrained accent), crisp 1px borders, subtle
  depth, no decoration that competes with the canvas. Dark and light both first-class,
  each matched to the diagram theme in view.
- The canvas is the hero: chrome occupies edges only (slim toolbar, collapsible
  editor pane, floating breadcrumb + tag chips); every panel is dismissible to a
  pure-canvas mode. The stage is a plain ground in the diagram theme's own canvas
  colour — no dot grid — so a render floods it with no visible edge.
- Typography: same bundled sans as the diagrams for wordmark/UI labels, mono for the
  editor — the app and its output visibly share one type system.
- Details that read "expensive": real keyboard shortcuts surfaced in tooltips, Cmd-K
  everywhere, buttery zoom/pan (trackpad-native), exact-pixel icon alignment, an
  empty state that renders a beautiful example diagram instead of a blank pane.
- No component library: the chrome is hand-built on Tailwind and the site's
  tokens, themed to this language.

## 11. Altitudes on screen

Views are altitudes over one model, so moving between them is navigation, not a
slide change — and the chrome has to say so.

- **Changing altitude is animated about the card you moved through**, the one
  element the two views share, so the reader never has to re-find their place.
  One motion, no picker; `prefers-reduced-motion` cuts straight through. The
  geometry and everything rejected on the way: `docs/notes/zoom-transitions.md`.
- **The canvas is a camera, and it is the same camera everywhere.** Drag pans;
  a wheel or two-finger scroll pans; pinch or Ctrl/⌘+scroll zooms about the
  cursor; `+` `−` `0` `1` and Shift+arrows do it from the keyboard. The
  playground and the interactive export run one controller, so they cannot
  drift into two feels. A view opens as it always did — width-fitted, never
  scaled up, from the top when it is tall — and **every view arrives fitted**,
  whatever was done to the one before: the dive starts from exactly what the
  reader was looking at and lands framed. Only a slide is drawn larger than
  life. `docs/notes/pan-zoom.md`.
- **The way back is always on screen.** The view bar is a breadcrumb of the
  ancestor trail: a home button, then one hop per altitude down to the view you
  are on, each hop a menu of the views beside it at that level (its lenses and
  the containers inside it get hops of their own, set in italic until you stand
  on one). Flows sit apart in their own menu — a story belongs to no one
  altitude. It is one width at three views or forty, and the same bar in the
  playground, the export and presentation; what goes in each hop is core's
  `viewBar`. Presenting, it can be put away outright (`B`, or its own button),
  leaving a sliver at the top edge that brings it back on hover.
  `docs/notes/view-bar.md`.
- **Presentation mode is the same views, full-bleed**: the declared views become
  the deck in declaration order, arrows step, clicking a card still zooms in and
  the deck follows. Nothing is authored twice. Chrome auto-hides while idle and
  returns on the first movement.
- **A flow is a story, and stepping tells it**: one arrow key walks the current
  view's flow hop by hop before moving to the next view, and unwinds the same
  way in reverse. The live hop takes the accent and the heavier stroke, hops
  already told recede, and anything the request has not reached is dimmed.
  Hops are counted **as seen in this view**, never by the flow's declared
  numbering — a flow that begins two systems away has its opening steps lifted
  out of a scoped view, and counting declared numbers there spends the first
  presses on frames where nothing happens. Badges still read their declared
  number: that is the flow's real shape, and it is what the reader is being
  told about.
