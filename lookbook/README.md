# Lookbook

Stress cases for the renderer, snapshot-locked (CI regenerates and diffs).
Regenerate with `npx tsx lookbook/build.ts`; eyeball every cell before
committing a visual change. What looks bad here becomes the next fix.

## Minimal

The smallest useful diagram: one system, a few components, and the connections between them. Everything else here builds on this shape.

Source: [`cases/01-minimal.squinch`](cases/01-minimal.squinch)

| light | dark |
|---|---|
| ![](out/01-minimal.tiny.light.svg) | ![](out/01-minimal.tiny.dark.svg) |

## Fan Out

One entry point feeding many handlers, written as one edge with a list of targets. Connections spread evenly along the edge of a node rather than stacking at a single point, so the fan stays readable.

Source: [`cases/02-fan-out.squinch`](cases/02-fan-out.squinch)

| light | dark |
|---|---|
| ![](out/02-fan-out.fan.light.svg) | ![](out/02-fan-out.fan.dark.svg) |

## Fan In

The reverse shape: many producers all feeding one destination, written as separate edges. This is what several of them arriving at the same point looks like.

Source: [`cases/03-fan-in.squinch`](cases/03-fan-in.squinch)

| light | dark |
|---|---|
| ![](out/03-fan-in.fanin.light.svg) | ![](out/03-fan-in.fanin.dark.svg) |

## Deep Chain

A pipeline read left to right. Set `direction right` on a view and the stages run across the page instead of down it; the same source with no layout block reads top to bottom.

Source: [`cases/04-deep-chain.squinch`](cases/04-deep-chain.squinch)

| light | dark |
|---|---|
| ![](out/04-deep-chain.pipe.light.svg) | ![](out/04-deep-chain.pipe.dark.svg) |

## Long Labels

What happens when the names are long. Labels wrap, then trim with the full text kept for hover, and the small pills on connections step aside rather than overlapping each other.

Source: [`cases/05-long-labels.squinch`](cases/05-long-labels.squinch)

| light | dark |
|---|---|
| ![](out/05-long-labels.verbose.light.svg) | ![](out/05-long-labels.verbose.dark.svg) |

## Dense Mesh

Ten services that all talk to each other. Where wires have to cross, the crossing takes a small break so it can never be mistaken for a junction.

Source: [`cases/06-dense-mesh.squinch`](cases/06-dense-mesh.squinch)

| light | dark |
|---|---|
| ![](out/06-dense-mesh.mesh.light.svg) | ![](out/06-dense-mesh.mesh.dark.svg) |

## Nested Frames

Containers opened up inside a system with `expand`. Each level of nesting sits on a slightly different surface, so depth is visible without heavy borders.

Source: [`cases/07-nested-frames.squinch`](cases/07-nested-frames.squinch)

| light | dark |
|---|---|
| ![](out/07-nested-frames.platform.light.svg) | ![](out/07-nested-frames.platform.dark.svg) |

## Landscape

The top-level view of an estate: each system is a card, with the people and outside parties that touch it. A card carries a badge for what kind of thing it is and a preview of what is inside.

Source: [`cases/08-landscape.squinch`](cases/08-landscape.squinch)

| light | dark |
|---|---|
| ![](out/08-landscape.landscape.light.svg) | ![](out/08-landscape.landscape.dark.svg) |

## Coplanar Row

Connections between things on the same row. Neighbours join straight across; ones that reach past a node drop into a lane underneath so they never run through anything; and two neighbours that talk both ways take two lanes on the faces they share, one wire above the other, rather than one line with both arrowheads on it.

Source: [`cases/09-coplanar-row.squinch`](cases/09-coplanar-row.squinch)

| light | dark |
|---|---|
| ![](out/09-coplanar-row.row.light.svg) | ![](out/09-coplanar-row.row.dark.svg) |

## Highlight Notes

Annotation. `highlight` picks out everything carrying a tag and dims the rest, and `note` pins explanatory text to a node, a connection, or a corner of the diagram. Tag a connection itself and that wire lights up even when the things it joins stay dim.

Source: [`cases/10-highlight-notes.squinch`](cases/10-highlight-notes.squinch)

| light | dark |
|---|---|
| ![](out/10-highlight-notes.pci.light.svg) | ![](out/10-highlight-notes.pci.dark.svg) |

## Async Mesh

Asynchronous connections, written `~>`. They draw dashed and drift slowly towards their target, so an event-driven estate reads differently at a glance from a request-and-response one.

