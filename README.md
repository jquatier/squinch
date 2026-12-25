<p align="center">
  <img src="docs/assets/mark-stack.svg" alt="Squinch — AI-Native Architecture Diagrams" width="190">
</p>

# squinch

<p align="center">
  <a href="https://github.com/jquatier/squinch/actions/workflows/ci.yml"><img src="https://github.com/jquatier/squinch/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="Apache-2.0"></a>
  <img src="https://img.shields.io/badge/status-pre--alpha-orange" alt="Pre-alpha">
  <img src="https://img.shields.io/badge/platforms-macOS%20%7C%20Linux%20%7C%20Windows-informational" alt="macOS, Linux and Windows">
  <img src="https://img.shields.io/badge/node-%E2%89%A522-brightgreen" alt="Node 22 or newer">
  <a href="https://www.npmjs.com/package/squinch"><img src="https://img.shields.io/npm/v/squinch" alt="npm"></a>
  <a href="https://github.com/hesreallyhim/awesome-claude-code"><img src="https://awesome.re/mentioned-badge.svg" alt="Mentioned in Awesome Claude Code"></a>
  <!-- npm downloads badge: uncomment once shields.io has indexed download stats
       (renders "package not found or too new" in red for a freshly published package).
  <a href="https://www.npmjs.com/package/squinch"><img src="https://img.shields.io/npm/dw/squinch" alt="npm downloads"></a>
  -->
</p>

> *squinch (n.) — the corner arch that lets a round dome sit on a square room; the
> piece of architecture that makes mismatched structures fit together.*

<p align="center">
  <a href="https://squinch.cc/">squinch.cc</a> ·
  <a href="https://squinch.cc/playground/">Playground</a> ·
  <a href="https://squinch.cc/lookbook/">Lookbook</a> ·
  <a href="https://squinch.cc/install/">Install</a>
</p>

**Your AI coding agent already knows the architecture — now it can draw it.**
Squinch is a skill for AI coding agents: describe the system in a paragraph and
the agent writes a small, readable model that renders as a clean, professional
diagram — real cloud icons, layout you steer without placing a box, and
altitudes you can zoom through, from the whole landscape down to one service's
internals.

## Quickstart

```bash
npm i -g squinch     # or npx squinch <cmd>
squinch skill        # teach your agent the language
```

