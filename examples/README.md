# Examples

Most icons come from [@squinch/pack-aws](../packages/pack-aws) — Amazon's official
Architecture Icons, redistributed verbatim under CC-BY-ND 2.0. Several also draw on
the other packs (**payments/** uses all six); each pack's NOTICE has its terms.

Each subdirectory is a Squinch project. The `.svg` files are committed renders
kept in sync by CI (`squinch render <dir> --check`) — edit the `.squinch` source,
run `squinch render <dir> --sync`, and commit both.

- **orders/** — the canonical service (SPEC §10.1): API Gateway, three handlers,
  DynamoDB with a stream-driven OpenSearch sync. Exercises `rows` and
  `place right-of`.
- **products-api/** — the root README's hero: edge, a service inside a VPC zone,
  and a self-warming index. The smallest project here that shows zones.
- **c4-model/** — the C4 model's own example (c4model.com/example,
  by Simon Brown, CC BY 4.0), redrawn: one model, with its System Context and
  Container diagrams as two views of one diagram, and its Dynamic diagram as
  a `type: sequence` view of one flow. The container view is scoped to the
  system, so in the interactive export the system's card zooms into it.
- **storefront/** — C4-style altitudes (SPEC §10.2): a landscape of system cards,
  a zoomed service view with merged edges and a context card, a `#pci`
  highlight view with notes, and a container frame via `expand`.
- **microservices/** — the zoom showcase, and the source of the zoom animation in
  the root README: a storefront, an edge gateway, and three services
  (catalog with OpenSearch, orders with an async fulfillment queue, accounts).
  The landscape shows service cards; each service view opens its internals while
  neighbours collapse to context cards; cross-service calls keep their labels
  zoomed out.
- **payments/** — card payments across three clouds, drawn with every icon
  pack: Cloudflare and Stripe (`logos`), a Kubernetes ingress and deployment
  (`k8s`), the payment service on GKE (`gcp`), compliance on Azure (`azure`),
  settlement on AWS (`aws`). The money runs down the page and the reporting
  goes out to the side: `route … from east` sends audit and key calls out of
  the side of each box, past its row-mates and through the service's frame
  and the Google Cloud boundary — two of them out of one side.
- **checkout/** — a checkout's round trip, drawn so that motion carries
  meaning: a `fast` dotted spine, an event sent to the bus as `packets` and
  fanning out to three consumers at three cadences (`fast`, `slow`, `flow`), and
  two `comet`s riding long loops home.
- **notifications/** — a small notification pipeline whose motion says what
  each edge carries: `packets` into the queue, a `slow` dashed archive job, and a `comet`
  for the push to the customer.
- **assistant/** — a support assistant on a language model, drawn almost
  entirely with `logos` marks: the chat app and its agent (Next.js, Keycloak,
  LangChain), retrieval over the help centre (Postgres, Hugging Face
  embeddings, Qdrant), a gateway that routes each request to Claude or to a
  Llama model on Ollama, and an evaluation loop (MLflow, PyTorch) that trains
  the self-hosted model overnight. `sys/api` and `sys/worker` fill in what no
  vendor draws, and the legend keys the one colour: where conversations are
  kept.

For deliberately awkward cases — dense meshes, long labels, deep nesting,
coplanar rows — see the [lookbook](../lookbook/) instead. These are meant to
look like diagrams you would actually ship.
