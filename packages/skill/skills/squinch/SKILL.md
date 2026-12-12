---
name: squinch
description: Author architecture diagrams as code with the Squinch DSL. Use this whenever the user wants an architecture or system diagram — creating one from prose, editing or reviewing a .squinch file, drawing cloud infrastructure (AWS, Azure, Kubernetes, hybrid estates), documenting services for a README or a design review, or any picture of systems, services and the connections between them — even when they never say "squinch". Write the .squinch model, validate it with `squinch check`, render it with `squinch render` (SVG in both themes plus the interactive HTML by default; PNG only when asked), and fix what you see with the layout cookbook.
compatibility: Requires Node.js 22+ and the squinch CLI on PATH, or npx squinch with no install
---

# Squinch — architecture diagrams as code

Squinch renders `.squinch` files into deterministic SVG diagrams. You write the
*model* (systems, components, connections); the engine lays it out. When the
auto-layout isn't what you want, you steer it with **relative** hints — there are
no pixel coordinates anywhere in the language.

## The loop

Work like a compiler user, not an artist:

```bash
squinch check diagram.squinch --format json   # parse + lint; machine-readable
squinch render diagram.squinch -o out.svg     # deterministic SVG; theme: the view's, else dark
squinch render diagram.squinch --view NAME --theme light -o out.svg   # themes: light | dark
squinch render diagram.squinch --sync         # every view × both themes, next to the source
squinch render diagram.squinch -o out.html    # one interactive file: every view, both themes
squinch render diagram.squinch -o out.png --scale 2   # PNG, only when asked (--width also works)
squinch icons search "<term>, <term>, …"      # find icon ids — batch every unknown in one call
squinch diff --format json                    # what changed in the architecture
```

If `squinch` is not on PATH, prefix every command with `npx` — `npx squinch
check …` — or install it once with `npm i -g squinch`.

### What to hand over

Unless the user names a format or a theme, a finished diagram is **all** of:

```bash
squinch render diagrams/ --sync              # <name>.<view>.light.svg + .dark.svg per view
squinch render diagrams/ -o diagram.html     # every view, both palettes, click-to-zoom, presentation mode
```