Source: [`cases/11-async-mesh.squinch`](cases/11-async-mesh.squinch)

| light | dark |
|---|---|
| ![](out/11-async-mesh.events.light.svg) | ![](out/11-async-mesh.events.dark.svg) |

## Lifted Aggregate

Zoomed out, connections between the same two systems keep their labels: one line for each thing they say, and one line for those that say the same thing. Zoom in and each connection runs to the part it reaches.

Source: [`cases/12-lifted-aggregate.squinch`](cases/12-lifted-aggregate.squinch)

| light | dark |
|---|---|
| ![](out/12-lifted-aggregate.landscape.light.svg) | ![](out/12-lifted-aggregate.landscape.dark.svg) |

## Descriptions

`description:` is prose — a sentence about what a thing does. It shows as a system's tagline on its collapsed card, and draws inside a leaf only in a view that says `show descriptions`; a leaf's second line is `subtitle:`. The landscape shows the taglines; the scoped view shows the same leaves with their subtitles.

Source: [`cases/13-descriptions.squinch`](cases/13-descriptions.squinch)

**`landscape`**

| light | dark |
|---|---|
| ![](out/13-descriptions.landscape.light.svg) | ![](out/13-descriptions.landscape.dark.svg) |

**`obs`**

| light | dark |
|---|---|
| ![](out/13-descriptions.obs.light.svg) | ![](out/13-descriptions.obs.dark.svg) |

## Sidecar Routes

`place` puts one node beside another instead of below it — the shape you want for a cache, a stream processor or a dead-letter queue that belongs next to the thing it serves.

Source: [`cases/14-sidecar-routes.squinch`](cases/14-sidecar-routes.squinch)

| light | dark |
|---|---|
| ![](out/14-sidecar-routes.app.light.svg) | ![](out/14-sidecar-routes.app.dark.svg) |

## Densities

The same diagram at all three `density` settings, from compact to spacious. Density scales the gaps only — nodes, icons and type stay the same size, so a compact render fits more on the page without shrinking anything you have to read.

Source: [`cases/15-densities.squinch`](cases/15-densities.squinch)

**`compact`**

| light | dark |
|---|---|
| ![](out/15-densities.compact.light.svg) | ![](out/15-densities.compact.dark.svg) |

**`comfortable`**

| light | dark |
|---|---|
| ![](out/15-densities.comfortable.light.svg) | ![](out/15-densities.comfortable.dark.svg) |

**`spacious`**

| light | dark |
|---|---|
| ![](out/15-densities.spacious.light.svg) | ![](out/15-densities.spacious.dark.svg) |

## Legend Titleblock

Furniture. `legend { }` says what the marks mean, in the author's words — each view shows the entries it draws, so one block serves both; `titleblock` stamps the drawing. Four keys are drawn canonically — `subtitle` under the title, `version`, mono `commit` and a dimmed `date` in the meta chip — and every other key appends as its own chip segment.

Source: [`cases/16-legend-titleblock.squinch`](cases/16-legend-titleblock.squinch)

**`overview`**

| light | dark |
|---|---|
| ![](out/16-legend-titleblock.overview.light.svg) | ![](out/16-legend-titleblock.overview.dark.svg) |

**`pay`**

| light | dark |
|---|---|
| ![](out/16-legend-titleblock.pay.light.svg) | ![](out/16-legend-titleblock.pay.dark.svg) |

## Zones

`zone` draws a deployment boundary — a cloud, a VPC, an on-premises site — around whatever sits inside it, cutting across the ownership structure, and zones nest. `detail:` adds a hard fact — a CIDR block, an account — as a mono segment on the chip.

Source: [`cases/17-zones.squinch`](cases/17-zones.squinch)

| light | dark |
|---|---|
| ![](out/17-zones.landscape.light.svg) | ![](out/17-zones.landscape.dark.svg) |

## Flows

`flow` numbers a path through the diagram, so you can show how one request actually travels. In the playground you can step through it a hop at a time.

Source: [`cases/18-flows.squinch`](cases/18-flows.squinch)

| light | dark |
|---|---|
| ![](out/18-flows.shop.light.svg) | ![](out/18-flows.shop.dark.svg) |

## Glyphs

The `sys` icon set: generic marks for servers, storage, networking and plain shapes, for the parts of a stack no vendor draws. Each one is shown twice, as a small badge on a card and at full size. A sample rather than the whole set.

