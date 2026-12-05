# Layout hints beyond rows and wrap

Open this when you nest one zone inside another, arrange a system's or a zone's interior, line nodes up with
`cols` or `align`, or set one node beside another with `place`. Add a hint only
to fix something the render shows: every hint is a constraint the engine then
keeps.

## Contents

- [Columns and alignment](#columns-and-alignment) — `cols`, `align`, and why neither works within one band
- [A system's own layout](#a-systems-own-layout) — interiors that follow a system into every view
- [Zones](#zones) — nesting one inside another, placing a boundary, arranging inside one
- [place](#place) — side-cars, and agreeing with a band

## Columns and alignment

- `cols` is its transpose: one bracket group per vertical band, left to right.
  Members of a column share an exact axis, so a service and its database line
  up. `rows` and `cols` compose — they pin different axes, so using both gives
  you a full grid, and a cell is empty when nobody is placed in it.
- **`cols` and `align` work across bands, never within one.** Six collectors
  that all feed one normaliser are siblings on a single rank — they are already
  drawn side by side, and no two of them can share an axis, so `cols [c1 … c6]`
  warns and leaves them where they were. If you want them beside each other,
  that is `rows [c1 … c6]`. The
  trap is worst under `direction right`, where a rank *looks* like a column on
  screen: the words name the model, not the picture.

## A system's own layout

- **A system's interior is arranged by the system itself.** Give the system
  its own `layout { }` with `rows`/`cols`/`place`/`wrap` in short names, and that
  arrangement follows it into every view that opens it — expanded beside its
  siblings, or standing inside it in the system's own view. Direct members
  only: a nested container gets its own block. The view then only ranks
  systems against each other, and never restates an interior:

```squinch
system checkout "Checkout" {
  api = aws/api-gateway "API"; svc = aws/lambda "Orders"
  bus = aws/sqs "Events"; cache = aws/elasticache "Sessions" datastore
  db = aws/dynamodb "Orders" datastore
  api -> svc; svc ~> bus; svc -> cache; svc -> db
  layout { rows [api] [svc] [bus cache] [db] }   // short names, inside
}
system pipeline "Pipeline" {
  ingest = aws/lambda "Ingest"; enrich = aws/lambda "Enrich"; publish = aws/lambda "Publish"
  ingest -> enrich; enrich -> publish
  layout { direction right }                     // this interior reads left to right
}
view detail {
  expand checkout
  expand shipping
  layout { rows [cdn] [checkout shipping] }      // the view ranks the systems
}
```

  `direction right` in a system's block lays that system's interior out left
  to right wherever it is opened, inside a view that still flows down — the
  way to draw a pipeline as a row. It is a property of the system, not of the
  view: there is no per-view override for an expanded frame.
  A view may still name interior paths (`rows [gw] [checkout.api]`); when its
  hints relate two or more of a system's members they replace that system's
  block in that view, whole — bands are never merged. Naming one member only
  ranks the whole system from outside.

## Zones

**Zones nest by sharing members, never by naming each other.** `contains` takes
nodes, so an outer boundary repeats the inner one's members:

```
zone account "Azure Subscription" account { contains gw, aks, sql }
zone vnet    "Virtual Network"    network { contains aks, sql }
```

`aks` and `sql` are in both, so `vnet` draws inside `account`. Naming the inner
zone — `contains gw, vnet` — is accepted as shorthand for exactly that
expansion. Everywhere *else* a zone id is an error: you cannot draw an edge to
a boundary. Zones must nest cleanly or stay disjoint in any one view, may not
cut through an expanded container, and only appear where their members are
visible.

- **A zone is arranged like a system.** To place the whole boundary, name the
  zone's own id or one member: `rows [gw] [prod_vpc]` puts it below the
  gateway, `rows [batch orders]` sets two namespaces side by side. Hints
  naming two or more of its members arrange them inside it.

## place

- A node may be in a band **and** carry a `place`, so long as the two agree —
  `rows [db bus]` with `place bus right-of db` is fine; a `place` that puts the
  node somewhere the band does not is refused.
- `place x right-of y` is the whole side-car idiom (stream processors, caches,
  DLQs). Do **not** add `route y ~> x from east to west` to it: `place` puts
  the two on the same row, where the edge already runs straight across — a
  `from`/`to` on a same-row edge is ignored, and says so.