- **Both themes, always** — the reader's environment picks, never you. For a
  README or docs site that follows the reader's colour scheme, `--adaptive -o
  x.svg` folds the pair into one SVG behind `prefers-color-scheme`.
- **The HTML is the thing to open**: one self-contained file with every view
  and a theme switch, no server. Point the user at it first.
- **PNG is the exception**, not the default: render one only when the user
  asks for an image, slides, or a surface that cannot show SVG. Your own
  `.check.png` (quality bar 3) stays out of the hand-over.
- `render --check` re-renders and compares, so committed SVGs can gate CI.
  For a throwaway diagram, two `--theme` renders plus the HTML are lighter.
- **Write the files; leave committing to the user.** Don't commit, push or
  make a branch unless they ask — they will want to look first.

Then end your reply with three to five bullets, one or two plain sentences
each, the way you would say it to a colleague — and nothing before them that
says the same thing:

- Open `diagram.html` — it has the landscape and orders views, light and dark.
- I guessed that the services run on Lambda and that Postgres means RDS; the
  request named neither.
- I looked at both views. The one rough spot is the Kafka wire running round
  the right edge; moving it made the services row harder to read, so I left it.
- If this is more than you need, I can take out the load generator and the
  tracing collector, or show less detail by grouping the services into three
  areas.

The first three are never skipped: where to open it; what you guessed — every
product, cloud or runtime the request did not name — or "Nothing guessed" when
that is true; and what you saw when you looked, or that you could not look.
The last — an offer to cut it down, naming your own most peripheral boxes, not
a category — ends every hand-over of an open-ended request or a big system,
and is left off a small diagram that drew what was asked. One more bullet may
say how you grouped a big system, or a warning you kept. Don't describe the
components or the layout: the diagram shows them.

0. If the system is big — a whole repo, a platform — decide its *areas* before
   you write a node, because no layout hint rescues everything on one page: see
   "When the system is big".
1. Write the model first, with **no `layout` block at all** — most diagrams
   never need one. Your edges already say what the tiers are, and the engine
   ranks from them: a node sits below everything that points at it. Render it
   and look. Add hints only to fix something you can see is wrong, one at a
   time, naming only the nodes you actually care about. Icon ids outside the
   AWS basics — anything `azure/`, `gcp/`, `k8s/`, `logos/` or `sys/` — are
   looked up before the first `check`, never written from memory: open
   `references/icons.md`, which lists them per pack, or run `squinch icons
   search` with every unknown in one call. An id guessed from the word you
   would say — a `sys/` or `azure/` name that reads right and does not exist —
   is the most common way a first `check` fails.
2. `check` after every edit. Diagnostics tell you the location, the problem, and
   usually the fix (`did you mean ...?`). Trust them. When one is not
   self-explanatory, open `references/cookbook.md` — symptom → fix, keyed on
   the diagnostic's own words.
3. Exit code 0 and **no diagnostics at all** = clean. Errors block the render;
   warnings do not, which is exactly why they matter — a warning means the file
   is valid but probably not the diagram you were asked for. Fix warnings
   before you stop.
4. A stderr line starting `update:` or `skill:` (or those fields in `check
   --format json`) is information, not a diagnostic: exit 0 is still clean.
   Mention it once and carry on. Never upgrade squinch or re-run `squinch
   skill` unasked: an upgrade can change render bytes, and that is the user's call.

## Quality bar before you call it done

1. `squinch check` exits 0 with no diagnostics.
2. **Every view** is rendered in both themes plus the `.html`, and all of it
   is handed over, not just checked (see "What to hand over").
3. **Look at the picture, not the markup.** SVG source cannot show you a
   detour. Rasterise each view beside the source and open the image —
   `squinch render diagram.squinch --view NAME -o NAME.check.png` — then
   delete the `.check.png` files when you are done. Keep them inside your
   working directory: a path like `/tmp` is often one you may not read. One
   theme is enough, both share one layout. Tiers read top-to-bottom (or
   left-to-right), no edge takes a baffling detour, async flows (`~>`) are
   dashed, related things sit together. If you could not view the image, say
   so in the hand-over and make no claim about how the layout looks.
4. Labels are short noun phrases. A `subtitle:` of a few words says what a
   leaf runs on or who owns it, or what an edge runs over (`JSON/HTTPS`);
   anything longer goes in `description`, never the label.
5. Model semantics honestly: request/response is `->`; anything that queues,
   buffers or fans out is `~>`. If the prose says stream, queue, topic, event,
   publishes, emits, feeds, notifies or subscribes — Kinesis, Kafka, SQS, SNS,
   EventBridge, Service Bus — that edge is `~>`, and a pipeline drawn entirely
   with `->` is almost always wrong.
6. **Every actor the prose names is in the diagram.** People are easy to drop:
   "customers browse", "developers push", "an analyst queries" each name a
   `person`, and a stack diagram that draws only the technology has left out
   who uses it. Re-read the request and check each noun appears — a human is a
   `person`, not a box and not omitted.
7. **Nothing is in the diagram that the request does not support.** A reader
   takes every box as a fact, so a CDN, WAF, cache or queue that nothing in
   the request implies is a guess presented as truth — leave it out. The same
   goes for glue: an API or worker you put between two things the request
   names, and a product you picked where it named only a kind ("Postgres" is
   not "RDS"). A `link:` is the same: use a URL the request or the code gives
   you, never one you composed. When the picture cannot be drawn without
   filling a gap, draw the plainest reading and say what you guessed in the
   hand-over.

## Language

```squinch
// comments are // only (# belongs to tags)
pack aws                              // optional: aws | azure | gcp | logos | k8s