Source: [`cases/19-glyphs.squinch`](cases/19-glyphs.squinch)

| light | dark |
|---|---|
| ![](out/19-glyphs.sheet.light.svg) | ![](out/19-glyphs.sheet.dark.svg) |

## Align Hops

`align` puts two nodes on exactly the same axis. Left alone, a node stands under whatever it is wired to — here the record store would sit off to the right, under the one handler that writes to it; `align gw db` puts it on the gateway's axis instead, down the middle of the diagram.

Source: [`cases/20-align-hops.squinch`](cases/20-align-hops.squinch)

| light | dark |
|---|---|
| ![](out/20-align-hops.s.light.svg) | ![](out/20-align-hops.s.dark.svg) |

## Logos

The `logos` pack: marks for the frameworks, databases and tools that make up the half of a stack your cloud provider did not build.

Source: [`cases/21-logos.squinch`](cases/21-logos.squinch)

| light | dark |
|---|---|
| ![](out/21-logos.landscape.light.svg) | ![](out/21-logos.landscape.dark.svg) |

## Channel

`channel` merges several connections into one trunk where they all arrive at the same place, so a shared store is approached once instead of by a fan of near-parallel lines. The connections are still declared individually.

Source: [`cases/22-channel.squinch`](cases/22-channel.squinch)

**`plain`**

| light | dark |
|---|---|
| ![](out/22-channel.plain.light.svg) | ![](out/22-channel.plain.dark.svg) |

**`bussed`**

| light | dark |
|---|---|
| ![](out/22-channel.bussed.light.svg) | ![](out/22-channel.bussed.dark.svg) |

## Note Anchors

Every place a note can go: beside, above or below a node, attached to a connection, or pinned to one of the four corners of the diagram.

Source: [`cases/23-note-anchors.squinch`](cases/23-note-anchors.squinch)

| light | dark |
|---|---|
| ![](out/23-note-anchors.svc.light.svg) | ![](out/23-note-anchors.svc.dark.svg) |

## Arrow Kinds

The four kinds of connection — one-way, two-way, asynchronous, and undirected — and how each one is drawn.

Source: [`cases/24-arrow-kinds.squinch`](cases/24-arrow-kinds.squinch)

| light | dark |
|---|---|
| ![](out/24-arrow-kinds.mesh.light.svg) | ![](out/24-arrow-kinds.mesh.dark.svg) |

## Edge Routing

The `lines` setting, three ways over the same diagram: `orthogonal` turns square corners, `curved` rounds them off, and `straight` runs point to point. How an edge is drawn and moves is `style:` and `animate:`, case 29-edge-styles.

Source: [`cases/25-edge-routing.squinch`](cases/25-edge-routing.squinch)

**`orthogonal`**

| light | dark |
|---|---|
| ![](out/25-edge-routing.orthogonal.light.svg) | ![](out/25-edge-routing.orthogonal.dark.svg) |

**`curved`**

| light | dark |
|---|---|
| ![](out/25-edge-routing.curved.light.svg) | ![](out/25-edge-routing.curved.dark.svg) |

**`straight`**

| light | dark |
|---|---|
| ![](out/25-edge-routing.straight.light.svg) | ![](out/25-edge-routing.straight.dark.svg) |

## Route Label

`route` controls which side of a node a connection leaves and enters by. When two connections join the same pair of nodes, naming one of their labels picks the one you mean.

Source: [`cases/26-route-label.squinch`](cases/26-route-label.squinch)

| light | dark |
|---|---|
| ![](out/26-route-label.api.light.svg) | ![](out/26-route-label.api.dark.svg) |

## K8s

The k8s pack: the official community icons, drawn full-colour like aws and azure. Canonical ids are kubectl's short names and the long forms alias to them; both spellings appear here. A namespace draws as a zone with `icon: k8s/ns`, and the two share a row with the cross-namespace call routed between them.

Source: [`cases/27-k8s.squinch`](cases/27-k8s.squinch)

| light | dark |
|---|---|
| ![](out/27-k8s.cluster.light.svg) | ![](out/27-k8s.cluster.dark.svg) |

## Azure

The azure pack: Microsoft's official Architecture Icons, drawn full-colour like aws and k8s. The short forms people type (`azure/vnet`, `azure/aks`, `azure/cosmos`) alias to Microsoft's longer names. A virtual network draws as a zone with `icon: azure/vnet`.

Source: [`cases/28-azure.squinch`](cases/28-azure.squinch)

