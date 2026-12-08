# More lenses on a view

Open this when the reader wants everything on one page, a landscape card that
names what a system is made of, a request's path numbered hop by hop, each
box's description drawn inside it, or a chip of version, commit and owner
under the title. The plain views in
SKILL.md cover the rest.

## Contents

- [Everything on one page](#everything-on-one-page) — `expand *`
- [Detailed cards](#detailed-cards) — `preview`, between a card and an open frame
- [Numbered flows](#numbered-flows) — `flow` and `show flow`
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
  create ~> files                  // step 3 — branches keep counting
}
view shop { show flow checkout }
```

`flow` blocks live at the **top level**, beside your systems — not inside a
`system` and not inside a `view` (the view only says `show flow <id>`). From out
there, write steps as full paths (`shop.api -> shop.create`). A step may cross a
view's `scope`. A flow is also a story: in the playground's **Present** mode the
arrow keys walk a `show flow` view one hop at a time — nothing extra to author.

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