person customer "Customer"            // human actor, top level only; inside a
                                      // system: `who = person "Operator"`
gw = aws/api-gateway "Edge Gateway"   // top-level: its own card on the landscape

system shop "Order Service" {         // systems/containers nest arbitrarily
  description: "Checkout and orders"  // optional; shows on the collapsed card
  icon: aws/api-gateway               // the card's mark; else the first child's
  glyph: sys/code                     // kind mark, in a chip at the top right
  domain: "orders"                    // owner/team tag on the card's shelf
  tags: #core                         // tags inherit to everything inside

  api    = aws/api-gateway "API Gateway"        // id = pack/icon "Label"
  create = aws/lambda      "Create Handler" {
    description: "Validates and persists"   // hover; inside under `show descriptions`
    subtitle: "Lambda · Node 20"      // under the label: runtime, owner, region
    link: "https://runbooks.acme.dev/create"  // the title becomes a link: leaves
                                      // only, http(s), a URL you were given (bar 7)
    tags: #pci
  }
  db     = aws/dynamodb    "Orders Table" datastore #pci
  // a tag can sit in kind position like that, or in the block — same thing:
  idx    = aws/opensearch  "Search Index" datastore {
    tags: #pci                        // kind and attr block go in either order
  }
  wh     = sys/database    "SQL Warehouse" datastore {
    badge: logos/databricks           // small vendor mark on the icon plate
  }
  legacy = box             "Old Billing" external   // `box` = no icon
  stripe = logos/stripe    "Stripe" external        // a third party keeps its mark
  // kinds: `external` (not ours: hatched; a whole system takes it too) and
  // `datastore` (holds state). A human is a `person`, never a kind.

  api -> create                       // sync edge (solid)
  api -> create, get, search          // fan-out
  db ~> sync "DynamoDB stream"        // async edge (dashed); label optional
  api -> create { tags: #hot-path }   // edges take tags and attrs too
  api -> db { color: amber }          // a hue on the stroke and head
  api -> db "Reads from" { subtitle: "DynamoDB API" }  // a quieter line under
                                      // the label: the protocol or technology
  a <-> b                             // bidirectional;  a -- b  undirected
}

customer -> shop.api "places order"   // cross-system edges use dotted paths

zone prod_vpc "VPC prod" vpc {        // deployment boundary — cross-cuts the
  contains shop                       // ownership tree; renders as the classic
}                                     // dashed frame around its members
```

Rules that matter:
- **Ids are unique within their container**; refer to nested things as `shop.api`
  from outside, bare `api` from inside.
- Statements end at newline (or `;`). Labels are quoted strings.
- **Commas are optional wherever whitespace already separates** — `rows [a, b]`,
  `{ style: dashed, animate: slow }`, a trailing comma, no comma at all. They stay
  *required* in a path list (`a -> b, c`, `contains`, `channel`, `only`, `expand`),
  and wrong inside a tag value: `tags: #a #b`, never `tags: #a, #b`.
- Parallel edges between the same pair are fine — give each a label.
- **A system you are not breaking down is a node, not an empty system.**
  `system partner "Partner System" external { }` gives you a card with nothing
  behind it and a zoom that goes nowhere; `check` warns that the system is
  empty. Write `partner = box "Partner System" external` instead.
- A `layout { }` block goes inside a `view`, **or inside a `system`** to
  arrange its own interior (see Layout hints); `channel`, `align`, `density`,
  `highlight`, `note` and `expand` belong to a view alone.

A database stays one node until the request asks what is *in* it. When it
does — its tables, their columns or keys, how many rows relate — read
`references/tables.md` before you write it. Three rules hold without it:
columns only when the request asks what is in a store; crow's-foot marks only
when the request or the schema states how many rows take part, so a tables
request that states none draws none; and on a serverless or managed store
whose table is itself the deployed resource (DynamoDB), each table is one node
inside the service that owns it, with no container invented to hold them.

Colour and motion are annotation. `color:` takes one of nine hues — `red |
amber | green | teal | blue | violet | pink | gray | accent`, never hex — on a
leaf, system, edge or zone; the view statement `color #tag red` colours
everything with the tag. `~>` edges animate on their own (`{ animate: false }`
stops one); the variants are `pulse` (a heartbeat or poll), `packets`, `comet`,
`slow`/`fast` and `reverse`. Write a `legend { }` when the request asks or
colour carries meaning: an element's own `color:` is never keyed, and a
`highlight #tag` needs no key — to key a tag, colour it.
Read `references/styling.md` when you set a colour, an `animate:` variant, a
legend or a zone's chip.

Zones mark deployment boundaries: `zone id "Label" kind { contains a, b.c }`,
kinds `account | region | vpc | subnet | network | cloud | onprem | custom`.
A zone's chip — `icon:`, `label:`, `color:`, `detail:` — is in `references/styling.md`.
**Zones nest by sharing members, never by naming each other** — an outer zone
repeats the inner one's members — and an edge never ends on one:

```
zone account "Azure Subscription" account { contains gw, aks, sql }
zone vnet    "Virtual Network"    network { contains aks, sql }
```

## Views (altitudes)

Every system automatically gets a zoomable view. Declare views to customize or
add lenses, and declare one for any part the ask singles out ("I care most
about orders"): `render --sync` writes only declared views, so an auto view
never reaches the reader as SVGs. `view orders { title "…" }` is enough.

```squinch
view landscape {            // views take no positional label: the title
  title "System Landscape"  // is a statement, drawn top-left as the name
  include *                 // all TOP-LEVEL entities, as collapsed cards
}

view shop {                 // name matching a system = that system's view
  scope shop                // implied by the name here; explicit for clarity
  only #pci                 // KEEP only these — the view's filter. `scope` says
                            // where you stand, `only` says which of it you keep.
                            // Takes ids too: `only api, vault`
  exclude legacy            // trim noise (removes the subtree)
  expand workers            // inline one child container in a frame, one level
                            // only; several: `expand workers, ledger`
  detail ledger.post        // draw an outside node itself, not its system card
  highlight #pci            // spotlight matches, dim the rest — this still
                            // shows EVERYTHING; "only the PCI parts" is `only`
  color #pci red            // colour everything tagged #pci, dim nothing —
                            // one tag per line; wins over an element's own color:
  note right-of db "Single-table design; see ADR-42"
  note top-right "Audit scope: Q3" { style: warning }
  // context for the reader: prose under the title, the drawing below it
  about """
    The checkout path **as it runs today**.

    - Writes are synchronous — see `ADR-42`
    - Runbook: [checkout on-call](https://runbooks.example.com/checkout)
  """
  context off               // drop the muted neighbour cards (default: auto)
  legend {                  // what the marks mean — only those this view draws
    #pci "Card data in scope"   // only because `color #pci` colours it;
    ->   "Request"                // a highlighted tag is never keyed
    ~>   "Event"
  }
}
```

Prose — `about` and notes — takes `**bold**`, `` `code` ``,
`[text](https://…)`, `- ` bullets and a blank line between paragraphs; a
`"""` block string spans lines. Nothing else formats (no `#`, no `*italic*`).
A note is a callout on one thing; anything longer — what the view shows, what
is changing, where the runbook is — goes in `about`. Never edit a rendered SVG
or PNG to add text (`render --check` reports it stale); say it in the source.

A diagram draws on a flat canvas. Only when the user asks for a backdrop, set
`background <name>` once at the top of the file, beside `theme`; every view
draws on it, and it is never content.
Read `references/backgrounds.md` when you need to pick one: it lists every
name and which suit which occasion.

Read `references/views.md` when the reader wants everything on one page
(`view full { expand * }`), a landscape card that names what a system is made
of (`preview`), a request's path numbered hop by hop (a top-level `flow`, shown
with `show flow <id>`) or drawn down the page (`type: sequence`), descriptions
inside the boxes (`show descriptions`), or a `titleblock` of version and owner.