| light | dark |
|---|---|
| ![](out/28-azure.storefront.light.svg) | ![](out/28-azure.storefront.dark.svg) |

## Edge Styles

How an edge is drawn and how it moves: `style: solid | dashed | dotted` and `animate: flow | reverse | slow | fast | packets | pulse | comet`, one hub with each spoke showing one thing. Travelling dashes need a pattern, so a synchronous edge animates with `style: dotted`; `pulse` breathes on a solid line, and `comet` rides a dot along the route. How an edge travels between nodes is `lines`, case 25-edge-routing.

Source: [`cases/29-edge-styles.squinch`](cases/29-edge-styles.squinch)

| light | dark |
|---|---|
| ![](out/29-edge-styles.styles.light.svg) | ![](out/29-edge-styles.styles.dark.svg) |

## Google Cloud

The gcp pack: Google's current (2025) product icons, drawn full-colour like aws and azure. Nineteen core products carry their own four-colour mark (`gcp/cloud-run`, `gcp/gke`, `gcp/bigquery`, `gcp/spanner`); every other product draws as its category's two-colour glyph, by Google's design, and resolves by name (`gcp/pubsub`, `gcp/cloud-functions`, `gcp/memorystore`) — the label names the product, the icon says the category. A VPC draws as a zone with `icon: gcp/vpc`.

Source: [`cases/29-google-cloud.squinch`](cases/29-google-cloud.squinch)

| light | dark |
|---|---|
| ![](out/29-google-cloud.platform.light.svg) | ![](out/29-google-cloud.platform.dark.svg) |

## Badges

`badge:` composites a vendor mark onto a node's icon plate, for platforms with no icon pack: a `sys/*` icon says what the thing is and a `logos/*` mark says whose it is. Here every Databricks-owned node carries the mark.

Source: [`cases/30-badges.squinch`](cases/30-badges.squinch)

| light | dark |
|---|---|
| ![](out/30-badges.lakehouse.light.svg) | ![](out/30-badges.lakehouse.dark.svg) |

## Full Detail

`expand *` opens every container to leaf depth in one view. Frames nest; only the outermost carries the recessed fill.

Source: [`cases/31-full-detail.squinch`](cases/31-full-detail.squinch)

| light | dark |
|---|---|
| ![](out/31-full-detail.full.light.svg) | ![](out/31-full-detail.full.dark.svg) |

## Coplanar Frames

Expanded systems side by side, with calls running between them. Each call crosses the gutter between the frames and runs on to the card it names.

Source: [`cases/32-coplanar-frames.squinch`](cases/32-coplanar-frames.squinch)

| light | dark |
|---|---|
| ![](out/32-coplanar-frames.row.light.svg) | ![](out/32-coplanar-frames.row.dark.svg) |

## Card Shelf

The card shelf: `icon:` picks the card's own mark instead of the first child's, `domain:` stamps a chip on the shelf, and past three children the preview strip truncates to `+N`. The second card declares neither and shows the defaults.

Source: [`cases/33-card-shelf.squinch`](cases/33-card-shelf.squinch)

| light | dark |
|---|---|
| ![](out/33-card-shelf.landscape.light.svg) | ![](out/33-card-shelf.landscape.dark.svg) |

## View Axes

The view verbs beyond scope: `only #pci` keeps just the tagged slice, `detail` draws an outside caller at its real depth instead of as its system's card, and `context off` clears the muted periphery.

Source: [`cases/34-view-axes.squinch`](cases/34-view-axes.squinch)

**`audit`**

| light | dark |
|---|---|
| ![](out/34-view-axes.audit.light.svg) | ![](out/34-view-axes.audit.dark.svg) |

**`charge-path`**

| light | dark |
|---|---|
| ![](out/34-view-axes.charge-path.light.svg) | ![](out/34-view-axes.charge-path.dark.svg) |

**`pay-alone`**

| light | dark |
|---|---|
| ![](out/34-view-axes.pay-alone.light.svg) | ![](out/34-view-axes.pay-alone.dark.svg) |

## Rows Cols

`rows` pins ranks, `cols` pins the cross axis, and together they are the grid the language has no third construct for. Here `rows [ingress hot] [store]` composed with `cols [ingress store] [hot]` is a 2×2 with one corner empty: without the `cols` line the store would stand centred under the pair. Rows are a statement about where things stand, not about which way every connection runs: in the second view a retry runs back up the pinned rows.