Then ask for a diagram in plain language. The agent does the rest — writes
the model, checks it, fixes what the checker flags, and renders it as SVG,
PNG or the interactive HTML you can zoom through. Works with any agent; details and
the other surfaces are in [Install](#install).

## From description to diagram

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/prompt-dark.gif">
    <img src="docs/assets/prompt-light.gif"
         alt="A paragraph is typed into a prompt box — describing a products API on AWS where shoppers hit CloudFront, then an ALB and a Fargate service inside the prod-main VPC, reading a DynamoDB table and searching an OpenSearch index kept current by a Lambda on the table's stream. A status line reads Thinking, then Using squinch skill, then Finalizing diagram. The box shrinks to a caption and the finished diagram rises underneath it, every element from the sentence drawn with its real vendor icon."
         width="900">
  </picture>
  <br>
  <em>One paragraph in, a diagram out — the agent writes the model, Squinch
  renders it.</em>
</p>

Hand your coding agent the bundled
[skill](packages/skill) and describe the system in a paragraph. It writes the
`.squinch` model, `squinch check` tells it what is wrong in terms it can act on,
and `squinch render` produces the diagram as SVG, PNG or interactive HTML —
deterministic, reviewable in a pull request, and living in git beside the code
it describes. The diagram above is
[examples/products-api](examples/products-api); its source is
[further down this page](#from-source-to-diagram), and CI holds the two
together.

## Zoom into any system

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/zoom-dark.gif">
    <img src="docs/assets/zoom-light.gif"
         alt="On a landscape of five systems, clicking the Catalog Service card opens it into its own internals — API, products table, search index and stream sync, with the product stream animating between table and index — while the gateway and order service stay as muted context. The breadcrumb closes it again, and clicking Account Service opens that one the same way. Finally the view cuts to full detail: all four systems open at once as labelled frames on one page, the cross-service calls routed between them, before the breadcrumb returns to the landscape."
         width="900">
  </picture>
  <br>
  <em>Click a system to go inside it, the breadcrumb to come back up. Any
  system opens — the altitude is a property of the model, not a second
  diagram. And when you want everything at once, <code>expand&nbsp;*</code>
  opens all of them on one page.</em>
</p>

**C4-style zoom, from one model.** The altitudes are derived, never drawn twice:
a collapsed system is a card previewing what is inside; opening it shows the
internals while the neighbours it talks to stay on screen as muted context; and
edges that crossed the boundary re-anchor themselves and keep their labels,
merging only where they say the same thing. Nothing is duplicated, so nothing can
drift — see [examples/microservices](examples/microservices) for the source.

## The C4 model, in Squinch

Here is the [C4 model's own example](https://c4model.com/example), the
Internet Banking System, as one Squinch model. Its System Context diagram and
its Container diagram are the same diagram at two altitudes, so in the
interactive export clicking the Internet Banking System card zooms into its
containers, and the breadcrumb zooms back out. A third view draws its Dynamic
diagram as a sequence, from the same relationships. The source
is [examples/c4-model](examples/c4-model). The original example and the C4
model are by Simon Brown, and the example is used under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="examples/c4-model/c4-model.context.dark.svg">
    <img alt="System Context diagram: the Personal Banking Customer views account balances and makes payments using the Internet Banking System, which sends e-mails to customers using Amazon Web Services Simple Email Service and gets bank account information from and makes payments using the Core Banking System; the e-mail service sends e-mails to the customer." src="examples/c4-model/c4-model.context.light.svg" width="640">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="examples/c4-model/c4-model.containers.dark.svg">
    <img alt="Container diagram: inside the Internet Banking System, Static Content delivers the UI, the UI makes JSON/HTTP API requests to the Backend, and the Backend reads and writes the Statement Store and the Database. The customer, the e-mail service and the Core Banking System sit around it, and the e-mail service sends e-mails to the customer." src="examples/c4-model/c4-model.containers.light.svg" width="820">
  </picture>
</p>

How the C4 abstractions map onto Squinch:

| C4 | Squinch |
| --- | --- |
| Person | `person customer "Personal Banking Customer"` |
| Software system | `system banking "Internet Banking System" { … }`, drawn as a card; one you don't break down is a single element marked `external` |
| Container | an element inside the system, with its technology as `subtitle:` |
| Relationship | `ui -> backend "Makes API requests to" { subtitle: "JSON/HTTP" }`, the technology drawn as a quieter line under the label; one declared on the system itself labels the arrow zoomed out |
| System Context diagram | `view context { include * }` |
| Container diagram | `view containers { scope banking  include customer, email }`, the view the system's card zooms into; naming the customer and the e-mail system keeps the e-mail between them |

The customer's relationship is stated at both altitudes, as in C4: one edge
to the system, which the System Context view draws with its label, and the
two edges into its containers, which fold into that one when zoomed out.
Both views say `show descriptions`, so each element's description draws
inside its box, as C4 writes it. Zoomed in, the system draws as a boundary
around its containers, with the people and systems it talks to outside it,
as C4 draws it.

## Tables and fields

A table, collection or topic can carry its schema. Write a `fields { }` block
inside the leaf, one field per line: a name, the type as your store spells it,
then free words for keys and constraints, and an optional quoted caption.

```squinch
container db "Orders DB" {
  orders = sys/table "orders" datastore {
    fields {
      id           uuid           pk
      customer_id  uuid           fk ref customers.id
      gate         text           nullable "null = all gates"
      total        numeric(10,2)
    }
  }
}
```

- **Markers are your vocabulary, not the language's.** `pk`, `fk`, `nullable`,
  `unique`, `hash`, `sort`, `ttl`, `index gsi1` — any word draws as a chip, so
  Postgres, DynamoDB, MongoDB and Kafka all fit. A composite key is `pk` on
  each of its columns.
- **`ref <path>`** names the column or table a field points at. It is text on
  the row; the relationship itself is an edge between the two tables.
- **Relationships are marked on that edge**, when you know how many rows take
  part: `from:` and `to:`, one word per end, drawn as crow's-foot marks.

  ```squinch
  orders      -> customers "customer_id" { from: many        to: one }
  orders      -> coupons   "coupon_id"   { from: many        to: zero-or-one }  // nullable key
  order_items -> orders    "order_id"    { from: one-or-many to: exactly-one }
  products    -- tags                    { from: many        to: many }
  ```

  `one` and `many` say nothing about optionality; `exactly-one`,
  `zero-or-one`, `one-or-many` and `zero-or-many` state it. Both ends or
  neither, between two tables, on a plain `->` or `--` edge.
- **Fields draw where the table's container is open.** A view scoped to the
  database (`view db { scope shop.db }`) shows every field. Wherever the
  database is expanded (`expand db`, `expand *`) each table shows a compact
  list: the first six, or the ones its `preview: [id status]` names. A table
  at the top level shows them when the view says `preview <table>`.
- **The landscape never changes.** A collapsed card looks the same with or
  without fields, and `preview: none` keeps a table plain everywhere but its
  own database view.

`squinch check` warns when fields are written that no view can draw. The full
rules are in [docs/SPEC.md](docs/SPEC.md); the lookbook's
[Fields case](lookbook/cases/43-fields.squinch) shows all three placements, and
the [Relationships case](lookbook/cases/44-relationships.squinch) all six marks.

## Features

- **LLMs write it fluently.** Give your coding agent the bundled
  [skill](packages/skill) and ask for a diagram of your system. The language was
  designed for agents to author rather than retrofitted for them, so what comes
  back is a correct diagram, not one you have to redraw.
- **1,519 real vendor icons.** AWS, Azure, Google Cloud, Kubernetes and product logos, not
  grey boxes with labels on them.
- **Auto-layout that gets it right, and lets you overrule it.** Good diagrams
  with no hints at all; when you disagree, steer it with `rows`,
  `place right-of`, `align` and explicit edge routing — relative hints, never
  pixel coordinates.
- **Many diagrams from one description.** A landscape view, a per-service view,
  a filtered view for an audit — all from the same source, so they cannot
  disagree with each other. Tag things `#pci` and get a view that dims
  everything else.
- **Click into any system.** C4-style altitudes from a single model, so there's
  no second diagram to keep in sync.
- **Deployment boundaries drawn properly.** VPCs, subnets, cloud and on-prem
  zones — nested, tinted by kind, with the boundary label straddling the border
  where you expect it.
- **Trace a request through the system.** Declare a flow and its steps are
  numbered along the edges in order — and in the interactive export you can
  walk it one hop at a time.
- **Exports to SVG, PNG, or one interactive HTML file.** SVG drops straight
  into a README (including a single file that follows the reader's light or
  dark mode); the HTML carries every view with click-to-zoom and presentation
  mode, and needs no server, no internet and nothing installed by whoever you
  send it to.
- **A real VS Code extension.** Autocomplete, live errors with one-click fixes,
  and a preview that updates as you type.
- **Reviewable in a pull request.** The source is a handful of readable lines,
  so a reviewer sees the change itself — and `squinch diff` spells it out:
  "edge added: checkout → fraud", not a thousand lines of changed path data.
- **Generated in CI, source kept in git.** The `.squinch` file lives next to the
  code it describes, and a ready-made GitHub Action re-renders on every push —
  failing the build when a committed diagram has drifted, so the picture in your
  README is never stale.
- **Light and dark.** Dark is designed, not inverted — and one `--adaptive`
  file can carry both, switching with the reader's `prefers-color-scheme`.

## Install

The agent skill is the front door — one command, then ask your agent for a
diagram:

```bash
npx squinch skill
```

That writes `.agents/skills/` in your project (plus `.claude/skills/` when it
detects Claude Code); `--global` does the same under your home directory, and
`--print` emits the skill — `SKILL.md` and its `references/` — as one stream
for any other harness. macOS, Linux and Windows, on
Node ≥ 22.

The other surfaces, each its own one-liner:

- **The CLI** — `npm i -g squinch` (or run everything through
  `npx squinch <cmd>`), and the first render is two commands:
  `squinch init my-diagrams`, then `squinch render my-diagrams --sync`.
  Once a day it asks the npm registry whether a newer version exists and
  says so on stderr after a successful command (and tells you when the
  installed skill was written by a different squinch); `SQUINCH_NO_UPDATE_CHECK=1`
  turns both off, and `CI` already does.
- **The Claude Code plugin** — the same skill without touching your repo:
  `/plugin marketplace add jquatier/squinch`, then
  `/plugin install squinch@squinch`. Updates arrive with the plugin instead
  of living in your tree.
- **The Codex plugin** — the same directory, packaged as an
  [Agent Plugin](https://agent-plugins.org): `codex plugin marketplace add
  jquatier/squinch`, then `codex plugin add squinch@squinch`. Cursor, Copilot
  and Kiro read the same manifest.
- **The VS Code extension** — download `squinch-vscode-<version>.vsix` from
  [Releases](https://github.com/jquatier/squinch/releases) and
  `code --install-extension` it. The same file installs in Cursor, Windsurf
  and VSCodium.
- **CI** — `uses: jquatier/squinch/.github/actions/squinch-check@main` fails
  the build when a committed SVG is stale;
  [`squinch-diff`](.github/actions/squinch-diff) comments what changed,
  architecturally, on the PR. Pin the `version` input: rendering is
  deterministic *per tool version*, so a floating `latest` can change your
  goldens on someone else's release day.
A path can be a single file or a directory — a directory is one project, and
its files share a namespace.

| Command | |
| --- | --- |
| `check` | parse + lint; `--format json` for agents |
| `render` | `--view`, `--theme`, `--adaptive`, `--sync`, `--check`; `-o out.png` rasterizes (`--scale`, `--width`, `--background` for the flatten colour), `-o out.html` exports the interactive viewer |
| `diff` | semantic model diff — `--base <ref>`, `--format markdown`, `--fail-on structural\|any` for CI |
| `icons search` | find an icon id across installed packs |
| `init` | scaffold a starter project |
| `skill` | install the agent skill |
| `watch` | re-render on change |

## From source to diagram

The whole file — structure first, then a separate `view` that says how to draw
it. No coordinates anywhere: the boundary says what is inside the VPC, and the
layout falls out of the graph.

<!--
  This block is Squinch, not Kotlin — it is fenced as `kotlin` only to get syntax
  colour on GitHub. Linguist has no `squinch` grammar, so a ```squinch fence renders
  flat grey; Kotlin's tokeniser happens to fit this DSL almost exactly (it gets every
  // comment and quoted string right, and picks out `->`), so we borrow it. Nothing
  here is valid Kotlin. Swap the fence back to `squinch` if Linguist ever ships a
  grammar — packages/vscode/syntaxes/squinch.tmLanguage.json is the one to submit.
-->

```kotlin
// A products API on AWS: edge, a service in a VPC, a self-warming index.
pack aws

person shopper "Shopper"

cdn = aws/cloudfront "CloudFront" { subtitle: "edge cache" }

alb = aws/elb     "Application Load Balancer" { subtitle: "internet-facing" }
app = aws/fargate "Products API" {
  subtitle: "Fargate · ECS"
  description: "ECS on Fargate, private subnets across two AZs"
}

db      = aws/dynamodb   "Products Table" datastore {
  subtitle: "DynamoDB · on-demand"
  description: "Single-table design, on-demand capacity"
}
indexer = aws/lambda     "Stream Indexer" { subtitle: "Lambda · Node 20" }
search  = aws/opensearch "Search Index" datastore { subtitle: "OpenSearch 2.x" }

shopper -> cdn "api.example.com"
cdn -> alb "/products/*"
alb -> app
app -> db     "read / write"
app -> search "search products"

// A stream needs a consumer — this is what keeps the index in step.
db ~> indexer "DynamoDB stream"
indexer -> search "index updates"

zone vpc "VPC prod-main" vpc {
  contains alb, app
  icon: aws/vpc
  label: bottom-right   // clear of the edge arriving at the top
}

view products {
  title "Products API — edge to index"
  legend {
    -> "Request"
    ~> "Change stream"
  }
  layout {
    // `alb` names the VPC's rank — one member is enough to place a zone.
    rows [shopper cdn] [alb] [db indexer search]
  }
}
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/products-api/products-api.products.dark.svg">
  <img alt="Products API — CloudFront to an ALB and a Fargate service in a VPC, reading from a DynamoDB table whose stream feeds an OpenSearch index" src="examples/products-api/products-api.products.light.svg">
</picture>

## Why

Auto-layout tools give you no recourse when the picture comes out wrong: add a node
and everything reshuffles, edges cross, and your only option is to accept it. Manual
tools give you control but an un-diffable file. Squinch takes the third path —
excellent auto-layout by default, plus *relative* hints (never pixel coordinates)
that both humans and LLMs can reason about:

- **`rows [api] [create get search]`** — pin ranks and their order
- **`place sync right-of db`** — relative placement, no geometry
- **`align get db`** — put two nodes on a shared axis
- **`route create -> files from east`** — pick the side an edge leaves (or enters, with `to`), through every frame around it

Three tiers, in the order you reach for them: auto-layout underneath, relative
placement on top of it (`rows`, `cols`, `place`, `align`), explicit edge routing
last (`route`, `channel`). A system can carry its own `layout { }` for its interior,
and that arrangement follows it into every view that opens it. Delete every hint and
the diagram still renders well.

Hints that contradict each other are **check-time errors, never silently
dropped** — a dropped hint strands the agent loop, a named conflict gets fixed
in one iteration:

```
conflict.squinch:9:5  error: contradictory place hints: `s.a` vs `s.b` reference each other
  remove one of the two place statements
```

## What it can draw

Every picture below is a committed render from [lookbook/](lookbook/) or
[examples/](examples/), rebuilt
and byte-compared on every push — so none of them can quietly stop being true.

<table>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="lookbook/out/17-zones.landscape.dark.svg">
  <img alt="Deployment boundaries" src="lookbook/out/17-zones.landscape.light.svg" width="100%">
</picture>
<b>Deployment boundaries</b><br>
<code>zone</code> — cloud, VPC, on-prem, nested, each kind-tinted, with chips that straddle the border
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="examples/checkout/checkout.round-trip.dark.svg">
  <img alt="A checkout round trip: the order runs from shopper to API to orders, its event fans out, and the receipt and tracking update loop back to the shopper" src="examples/checkout/checkout.round-trip.light.svg" width="100%">
</picture>
<b>Motion that carries meaning</b><br>
The order runs down a <code>fast</code> dotted spine, its event fans out as <code>packets</code> to consumers at <code>fast</code>, <code>slow</code> and <code>flow</code>, and the receipt and tracking update ride long loops home as <code>comet</code>s — CSS keyframes animating right here in this README
</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="lookbook/out/18-flows.shop.dark.svg">
  <img alt="Numbered flows" src="lookbook/out/18-flows.shop.light.svg" width="100%">
</picture>
<b>Numbered flows</b><br>
<code>flow</code> declares a request path; <code>show flow</code> badges the steps in order along the edges
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="lookbook/out/16-legend-titleblock.pay.dark.svg">
  <img alt="Legend and titleblock" src="lookbook/out/16-legend-titleblock.pay.light.svg" width="100%">
</picture>
<b>Legend and titleblock</b><br>
<code>legend { }</code> says what the marks mean in your words, and each view shows the entries it draws; <code>titleblock</code> is drafting-style metadata
</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="lookbook/out/22-channel.bussed.dark.svg">
  <img alt="Channel trunks" src="lookbook/out/22-channel.bussed.light.svg" width="100%">
</picture>
<b>Channel trunks</b><br>
<code>channel a, b, c -&gt; db</code> collapses many converging edges into one trunk instead of a fan
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="lookbook/out/14-sidecar-routes.app.dark.svg">
  <img alt="Edge routing" src="lookbook/out/14-sidecar-routes.app.light.svg" width="100%">
</picture>
<b>Edge routing</b><br>
<code>place</code> puts the sidecar beside its owner, and the edge between them runs straight across
</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="lookbook/out/21-logos.landscape.dark.svg">
  <img alt="Beyond the clouds" src="lookbook/out/21-logos.landscape.light.svg" width="100%">
</picture>
<b>Beyond the clouds</b><br>
<code>pack logos</code> for the non-cloud half of a stack, plated and tinted; lifted edges keep their labels zoomed out
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="lookbook/out/20-align-hops.s.dark.svg">
  <img alt="Craft details" src="lookbook/out/20-align-hops.s.light.svg" width="100%">
</picture>
<b>Craft details</b><br>
<code>align</code> snaps nodes onto one axis, and crossing edges hop rather than blur into a junction
</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="lookbook/out/10-highlight-notes.pci.dark.svg">
  <img alt="Tag lenses and notes" src="lookbook/out/10-highlight-notes.pci.light.svg" width="100%">
</picture>
<b>Tag lenses and notes</b><br>
<code>highlight #pci</code> dims everything off-topic; notes anchor to the node they are about
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="lookbook/out/30-badges.lakehouse.dark.svg">
  <img alt="Vendor badges on generic marks" src="lookbook/out/30-badges.lakehouse.light.svg" width="100%">
</picture>
<b>Vendors with no icon pack</b><br>
<code>badge: logos/databricks</code> marks a generic <code>sys/*</code> concept as someone's platform — the licence-clean way to draw a vendor that ships no redistributable icons
</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="lookbook/out/34-view-axes.audit.dark.svg">
  <img alt="An audit view: only the PCI-tagged systems survive, with the untagged caller reduced to a muted context card" src="lookbook/out/34-view-axes.audit.light.svg" width="100%">
</picture>
<b>The audit view</b><br>
<code>only #pci</code> keeps the tagged slice and drops the rest — a view <code>scope</code> could never name, because tags cut across systems. The untagged caller survives only as a muted context card: the assessor sees the entry point, drawn as periphery
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="lookbook/out/33-card-shelf.landscape.dark.svg">
  <img alt="Card anatomy: a system card with its own icon, a domain chip on the shelf, and a +N overflow count" src="lookbook/out/33-card-shelf.landscape.light.svg" width="100%">
</picture>
<b>Cards that carry their metadata</b><br>
<code>icon:</code> gives a system its own mark, <code>domain:</code> stamps the shelf, and past three children the preview truncates to <code>+N</code>
</td>
</tr>
</table>

Also in the language: `cols` to pin the other axis, `datastore` / `external`
node kinds, descriptions, and container nesting. Async edges (`~>`) are dashed
and animate at a constant speed — CSS keyframes, never script. Full grammar in
[docs/SPEC.md](docs/SPEC.md).

## Written by agents, and tested that way

The claim on the tin is that an LLM can write this fluently. That is a testable
claim, so it gets tested.

Errors are built for the agent loop, not just for humans: every diagnostic
carries a location, the problem, and a likely fix, with did-you-mean suggestions
for unknown icons, views and identifiers. `squinch check --format json` emits
exactly the same information a person sees.
[`SKILL.md`](packages/skill/skills/squinch/SKILL.md), with the `references/`
beside it, is the whole contract an
agent needs — `npx squinch skill` installs it for every skills-compatible agent
(or paste it into whatever your harness calls context), then ask for a diagram
in plain language; [the package README](packages/skill/) has the details.

The **gauntlet** is the acceptance test: forty-five architecture prompts —
forty-four in plain language and one that hands the agent a real repository — each solved *cold* by a fresh agent given only SKILL.md
(with its `references/`) and the CLI —
no examples, no human layout fixes, no coaching. A deterministic scorer checks
the structure, icons, tags and views of every solution, and CI regression-tests
the whole corpus on every push.

The agents are kept genuinely cold, and physically so: each one runs in a
sandbox holding nothing but SKILL.md and its `references/`, its prompt and a `squinch` binary (and,
for the repository prompt, that repository at a pinned commit), with
this repository unreachable from inside — no examples, no docs, no engine
source, and no previous answers to copy. Every prompt is re-run from scratch as
the language grows, and the bar rises with it — the corpus has gone
10 → 16 → 20 → 29 → 33 → 35 → 37 → 38 → 39 → 41 → 42 → 43 → 45 prompts as
zones, flows, tag lenses, channels, more packs, the positional-tag grammar,
large-system prompts, database tables, a real repository, table schemas and
relationships, context sections, backdrops, edge subtitles and printed
descriptions landed.

The committed corpus scores **45/45** with zero human layout fixes. Every round is
written up in [gauntlet/README.md](gauntlet/README.md) — what was asked, how it
was run, and what came back.

## Deterministic by construction

The same source, packs, and theme always produce **byte-identical SVG** — text is
measured from a bundled metrics table, never from the environment, and CI
byte-compares the goldens on macOS, Linux and Windows, so the guarantee holds
across platforms and not just across runs. That makes committed renders a
workflow rather than a liability:

```bash
squinch render diagrams/ --sync    # write SVGs for every view × theme, each stamped with the version that drew it
squinch render diagrams/ --check   # CI gate: fail if a committed SVG is stale
```

Commit the source *and* the render. Reviewers see the picture in the diff; CI makes
sure it never drifts from the source. Every SVG names the squinch that drew it
(`data-squinch` on the root), so a stale render always says which version to
compare against; `--check` compares the picture and ignores the stamp, so a tool
upgrade only fails it when the picture actually changed. (Add
`.github/actions/squinch-check` to your workflow to enforce it.)

And when the picture changes, `squinch diff` says what changed in the
architecture's own vocabulary, not in path data:

```console
$ squinch diff diagrams/ --base main
structural
  + node      cache "Hot Cache" (aws/elasticache)
  + edge      app -> cache "session reads"

2 structural, 0 cosmetic
```

Structural changes are new boxes and arrows; cosmetic ones are labels,
descriptions and styling. `--format json | markdown` and
`--fail-on structural` are built in, so a PR comment or a "no architecture
changes slipped in" gate is one CLI call, not a parser.

### One file that follows the reader's theme

Embedding a diagram somewhere you don't control the background — a docs site, a
wiki, an internal portal — usually means shipping two files and a `<picture>`.
`--adaptive` folds both palettes into one SVG and lets `prefers-color-scheme`
pick:

```bash
squinch render diagrams/ --view landscape --adaptive -o architecture.svg
```

The light theme stays in the presentation attributes and the dark one rides in a
`@media` block, so anything that ignores CSS — including the resvg rasterizer
behind PNG export — still draws the light theme correctly rather than nothing.
It costs under 2% over a single render, versus two whole files. Still no
script: a stylesheet is not code.

## Themes

Two, and dark is designed rather than inverted — not a palette flipped through
a filter. The same two nodes, both ways:

<table>
<tr>
<th align="center"><code>light</code></th>
<th align="center"><code>dark</code></th>
</tr>
<tr>
<td align="center"><img alt="The same two-node diagram in the Light theme" src="lookbook/out/01-minimal.tiny.light.svg" width="180"></td>
<td align="center"><img alt="The same two-node diagram in the Dark theme" src="lookbook/out/01-minimal.tiny.dark.svg" width="180"></td>
</tr>
</table>

`--adaptive` folds the pair into one file behind `prefers-color-scheme`, so an
embedded diagram follows the reader's OS without you picking a side.

Behind either theme you can set a backdrop: `background aurora` at the top of
a file, beside `theme`, picks one of 36 named backgrounds (soft colour, skies,
grids, line work, patterns, the Squinch mark), drawn behind every view. They
come out the same on every platform, work in light, dark and `--adaptive`, and
never carry meaning: cards stay opaque on top. The playground's picker shows
them all. This is not the CLI's `--background`,
which is the colour a PNG is flattened onto.

The [lookbook](lookbook/) renders 47 deliberately awkward cases — dense meshes,
long labels, deep nesting, coplanar rows — to 134 committed SVGs across the
themes, and CI fails if any of them changes unintentionally.

## Icons

**1,519 marks across six packs**, five chosen because they can be
redistributed and one shipped on Google's stated purpose for it:

| Pack | Count | Terms |
| --- | --- | --- |
| [`pack-aws`](packages/pack-aws) | 316 | CC-BY-ND 2.0 — the same basis AWS uses for its own PlantUML icons |
| [`pack-azure`](packages/pack-azure) | 636 | Microsoft's icon terms: copy and distribute **for architecture diagrams, training and documentation** |
| [`pack-logos`](packages/pack-logos) | 283 | CC0, from [Simple Icons](https://simpleicons.org) — the non-cloud half of a stack |
| [`pack-sys`](packages/pack-sys) | 200 | ISC, from [Lucide](https://lucide.dev) — the generic set: servers, hardware, network gear, shapes, data/ML and commerce concepts |
| [`pack-k8s`](packages/pack-k8s) | 39 | Apache-2.0 / CC-BY-4.0 — the official [Kubernetes community icons](https://github.com/kubernetes/community/tree/main/icons), published to standardize cluster diagrams |
| [`pack-gcp`](packages/pack-gcp) | 45 | Google's [icon library](https://cloud.google.com/icons), published "for your diagrams, technical documentation, and more" — no redistribution grant; see its NOTICE for the footing |

```console
$ squinch icons search factory
azure/data-factories
sys/factory  (or sys/onprem, sys/plant)
```

Aliases collapse onto the canonical id, so the word you reach for usually works
— `gear`, `cube`, `db`, `rack`, `firewall`, `vault`, `cron` all land somewhere
sensible. `sys/*` is the generic half, for everything no cloud vendor draws. A
`pack` statement is optional for every installed pack — it validates the name
at check time and documents what the file draws from, but nothing gates on it;
it becomes load-bearing when local packs (`pack corp from "./icons"`) land.

Two constraints travel to you, not just to us. The **cloud** artwork must not be
modified — not recoloured, not reshaped, not run through an SVG optimizer;
Squinch applies all theme treatment at render time and never touches the asset.
And Azure's grant is narrower than an open-source licence: it covers
architecture diagrams, training and documentation, and does not travel to other
uses. Lucide's ISC and Simple Icons' CC0 carry no such limits, though those are
shipped verbatim too so `npm run fetch` can pick up upstream fixes without
re-applying local edits. Each pack's NOTICE has the details.

Google Cloud is the exception to "chosen because they can be redistributed".
Google publishes its icons for diagrams and documentation and says nothing
about redistributing them; draw.io, `diagrams`, Iconify and the PlantUML sprite
libraries have shipped them for years without objection, and `pack-gcp` stands
on the same footing, stated in full in its NOTICE. It ships Google's *current*
icon system — 19 core-product marks and 26 category glyphs, every other product
resolving to its category's glyph by Google's own design — and not the 216
legacy per-service icons, which Google says "should not be used as of 2026".

## Editor support and a playground

The **VS Code extension** is a real language server — completions that know
which block you're in, live diagnostics with quick fixes, hover, document
symbols, and a preview pane that re-renders as you type.

The **playground** is the app in the zoom animation above: click a system to
dive into it, walk a flow one hop at a time, ⌘K to search 1,519 icons, and
full-screen the declared views as a presentation deck. It lives at
[squinch.cc/playground](https://squinch.cc/playground/) — nothing you draw
leaves your browser — or run it locally with `pnpm --filter @squinch/spa dev`.

And that zooming travels. `render -o diagram.html` writes **one self-contained
file** carrying every view, both palettes and the viewer itself — click into a
system, walk a flow, present it full-screen, all from a file you can email or
drop on a static host:

```bash
squinch render diagrams/ -o architecture.html
```

It fetches nothing, and the entry view is inline, so a reader with JavaScript
disabled still sees a diagram. That export is the *one* artifact allowed to
carry a script, and it is a separate class rather than a loophole: the SVGs
inside it are byte-for-byte what `render -o x.svg` produces, the viewer is
their sibling and never their content, and a test asserts nothing executable
survives removing the two `<script>` elements
([docs/notes/html-export.md](docs/notes/html-export.md)). Exported `.svg` never
contains script, full stop.

## Docs

- [DSL specification (v0 draft)](docs/SPEC.md)
- [Design language](docs/DESIGN.md)
- [Engineering constraints](docs/ENGINEERING.md) — performance budgets, verification, and what is deliberately not built
- [Engineering notes](docs/notes/) — decisions with their rejected alternatives
- [Examples](examples/) and the [lookbook](lookbook/)
- [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md) · [Icon notices](NOTICE)

## Acknowledgments

Squinch's model/view approach builds on the ideas of the
[C4 model](https://c4model.com) for visualizing software architecture.

## License

Squinch itself is [Apache-2.0](LICENSE). The bundled icon artwork is **not** —
each pack is redistributed verbatim under its own terms, and that credit
travels with anything that serves the artwork (the playground carries it under
"icon credits"):

| Pack | Attribution | Terms |
| --- | --- | --- |
| [`pack-aws`](packages/pack-aws) | Amazon Web Services — [AWS Architecture Icons](https://aws.amazon.com/architecture/icons/) | [CC-BY-ND 2.0](packages/pack-aws/NOTICE) — attribution required, no derivatives |
| [`pack-azure`](packages/pack-azure) | Microsoft — [Azure Architecture Icons](https://learn.microsoft.com/en-us/azure/architecture/icons/) | [Microsoft's icon terms](packages/pack-azure/NOTICE) — architecture diagrams, training and documentation only |
| [`pack-k8s`](packages/pack-k8s) | © the Kubernetes Authors — [community icons](https://github.com/kubernetes/community/tree/main/icons) | [Apache-2.0 or CC-BY-4.0](packages/pack-k8s/NOTICE) — attribution required |
| [`pack-gcp`](packages/pack-gcp) | Google — [Google Cloud icon library](https://cloud.google.com/icons) | [No published grant](packages/pack-gcp/NOTICE) — architecture diagrams and documentation, the purpose Google publishes them for |
| [`pack-logos`](packages/pack-logos) | [Simple Icons](https://simpleicons.org) | [CC0-1.0](packages/pack-logos/NOTICE) — the marks remain their owners' trademarks |
| [`pack-sys`](packages/pack-sys) | [Lucide](https://lucide.dev), portions from Feather | [ISC](packages/pack-sys/NOTICE) (Feather portions MIT) |

Kubernetes and the Kubernetes logo are trademarks of The Linux Foundation;
Google Cloud and its product names are trademarks of Google LLC; brand marks
in `pack-logos` belong to their respective owners. Use throughout
is nominative — identifying the thing a diagram depicts — and implies no
endorsement or affiliation. Each pack's NOTICE carries the full text and
records the fetch-time treatments applied.