Grouping vs. nesting: `include *` shows only *top-level* entities, so wrapping
several services in a parent `system` purely to group them collapses them into
one card at landscape altitude. If they should stay individually visible but
share a boundary, keep them top-level and group them with a `zone`.

### When the system is big

A reader can only take in so much at once, so on a large system — a whole
repo, a platform — size is a modelling decision, made before layout. A small
system needs none of this: keep it flat.

- **Group before you draw.** Sort the components into the areas the system
  already has — its top-level folders, its teams, its domains — and make each
  a `system`. Use the names the code uses. If nothing hands you the areas,
  find them: things that call each other and change together. The landscape
  then draws one card per area with the calls between them, still labelled, and
  every area gets its own zoomable view for free.
- **It holds at every altitude.** Opening an area should read as easily as the
  landscape does. Every service inside one `backend` system has only moved
  the problem down a click — group by what things are *for* (identity,
  catalogue, buying, fulfilment), and nest a system inside a system when an
  area is itself big.
- **What a thing owns lives inside it.** A service's own database, cache or
  worker belongs in that service's area, not beside it on the landscape. What
  everyone shares — a gateway, an event bus — stays top-level.
- **One caller with many targets is the shape that runs off the page**: a UI
  or gateway calling every service draws them all in one row. Grouping the
  targets is the fix; `wrap N` folds the row when they really are peers.
  Never answer it by listing every target in one `rows` band — that forces
  exactly the strip you are trying to avoid.