Source: [`cases/35-rows-cols.squinch`](cases/35-rows-cols.squinch)

**`quad`**

| light | dark |
|---|---|
| ![](out/35-rows-cols.quad.light.svg) | ![](out/35-rows-cols.quad.dark.svg) |

**`loop`**

| light | dark |
|---|---|
| ![](out/35-rows-cols.loop.light.svg) | ![](out/35-rows-cols.loop.dark.svg) |

## Colors

`color:` — nine hue words (red, amber, green, teal, blue, violet, pink, gray, accent), never hex. A leaf, person or system takes a spine down its left edge, an edge its stroke and head, a zone its outline. The `lens` view colours by tag instead — `color #money red` — which is how a colour comes to mean something: a legend can key a tag, never a bare hue.

Source: [`cases/36-colors.squinch`](cases/36-colors.squinch)

**`landscape`**

| light | dark |
|---|---|
| ![](out/36-colors.landscape.light.svg) | ![](out/36-colors.landscape.dark.svg) |

**`lens`**

| light | dark |
|---|---|
| ![](out/36-colors.lens.light.svg) | ![](out/36-colors.lens.dark.svg) |

**`pay`**

| light | dark |
|---|---|
| ![](out/36-colors.pay.light.svg) | ![](out/36-colors.pay.dark.svg) |

## Container Direction

`direction right` in a system's layout block lays its interior out as a row wherever the system is opened, inside a view that still flows down. Edges crossing the frame enter and leave through its wall on the way to the stage they name.

Source: [`cases/38-container-direction.squinch`](cases/38-container-direction.squinch)

| light | dark |
|---|---|
| ![](out/38-container-direction.load.light.svg) | ![](out/38-container-direction.load.dark.svg) |

## Wrap

`wrap N` folds a diagram to an aspect ratio: no row holds more than N. A single chain becomes a serpentine, and a source's fan-out folds into bands under it with the band-skipping edges drawn as one trunk. Any row wider than N folds — the third view is a tier of eight under two entry points — in the view and in every container it opens.

Source: [`cases/39-wrap.squinch`](cases/39-wrap.squinch)

**`chain`**

| light | dark |
|---|---|
| ![](out/39-wrap.chain.light.svg) | ![](out/39-wrap.chain.dark.svg) |

**`fan`**

| light | dark |
|---|---|
| ![](out/39-wrap.fan.light.svg) | ![](out/39-wrap.fan.dark.svg) |

**`tier`**

| light | dark |
|---|---|
| ![](out/39-wrap.tier.light.svg) | ![](out/39-wrap.tier.dark.svg) |

## Subtitles

`subtitle:` — a leaf's short second line, always drawn: what it runs on, who owns it, where it lives. The check warns past 24 characters; longer detail belongs in `description:`.

Source: [`cases/40-subtitles.squinch`](cases/40-subtitles.squinch)

| light | dark |
|---|---|
| ![](out/40-subtitles.captions.light.svg) | ![](out/40-subtitles.captions.dark.svg) |

## Preview Card

The detailed card. A domain is a system whose children are systems, and at landscape altitude its card can say what those are: `preview *` draws every card with the three children its `preview:` names as readable rows — icon, name, description — under the same head, with `+N more` on the shelf for the rest. Still a card: every wire lands on it, and a dive opens the whole domain. Orders and Customers name their three; Catalog leaves `preview:` off and gets the first three declared. The second view is the same model with the verb removed — the chips are the same three, at 16px.

Source: [`cases/41-preview-card.squinch`](cases/41-preview-card.squinch)

**`landscape`**

| light | dark |
|---|---|
| ![](out/41-preview-card.landscape.light.svg) | ![](out/41-preview-card.landscape.dark.svg) |

**`chips`**

| light | dark |
|---|---|
| ![](out/41-preview-card.chips.light.svg) | ![](out/41-preview-card.chips.dark.svg) |

## Mutual Pair

A bus that one area both publishes to and consumes from — `catalog -> bus` and `bus ~> catalog` are a mutual pair, with no `rows` anywhere. The pair stands on two ranks, in the direction of the edge declared first: one wire runs down, the other back up, each with its own label clear of the other.

Source: [`cases/42-mutual-pair.squinch`](cases/42-mutual-pair.squinch)

| light | dark |
|---|---|
| ![](out/42-mutual-pair.landscape.light.svg) | ![](out/42-mutual-pair.landscape.dark.svg) |

## Fields

