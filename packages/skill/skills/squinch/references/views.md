# More lenses on a view

Open this when the reader wants everything on one page, a landscape card that
names what a system is made of, a request's path numbered hop by hop or drawn
as a sequence diagram, each box's description drawn inside it, or a chip of version, commit and owner
under the title. The plain views in
SKILL.md cover the rest.

## Contents

- [Everything on one page](#everything-on-one-page) — `expand *`
- [Detailed cards](#detailed-cards) — `preview`, between a card and an open frame
- [Numbered flows](#numbered-flows) — `flow` and `show flow`
- [Sequence diagrams](#sequence-diagrams) — `type sequence`, one flow down the page
- [Descriptions in the boxes](#descriptions-in-the-boxes) — `show descriptions`
- [Title block](#title-block) — a meta chip of version, commit and owner under the title

## Everything on one page

When the reader wants **everything on one page** — every container open to
leaf depth, no clicking around — declare a full-detail view with `expand *`
(declare it after the landscape so the breadcrumb keeps pointing home). It
composes with the other verbs: `scope orders` + `expand *` opens one subtree.

```squinch
view full {
  title "Full detail"
  expand *                  // open every container, frames nesting as they go;
                            // empty containers stay cards, edges de-aggregate
}
```

## Detailed cards

Between a card and an open frame there is one more altitude: **`preview
<path>`** (a comma list, or `preview *`) draws a card **detailed** — the children its
`preview:` attr names (up to three, `auto` takes the first three
declared) as readable rows under the head, `+N more` on the shelf for the
rest. It is still a card: every wire lands on it, nothing attaches to a row,
and a dive opens the container. Reach for it on the *landscape*, when the
reader should see what a system is made of without opening it — a domain and
its capabilities, a platform and its services — and only where those children
carry a `description:` or `subtitle:`; three bare names say little more than
the chips. Do not put it on every view: a dense view has no room for a card
twice its height, and `preview` beside `expand` on the same container is an
error.

```squinch
system orders "Orders" {
  description: "Order lifecycle, cart to refund"
  preview: [checkout fulfillment returns]   // what the card calls out; pricing folds into +1
  system checkout "Checkout" {
    description: "Cart to confirmed order"
    api = aws/lambda "Checkout API"
  }
  system fulfillment "Fulfillment" {
    description: "Pick, pack, dispatch"
    worker = aws/lambda "Dispatcher"
  }
  system returns "Returns" {
    description: "Refunds and RMAs"
    api = aws/lambda "Returns API"
  }
  system pricing "Pricing" {
    description: "Prices, promotions, tax"
    api = aws/lambda "Pricing API"
  }
}
view landscape {
  include *
  preview orders            // the Orders card, with its three parts named
}
```

## Numbered flows

Numbered flows badge a request's path over **edges that already exist** — a
flow annotates the model, it never creates connections. A step with no edge
behind it is a check error telling you to declare the edge first (steps count
in declaration order; bare ids bind when unambiguous, otherwise use full
paths):

```squinch
system shop "Shop" {
  api = aws/api-gateway "API"; create = aws/lambda "Create"
  db = aws/dynamodb "Orders"; files = aws/s3 "Files"
  api -> create                    // these edges…
  create -> db
  create ~> files
}
flow checkout "Checkout" {
  api -> create -> db              // …are what the flow numbers: steps 1, 2
  create ~> files "Archive"        // step 3 — branches keep counting; the string labels the step
}
view shop { show flow checkout }
```

A step reads its edge's label unless you give it one of its own: a string
after the hop, `api -> create "Retry"`, written like an edge line. Use it
when the same edge is walked twice for two reasons (a request, then the
callback), or when the step's name is not the wire's. A sequence diagram
draws the step's label; on the boxes the edge keeps its own, and the badge
numbers the step.

`flow` blocks live at the **top level**, beside your systems — not inside a
`system` and not inside a `view` (the view only says `show flow <id>`). From out
there, write steps as full paths (`shop.api -> shop.create`). A step may cross a
view's `scope`. A flow is also a story: in the playground's **Present** mode the
arrow keys walk a `show flow` view one hop at a time — nothing extra to author.

## Sequence diagrams

The same flow can be drawn as a sequence diagram (a C4 dynamic diagram):
participants in a row across the top, time down the page, one arrow per step.
A view says which drawing it is with `type`, a statement like `theme`, written
first; without one it is `architecture`, the boxes-and-wires drawing.

```squinch
system shop "Shop" {
  api = aws/api-gateway "API"; create = aws/lambda "Create"
  db = aws/dynamodb "Orders"; files = aws/s3 "Files"
  api -> create
  create -> db
  create ~> files
}
flow checkout "Checkout" {
  shop.api -> shop.create -> shop.db
  shop.create ~> shop.files
}
view checkout-steps {         // a name of its own — see below
  type sequence
  show flow checkout          // exactly one: the flow is the whole drawing
  about "Each arrow is one call, in order."
  legend {
    -> "Request"
    ~> "Event"
  }
}
```

- **It draws the flow and nothing else.** Participants are the steps' ends, in
  order of first appearance; the members of one system stand side by side
  inside that system's band. The title is the flow's label unless you write one.
  Each arrow's pill is the step's own label (`a -> b "Open link"`) or, without
  one, its edge's — so label the steps, not `about`, when two walks over one
  edge mean different things. Arrows keep their edge's meaning: `<->` points both ways, `--` neither, `~>`
  is dashed, and an edge's `color:` and `style:` show. A step from a node to
  itself is drawn as a loop, so the check stops calling that edge undrawn.
- **The flow needs steps.** A sequence of an empty flow is an error, and so
  is a second `show flow` in it.
- **It takes** `title`, `about`, `theme`, `titleblock` and `legend`. A line
  that picks or arranges boxes — `scope`, `only`, `include`, `exclude`,
  `expand`, `detail`, `preview`, `context`, `highlight`, `color`, `note`,
  `layout`, `show descriptions` — has no effect in a sequence view, and the
  check warns on it. Delete it. To number the same flow on the boxes as well,
  keep a second view with `show flow` alone.
- **Give it a name of its own.** `view orders` is the orders container's own
  view, the one a reader zooms into, so a sequence can't be called that.
- **A type is a drawing, not a C4 level.** There is no `type container` or
  `type dynamic`; the check answers that each names a C4 level, and a view's type is a drawing.
  Write a level as an altitude — `scope` or `only` — and a dynamic
  diagram as `type sequence`. It is a word with no colon and no quotes:
  `type: sequence` and `type "sequence"` are errors that write the line. A
  view has no `key: value` lines at all; every setting is a statement.
- In Present mode the arrow keys walk it one step at a time, like any
  `show flow` view, and the view bar files it under Flows.

## Descriptions in the boxes

By default a leaf's `description:` is hover text. When the reader needs it on
the page, as in a C4 diagram or a handout, add `show descriptions` to the view:
each leaf and person draws its description inside, wrapped under the name and
subtitle. The box widens, then grows taller, to hold up to three lines.

```squinch
view containers {
  scope banking
  show descriptions
}
```

Keep each description to a sentence. Everything a view shows still draws, so
on a busy landscape this makes every box bigger; use it on focused views.

## Title block

```squinch
view landscape {
  title "System Landscape"
  include *
  titleblock {                // a meta chip under the title. version/commit/
    subtitle: "Landscape view" // date are reserved — their values stand alone,
    version: "2026-07"         // and `commit` sets in mono. Any other key
    commit: "a41f0c2"          // keeps its key beside its value.
    owner: team-orders         // Nothing here is derived: no git, no clock.
  }
}
```