- **Hand over altitudes, not one page.** Declare the landscape first, then a
  view for each area worth opening; the interactive HTML lets the reader
  click down. Say in your hand-over how you grouped it, so the reader can ask
  you to open an area up rather than start over.
- **Let the landscape say what each area is made of.** Give every area a
  `description:`, and when its parts are things the reader would recognise —
  the services of a platform, the capabilities of a domain — name the three
  that matter in `preview: [a b c]` and put `preview *` on the landscape view.
  Each card then lists those three under its name, still as one card, and the
  reader knows what is inside before clicking. Only there: a zoomed view has no
  room for cards twice the height, and `preview` beside `expand` on the same
  container is an error.

Zoomed views automatically show outside neighbours as muted **context** cards —
don't add them yourself; if one appears that you don't want, `context off`.

## Layout hints (in a `layout { }` block — a view's, or a system's own)

The engine lays a clean diagram out well on its own. Add a hint when the render
shows something you want changed, not before: every hint is a constraint the
engine then keeps, even where its own choice would have crossed fewer wires.

```squinch
view shop {
  layout {
    direction down                    // down (default) | right
    density comfortable               // compact | comfortable | spacious
    lines orthogonal                  // orthogonal (default) | curved | straight
    rows [api] [create get search] [db files idx]   // horizontal bands, top to bottom
    cols [create db] [get files]      // vertical bands, left to right (shared axis)
    place sync right-of db            // right-of | left-of | above | below
    align gw db                       // exact shared axis; first one is the anchor
    channel create, get, search -> db // one trunk into a shared target, not N
                                      // lines; the edges stay declared as they are
    route api -> db from south to north   // which side an edge exits/enters —
                                          // only for edges that SPAN rows
    route api -> db "write" from south    // label disambiguates parallels
  }
}
view steps { include *
  layout { wrap 5 } }                     // no row wider than 5: wide ones fold
```

- `rows` is the workhorse: one bracket group per horizontal band, listed top to
  bottom; order inside a bracket is left to right. Unlisted nodes place
  themselves — only list a node when you care where it lands. Two nodes in
  one band may have an edge between them, and an edge may point back *up* the
  bands (a monitor, a retry path): both are drawn. Do not fold a wide row into
  several bands by hand; that is `wrap`.
