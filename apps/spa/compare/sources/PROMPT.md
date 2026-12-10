# The prompt each tool's agent got

The pictures on the page are from December 2026. Each tool was drawn by a new agent, told not to look at this system's earlier drawings or the other tools' work. Every agent got the same description of the shop, the same target arrangement and the same rules, plus a short note for its own tool. Paths on the machine they ran on are left out.

---

## The system to draw: "Storefront", a microservices web shop on AWS

Draw two pictures of it.

1. **Landscape**: the systems as single boxes, and how they talk. Title: "Storefront — landscape".
2. **Full detail**: every system opened up to show its parts. Title: "Storefront — full detail".

If the tool can draw both pictures from one model, do that.

### Participants

- **Customer**: a person.
- **Storefront**: a system. "React SPA on S3 behind CloudFront". Its parts:
  - CloudFront: "CDN · edge cache" (AWS CloudFront)
  - React SPA: "S3 static site" (AWS S3)
- **Edge Gateway**: one component on its own, not inside a system. "API Gateway · REST" (AWS API Gateway).
- **Catalog Service**: a system. "Products, browse and search". Tagged public. Its parts:
  - Catalog API: "Lambda · Node 20" (AWS Lambda)
  - Products: "DynamoDB" (AWS DynamoDB)
  - Product Index: "OpenSearch" (AWS OpenSearch)
  - Index Sync: "Lambda · stream consumer" (AWS Lambda)
- **Order Service**: a system. "Cart, checkout, fulfillment". Tagged PCI. Its parts:
  - Orders API: "Lambda · Node 20" (AWS Lambda)
  - Orders: "DynamoDB" (AWS DynamoDB)
  - Fulfillment Queue: "SQS FIFO" (AWS SQS)
  - Fulfillment Worker: "Lambda · batch 10" (AWS Lambda)
- **Account Service**: a system. "Identity and profiles". Tagged PCI. Its parts:
  - Accounts API: "Lambda · Node 20" (AWS Lambda)
  - Accounts DB: "RDS Postgres 16" (AWS RDS)

The public and PCI tags should be visible, for example by colour or a label.

### Connections (from → to, label). "async" means an asynchronous connection; show it differently if the tool can.

Inside Storefront:
- CloudFront → React SPA, "origin"

Inside Catalog Service:
- Catalog API → Products (no label)
- Catalog API → Product Index, "search"
- Products → Index Sync, "product stream" (async)
- Index Sync → Product Index, "reindex"

Inside Order Service:
- Orders API → Orders (no label)
- Orders API → Fulfillment Queue, "enqueue" (async)
- Fulfillment Queue → Fulfillment Worker (async, no label)
- Fulfillment Worker → Orders, "mark shipped"

Inside Account Service:
- Accounts API → Accounts DB (no label)

Between systems:
- Customer → CloudFront, "browses"
- CloudFront → Edge Gateway, "REST /api"
- Edge Gateway → Catalog API, "browse"
- Edge Gateway → Orders API, "checkout"
- Edge Gateway → Accounts API, "profile"
- Orders API → Catalog API, "price check"
- Fulfillment Worker → Catalog API, "decrement stock"
- Orders API → Accounts API, "verify identity"

In the landscape, where systems are single boxes, these become connections between the systems (for example Customer → Storefront "browses", Storefront → Edge Gateway "REST /api", Order Service → Catalog Service for price check and decrement stock). How to merge or label them there is your choice.

---

## The target arrangement (the same for every tool)

Every tool aims for this same arrangement, so the pictures can be compared side by side. Get as close as your tool allows. Where it can't match a detail, get as close as it reasonably can and say so in your log.

### Landscape (top to bottom, roughly 4:3, portrait or landscape both fine)

```
                 [ Customer ]
                      |
                 [ Storefront ]
                      |
                [ Edge Gateway ]
          /           |            \
[ Catalog Service ] [ Order Service ] [ Account Service ]
          ^---------- (price check, decrement stock)
                      (verify identity) ----------^
```

- Customer, Storefront and Edge Gateway in one column down the middle.
- The three services side by side on one row below, in this order: Catalog on the left, Order in the middle, Account on the right.
- Order Service's calls to Catalog and Account run sideways along that row.

### Full detail (between 16:9 and 3:4)

