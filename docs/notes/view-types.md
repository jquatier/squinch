# Note — view types, and the shapes they beat

Engineering note, not a requirement. SPEC §5 View types says what `type:`
does. This records why it is an attribute on the view (2026-12), so the
alternatives are not rebuilt from memory.

## The problem it answers

The first drawing that is not boxes and wires is the sequence diagram: one
flow, a lifeline per participant, an arrow per step. Squinch already had the
flow (`flow` blocks, numbered on the architecture with `show flow`), so the
question was never whether to model it, only where the author says "draw this
one as a sequence". Whatever answers it is also where the next drawing goes
(a deployment map, a timeline, a schema view), so the place had to hold more
than one type without a new concept each time.

## What it is

```squinch
view checkout-steps {
  type: sequence
  show flow checkout
}
```

- **An attribute, not a statement.** JQ's call, and the reasoning holds up:
  everything else in a view body says what to put in the drawing or how to
  dress it; `type:` says what the drawing *is*, and every other statement is
  read against it (a sequence ignores `scope`). A setting that changes the
  meaning of the lines around it reads better set apart, in the `key: value`
  form a container uses for its own facts. Statements stay statements:
  `title: "x"` is an error naming the statement, any other key is an error,
  so the two forms never blur.
- **The flow is still `show flow`.** A sequence needs exactly one, and the
  author writes the same line they already know. None is an error listing the
  flows; two is an error in every view.
- **The default is `architecture`,** never written, so no existing file
  changes and no existing render moves (150 example renders were compared
  byte for byte across the refactor).
- **A registry, not a switch.** `view/types.ts` holds a row per type: whether
  it needs a flow, which statements it draws, and the fix for each it does
  not. The checker, editor completions, the diff and the CLI read the row.
  `render/drawers.ts` maps each type to a drawer, keyed on the type union, so
  a type with no drawer does not compile. Every drawer hands the same
  `Drawing` to `composeSVG`, which owns the header, `about`, legend band,
  background and stamp, so a new drawing inherits all of them.

## The shapes it beat

- **`flow checkout as sequence`** (on the flow). Puts a presentation choice
  on a model fact, and a flow is drawn in many views. It also leaves nowhere
  for a title, `about` or theme for that drawing, and nowhere for the next
  type that is not about a flow.
- **`draw as sequence`** (a new statement). Works, but introduces a verb,
  "draw", that nothing else in the language has, to say one thing. JQ
  rejected it: a type is an attribute, and a new concept has to earn its
  place.
- **`type sequence`** (a statement, like `theme dark`). The closest
  precedent, and a reviewer argued for it. `theme` restyles the same drawing;
  `type` replaces it and changes which of the other lines mean anything. A
  colon sets that one line apart. The cost is a second form in a view body,
  paid for with errors on any other key and on a statement written with a
  colon.
- **`view sequence checkout-steps { … }`** (a word in the header). Zones
  take a kind this way (`zone vpc_a "VPC A" vpc`), but a zone's kind only
  tints it. Reads well
  for one type and badly for the default, which then needs a word of its own
  or becomes the odd one out. It also takes a place in the grammar that is a
  name today.
- **`kind:` or `variant:`.** `kind` already means `external` / `datastore`
  on nodes; reusing it for views would make one word mean two things.
  `variant` suggests a lesser copy of the same drawing. `type` is the word
  people reach for, and nothing in Squinch used it.
- **C4's level words as types** (`type: container`, `type: dynamic`, …).
  Squinch replaced the level taxonomy with `scope` (altitude) and `only`
  (filter). Letting the words back in through `type:` would make two ways to
  say each. They are refused with the statement that does the job, so a C4
  user's first try teaches them the Squinch way. `deployment` is not refused:
  a deployment map is a drawing in its own right, and a likely next type. A
  test keeps the registered types and the refused words apart.

## What a sequence does not take

A sequence draws exactly the participants its flow names, in order of first
appearance, so the selection statements (`scope`, `only`, `include`,
`exclude`, `detail`, `expand`, `preview`, `context`) have nothing to act on.
Nor do `highlight` and `color` (arrows are coloured by kind), `note` (no boxes
to pin to), `layout` (it lays itself out) and `show descriptions`. Each warns
with its fix rather than being silently ignored (SPEC §12). They could each be
given a meaning later; warning now keeps that door open, where silently
accepting them would have made every one a compatibility promise.

## Navigation

A sequence view is not a place. The auto view of a container is where a click
dives into, so a sequence view cannot take a container's name, it is never on
the zoom path, and moving to or from it is a cut, not a zoom. The view bar
files it with the other flow views.

## What review changed (2026-12)

Three adversarial reviews (language, engine, drawing) ran against the
finished branch. What held up and was fixed: a sequence of an empty flow
crashed the checker; `type: constructor` read the object prototype; an
unknown view key and `type` twice only warned; `deployment` was refused
though it may be a type; the registry did not own "has an altitude", so a
third type with `draws: "all"` would have kept a scope and collided with an
auto view; the diff counted ignored lines as visibility changes and a flow
change twice; `<->` steps walked backwards lost their label, and `<->`/`--`
drew as one-way calls; an edge's `color:`/`style:` were ignored; self-calls
ran off the canvas or across the next lane; labels sat on lifelines they
were not about; cut labels had no tooltip; tall labels crowded the step
above; a container participant drew a `?` icon; external people and members
of external systems were not hatched; a second `show flow` in an
architecture view broke files that rendered before (it now warns).

Kept as decided: the attribute form (above), and a `#tag` legend entry in a
sequence being left out quietly, which is what every view does with an entry
it has no mark for.

## Left for later

- **Heads repeated at the foot** of a long sequence, so the lanes stay
  named when the top has scrolled away.
- **`animate:`** on an edge is not drawn in a sequence (it is motion along a
  wire, and a sequence's arrows are steps).

- **Scope lifting for sequences.** A participant is drawn as the flow names
  it, so `orders.api` and `orders.db` are two lifelines. A `scope` that folds
  them into one `orders` lifeline is the natural next feature, and is why
  `scope` warns today instead of being an error.
- **The marks toolkit.** `render/svg.ts` exports the shared primitives (heads,
  icon tiles, gradients, hatching) the sequence drawer uses. A third drawer
  should move them into a module of their own rather than grow that list.