- **`wrap N` means no row holds more than N.** It folds every wider row — in
  the view and inside every system the view opens — a chain as a serpentine,
  a fan-out into bands under its source with one trunk feeding them; a system
  may carry its own. Never beside `rows`/`cols` in one block. For a slide,
  roughly 16:9, use N ≈ √(nodes folded), rounded up: a 14-step chain is
  `wrap 4`, and so are twelve workers under one dispatcher. Leave `direction right` out of
  a wide fold: a band is a rank, and under `direction right` ranks are
  columns, so `wrap 7` becomes two tall columns of seven.
- **`cols` and `align` work across bands, never within one.** Six collectors
  feeding one normaliser are siblings on one rank: already side by side, they
  cannot share an axis, so `cols [c1 … c6]` warns — that is `rows [c1 … c6]`.
  Under `direction right` a rank *looks* like a column; the words name the
  model, not the picture.
- A node in a band may also carry a `place` only when the two agree.
- **A system's interior is arranged by the system itself**: its own
  `layout { }`, in short names, follows it into every view that opens it, and
  `direction right` there draws a pipeline as a row inside a view that flows
  down. A view's hints relating two of its members replace that block whole.

```squinch
system checkout "Checkout" {
  api = aws/api-gateway "API"; svc = aws/lambda "Orders"
  bus = aws/sqs "Events"; db = aws/dynamodb "Orders" datastore
  api -> svc; svc ~> bus; svc -> db
  layout { rows [api] [svc] [bus db] }      // short names, inside
}
system pipeline "Pipeline" {
  ingest = aws/lambda "Ingest"; publish = aws/lambda "Publish"
  ingest -> publish
  layout { direction right }                // this interior reads left to right
}
```

Read `references/layout.md` when you arrange a zone's interior, nest zones, or
reach for `cols`, `align` or `place` beyond this.

When the render shows a shape you cannot name the hint for, the cookbook in
`references/cookbook.md` has it: symptom → fix.

## Icons

**Read `references/icons.md` when you need an icon id outside the AWS basics**,
before you write the node: it has the ids and aliases to reach for in each pack.

When the request names a **specific product**, search for it: `check` only
tells you an id exists, so a plausible-but-wrong mark passes silently. Watch
the confusable pairs — CloudFront (`aws/cloudfront`, a CDN) is not Cloudflare
(`logos/cloudflare`); `aws/aurora` is not `aws/rds`.

The AWS ids you'll use constantly: `lambda` · `dynamodb` · `s3` · `sqs` · `sns` ·
`api-gateway` · `opensearch` · `aurora` · `rds` · `elasticache` · `cloudfront` ·
`eventbridge` · `kinesis` · `step-functions` · `ecs` · `eks` · `fargate` · `ecr` ·
`athena` · `glue` · `redshift` · `sagemaker` · `bedrock` · `rekognition` ·
`cognito` · `secrets-manager` · `route-53` · `waf` · `elastic-load-balancing`
(alias `elb`) · `batch` · `efs` · `app-runner`.

Six packs, and the ids you'll reach for in each:

- **`aws/`** — 316 icons; the basics above.
- **`azure/`** — 636 icons, named like the portal (`azure/app-services`,
  `azure/storage-accounts`, `azure/monitor`), with short forms for the ones
  everybody abbreviates: `azure/aks` · `azure/vm` · `azure/vnet` ·
  `azure/cosmos` · `azure/functions` · `azure/sql` · `azure/blob` ·
  `azure/service-bus` · `azure/event-hub` · `azure/key-vault` ·
  `azure/front-door` · `azure/app-gateway` · `azure/load-balancer` ·
  `azure/aci` · `azure/acr` · `azure/api-management` · `azure/log-analytics` ·
  `azure/redis`.