```
                        [ Customer ]
                             |
        +--- Storefront ------------------------+
        |  [ CloudFront ] --origin--> [ React SPA ] |
        +---------------------------------------+
                             |
                      [ Edge Gateway ]
            /                |                 \
+- Catalog Service -+ +- Order Service ---+ +- Account Service -+
| [ Catalog API ]   | | [ Orders API ]    | | [ Accounts API ]  |
| [ Products ]      | | [ Fulfillment Q ] | | [ Accounts DB ]   |
| [ Index Sync ]    | | [ Fulfillment W ] | |                   |
| [ Product Index ] | | [ Orders ]        | |                   |
+-------------------+ +-------------------+ +-------------------+
```

- The same top: Customer, then Storefront (CloudFront and React SPA side by side inside it), then Edge Gateway.
- Below, the three services as three columns side by side, in the same order: Catalog, Order, Account. Each system's parts stack top to bottom inside it, entry point (the API) at the top.
- Gateway calls go down into each service's API. Order Service's calls to Catalog API and Accounts API go sideways between the columns.

---

## Rules for every agent

You are drawing the system above with ONE diagram tool, starting cold, and aiming for the target arrangement. The point is to show how closely each tool can be steered to the same picture, and what it takes.

1. Learn the tool only from its own documentation (named in your tool's note). Write every source file yourself, from scratch.
2. Do not open, list or search earlier diagrams of this system or files made for it, and do not look at the other tools' work.
3. Use any layout control the tool itself offers to match the target: direction (also per container, where supported), layout hints, rows, columns, grids, ordering, spacing values, constraints, positions or coordinates, engine choice. Prefer the tool's own documented, idiomatic way; reach for manual coordinates only if nothing gentler gets there, and say so. Do not edit the rendered output by hand or post-process the picture beyond resizing.
4. Use the tool's own built-in dark theme, and its AWS icons if it has them.
5. Iterate until it matches the target as closely as the tool allows, or until more rounds stop helping. Keep a short log of each render: what you changed and why.
6. Write only inside your own output folder. If a network host is blocked, do not try other hosts for the same thing; note it in your log.
7. Output your source file(s), landscape.png, full.png (dark, readable when shown about 800 px wide; a long side of roughly 1600 to 3200 px is fine), and log.md (tool version, render commands, each round, rough time spent, which layout controls you used, where it differs from the target, and anything the docs did not make clear).
8. Your final message is a short report: files written, version, the render commands, number of rounds, the pixel size of each PNG, which layout controls you used, and a frank paragraph on how close it came to the target (good and bad). Keep it neutral and factual.

---

## Each tool's note

Every note ended with the same line: any layout control the tool offers is allowed (rule 3), to match the target.

### Squinch 0.26.1
Documentation: the Squinch agent skill (`packages/skill`), `docs/SPEC.md` and `README.md`, and nothing else in the repo.
Render: `squinch check <file>`, then `squinch render <file> --view <view> --theme dark --scale 2 -o <name>.png`.

### Archify 3.3.5
Documentation: the Archify skill itself; start with `SKILL.md` and follow it as an agent using the skill would.
Render: `archify finalize architecture …` as the skill describes, then the generated viewer's own Export → PNG, driven by Puppeteer with a dark colour scheme and a viewport about 1600 wide.

### Mermaid 12.4.1 (mermaid-cli 12.2)
Documentation: https://mermaid.js.org and `mmdc --help`.
Render: `mmdc -i <file>.mmd -o <name>.png -t dark -b '#1f2020' --iconPacks @iconify-json/logos --size <px>`. The logos pack has AWS icons such as `logos:aws-lambda`; check that the names you use render.

### D2 0.11.0
Documentation: https://d2lang.com and `d2 --help`.
Icons: AWS icons from https://icons.terrastruct.com, D2's icon site. D2's own fetch of remote icons failed on that machine, so download each one you need and reference the local files.

*Added here, not part of the brief:* the committed `storefront.d2` points at the same icons by URL, so it renders anywhere.
Use only the layout engines that ship free with D2 (ELK and dagre); TALA needs a paid licence.

### Structurizr 2026.10.26
Documentation: https://docs.structurizr.com.
The hosted theme service was offline, so the agent used Structurizr's bundled AWS theme (`amazon-web-services-2023.01`), served locally.
Render: export with `structurizr export -w workspace.dsl -f plantuml/structurizr-dark -o out`, then PlantUML with Graphviz: `plantuml -tpng -Sdpi=<dpi> out/<view>.puml`.

### Python diagrams 0.25.1
Documentation: https://diagrams.mingrammer.com; the installed package source is also fine.
Render: `python <script>.py`.