A leaf's schema. A table, collection or topic carries its fields in a `fields { }` block — a name, a type written the way the store spells it (`numeric(10,2)`, `array<map<k, v>>`), then free words for keys and constraints, and a quoted caption. Fields draw where the table's container is open: every field in a view scoped to it, a compact list — six, or the ones the table's `preview:` picks, the rest counted — wherever it is expanded. A table inside a collapsed card changes nothing, and one at the top level, like the topic below, shows its fields when the view asks with `preview`. A caption sits on its row when it fits, and a wire lands on the table's head, never on a row; `ref` is text — the edge between two tables is the relationship, the ref names the column.

Source: [`cases/43-fields.squinch`](cases/43-fields.squinch)

**`landscape`**

| light | dark |
|---|---|
| ![](out/43-fields.landscape.light.svg) | ![](out/43-fields.landscape.dark.svg) |

**`database`**

| light | dark |
|---|---|
| ![](out/43-fields.database.light.svg) | ![](out/43-fields.database.dark.svg) |

**`overview`**

| light | dark |
|---|---|
| ![](out/43-fields.overview.light.svg) | ![](out/43-fields.overview.dark.svg) |

## Relationships

Relationship marks. An edge between two tables may say how many rows take part at each end: `from:` counts the rows of the table the edge starts at, `to:` those of the table it ends at. They draw as crow's-foot marks in place of the arrowhead, read from the table outward — a bar is one, a foot is many, and a second bar or a ring says whether there must be one. `one` and `many` leave optionality unstated; write the other four only when the schema or the request states it (the nullable `coupon_id` is why coupons gets `zero-or-one`; order_items states both of its ends only so that all six marks are on one page). Many-to-many is a direct `--` edge. The marks belong to the altitude where both tables are drawn: opened inside the system, the tables keep them, and the service's edge into `orders` is an ordinary arrow.

Source: [`cases/44-relationships.squinch`](cases/44-relationships.squinch)

**`schema`**

| light | dark |
|---|---|
| ![](out/44-relationships.schema.light.svg) | ![](out/44-relationships.schema.dark.svg) |

**`rightward`**

| light | dark |
|---|---|
| ![](out/44-relationships.rightward.light.svg) | ![](out/44-relationships.rightward.dark.svg) |

**`opened`**

| light | dark |
|---|---|
| ![](out/44-relationships.opened.light.svg) | ![](out/44-relationships.opened.dark.svg) |

## About And Notes

Prose on the page. A view's `about` sets a paragraph or two under the title — what the view shows, what is about to change, where the runbook is — and the drawing moves down to make room. A note says something about one thing. Both take the same few kinds of formatting: a blank line between paragraphs, `- ` bullets, `**bold**`, `` `code` `` and `[text](https://…)` links, written in a `"""` block string that spans lines. Prose is drawn whole: a note grows to fit what it says rather than stopping at a third line.

Source: [`cases/45-about-and-notes.squinch`](cases/45-about-and-notes.squinch)

| light | dark |
|---|---|
| ![](out/45-about-and-notes.checkout.light.svg) | ![](out/45-about-and-notes.checkout.dark.svg) |

## Backgrounds

A background: one line at the top of the file, beside `theme`, picks one of the named set and draws it behind every view in place of the flat canvas. It never means anything and never changes a card. Cards stay opaque, an opened frame takes a tint the background shows through, and labels on a wire cut the wire instead of sitting on a plate. A view cannot set its own, so both views here stand on the same one.

Source: [`cases/46-backgrounds.squinch`](cases/46-backgrounds.squinch)

**`landscape`**

| light | dark |
|---|---|
| ![](out/46-backgrounds.landscape.light.svg) | ![](out/46-backgrounds.landscape.dark.svg) |

**`opened`**

| light | dark |
|---|---|
| ![](out/46-backgrounds.opened.light.svg) | ![](out/46-backgrounds.opened.dark.svg) |

## Edge Labels

Edge labels work like a leaf's name: the pill widens to fit, then the label takes a second line, broken where the two come out most even, and only past two lines is it cut, with the check warning and the whole label in a tooltip. `subtitle:` is the quieter line under it: what the call runs over, the C4 relationship's technology.

Source: [`cases/47-edge-labels.squinch`](cases/47-edge-labels.squinch)

| light | dark |
|---|---|
| ![](out/47-edge-labels.labels.light.svg) | ![](out/47-edge-labels.labels.dark.svg) |
