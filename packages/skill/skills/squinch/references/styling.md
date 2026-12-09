# Colour, motion, legends and zone chips

Open this when you set a `color:`, an `animate:` variant, a `legend { }` or
a zone's `icon:`, `label:`, `color:` or `detail:`. All of it is annotation:
deleting it leaves the same diagram, so reach for it only where it says
something the structure does not.

## Contents

- [Edge motion](#edge-motion) — the `animate:` variants and `style: dotted`
- [Colour](#colour) — the nine hues, on elements and by tag
- [Legends](#legends) — what a `legend { }` keys and what it never keys
- [Zone chips](#zone-chips) — a boundary's icon, label corner, tint and detail

## Edge motion

`~>` edges animate on their own (dashes drift toward the target,
off under `prefers-reduced-motion`). Opt out with `{ animate: false }`, or pick
a variant: `reverse` (acks flowing back), `slow`/`fast` (cadence), `packets`
(discrete messages), `pulse` (a heartbeat — works on solid sync edges too),
`comet` (a dot rides the route — like `pulse` and `packets`, it needs no dash,
so it works on a plain solid edge).
Sync edges take `style: dotted` (`dashed` warns next to `~>` edges — dashes
are the async convention), and a dotted sync edge may also animate. One `animate:` value per edge, and don't decorate every edge — motion
is for the hops where cadence or direction *means* something.

```squinch
probe  -> legacy "healthcheck" { animate: pulse }
sensor ~> ingest "telemetry"   { animate: packets }
cart   -> pay "checkout"       { animate: comet }   // no `style:` needed
mirror -> replica "sync" {
  style:   dotted
  animate: slow
}
```

## Colour

`color:` takes one of nine hues, `red | amber | green | teal | blue |
violet | pink | gray | accent`, never hex (each is a designed light/dark pair,
and a literal cannot be right on both). It goes on anything: a leaf, a person
or a `system` gets a spine down its left edge, an edge its stroke and head, a
zone its outline. Use it to say *these belong together* or *this is the path*
without dimming everything else the way `highlight` does. The stronger form is
the view statement `color #tag red`, which colours every visible thing carrying
the tag, one tag per line — it wins over an element's own `color:`. Colour is
annotation: async stays dashed, context stays muted, so a greyscale print loses
only the emphasis.

## Legends

A legend says what the marks mean, in your words — write one when the request
asks for it or when colour carries meaning: `legend { #pci "Card data in scope"
-> "Request"  ~> "Event" }`. Keys are `-> ~> <-> -- external context`
and any tag the view colours; every key needs a label. A view shows only the
entries it draws, so one block can go in every view. A legend keys colours: an
element's own `color:` is never keyed, and a `highlight #tag` needs no key (it
dims the rest) — to key a tag, colour it. There is no `legend auto`.

## Zone chips

A zone's optional attrs: `icon:` — **any** pack icon (`azure/vnet`, `logos/docker`; AWS
ships purpose-made group marks like `aws/vpc`, `aws/region`,
`aws/private-subnet`, `aws/corporate-data-center`) — `label: top-right`
(corners: top-left default, top-right, bottom-left, bottom-right), and
`color: teal` (the nine hues under Colour; never hex). A zone's `kind` already picks
its tint — `account` red, the network kinds blue, `cloud` violet, the rest
gray — so two nested zones of related kinds come out nearly the same shade:
set `color:` on the inner one to tell them apart. `detail: "10.0.0.0/16"` adds a second, monospaced
segment to the chip for the boundary's hard fact — a CIDR, an account id, a
region. It is dropped rather than truncated on a boundary too narrow for both,
since a clipped CIDR is a different network, not a shortened label.