- **`gcp/`** — 45 icons, because Google's own system works that way: nineteen
  products have a unique mark (`gcp/cloud-run`, `gcp/gke`, `gcp/bigquery`,
  `gcp/cloud-sql`, `gcp/spanner`, `gcp/vertex-ai`…), and *every other product
  draws its category's glyph* under the name you know it by (`gcp/pubsub`
  draws Data Analytics). Put the product name in the label and let the icon
  say the category.
- **`k8s/`** — 39 icons under kubectl's short names, for what runs *inside* a
  cluster: `k8s/pod` · `k8s/deploy` · `k8s/svc` · `k8s/sts` · `k8s/ds` ·
  `k8s/cm` · `k8s/secret` · `k8s/ing` · `k8s/ns` · `k8s/sa` · `k8s/pv` ·
  `k8s/pvc` · `k8s/hpa` · `k8s/job` · `k8s/cronjob` · `k8s/crd` · `k8s/node` ·
  `k8s/etcd` · `k8s/control-plane` · `k8s/api` · `k8s/sched` · `k8s/kubelet`.
  `logos/kubernetes` when the cluster is one box in a wider estate.
- **`logos/`** — 283 product marks plated in their brand colour, the non-cloud
  half of a stack: `logos/postgres` · `logos/mysql` · `logos/mongodb` ·
  `logos/redis` · `logos/kafka` · `logos/rabbitmq` · `logos/elasticsearch` ·
  `logos/firebase` · `logos/docker` · `logos/terraform` · `logos/pulumi` ·
  `logos/nginx` · `logos/github` · `logos/gitlab` · `logos/grafana` ·
  `logos/prometheus` · `logos/datadog` · `logos/sentry` · `logos/keycloak` ·
  `logos/stripe` · `logos/snowflake` · `logos/cloudflare` · `logos/vercel` ·
  `logos/linux` · `logos/anthropic` · `logos/pytorch` · `logos/react` ·
  `logos/python` · `logos/go` · `logos/rust`; `squinch icons search` finds
  the rest. Slack, Twilio, Salesforce, Heroku, gRPC and dbt have no mark
  upstream — use `box` or the label.
- **`sys/`** — 200 generic Lucide icons for what no vendor draws, and it needs
  no `pack` statement. Ids are Lucide's own names, and the words you would say
  are aliases (`api`, `worker`, `process`, `analytics`, `device`, `mobile`,
  `web`, `notification`, `scheduler`, `scanner`, `ml`) — or pick from
  these: compute `server` `container` `cpu` `code` `app-window` `terminal`
  `cog` `webhook` `workflow`; hardware `laptop` `monitor` `smartphone`
  `hard-drive` `printer`; network `network` `router` `wifi` `radio-tower`
  `globe` `cloud` `share-2`; security `lock` `key-round` `shield` `shield-check`;
  data `database` `folder` `search` `archive` `table` `file` `upload`
  `download`; places `factory`
  `warehouse` `building-2` `house` `earth`; process and observability `clock`
  `timer` `repeat` `activity` `gauge` `chart-line` `siren` `bug`; commerce
  `shopping-cart` `credit-card` `wallet` `receipt-text` `truck`
  `package-check` `barcode`; shapes `box` `circle` `square` `hexagon`
  `diamond` `star`. Aliases: `gear`→`cog`, `db`→`database`,
  `rack`/`vm`/`host`→`server`, `firewall`→`shield`, `secret`→`lock-keyhole`,
  `cron`→`clock`, `lb`→`share-2`, `cart`, `payment`, `order`, `shipping`.

Pick one cloud's pack and stay with it — don't draw the same concept as
`aws/…` in one box and `azure/…` in the next. Composing a cloud pack with
`logos` and `sys` is normal; it's how you draw a hybrid estate. A platform with
no pack at all — Databricks, Snowflake, dbt, Confluent publish no icons anyone
may redistribute — is drawn as the concept from `sys/*` with the vendor's mark as
a `badge:` where `logos/*` has one; never a lookalike from another vendor, never
an invented id.
