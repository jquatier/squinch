# Note — view types, and the shapes they beat

Engineering note, not a requirement. SPEC §5 View types says what `type`
does. This records why it is a statement on the view (2026-12, after a day
as an attribute), so the alternatives are not rebuilt from memory.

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
  type sequence
  show flow checkout
}
```

- **A statement, like `theme dark`.** It shipped first as an attribute,
  `type: sequence`, on the argument that it says what the drawing *is* while
  every other line says what goes in it, and a setting that changes the
  meaning of the lines around it reads better set apart in the `key: value`
  form a container uses for its own facts. JQ reversed that the next day,
  and the reason is cost: a view body had never taken an attribute, so the
  one key bought a second form in the body, a grammar production whose only
  legal key was `type`, a hand-kept list of every statement word so a colon
  could be refused by name, and three errors that policed the form rather
  than the drawing. `theme` and `direction` also change how everything around
  them is read, and both are statements. `type` first by convention does the
  setting-apart the colon was for. The attribute form still parses and is
  refused with the line written out, since a cold agent is likely to type it.
- **The flow is still `show flow`.** A sequence needs exactly one, and the
  author writes the same line they already know. None is an error listing the
  flows; two is an error in every view.
- **A step may carry its own label** (2026-12-13). `a -> b "Open reset link"`
  after a hop, in a chain too; the sequence draws it in place of the edge's
  label, the architecture keeps the edge's. It came out of the first gauntlet
  prompt for a sequence (46): the cold agent labelled every step on its first
  try, got eight bare syntax errors, dropped the labels, and then had two walks
  over one edge both reading "Reset request or link" — so it wrote the real
  step names into `about` as a numbered list, prose doing the drawing's job.
  An attribute block on a step was not built: heavier than the one thing it
  carries, and the form that would invite `subtitle:` and `color:` onto steps,
  where they would fight the edge's own.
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
- **`type: sequence`** (an attribute). The shape that shipped first, above.
  `theme` restyles the same drawing where `type` replaces it, and the colon
  set that one line apart — but the body had no attribute form, and buying
  one for a single key cost more rules than the distinction was worth.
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
- **C4's level words as types** (`type container`, `type dynamic`, …).
  Squinch replaced the level taxonomy with `scope` (altitude) and `only`
  (filter). Letting the words back in through `type` would make two ways to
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
crashed the checker; `type constructor` read the object prototype; an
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

Kept as decided: a `#tag` legend entry in a sequence being left out quietly,
which is what every view does with an entry it has no mark for. The attribute
form was kept through review and reversed after it (above).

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
