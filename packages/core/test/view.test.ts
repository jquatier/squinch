import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { buildModel } from "../src/model/build.js";
import { resolveView } from "../src/view/resolve.js";
import { render, themes, validateSVG } from "../src/index.js";
import { checkLayout } from "./invariants.js";

const pkg = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(pkg, "examples/landscape.squinch"), "utf8");
const { model } = buildModel(src);
const view = (name: string) => model.views.find((v) => v.name === name)!;

describe("visibility resolution + edge lifting", () => {
  it("landscape: top-level cards, person leaf, lifted edges", () => {
    const g = resolveView(model, view("landscape"));
    const kinds = Object.fromEntries(g.nodes.map((n) => [n.path, n.kind]));
    // `person` is its own kind now, not a leaf wearing a person icon: the
    // restyle draws the initiating actor as a filled tile (docs/design).
    expect(kinds).toEqual({ customer: "person", web: "card", orders: "card" });
    expect(g.edges.map((e) => `${e.from}>${e.to}`)).toEqual(["customer>web", "web>orders"]);
    expect(g.edges.every((e) => e.count === 1)).toBe(true); // single constituents keep identity
  });

  it("orders zoom: context earns its card, internals hide, parallels aggregate", () => {
    const g = resolveView(model, view("orders"));
    const kinds = Object.fromEntries(g.nodes.map((n) => [n.path, n.kind]));
    expect(kinds["orders.handlers"]).toBe("card");
    expect(kinds["web"]).toBe("context-card"); // lifted to top level, edge-earned
    expect(kinds["customer"]).toBeUndefined(); // no surviving edge → not context
    const agg = g.edges.filter((e) => e.count > 1);
    expect(agg.map((e) => `${e.from}>${e.to}×${e.count}`).sort()).toEqual([
      "orders.api>orders.handlers×2",
      "orders.handlers>orders.db×2",
    ]);
  });

  it("cards carry taglines, glyphs, preview strips, inherited tags", () => {
    const g = resolveView(model, view("landscape"));
    const webCard = g.nodes.find((n) => n.path === "web")!;
    expect(webCard.tagline).toBe("Customer-facing web experience");
    expect(webCard.glyph).toEqual({ pack: "sys", id: "app-window" });
    expect(webCard.preview.length).toBe(2); // cdn + app icons
    const ordersCard = g.nodes.find((n) => n.path === "orders")!;
    expect(ordersCard.tagline).toBe("4 components");
  });

  it("container tags are inherited by descendants", () => {
    const g = resolveView(model, view("orders"));
    const db = g.nodes.find((n) => n.path === "orders.db")!;
    expect(db.tags).toContain("pci"); // own
    expect(db.tags).toContain("core"); // inherited from orders
  });

  describe("`only` — the view's filter", () => {
    // `scope` is where you stand, `only` is which of that you keep. Before this
    // existed a cross-cutting concern could not be selected at all: `include
    // #pci` adds to a set that already holds it, `highlight` decorates without
    // removing, and an auditor enumerated the complement by id.
    const SRC = `pack aws
system pay "Pay" {
  api   = aws/lambda "API" { tags: #pci }
  vault = aws/dynamodb "Vault" datastore { tags: #pci }
  stats = aws/lambda "Stats"
  api -> vault
  api -> stats
}
system ledger "Ledger" { post = aws/lambda "Post" }
pay.api -> ledger.post "settle"
`;
    const paths = (viewSrc: string) => {
      const { model: m } = buildModel(SRC + viewSrc);
      const v = m.views.find((x) => x.name === "v")!;
      return resolveView(m, v).nodes.map((n) => n.path).sort();
    };

    it("keeps the matches and drops the rest of the interior", () => {
      expect(paths(`view v { scope pay\n only #pci\n}`)).toEqual(
        expect.arrayContaining(["pay.api", "pay.vault"]),
      );
      expect(paths(`view v { scope pay\n only #pci\n}`)).not.toContain("pay.stats");
    });

    it("a filtered-out sibling does not come back as a context card", () => {
      // It lifts to the container we are standing in, so the view would draw a
      // muted card of *itself*. Context is for connections outward only.
      expect(paths(`view v { scope pay\n only #pci\n}`)).not.toContain("pay");
    });

    it("a genuinely outside neighbour still earns its card — the crossing an audit wants", () => {
      expect(paths(`view v { scope pay\n only #pci\n}`)).toContain("ledger");
    });

    it("takes ids as well as tags, so narrowing never means listing the complement", () => {
      expect(paths(`view v { scope pay\n only api, vault\n}`)).not.toContain("pay.stats");
    });

    it("warns rather than silently emptying the diagram", () => {
      const { model: m } = buildModel(`${SRC}view v { scope pay\n only #nope\n}`);
      const ds = resolveView(m, m.views.find((x) => x.name === "v")!).diagnostics;
      expect(ds.some((d) => d.message.includes("#nope"))).toBe(true);
      expect(ds.some((d) => d.message.includes("renders empty"))).toBe(true);
    });
  });

  describe("`detail` — altitude, split out of `include`", () => {
    const SRC = `pack aws
system pay "Pay" { api = aws/lambda "API" }
system ledger "Ledger" { post = aws/lambda "Post" }
pay.api -> ledger.post
`;
    const nodes = (viewSrc: string) => {
      const { model: m } = buildModel(SRC + viewSrc);
      return resolveView(m, m.views.find((x) => x.name === "v")!).nodes;
    };

    it("draws the deep node instead of its top-level card", () => {
      const n = nodes(`view v { scope pay\n detail ledger.post\n}`);
      expect(n.map((x) => x.path)).toContain("ledger.post");
      expect(n.map((x) => x.path)).not.toContain("ledger");
    });

    it("plain `include` no longer does it silently — it says so and names `detail`", () => {
      // include used to mean both "add this" and "…and redraw its whole branch
      // at another altitude". That second meaning is why it could never be
      // redefined to narrow.
      const { model: m } = buildModel(`${SRC}view v { scope pay\n include ledger.post\n}`);
      const d = resolveView(m, m.views.find((x) => x.name === "v")!).diagnostics
        .find((x) => x.message.includes("context card"));
      expect(d?.fix).toContain("detail ledger.post");
    });
  });

  it("native parallel edges stay separate at their own altitude", () => {
    const { model: m } = buildModel(
      `system s "S" {\n a = aws/lambda "A"\n b = aws/dynamodb "B"\n a -> b "read"\n a -> b "write"\n}`,
    );
    const g = resolveView(m, {
      name: "s", scope: "s",
      only: [], include: [], includeStar: false, exclude: [], expand: [], detail: [],
      context: "auto", highlight: [], notes: [],
      layout: { place: [], routes: [] },
      loc: { from: 0, to: 0, line: 1, col: 1 },
    } as any);
    expect(g.edges.length).toBe(2);
    expect(g.edges.map((e) => e.label).sort()).toEqual(["read", "write"]);
  });

  it("route on an ambiguous parallel pair without label errors", async () => {
    const { layoutView } = await import("../src/layout/layout.js");
    const { model: m, ...rest } = buildModel(
      `system s "S" {\n a = aws/lambda "A"\n b = aws/dynamodb "B"\n a -> b "read"\n a -> b "write"\n}\nview s {\n layout { route a -> b from east to west }\n}`,
    );
    const r = await layoutView(m, m.views[0]);
    const err = r.diagnostics.find((d) => d.severity === "error");
    expect(err?.message).toContain("2 edges match");
    expect(err?.fix).toContain("label");
  });

  it("expand inlines children in a frame; edges de-aggregate", async () => {
    const g = resolveView(model, view("orders-detail"));
    // a frame carries its container's mark for the header chip — the first
    // leaf's icon here, since `handlers` never named one
    // the view stands inside `orders`, drawn as its boundary; the opened
    // container nests in it
    expect(g.frames).toEqual([
      { path: "orders", label: "Order Service", icon: { pack: "aws", id: "api-gateway" }, color: undefined },
      { path: "orders.handlers", frame: "orders", label: "API Handlers", icon: { pack: "aws", id: "lambda" } },
    ]);
    const create = g.nodes.find((n) => n.path === "orders.handlers.create")!;
    expect(create.frame).toBe("orders.handlers");
    // internals visible → api edges are native again, no ×2 aggregate
    expect(g.edges.every((e) => e.count === 1)).toBe(true);
    expect(g.edges.some((e) => e.to === "orders.handlers.create")).toBe(true);
    // geometric containment
    const { layoutView } = await import("../src/layout/layout.js");
    const { positioned } = await layoutView(model, view("orders-detail"));
    const f = positioned.frames.find((x) => x.path === "orders.handlers")!;
    for (const child of positioned.nodes.filter((n) => n.frame === f.path)) {
      expect(child.x).toBeGreaterThan(f.x);
      expect(child.y).toBeGreaterThan(f.y);
      expect(child.x + child.w).toBeLessThan(f.x + f.w);
      expect(child.y + child.h).toBeLessThan(f.y + f.h);
    }
  });

  it("exclude wins last and removes subtrees", () => {
    const v = { ...view("orders"), exclude: ["orders.handlers"] };
    const g = resolveView(model, v);
    expect(g.nodes.some((n) => n.path === "orders.handlers")).toBe(false);
    // api's edges into handlers.* now have no visible target → gone
    expect(g.edges.some((e) => e.to.startsWith("orders.handlers"))).toBe(false);
  });
});

describe("microservices example (zoom showcase)", () => {
  const shop = readFileSync(join(pkg, "../../examples/microservices/shop.squinch"), "utf8");
  const built = buildModel(shop);
  const v = (name: string) => built.model.views.find((x) => x.name === name)!;

  it("parses clean", () => {
    expect(built.ok).toBe(true);
  });

  it("landscape collapses every service to a card and aggregates cross-service edges", () => {
    const g = resolveView(built.model, v("landscape"));
    const cards = g.nodes.filter((n) => n.kind === "card").map((n) => n.path).sort();
    expect(cards).toEqual(["accounts", "catalog", "orders", "web"]);
    // price check + decrement stock both lift to orders -> catalog
    // — two things said, so two arrows, each with its own label
    const both = g.edges.filter((e) => e.from === "orders" && e.to === "catalog");
    expect(both.map((e) => e.label)).toEqual(["price check", "decrement stock"]);
    // every service card previews what's inside
    expect(g.nodes.find((n) => n.path === "catalog")!.preview.length).toBe(3);
  });

  it("zooming a service reveals internals and collapses neighbours to context", () => {
    const g = resolveView(built.model, v("catalog"));
    const kinds = Object.fromEntries(g.nodes.map((n) => [n.path, n.kind]));
    expect(kinds["catalog.idx"]).toBe("leaf");
    expect(kinds["catalog.sync"]).toBe("leaf");
    expect(kinds["orders"]).toBe("context-card");
    expect(kinds["gw"]).toBe("context-leaf");
    expect(kinds["accounts"]).toBeUndefined(); // no edge into catalog → not context
  });

  it("suppresses edges between two context nodes", () => {
    const g = resolveView(built.model, v("orders"));
    // gw -> catalog and gw -> accounts are outsider-to-outsider: not this view's business
    expect(g.edges.some((e) => e.from === "gw" && e.to !== "orders.api")).toBe(false);
    expect(g.edges.some((e) => e.from === "gw" && e.to === "orders.api")).toBe(true);
  });
});

describe("auto views (SPEC §5)", () => {
  const SRC = `pack aws
system a "A" {
  x = aws/lambda "X"
  container inner "Inner" { y = aws/s3 "Y" }
}
system b "B" { z = aws/dynamodb "Z" }
a.x -> b.z
view b { title "Custom B" }`;

  it("gives every container a view so zoom always lands somewhere", () => {
    const { model } = buildModel(SRC);
    const byScope = Object.fromEntries(model.views.map((v) => [v.scope, v]));
    expect(Object.keys(byScope).sort()).toEqual(["a", "a.inner", "b"]);
    expect(byScope["a"].auto).toBe(true);
    expect(byScope["a.inner"].auto).toBe(true);
  });

  it("an explicit view customizes the auto one rather than duplicating it", () => {
    const { model } = buildModel(SRC);
    const forB = model.views.filter((v) => v.scope === "b");
    expect(forB).toHaveLength(1);
    expect(forB[0].auto).toBeUndefined();
    expect(forB[0].title).toBe("Custom B");
  });
});

describe("badge on a leaf", () => {
  it("carries the parsed ref into the view graph, and renders it", async () => {
    const doc = `pack aws
system s "S" {
  wh = sys/database "SQL warehouse" { badge: logos/databricks }
  nb = sys/notebook "notebook"
  wh -> nb
}
view v { scope s }`;
    const built = buildModel(doc);
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    const g = resolveView(built.model, built.model.views.find((v) => v.name === "v")!);
    const wh = g.nodes.find((n) => n.path === "s.wh")!;
    expect(wh.badge).toEqual({ pack: "logos", id: "databricks" });
    expect(g.nodes.find((n) => n.path === "s.nb")!.badge).toBeUndefined();

    const r = await render(doc, { theme: "light", view: "v" });
    expect(r.ok).toBe(true);
    // the 22px surface plate at plate-origin+25, and the 14px mark inside it
    expect(r.svg).toMatch(/<rect x="\d+" y="\d+" width="22" height="22" rx="5" fill="#[0-9A-F]+" stroke="#[0-9A-F]+"\/>/);
    expect(r.svg).toMatch(/<use href="#sq-logos-databricks" x="\d+" y="\d+" width="14" height="14"\/>/);
    // the <use> is emitted unconditionally, so the symbol is the real assertion:
    // iconDefs walks a hardcoded field list per node and must include the badge,
    // or a badge-only icon dangles and draws nothing.
    expect(r.svg).toContain(`<symbol id="sq-logos-databricks"`);
    // brand colour from the manifest, not a theme colour
    expect(r.svg).toContain(`color="#FF3621" fill="#FF3621"`);
    expect(validateSVG(r.svg!).ok).toBe(true);
  });

  it("survives the adaptive merge with its brand colour intact", async () => {
    const doc = `pack aws
system s "S" {
  wh = sys/database "SQL warehouse" { badge: logos/databricks }
  nb = sys/notebook "notebook"
  wh -> nb
}
view v { scope s }`;
    // adaptive merges two palettes positionally: the plate's fill/stroke are
    // theme tokens and diverge, the brand colour is identical in both and must
    // survive as a literal rather than being rewritten.
    const ad = await render(doc, { theme: "light", adaptive: true, view: "v" });
    expect(ad.ok, JSON.stringify(ad.diagnostics)).toBe(true);
    expect(ad.svg).toContain("#FF3621");
    expect(validateSVG(ad.svg!).ok).toBe(true);
  });

  it("shares one <symbol> when the badge is also some node's icon", async () => {
    const doc = `pack logos
system s "S" {
  a = logos/databricks "platform"
  b = sys/table "delta" { badge: logos/databricks }
  a -> b
}
view v { scope s }`;
    const r = await render(doc, { theme: "light", view: "v" });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    expect(r.svg!.match(/<symbol id="sq-logos-databricks"/g)!.length).toBe(1);
  });
});

describe("comet edges", () => {
  const doc = (extra = "") => `pack aws
system s "S" {
  a = aws/lambda "A"
  b = aws/lambda "B"
  c = aws/lambda "C"
  a -> b "call" { animate: comet${extra} }
  b -> c "next"
}
view v { scope s }`;

  it("rides a separate dot and leaves the stroke alone", async () => {
    const r = await render(doc(), { theme: "light", view: "v" });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    // the traveller: a circle with an offset-path and a per-edge duration
    expect(r.svg).toMatch(/<circle r="3\.2" fill="[^"]+" opacity="0" style="offset-path:path\('M [^']+'\);animation:sq-comet [\d.]+s linear infinite"\/>/);
    // a tapering tail: ten stacked dashes on the same road, the longest the
    // thinnest, each ending under the head (one shared keyframe, per-edge length)
    const tail = [...r.svg!.matchAll(/<path d="M [^"]+" fill="none" stroke="[^"]+" stroke-width="([\d.]+)" stroke-opacity="0.1" stroke-linecap="round" pathLength="1000" stroke-dasharray="0 ([\d.]+) ([\d.]+) 3000" opacity="0" style="animation:sq-tail [\d.]+s linear infinite"\/>/g)];
    expect(tail.length).toBe(10);
    const widths = tail.map((m) => Number(m[1])), lens = tail.map((m) => Number(m[3]));
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    expect(lens).toEqual([...lens].sort((a, b) => b - a));
    for (const m of tail) expect(Number(m[2]) + Number(m[3])).toBeCloseTo(2000, 1);
    // drawn before the head, so the head sits on top
    expect(r.svg!.indexOf("sq-tail")).toBeLessThan(r.svg!.indexOf("animation:sq-comet"));
    // it lands: a ring at the end of the route, on the comet's own cycle
    const dur = /animation:sq-comet ([\d.]+)s linear infinite"/.exec(r.svg!)![1];
    expect(r.svg).toMatch(new RegExp(`<circle cx="[\\d.]+" cy="[\\d.]+" r="6" fill="none" stroke="[^"]+" stroke-width="1.5" opacity="0" style="transform-box:fill-box;transform-origin:center;animation:sq-land ${dur.replace(".", "\\.")}s linear infinite"/>`));
    // ...and the wire itself carries no animation class
    expect(r.svg).not.toContain(`class="sq-flow"`);
    expect(validateSVG(r.svg!).ok).toBe(true);
  });

  it("is legal on a solid edge — the one animation that needs no pattern", async () => {
    const built = buildModel(doc());
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    // the guard that stops flow/slow/fast on a solid edge must not catch comet
    expect(built.diagnostics.some((d) => d.message.includes("needs a visible pattern"))).toBe(false);
    // and the same edge with `flow` still is caught, so the guard still works
    const flow = buildModel(doc().replace("animate: comet", "animate: flow"));
    expect(flow.diagnostics.some((d) => d.message.includes("needs a visible pattern"))).toBe(true);
  });

  it("defines its keyframe once, inside the reduced-motion gate", async () => {
    const r = await render(doc(), { theme: "light", view: "v" });
    const blocks = [...r.svg!.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
    const owner = blocks.filter((b) => b.includes("@keyframes sq-comet"));
    expect(owner.length).toBe(1);
    // the streak's and the landing ring's keyframes sit behind the same gate
    expect(owner[0]).toContain("@keyframes sq-tail");
    expect(owner[0]).toContain("@keyframes sq-land");
    expect(blocks.filter((b) => b.includes("@keyframes sq-land")).length).toBe(1);
    expect(owner[0].trimStart().startsWith("@media (prefers-reduced-motion: no-preference)")).toBe(true);
    // opacity is a presentation attribute, never CSS: resvg ignores CSS, so a
    // PNG export must not get a dot parked at the path origin.
    expect(r.svg).toContain(`opacity="0" style="offset-path`);
  });

  it("rides the unsplit route, not the hop-broken stroke", async () => {
    // Hop splitting breaks the *stroke* where two edges cross; the traveller
    // has no such problem, so its road is the whole polyline.
    const r = await render(doc(), { theme: "light", view: "v" });
    expect(r.ok).toBe(true);
    const path = /offset-path:path\('([^']+)'\)/.exec(r.svg!)![1];
    expect(path.startsWith("M ")).toBe(true);
    expect(path.split("M").length - 1).toBe(1);
  });

  it("paces by the root of the route's length, so short and long comets look alike", async () => {
    // Constant px/s made a short hop a blink beside a long loop. The trip time
    // grows with sqrt(length) instead: a 4x longer route takes 2x as long.
    const r = await render(doc(), { theme: "light", view: "v" });
    const secs = Number(/animation:sq-comet ([\d.]+)s/.exec(r.svg!)![1]);
    const road = /offset-path:path\('([^']+)'\)/.exec(r.svg!)![1];
    const pts = [...road.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
    // a straight hop here, so the road's first and last points give its length
    const len = Math.hypot(pts.at(-1)!.x - pts[0].x, pts.at(-1)!.y - pts[0].y);
    expect(secs * 0.72).toBeCloseTo(2 * Math.sqrt(len / 300), 1);
  });

  it("keeps the duration byte-identical across platforms", async () => {
    // The duration is float maths that ends up as a *string* in the SVG, and CI
    // byte-compares that string on macOS, Linux and Windows. sqrt is exactly
    // specified by IEEE-754 so the arithmetic agrees; the 2dp round is what
    // stops a long mantissa from ever reaching the output. Assert the shape,
    // not just the value: no exponent, no runaway decimals.
    const r = await render(doc(), { theme: "light", view: "v" });
    const secs = [...r.svg!.matchAll(/animation:sq-(?:comet|tail|land) ([^ ]+)s/g)].map((m) => m[1]);
    // head, ten streak layers and the landing ring all share one cycle
    expect(secs.length).toBe(12);
    expect(new Set(secs).size).toBe(1);
    for (const v of secs) {
      expect(v).toMatch(/^\d+(\.\d{1,2})?$/);
      expect(Number(v)).toBeGreaterThanOrEqual(0.4);
    }
    // and the same source renders the same string twice
    const again = await render(doc(), { theme: "light", view: "v" });
    expect(again.svg).toBe(r.svg);
  });
});

describe("frame headers echo the card (2026-09)", () => {
  const doc = (attrs: string) => `pack aws
system svc "Service" {${attrs}
  api = aws/lambda "API"
  db = aws/dynamodb "DB"
  api -> db
}
view v {
  expand svc
}`;

  it("the frame takes the card's icon rule: authored icon: wins, else the first leaf's", () => {
    const first = buildModel(doc(""));
    expect(resolveView(first.model, first.model.views[0]).frames[0].icon).toEqual({ pack: "aws", id: "lambda" });
    const authored = buildModel(doc(`\n  icon: aws/api-gateway`));
    expect(resolveView(authored.model, authored.model.views[0]).frames[0].icon).toEqual({ pack: "aws", id: "api-gateway" });
  });

  it("draws a 24px chip and the title in ink, and registers an authored icon no leaf uses", async () => {
    const r = await render(doc(`\n  icon: aws/api-gateway`), { view: "v", theme: "light" });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    const svg = r.svg!;
    expect(validateSVG(svg).ok).toBe(true);
    // the symbol exists even though no node draws that icon
    expect(svg).toContain(`<symbol id="sq-aws-api-gateway"`);
    // chip then title, in the frame's padding: chip at (12, 9), title 8 past it
    const frame = /<rect data-path="svc" data-kind="frame" x="(\d+)" y="(\d+)"/.exec(svg)!;
    const fx = Number(frame[1]), fy = Number(frame[2]);
    expect(svg).toContain(`<rect x="${fx + 12}" y="${fy + 9}" width="24" height="24" rx="5"`);
    expect(svg).toMatch(new RegExp(`<text x="${fx + 44}" y="${fy + 26}" font-size="13" font-weight="500" fill="${themes.light.ink}">Service</text>`));
    // the chip carries no data-path: the frame's rect is the dive anchor
    expect((svg.match(/data-path="svc"/g) ?? []).length).toBe(1);
  });
});

describe("expanded frames as edge endpoints (flexibility sweep, 2026-08)", () => {
  const doc = (viewBody: string) => `client = box "Client"
system svc "Service" {
  container workers "Workers" {
    w1 = box "Worker 1"
    w2 = box "Worker 2"
  }
  db = box "DB"
}
client -> svc.workers "jobs"
svc.workers -> svc.db
view v {${viewBody}
}`;

  it("an edge naming an expanded container lifts to its frame and draws", async () => {
    const built = buildModel(doc("\n  scope svc\n  expand workers\n  detail client"));
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    const g = resolveView(built.model, built.model.views.find((v) => v.name === "v")!);
    expect(g.frames).toEqual([
      { path: "svc", label: "Service", icon: { pack: "builtin", id: "box" }, color: undefined },
      { path: "svc.workers", frame: "svc", label: "Workers", icon: { pack: "builtin", id: "box" } },
    ]);
    expect(g.edges.map((e) => `${e.from}>${e.to}`).sort()).toEqual([
      "client>svc.workers",
      "svc.workers>svc.db",
    ]);
    // and the layout actually routes them — two arrowheads in the SVG
    const r = await render(doc("\n  scope svc\n  expand workers\n  detail client"), {
      theme: "light",
      view: "v",
    });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    expect(validateSVG(r.svg!).ok).toBe(true);
    // two edge strokes routed to real coordinates (heads are drawn separately)
    const strokes = r.svg!.match(/<path d="M [^"]+" fill="none" stroke="[^"]+" stroke-width="1.5"\/>/g) ?? [];
    expect(strokes.length).toBe(2);
  });

  it("both endpoints expanded: the edge runs frame border to frame border", async () => {
    const src = `container east "East" {
  e1 = box "E1"
}
container west "West" {
  w1 = box "W1"
}
east <-> west "replication"
view v {
  expand east
  expand west
}`;
    const built = buildModel(src);
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    const g = resolveView(built.model, built.model.views.find((v) => v.name === "v")!);
    expect(g.frames.map((f) => f.path).sort()).toEqual(["east", "west"]);
    expect(g.edges.map((e) => `${e.from}>${e.to}:${e.heads}`)).toEqual(["east>west:both"]);
    const r = await render(src, { theme: "light", view: "v" });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    expect(validateSVG(r.svg!).ok).toBe(true);
  });

  it("context is earned through a frame endpoint, like through a leaf", () => {
    // no `detail client` — the edge into the expanded frame must still pull
    // `client` in as a context card
    const built = buildModel(doc("\n  scope svc\n  expand workers"));
    const g = resolveView(built.model, built.model.views.find((v) => v.name === "v")!);
    expect(g.nodes.find((n) => n.path === "client")?.kind).toBe("context-leaf");
    expect(g.edges.some((e) => e.from === "client" && e.to === "svc.workers")).toBe(true);
  });

  it("a member's edge to its own open frame is internal — dropped without noise", () => {
    const src = `system svc "S" {
  container workers "Workers" {
    w1 = box "W1"
    w2 = box "W2"
  }
  db = box "DB"
}
svc.workers.w1 -> svc.workers
svc.workers -> svc.db
view v {
  scope svc
  expand workers
}`;
    const built = buildModel(src);
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    const g = resolveView(built.model, built.model.views.find((v) => v.name === "v")!);
    expect(g.edges.map((e) => `${e.from}>${e.to}`)).toEqual(["svc.workers>svc.db"]);
    expect(g.diagnostics).toEqual([]);
  });

  it("a frame emptied by exclude neither renders nor catches lifts", () => {
    const built = buildModel(
      doc("\n  scope svc\n  expand workers\n  detail client\n  exclude workers.w1\n  exclude workers.w2"),
    );
    const g = resolveView(built.model, built.model.views.find((v) => v.name === "v")!);
    // no members → no frame, and the edges that would have attached to it go
    // too; only the view's own boundary remains
    expect(g.frames.map((f) => f.path)).toEqual(["svc"]);
    expect(g.edges.map((e) => `${e.from}>${e.to}`)).toEqual([]);
  });

  it("highlight does not crash on a frame endpoint, and the leaf end decides", async () => {
    const src = `client = box "Client" { tags: #hot }
system svc "Service" {
  container workers "Workers" {
    w1 = box "W1"
  }
}
client -> svc.workers "jobs"
view v {
  scope svc
  expand workers
  detail client
  highlight #hot
}`;
    const r = await render(src, { theme: "light", view: "v" });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    expect(validateSVG(r.svg!).ok).toBe(true);
  });
});

describe("expand guardrails (flexibility sweep, 2026-08)", () => {
  const nested = `system east "East" {
  container app "App" {
    web = box "Web"
    db = box "DB"
  }
}
view v {
  expand east
  expand east.app
}`;

  it("nested expand is an error naming the split, not a 0×0 frame", () => {
    const built = buildModel(nested);
    const g = resolveView(built.model, built.model.views.find((v) => v.name === "v")!);
    const err = g.diagnostics.find((d) => d.severity === "error")!;
    expect(err.message).toContain("a view opens one level of depth");
    expect(err.fix).toContain("scope east");
    expect(err.fix).toContain("expand *"); // …and the whole-ladder spelling
    // the outer frame still renders sanely: one frame, inner container a card
    expect(g.frames).toEqual([{ path: "east", label: "East", icon: { pack: "builtin", id: "box" } }]);
    expect(g.nodes.find((n) => n.path === "east.app")?.kind).toBe("card");
  });

  it("nested expand errors regardless of declaration order", () => {
    const flipped = nested.replace("  expand east\n  expand east.app", "  expand east.app\n  expand east");
    const g0 = resolveView(
      buildModel(flipped).model,
      buildModel(flipped).model.views.find((v) => v.name === "v")!,
    );
    expect(g0.diagnostics.some((d) => d.severity === "error" && d.message.includes("one level of depth"))).toBe(true);
  });

  it("expand of something the scope cannot see warns instead of no-opping", () => {
    const src = `system a "A" { x = box "X" }
system b "B" { container inner "Inner" { y = box "Y" } }
view v {
  scope a
  expand b.inner
}`;
    const built = buildModel(src);
    const g = resolveView(built.model, built.model.views.find((v) => v.name === "v")!);
    const warn = g.diagnostics.find((d) => d.message.includes("nothing opens"))!;
    expect(warn.severity).toBe("warning");
    expect(warn.fix).toContain("detail b.inner");
  });

  it("expand of a leaf warns", () => {
    const src = `system a "A" { x = box "X" }
view v {
  scope a
  expand x
}`;
    const built = buildModel(src);
    const g = resolveView(built.model, built.model.views.find((v) => v.name === "v")!);
    expect(g.diagnostics.some((d) => d.message.includes("only containers open"))).toBe(true);
  });
});

describe("expand * (full detail)", () => {
  // The one deliberate ladder: `expand *` opens every visible container to
  // leaf depth, frames nesting as they go, so the whole architecture sits on
  // one page without losing the containment that says what belongs to what.
  const DEEP = `system a "Alpha" {
  x = box "X"
  container inner "Inner" {
    y = box "Y"
    container core "Core" {
      z = box "Z"
    }
    y -> core.z
  }
  x -> inner.y
}
system b "Beta" {
  w = box "W"
}
a.inner.core.z -> b.w "sync"
view full { expand * }
`;
  const built = buildModel(DEEP);
  const full = () => built.model.views.find((v) => v.name === "full")!;

  it("frames form the parent chain and every leaf keeps its immediate frame", () => {
    const g = resolveView(built.model, full());
    expect(g.diagnostics).toEqual([]);
    const byPath = Object.fromEntries(g.frames.map((f) => [f.path, f.frame]));
    expect(byPath).toEqual({ a: undefined, "a.inner": "a", "a.inner.core": "a.inner", b: undefined });
    const frames = Object.fromEntries(g.nodes.map((n) => [n.path, n.frame]));
    expect(frames).toEqual({
      "a.x": "a", "a.inner.y": "a.inner", "a.inner.core.z": "a.inner.core", "b.w": "b",
    });
  });

  it("every in-scope edge is native — full detail de-aggregates everything", () => {
    const g = resolveView(built.model, full());
    expect(g.edges.every((e) => e.count === 1)).toBe(true);
    expect(g.edges.map((e) => `${e.from}>${e.to}`).sort()).toEqual([
      "a.inner.core.z>b.w", "a.inner.y>a.inner.core.z", "a.x>a.inner.y",
    ]);
  });

  it("composes with scope: only that subtree opens", () => {
    const scoped = { ...full(), name: "s", scope: "a" };
    const g = resolveView(built.model, scoped);
    expect(g.frames.map((f) => f.path).sort()).toEqual(["a", "a.inner", "a.inner.core"]);
    expect(g.nodes.some((n) => n.path === "b.w" && n.kind !== "context-card")).toBe(false);
  });

  it("exclude of a mid-tree container removes its subtree and frame", () => {
    const v = { ...full(), exclude: ["a.inner.core"] };
    const g = resolveView(built.model, v);
    expect(g.frames.some((f) => f.path === "a.inner.core")).toBe(false);
    expect(g.nodes.some((n) => n.path === "a.inner.core.z")).toBe(false);
  });

  it("an empty container stays a card rather than a 0×0 frame", () => {
    const src = `system a "A" { x = box "X" }\nsystem hollow "Hollow" {}\nview full { expand * }`;
    const b = buildModel(src);
    const g = resolveView(b.model, b.model.views.find((v) => v.name === "full")!);
    expect(g.frames.map((f) => f.path)).toEqual(["a"]);
    expect(g.nodes.find((n) => n.path === "hollow")?.kind).toBe("card");
  });

  it("redundant explicit expand, and expand * with nothing to open, both warn", () => {
    const b1 = buildModel(`system a "A" { x = box "X" }\nview v { expand *\n expand a }`);
    const g1 = resolveView(b1.model, b1.model.views.find((v) => v.name === "v")!);
    expect(g1.diagnostics.some((d) => d.severity === "warning" && d.message.includes("already opens every container"))).toBe(true);
    const b2 = buildModel(`a = box "A"\nb = box "B"\na -> b\nview v { expand * }`);
    const g2 = resolveView(b2.model, b2.model.views.find((v) => v.name === "v")!);
    expect(g2.diagnostics.some((d) => d.severity === "warning" && d.message.includes("opened nothing"))).toBe(true);
  });

  it("lays out nested: each frame strictly inside its parent, leaves inside their frame", async () => {
    const { layoutView } = await import("../src/layout/layout.js");
    const { positioned, diagnostics } = await layoutView(built.model, full());
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const frameAt = Object.fromEntries(positioned.frames.map((f) => [f.path, f]));
    for (const f of positioned.frames.filter((x) => x.depth > 0)) {
      const parent = frameAt[positioned.frames.find((p) => p.path === f.path)!.path.split(".").slice(0, -1).join(".")]!;
      expect(f.x).toBeGreaterThan(parent.x);
      expect(f.y).toBeGreaterThan(parent.y);
      expect(f.x + f.w).toBeLessThan(parent.x + parent.w);
      expect(f.y + f.h).toBeLessThan(parent.y + parent.h);
    }
    for (const n of positioned.nodes.filter((x) => x.frame)) {
      const f = frameAt[n.frame!]!;
      expect(n.x).toBeGreaterThan(f.x);
      expect(n.y).toBeGreaterThan(f.y);
      expect(n.x + n.w).toBeLessThan(f.x + f.w);
      expect(n.y + n.h).toBeLessThan(f.y + f.h);
    }
  });

  it("renders deterministically, validates, and gates the fill at depth 0", async () => {
    const one = (await render(DEEP, { view: "full" })).svg!;
    const two = (await render(DEEP, { view: "full" })).svg!;
    expect(one).toBe(two);
    validateSVG(one);
    const rects = [...one.matchAll(/<rect data-path="([^"]+)" data-kind="frame"(?: data-depth="(\d+)")?[^>]*fill="([^"]+)"/g)]
      .map(([, path, depth, fill]) => ({ path, depth: depth ? +depth : 0, fill }));
    for (const r of rects) {
      if (r.depth === 0) expect(r.fill, r.path).not.toBe("none");
      else expect(r.fill, r.path).toBe("none");
    }
    expect(rects.some((r) => r.depth > 0)).toBe(true);
  });

  it("only <container-id> keeps the opened interior, not a stranded frame", () => {
    const v = { ...full(), only: ["a.inner"] };
    const g = resolveView(built.model, v);
    // inner and everything beneath it survive; unrelated leaves are gone
    expect(g.nodes.some((n) => n.path === "a.inner.y")).toBe(true);
    expect(g.nodes.some((n) => n.path === "a.inner.core.z")).toBe(true);
    expect(g.nodes.some((n) => n.path === "a.x")).toBe(false);
  });
});

describe("edges between frames and zones that share a declared row", () => {
  // An edge between the interiors of two expanded frames on one row is drawn
  // across the gutter between them, leaf to leaf. The row is what the author
  // asked for: the edge never pulls the frames onto different rows.
  const ROW = `system a "A" {
  x = box "X"
  y = box "Y"
  x -> y
}
system b "B" {
  p = box "P"
  q = box "Q"
  p -> q
}
system c "C" {
  m = box "M"
}
gw = box "GW"
gw -> a.x
gw -> b.p
gw -> c.m
`;

  const lay = async (extra: string, hints: string) => {
    const { layoutView } = await import("../src/layout/layout.js");
    const built = buildModel(`${ROW}${extra}view v {\n expand *\n layout {\n ${hints}\n }\n}`);
    expect(built.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return layoutView(built.model, built.model.views.find((x) => x.name === "v")!);
  };

  it("adjacent frames on one declared row: straight through the gutter, reaching both leaves, row holds", async () => {
    const { positioned, diagnostics } = await lay(`a.x -> b.p "call"\n`, "rows [gw] [a b c]");
    expect(diagnostics.filter((d) => d.severity === "error" || d.severity === "warning")).toEqual([]);
    const [fa, fb] = [positioned.frames.find((f) => f.path === "a")!, positioned.frames.find((f) => f.path === "b")!];
    // the row held: frames overlap vertically
    expect(fa.y < fb.y + fb.h && fb.y < fa.y + fa.h).toBe(true);
    const e = positioned.edges.find((x) => x.from === "a.x" && x.to === "b.p")!;
    expect(e.points.length).toBe(2); // straight
    // the run ends on the leaves themselves, not on the frame walls
    const [nx, np] = [positioned.nodes.find((n) => n.path === "a.x")!, positioned.nodes.find((n) => n.path === "b.p")!];
    expect(Math.min(...e.points.map((p) => p.x))).toBe(nx.x + nx.w);
    expect(Math.max(...e.points.map((p) => p.x))).toBe(np.x);
    // …while the pill stays on the gutter run, between the two frame walls
    expect(e.labelRect).toBeTruthy();
    expect(e.labelRect!.x).toBeGreaterThanOrEqual(fa.x + fa.w);
    expect(e.labelRect!.x + e.labelRect!.w).toBeLessThanOrEqual(fb.x);
    // and the ports moved with the ends, onto the leaf faces
    expect(positioned.ports.filter((p) => p.edge === e.id).map((p) => p.node).sort()).toEqual(["a.x", "b.p"]);
  });

  it("a leaf behind its sibling is still reached; parallel wires into one leaf spread on its face", async () => {
    // b holds p and q side by side, p nearer to a: the straight way from a.x
    // to q runs through p. The wire goes round p and lands on q itself.
    const blocked = await layZones(
      `system a "A" { x = box "X" }\nsystem b "B" { p = box "P"; q = box "Q" }\ngw = box "GW"\ngw -> a.x\ngw -> b.p\ngw -> b.q\na.x -> b.q "into q"\n`,
      "view v {\n expand *\n layout { rows [gw] [a b] }\n}",
    );
    expect(blocked.diagnostics).toEqual([]);
    const [np, nq] = [blocked.positioned.nodes.find((n) => n.path === "b.p")!, blocked.positioned.nodes.find((n) => n.path === "b.q")!];
    expect(np.x).toBeLessThan(nq.x); // the premise: p sits between the wall and q
    const eq = blocked.positioned.edges.find((x) => x.from === "a.x" && x.to === "b.q")!;
    expect(eq.points.length).toBeGreaterThan(2); // it had to turn
    expect(blocked.positioned.ports.filter((p) => p.edge === eq.id).map((p) => p.node).sort()).toEqual(["a.x", "b.q"]);
    // two frames both calling a.x: both reach the leaf, on distinct ports
    const fan = await lay(`b.p -> a.x "one"\nc.m -> a.x "two"\n`, "rows [gw] [b a c]");
    expect(checkLayout(fan.positioned)).toEqual([]);
    const ax = fan.positioned.nodes.find((n) => n.path === "a.x")!;
    const arrivals = fan.positioned.ports.filter((p) => p.node === "a.x" && (p.side === "west" || p.side === "east"));
    expect(arrivals.length).toBe(2);
    for (const p of arrivals) expect(p.x === ax.x || p.x === ax.x + ax.w).toBe(true);
  });

  it("mismatched heights jog in the gutter with stubs ≥ 16", async () => {
    // q sits a row below x, so the anchors differ and the run must jog
    const { positioned, diagnostics } = await lay(`a.x -> b.q "deep call"\n`, "rows [gw] [a b c]");
    expect(diagnostics.filter((d) => d.severity === "error" || d.severity === "warning")).toEqual([]);
    const e = positioned.edges.find((x) => x.from === "a.x" && x.to === "b.q")!;
    expect(e.points.length).toBe(4); // Z through the gutter
    const xs = e.points.map((p) => p.x);
    const stubs = [Math.abs(xs[1] - xs[0]), Math.abs(xs[3] - xs[2])];
    for (const s of stubs) expect(s).toBeGreaterThanOrEqual(16);
  });

  it("a frame between the pair sends the wire below the row", async () => {
    const { positioned, diagnostics } = await lay(`a.x -> c.m "skip"\n`, "rows [gw] [a b c]");
    expect(diagnostics.filter((d) => d.severity === "error" || d.severity === "warning")).toEqual([]);
    const e = positioned.edges.find((x) => x.from === "a.x" && x.to === "c.m")!;
    expect(e.points.length).toBe(4);
    const rowBottom = Math.max(...positioned.frames.map((f) => f.y + f.h));
    // the crossing run sits below every frame on the row
    expect(Math.max(...e.points.map((p) => p.y))).toBeGreaterThan(rowBottom);
  });

  it("parallel edges between one frame pair spread their wall entries", async () => {
    const { positioned } = await lay(`a.x -> b.p "one"\na.y -> b.p "two"\n`, "rows [gw] [a b c]");
    const arrivals = positioned.ports.filter((p) => p.node === "b" || p.node === "a");
    const byWall = new Map<string, number[]>();
    for (const p of arrivals) {
      const k = `${p.node}|${p.side}`;
      byWall.set(k, [...(byWall.get(k) ?? []), p.y]);
    }
    for (const ys of byWall.values())
      for (let i = 0; i < ys.length; i++)
        for (let j = i + 1; j < ys.length; j++)
          expect(Math.abs(ys[i] - ys[j])).toBeGreaterThanOrEqual(16);
  });

  it("an edge naming the frame itself routes from its rect", async () => {
    const { positioned, diagnostics } = await lay(`a -> b "system call"\n`, "rows [gw] [a b c]");
    expect(diagnostics.filter((d) => d.severity === "error" || d.severity === "warning")).toEqual([]);
    const e = positioned.edges.find((x) => x.from === "a" && x.to === "b")!;
    expect(e.points.length).toBeGreaterThanOrEqual(2);
  });

  // Zones share a row on the same terms. They used to be turned away with a
  // warning whose only advice was to stop asking; the first real diagram that
  // banded two namespaces on one row (lookbook 27-k8s) fell apart on it.
  const ZONES = `za = box "ZA"
zb = box "ZB"
w = box "W"
w -> za
w -> zb
za -> zb "cross"
zone z1 "Z1" vpc { contains za }
zone z2 "Z2" vpc { contains zb }
`;
  const layZones = async (src: string, view: string) => {
    const { layoutView } = await import("../src/layout/layout.js");
    const built = buildModel(`${src}${view}`);
    expect(built.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const r = await layoutView(built.model, built.model.views.find((x) => x.name === "v")!);
    const bad = checkLayout(r.positioned, { zoneMembers: new Map(built.model.zones.map((z) => [z.id, z.members])) });
    expect(bad).toEqual([]);
    return r;
  };

  it("an edge between two zones on one row runs leaf to leaf, and the row holds", async () => {
    const { positioned, diagnostics } = await layZones(ZONES, "view v {\n layout { rows [w] [za zb] }\n}");
    expect(diagnostics.filter((d) => d.severity === "error" || d.severity === "warning")).toEqual([]);
    const [z1, z2] = [positioned.zones.find((z) => z.id === "z1")!, positioned.zones.find((z) => z.id === "z2")!];
    // the row held: the zones overlap vertically instead of stacking
    expect(z1.y < z2.y + z2.h && z2.y < z1.y + z1.h).toBe(true);
    const e = positioned.edges.find((x) => x.from === "za" && x.to === "zb")!;
    // the run crosses the gutter between the two zone walls and continues to
    // the leaves; the pill stays between the walls
    const [na, nb] = [positioned.nodes.find((n) => n.path === "za")!, positioned.nodes.find((n) => n.path === "zb")!];
    expect(Math.min(...e.points.map((p) => p.x))).toBe(na.x + na.w);
    expect(Math.max(...e.points.map((p) => p.x))).toBe(nb.x);
    expect(e.labelRect!.x).toBeGreaterThanOrEqual(z1.x + z1.w);
    expect(e.labelRect!.x + e.labelRect!.w).toBeLessThanOrEqual(z2.x);
  });

  it("zone to bare leaf, zone to expanded frame, and a nested zone are all drawn leaf to leaf", async () => {
    // `layZones` holds each to the invariants: every wire ends on the leaf it
    // names and crosses only the walls of what holds its own ends
    const leaf = await layZones(`za = box "ZA"\nb = box "Bare"\nw = box "W"\nw -> za\nw -> b\nza -> b "to leaf"\nzone z1 "Z1" vpc { contains za }\n`, "view v {\n layout { rows [w] [za b] }\n}");
    expect(leaf.diagnostics).toEqual([]);
    const toLeaf = leaf.positioned.edges.find((x) => x.from === "za" && x.to === "b")!;
    expect(toLeaf.points).toHaveLength(2);
    const frame = await layZones(`za = box "ZA"\nsystem f "F" { x = box "X"; y = box "Y"; x -> y }\nw = box "W"\nw -> za\nw -> f.x\nza -> f.y "to frame leaf"\nzone z1 "Z1" vpc { contains za }\n`, "view v {\n expand f\n layout { rows [w] [za f] }\n}");
    expect(frame.diagnostics).toEqual([]);
    expect(frame.positioned.ports.filter((p) => p.edge === frame.positioned.edges.find((x) => x.to === "f.y" && x.from === "za")!.id).map((p) => p.node).sort()).toEqual(["f.y", "za"]);
    const nested = await layZones(`a = box "A"\nb = box "B"\nc = box "C"\nw = box "W"\nw -> a\nw -> c\na -> c "out"\nzone outer "Outer" vpc { contains a, b }\nzone inner "Inner" subnet { contains a }\nzone other "Other" vpc { contains c }\n`, "view v {\n layout { rows [w] [a c] }\n}");
    expect(nested.diagnostics).toEqual([]);
    const e = nested.positioned.edges.find((x) => x.from === "a" && x.to === "c")!;
    // the wire crosses both of a's zone boundaries on its way out, and the
    // pill sits past the outer wall, in the gap between the two outer zones
    const [outer, other] = [nested.positioned.zones.find((z) => z.id === "outer")!, nested.positioned.zones.find((z) => z.id === "other")!];
    expect(e.labelRect!.x).toBeGreaterThanOrEqual(outer.x + outer.w);
    expect(e.labelRect!.x + e.labelRect!.w).toBeLessThanOrEqual(other.x);
  });

  it("a zone between the pair sends the wire below the row, and direction right transposes", async () => {
    const shelf = await layZones(`za = box "ZA"\nm = box "M"\nzb = box "ZB"\nw = box "W"\nw -> za\nw -> m\nw -> zb\nza -> zb "over"\nzone z1 "Z1" vpc { contains za }\nzone z2 "Z2" vpc { contains zb }\n`, "view v {\n layout { rows [w] [za m zb] }\n}");
    const e = shelf.positioned.edges.find((x) => x.from === "za" && x.to === "zb")!;
    const rowBottom = Math.max(...shelf.positioned.zones.map((z) => z.y + z.h));
    expect(Math.max(...e.points.map((p) => p.y))).toBeGreaterThan(rowBottom);
    const right = await layZones(ZONES, "view v {\n layout { direction right; rows [w] [za zb] }\n}");
    const r = right.positioned.edges.find((x) => x.from === "za" && x.to === "zb")!;
    expect(new Set(r.points.map((p) => p.x)).size).toBe(1); // vertical run
  });

  it("labelled gutters widen to the pill; unlabelled stay at density", async () => {
    const labelled = await lay(`a.x -> b.p "a long label to reserve"\n`, "rows [gw] [a b c]");
    const bare = await lay(`a.x -> b.p\n`, "rows [gw] [a b c]");
    const gap = (r: typeof labelled) => {
      const [fa, fb] = [r.positioned.frames.find((f) => f.path === "a")!, r.positioned.frames.find((f) => f.path === "b")!];
      return fb.x - (fa.x + fa.w);
    };
    expect(gap(bare)).toBeLessThan(gap(labelled));
    const e = labelled.positioned.edges.find((x) => x.from === "a.x" && x.to === "b.p")!;
    const rect = e.labelRect!;
    const [fa, fb] = [labelled.positioned.frames.find((f) => f.path === "a")!, labelled.positioned.frames.find((f) => f.path === "b")!];
    // the pill fits inside the gutter, touching neither frame
    expect(rect.x).toBeGreaterThanOrEqual(fa.x + fa.w);
    expect(rect.x + rect.w).toBeLessThanOrEqual(fb.x);
  });

  it("direction right: the same edge between two frames in one declared column", async () => {
    const { positioned, diagnostics } = await lay(`a.x -> b.p "call"\n`, "direction right\n cols [gw] [a b c]");
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const e = positioned.edges.find((x) => x.from === "a.x" && x.to === "b.p");
    expect(e?.points.length).toBeGreaterThanOrEqual(2);
  });

  it("renders deterministically and validates", async () => {
    const src = `${ROW}a.x -> b.p "call"\nview v { expand *\n layout { rows [gw] [a b c] } }`;
    const one = (await render(src, { view: "v" })).svg!;
    const two = (await render(src, { view: "v" })).svg!;
    expect(one).toBe(two);
    validateSVG(one);
  });
});

describe("interior hints: rows/place/cols naming leaves inside an expanded frame", () => {
  // Before this, a hint naming a leaf inside an expanded frame projected onto
  // the frame and stopped: `rows [gw] [app.api] [app.q app.db]` rendered
  // byte-identical to no hint at all, with nothing said. Each probe below
  // asks for an order or rank the layout would not have produced on its own.
  const APP = `system app "App" { api = box "API"; cache = box "Cache"; db = box "DB"; q = box "Queue"; api -> db; api -> cache; api -> q }
gw = box "Gateway"
gw -> app.api
`;
  const layIn = async (src: string, hints: string, expand = "expand app") => {
    const { layoutView } = await import("../src/layout/layout.js");
    const built = buildModel(`${src}view v {\n ${expand}\n layout {\n ${hints}\n }\n}`);
    expect(built.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const r = await layoutView(built.model, built.model.views.find((x) => x.name === "v")!);
    expect(checkLayout(r.positioned, { zoneMembers: new Map(built.model.zones.map((z) => [z.id, z.members])) })).toEqual([]);
    return r;
  };
  const at = (p: Awaited<ReturnType<typeof layIn>>, path: string) => p.positioned.nodes.find((n) => n.path === path)!;
  const clean = (p: Awaited<ReturnType<typeof layIn>>) =>
    expect(p.diagnostics.filter((d) => d.severity === "error" || d.severity === "warning")).toEqual([]);

  it("unhinted: the declared order is the premise (cache db q), so the probes below are discriminating", async () => {
    const r = await layIn(APP, "");
    expect(at(r, "app.cache").x).toBeLessThan(at(r, "app.db").x);
    expect(at(r, "app.db").x).toBeLessThan(at(r, "app.q").x);
    expect(at(r, "app.cache").y).toBe(at(r, "app.q").y);
  });

  it("rows orders a frame's row left to right", async () => {
    const r = await layIn(APP, "rows [gw] [app.api] [app.cache app.q app.db]");
    clean(r);
    expect(at(r, "app.cache").x).toBeLessThan(at(r, "app.q").x);
    expect(at(r, "app.q").x).toBeLessThan(at(r, "app.db").x);
    expect(at(r, "app.cache").y).toBe(at(r, "app.db").y);
  });

  it("place left-of / right-of moves a member beside its target within the row", async () => {
    const r = await layIn(APP, "place app.cache left-of app.q");
    clean(r);
    const [db, cache, q] = [at(r, "app.db"), at(r, "app.cache"), at(r, "app.q")];
    expect(cache.x).toBeLessThan(q.x);
    expect(db.x).toBeLessThan(cache.x); // cache is *immediately* left of q
    expect(cache.y).toBe(q.y);
  });

  it("rows ranks inside the frame: a band below another lands on a lower layer", async () => {
    const r = await layIn(APP, "rows [gw] [app.api] [app.db] [app.cache app.q]");
    clean(r);
    expect(at(r, "app.db").y).toBeLessThan(at(r, "app.cache").y);
    expect(at(r, "app.cache").y).toBe(at(r, "app.q").y);
    expect(at(r, "app.cache").x).toBeLessThan(at(r, "app.q").x);
  });

  it("place below pins a member under its target", async () => {
    const r = await layIn(APP, "place app.q below app.db");
    clean(r);
    expect(at(r, "app.q").y).toBeGreaterThan(at(r, "app.db").y);
  });

  it("direction right transposes the in-layer axis", async () => {
    const r = await layIn(APP, "direction right\n rows [gw] [app.api] [app.cache app.q app.db]");
    clean(r);
    expect(at(r, "app.cache").y).toBeLessThan(at(r, "app.q").y);
    expect(at(r, "app.q").y).toBeLessThan(at(r, "app.db").y);
    expect(at(r, "app.cache").x).toBe(at(r, "app.db").x);
  });

  it("a hint on a deep path orders the nested frame's interior under expand *", async () => {
    const NESTED = `system app "App" {
  api = box "API"
  container data "Data" { db = box "DB"; cache = box "Cache"; q = box "Queue" }
  api -> data.db; api -> data.cache; api -> data.q
}
gw = box "Gateway"
gw -> app.api
`;
    const r = await layIn(NESTED, "rows [gw] [app.api] [app.data.cache app.data.q app.data.db]", "expand *");
    clean(r);
    expect(at(r, "app.data.cache").x).toBeLessThan(at(r, "app.data.q").x);
    expect(at(r, "app.data.q").x).toBeLessThan(at(r, "app.data.db").x);
  });

  it("a frame's entry row (members fed only from outside) follows the hint too", async () => {
    const FED = `system app "App" { a = box "A"; b = box "B"; c = box "C" }
gw = box "Gateway"
gw -> app.a
gw -> app.b
gw -> app.c
`;
    const r = await layIn(FED, "rows [gw] [app.c app.a app.b]");
    clean(r);
    expect(at(r, "app.c").x).toBeLessThan(at(r, "app.a").x);
    expect(at(r, "app.a").x).toBeLessThan(at(r, "app.b").x);
  });

  it("two members on one row with an edge between them: the wire runs straight across, inside the frame", async () => {
    const EDGE = `system app "App" { api = box "API"; cache = box "Cache"; db = box "DB"; db -> cache "warm"; api -> db }
gw = box "Gateway"
gw -> app.api
`;
    const r = await layIn(EDGE, "rows [gw] [app.api] [app.db app.cache]");
    expect(r.diagnostics).toEqual([]);
    const [db, cache] = [at(r, "app.db"), at(r, "app.cache")];
    expect(db.y).toBe(cache.y);
    const e = r.positioned.edges.find((x) => x.from === "app.db" && x.to === "app.cache")!;
    expect(e.points).toEqual([{ x: db.x + db.w, y: e.points[0].y }, { x: cache.x, y: e.points[0].y }]);
    // the gutter between them holds the label
    expect(e.labelRect!.x).toBeGreaterThanOrEqual(db.x + db.w);
    expect(e.labelRect!.x + e.labelRect!.w).toBeLessThanOrEqual(cache.x);
  });

  it("an interior edge that runs up the declared bands is drawn upward", async () => {
    // db answers api, and `rows [app.db] [app.api]` stands db above it: `api
    // -> db` now runs up inside the frame and `db -> api` down, side by side
    const r = await layIn(`${APP}app.db -> app.api "ack"\n`, "rows [gw] [app.db] [app.api]");
    expect(r.diagnostics).toEqual([]);
    expect(at(r, "app.db").y + at(r, "app.db").h).toBeLessThanOrEqual(at(r, "app.api").y);
    const up = r.positioned.edges.find((x) => x.from === "app.api" && x.to === "app.db")!;
    const down = r.positioned.edges.find((x) => x.from === "app.db" && x.to === "app.api")!;
    expect(up.points[0].y).toBeGreaterThan(up.points.at(-1)!.y);
    expect(down.points[0].y).toBeLessThan(down.points.at(-1)!.y);
  });

  it("align between two members of one frame puts them on one axis", async () => {
    // it used to be refused ("does not reach inside"); an axis inside a
    // container is solved like any other
    const r = await layIn(APP, "align app.api app.q");
    expect(r.diagnostics).toEqual([]);
    const mid = (path: string) => at(r, path).x + Math.round(at(r, path).w / 2);
    expect(mid("app.api")).toBe(mid("app.q"));
    // unaligned, api stands over the middle of its three targets instead
    const plain = await layIn(APP, "");
    expect(plain.positioned.nodes.find((n) => n.path === "app.api")!.x).not.toBe(plain.positioned.nodes.find((n) => n.path === "app.q")!.x);
  });

  it("a hint naming only the frame, or only one member, changes nothing", async () => {
    // one member projects onto the frame at the root, exactly as before; the
    // interior pass sees a single named member and its order is the declared one
    const plain = await layIn(APP, "");
    const one = await layIn(APP, "rows [gw] [app.api]");
    clean(one);
    // node *order* moves with the root's own rows handling (gw first), which
    // predates this; the geometry is what must not
    const geometry = (r: typeof plain) => r.positioned.nodes.map((n) => [n.path, n.x, n.y] as const).sort((a, b) => a[0].localeCompare(b[0]));
    expect(geometry(one)).toEqual(geometry(plain));
  });

  // ── the container's own layout block (SPEC §3) ─────────────────────────
  const APP_BLOCK = (block: string) => `system app "App" {
  api = box "API"; cache = box "Cache"; db = box "DB"; q = box "Queue"
  api -> db; api -> cache; api -> q
  layout { ${block} }
}
gw = box "Gateway"
gw -> app.api
`;

  it("a container's layout block orders and ranks its interior wherever the frame is expanded", async () => {
    const r = await layIn(APP_BLOCK("rows [api] [db] [cache q]"), "");
    clean(r);
    expect(at(r, "app.db").y).toBeLessThan(at(r, "app.cache").y);
    expect(at(r, "app.cache").x).toBeLessThan(at(r, "app.q").x);
    expect(at(r, "app.cache").y).toBe(at(r, "app.q").y);
    // and under expand *, where nothing in the view names the interior
    const star = await layIn(APP_BLOCK("rows [api] [db] [cache q]"), "", "expand *");
    clean(star);
    expect(at(star, "app.db").y).toBeLessThan(at(star, "app.cache").y);
  });

  it("the block is the root layout of a view scoped to the container — its auto view included", async () => {
    const { layoutView } = await import("../src/layout/layout.js");
    const built = buildModel(APP_BLOCK("rows [api] [db] [cache q]"));
    const auto = built.model.views.find((v) => v.name === "app")!;
    expect(auto.auto).toBe(true);
    const r = await layoutView(built.model, auto);
    expect(checkLayout(r.positioned)).toEqual([]);
    const y = (p: string) => r.positioned.nodes.find((n) => n.path === p)!.y;
    const x = (p: string) => r.positioned.nodes.find((n) => n.path === p)!.x;
    expect(y("app.db")).toBeLessThan(y("app.cache"));
    expect(x("app.cache")).toBeLessThan(x("app.q"));
    // an explicit scoped view with its own hints replaces the block outright
    const own = buildModel(`${APP_BLOCK("rows [api] [db] [cache q]")}view app { scope app\n layout { rows [api] [q cache] [db] } }\n`);
    const r2 = await layoutView(own.model, own.model.views.find((v) => v.name === "app")!);
    expect(checkLayout(r2.positioned)).toEqual([]);
    const y2 = (p: string) => r2.positioned.nodes.find((n) => n.path === p)!.y;
    const x2 = (p: string) => r2.positioned.nodes.find((n) => n.path === p)!.x;
    expect(y2("app.cache")).toBeLessThan(y2("app.db"));
    expect(x2("app.q")).toBeLessThan(x2("app.cache"));
  });

  it("a view's hints relating two members replace the block for that container; one member does not", async () => {
    // block says cache before q; the view says the opposite and wins whole
    const two = await layIn(APP_BLOCK("rows [api] [db] [cache q]"), "rows [gw] [app.api] [app.q app.cache]");
    clean(two);
    expect(at(two, "app.q").x).toBeLessThan(at(two, "app.cache").x);
    // and db is no longer ranked above them — the block did not merge in
    expect(at(two, "app.db").y).toBe(at(two, "app.cache").y);
    // naming one member ranks the frame from the root and leaves the block in charge inside
    const one = await layIn(APP_BLOCK("rows [api] [db] [cache q]"), "rows [gw] [app.api]");
    clean(one);
    expect(at(one, "app.db").y).toBeLessThan(at(one, "app.cache").y);
    expect(at(one, "app.cache").x).toBeLessThan(at(one, "app.q").x);
  });

  it("a collapsed container's block is dormant, and a hidden member drops from its band silently", async () => {
    const { layoutView } = await import("../src/layout/layout.js");
    const built = buildModel(`${APP_BLOCK("rows [api] [db] [cache q]")}view v { include * }\nview w { expand app\n exclude app.db }\n`);
    for (const name of ["v", "w"]) {
      const r = await layoutView(built.model, built.model.views.find((x) => x.name === name)!);
      expect(r.diagnostics).toEqual([]);
      expect(checkLayout(r.positioned)).toEqual([]);
    }
  });

  it("a block that stacks its rows against one of its own edges is drawn as written", async () => {
    // `rows [db] [api]` with `api -> db`: the block is the author's, and the
    // edge runs upward wherever the frame is opened
    const { layoutView } = await import("../src/layout/layout.js");
    const src = `${APP_BLOCK("rows [db] [api]")}view v { expand app }\n`;
    const built = buildModel(src);
    expect(built.diagnostics).toEqual([]);
    const r = await layoutView(built.model, built.model.views.find((x) => x.name === "v")!);
    expect(r.diagnostics).toEqual([]);
    expect(checkLayout(r.positioned)).toEqual([]);
    const y = (path: string) => r.positioned.nodes.find((n) => n.path === path)!.y;
    expect(y("app.db")).toBeLessThan(y("app.api"));
    const up = r.positioned.edges.find((x) => x.from === "app.api" && x.to === "app.db")!;
    expect(up.points[0].y).toBeGreaterThan(up.points.at(-1)!.y);
  });
});


describe("per-container direction", () => {
  // `direction right` in a container's own layout block: the frame's interior
  // flows its own way inside a view that flows another, and an edge crossing
  // its wall is one wire from leaf to leaf.
  const PIPE = (dir: string, extra = "") => `system pipe "Pipeline" {
  ingest = box "Ingest"; clean = box "Clean"; enrich = box "Enrich"; publish = box "Publish"
  ingest -> clean; clean -> enrich; enrich -> publish
  ${extra}
  layout { direction ${dir} }
}
src = box "Source"
sink = box "Warehouse"
src -> pipe.ingest "raw"
pipe.publish -> sink
`;
  const lay = async (src: string, view: string) => {
    const { layoutView } = await import("../src/layout/layout.js");
    const built = buildModel(src);
    expect(built.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const r = await layoutView(built.model, built.model.views.find((x) => x.name === view)!);
    expect(r.diagnostics.filter((d) => d.severity === "error" || d.severity === "warning")).toEqual([]);
    expect(checkLayout(r.positioned, { zoneMembers: new Map(built.model.zones.map((z) => [z.id, z.members])) })).toEqual([]);
    return r.positioned;
  };
  const node = (p: Awaited<ReturnType<typeof lay>>, path: string) => p.nodes.find((n) => n.path === path)!;

  it("the interior lays out on one baseline, left to right, inside a view that flows down", async () => {
    const p = await lay(`${PIPE("right")}view v { expand pipe\n layout { rows [src] [pipe] [sink] } }\n`, "v");
    const ys = ["ingest", "clean", "enrich", "publish"].map((n) => node(p, `pipe.${n}`).y);
    expect(new Set(ys).size).toBe(1);
    const xs = ["ingest", "clean", "enrich", "publish"].map((n) => node(p, `pipe.${n}`).x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    // the frame is wider than tall, the view still flows down around it
    const frame = p.frames.find((f) => f.path === "pipe")!;
    expect(frame.w).toBeGreaterThan(frame.h);
    expect(node(p, "src").y).toBeLessThan(frame.y);
    expect(node(p, "sink").y).toBeGreaterThan(frame.y + frame.h);
  });

  it("outside edges cross the wall and reach the leaf as one polyline, with a port on the leaf at each end", async () => {
    const p = await lay(`${PIPE("right")}view v { expand pipe\n layout { rows [src] [pipe] [sink] } }\n`, "v");
    const raw = p.edges.find((e) => e.from === "src" && e.to === "pipe.ingest")!;
    const ingest = node(p, "pipe.ingest");
    const end = raw.points[raw.points.length - 1];
    // the arrow ends on the leaf's own wall, not the frame's
    expect(end.x === ingest.x || end.y === ingest.y).toBe(true);
    expect(raw.labelRect).toBeTruthy();
    // one edge, one wire: the model's five edges and nothing else
    expect(p.edges).toHaveLength(5);
    // and its two ports are on the two leaves it names
    expect(p.ports.filter((pt) => pt.edge === raw.id).map((pt) => pt.node).sort()).toEqual(["pipe.ingest", "src"]);
  });

  // A stage with two ways on stands between them, whichever leads further:
  // balance outranks a straight main line (docs/notes/layout-engine.md). An
  // earlier rule kept the stage that "goes on somewhere" on the row and hung
  // the dead-end lookup below it — a dead end pulling less — and it was
  // withdrawn: it made the lopsided pictures the balance rule exists to stop,
  // and it only ever held in one of the two views that draw this pipeline.
  it("a stage that branches stands between its two successors, on the row's line", async () => {
    const src = `system pipe "Pipeline" {
  extract = box "Extract"; validate = box "Validate"; enrich = box "Enrich"; publish = box "Publish"
  catalog = box "Catalog"
  extract -> validate; validate -> enrich; enrich -> catalog "lookup"; enrich -> publish
  layout { direction right }
}
src = box "Source"
sink = box "Warehouse"
src -> pipe.extract
pipe.publish -> sink
view v { expand pipe\n layout { rows [src] [pipe] [sink] } }
`;
    const p = await lay(src, "v");
    const mid = (n: { y: number; h: number }) => n.y + n.h / 2;
    const [extract, validate, enrich, publish, catalog] = ["extract", "validate", "enrich", "publish", "catalog"].map((n) => node(p, `pipe.${n}`));
    // the run up to the branch is one straight line, left to right
    expect(mid(extract)).toBe(mid(validate));
    expect(mid(validate)).toBe(mid(enrich));
    expect(extract.x + extract.w).toBeLessThanOrEqual(validate.x);
    expect(validate.x + validate.w).toBeLessThanOrEqual(enrich.x);
    // and the two branches stand evenly either side of it, in one column
    expect(publish.x).toBe(catalog.x);
    expect(mid(enrich) - mid(publish)).toBe(mid(catalog) - mid(enrich));
    expect(mid(publish)).toBeLessThan(mid(enrich));
  });

  it("a declared direction equal to the enclosing one is a no-op, byte for byte", async () => {
    const a = await lay(`${PIPE("down")}view v { expand pipe }\n`, "v");
    const b = await lay(`${PIPE("down").replace("  layout { direction down }\n", "")}view v { expand pipe }\n`, "v");
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("nests: right inside down inside down, and a wire through a title is drawn on a halo", async () => {
    const src = `system platform "Data Platform" {
  system pipe "Pipeline" {
    ingest = box "Ingest"
    system clean "Clean" { dedupe = box "Dedupe"; validate = box "Validate"; dedupe -> validate
      layout { direction down } }
    enrich = box "Enrich"; publish = box "Publish"
    ingest -> clean.dedupe; clean.validate -> enrich; enrich -> publish
    layout { direction right }
  }
  catalog = box "Catalog"
  pipe.enrich -> catalog "lookup"
}
src = box "Source"
sink = box "Warehouse"
src -> platform.pipe.ingest "raw"
platform.pipe.publish -> sink
view v { expand *\n layout { rows [src] [platform] [sink] } }
`;
    const p = await lay(src, "v");
    const row = ["ingest", "clean", "enrich", "publish"].map((n) =>
      n === "clean" ? p.frames.find((f) => f.path === "platform.pipe.clean")!.x : node(p, `platform.pipe.${n}`).x);
    expect([...row].sort((a, b) => a - b)).toEqual(row);
    expect(node(p, "platform.pipe.clean.dedupe").y).toBeLessThan(node(p, "platform.pipe.clean.validate").y);
    // the raw wire reaches ingest through the title strips of the frames
    // around it; each such title is flagged so the renderer draws it last, on
    // a halo — and only those
    const crossed = p.frames.filter((f) => f.titleCrossed).map((f) => f.path);
    expect(crossed).toContain("platform");
    expect(crossed).not.toContain("platform.pipe.clean");
    const svg = (await render(src, { view: "v", theme: "dark" })).svg!;
    expect(validateSVG(svg).ok).toBe(true);
    expect((svg.match(/data-kind="frame-title"/g) ?? []).length).toBe(crossed.length);
  });

  it("a skip edge, an edge from a row-mate into the frame, a flow and an edge note are all drawn", async () => {
    const src = `${PIPE("right", 'ingest -> enrich "bypass"')}mon = box "Monitor"
mon -> pipe.clean "probes"
zone cloud "Cloud" cloud { contains pipe }
flow load "Load" { src -> pipe.ingest -> pipe.clean -> pipe.enrich -> pipe.publish -> sink }
view v { expand pipe
  show flow load
  note on src -> pipe.ingest "batches hourly"
  layout { rows [src] [pipe mon] [sink] } }
`;
    const p = await lay(src, "v");
    // the row-mate's wire lands on the leaf inside the frame, and the skip
    // edge is drawn beside the hop it skips
    expect(p.ports.filter((pt) => pt.edge === p.edges.find((e) => e.from === "mon")!.id).map((pt) => pt.node).sort()).toEqual(["mon", "pipe.clean"]);
    expect(p.edges.some((e) => e.from === "pipe.ingest" && e.to === "pipe.enrich")).toBe(true);
    expect(p.badges.length).toBeGreaterThan(0);
    expect(p.notes?.length).toBe(1);
    const svg = (await render(src, { view: "v", theme: "dark" })).svg!;
    expect(validateSVG(svg).ok).toBe(true);
  });

  it("a scoped view of a directed container flows its way, and notes on its leaves place", async () => {
    const src = `${PIPE("right")}view pipe { scope pipe\n note above ingest "first"\n note below publish "last" }\n`;
    const p = await lay(src, "pipe");
    const ys = ["ingest", "clean", "enrich", "publish"].map((n) => node(p, `pipe.${n}`).y);
    expect(new Set(ys).size).toBe(1);
    expect(p.notes?.length).toBe(2);
  });

  it("renders deterministically", async () => {
    const src = `${PIPE("right")}view v { expand pipe\n layout { rows [src] [pipe] [sink] } }\n`;
    const a = (await render(src, { view: "v", theme: "dark" })).svg;
    const b = (await render(src, { view: "v", theme: "dark" })).svg;
    expect(a).toBe(b);
  });
});

describe("`preview:` drives the card's shelf (SPEC §3)", () => {
  // One declaration, two altitudes: what the chips show here is what a
  // detailed card's rows will show — the choice is made once, on the container.
  const SRC = (preview = "") => `pack aws
system s "S" {
${preview}
  a = aws/lambda "A"
  container inner "Inner" {
    x = aws/dynamodb "X"
    y = aws/sqs "Y"
  }
  c = aws/sqs "C"
  d = aws/s3 "D"
}
view v { include * }`;
  const card = (preview = "") => {
    const { model } = buildModel(SRC(preview));
    return resolveView(model, model.views.find((v) => v.name === "v")!).nodes.find((n) => n.path === "s")!;
  };

  it("auto: the first three direct children — a nested container is one chip, wearing its card face", () => {
    const c = card();
    expect(c.preview.map((i) => i.id)).toEqual(["lambda", "dynamodb", "sqs"]); // a, inner (→ x's icon), c
    expect(c.more).toBe(1); // d
  });

  it("an explicit list picks the chips, in the author's order, and the count follows", () => {
    const c = card("  preview: [d c]");
    expect(c.preview.map((i) => i.id)).toEqual(["s3", "sqs"]);
    expect(c.more).toBe(2); // a, inner
  });

  it("none draws no strip and counts nothing", () => {
    const c = card("  preview: none");
    expect(c.preview).toEqual([]);
    expect(c.more).toBeUndefined();
  });
});

describe("`preview <path>`: the card drawn detailed (SPEC §5)", () => {
  const SRC = (viewBody: string) => `pack aws
system s "S" {
  description: "The system"
  domain: "team"
  a = aws/lambda "A" { subtitle: "Lambda" }
  container inner "Inner" {
    description: "Inside"
    x = aws/dynamodb "X"
    w = aws/sqs "W"
  }
  c = aws/sqs "C"
  d = aws/s3 "D"
}
system o "O" {
  y = aws/lambda "Y"
  z = aws/sqs "Z"
}
t = aws/lambda "T"
t -> s.a
o.y -> s.c
view v {
${viewBody}
}`;
  const resolved = (viewBody: string) => {
    const { model } = buildModel(SRC(viewBody));
    return resolveView(model, model.views.find((v) => v.name === "v")!);
  };

  it("rows are the previewed children's card faces, and the wire still lands on the card", () => {
    const g = resolved("include *\npreview s");
    const card = g.nodes.find((n) => n.path === "s")!;
    expect(card.kind).toBe("card");
    expect(card.detailed).toBe(true);
    expect(card.rows).toEqual([
      { icon: { pack: "aws", id: "lambda" }, label: "A", subtitle: "Lambda" },      // a leaf: icon, label, subtitle
      { icon: { pack: "aws", id: "dynamodb" }, label: "Inner", subtitle: "Inside" }, // a container: card icon, label, description
      { icon: { pack: "aws", id: "sqs" }, label: "C", subtitle: undefined },
    ]);
    expect(card.more).toBe(1);
    expect(g.edges.some((e) => e.from === "t" && e.to === "s")).toBe(true);
    // the other card is untouched
    expect(g.nodes.find((n) => n.path === "o")!.detailed).toBeUndefined();
  });

  it("`preview *` details every visible card — and never a context card", () => {
    const all = resolved("include *\npreview *");
    expect(all.nodes.filter((n) => n.detailed).map((n) => n.path).sort()).toEqual(["o", "s"]);
    // inside s, `o` is scenery: a muted stand-in earns no rows
    const inside = resolved("scope s\npreview *");
    const ctx = inside.nodes.find((n) => n.path === "o")!;
    expect(ctx.kind).toBe("context-card");
    expect(ctx.detailed).toBeUndefined();
    expect(inside.nodes.find((n) => n.path === "s.inner")!.detailed).toBe(true);
    expect(inside.diagnostics).toEqual([]);
  });

  it("the diagnostics mirror expand's", () => {
    const msgs = (body: string) => resolved(body).diagnostics.map((d) => `${d.severity}: ${d.message}`);
    expect(msgs("include *\npreview s\nexpand s")).toContainEqual(
      expect.stringContaining("error: preview `s` and expand `s` in one view"));
    expect(msgs("include *\npreview t")).toContainEqual(
      expect.stringContaining("warning: preview `t` targets a leaf"));
    expect(msgs("scope s\npreview o")).toContainEqual(
      expect.stringContaining("warning: preview `o` is not among the cards this view shows"));
    expect(msgs("include *\npreview *\npreview s")).toContainEqual(
      expect.stringContaining("warning: `preview *` already details every card"));
    expect(msgs("scope s.inner\npreview *")).toContainEqual(
      expect.stringContaining("warning: `preview *` detailed nothing"));
  });

  it("a card with one thing inside warns: its one row would repeat the card", () => {
    const ONE = (viewBody: string) => {
      const { model } = buildModel(`pack aws
system solo "Solo" {
  only = aws/lambda "Only"
}
system pair "Pair" {
  a = aws/lambda "A"
  b = aws/sqs "B"
}
solo.only -> pair.a
view v {
${viewBody}
}`);
      return resolveView(model, model.views.find((v) => v.name === "v")!).diagnostics;
    };
    const named = ONE("include *\npreview solo");
    expect(named).toHaveLength(1);
    expect(named[0]).toMatchObject({ severity: "warning" });
    expect(named[0].message).toContain("preview `solo`: it holds only `solo.only`");
    expect(named[0].fix).toContain("drop the line");
    // `preview *` names each one-child card it reached, and only those
    const star = ONE("include *\npreview *");
    expect(star).toHaveLength(1);
    expect(star[0].message).toContain("`preview *` details `solo`, which holds only `solo.only`");
    expect(star[0].fix).toContain("`preview` lines instead of `preview *`");
    // a card with two parts previews cleanly
    expect(ONE("include *\npreview pair")).toEqual([]);
  });
});

describe("a native edge summarises what lifts onto its pair", () => {
  const src = `pack aws
person customer "Customer"
system bank "Bank" {
  web = aws/cloudfront "Web"
  app = aws/amplify "App"
  web -> app
}
mail = aws/ses "Mail" external
customer -> bank "Banks using"
customer -> bank.web "Loads from"
customer -> bank.app "Pays using"
bank.app -> mail "Sends with"
mail -> customer "E-mails"
view context { include * }
view inside { scope bank }
view inside-named { scope bank
  include customer, mail }
view opened { include *  expand bank }`;
  const built = buildModel(src);
  const v = (name: string) => built.model.views.find((x) => x.name === name)!;
  const wires = (name: string) =>
    resolveView(built.model, v(name)).edges.map((e) => `${e.from}>${e.to}:${e.label ?? ""}`).sort();

  it("zoomed out, the lifted edges fold into the declared one: its label, no ×2 beside it", () => {
    expect(wires("context")).toEqual([
      "bank>mail:Sends with",
      "customer>bank:Banks using",
      "mail>customer:E-mails",
    ]);
  });

  it("zoomed in, the summary has no visible end and the detail draws", () => {
    expect(wires("inside")).toEqual([
      "bank.app>mail:Sends with",
      "bank.web>bank.app:",
      "customer>bank.app:Pays using",
      "customer>bank.web:Loads from",
    ]);
  });

  it("naming two context neighbours brings back the edge between them, without a warning", () => {
    const g = resolveView(built.model, v("inside-named"));
    expect(g.edges.some((e) => e.from === "mail" && e.to === "customer")).toBe(true);
    expect(g.diagnostics.filter((d) => /changed nothing/.test(d.message))).toEqual([]);
  });

  it("including an interior element that is already drawn still warns", () => {
    const m = buildModel(`pack aws
system s "S" {
  a = aws/lambda "A"
}
view v { scope s
  include s.a }`).model;
    const g = resolveView(m, m.views.find((x) => x.name === "v")!);
    expect(g.diagnostics.some((d) => /changed nothing/.test(d.message))).toBe(true);
  });

  it("with only lifted edges on a pair, each label draws its own arrow", () => {
    const m = buildModel(`pack aws
person c "C"
system s "S" {
  a = aws/lambda "A"
  b = aws/lambda "B"
}
c -> s.a "one"
c -> s.b "two"
view v { include * }`).model;
    const es = resolveView(m, m.views[0]).edges.filter((x) => x.from === "c");
    expect(es.map((e) => [e.to, e.label, e.count])).toEqual([["s", "one", 1], ["s", "two", 1]]);
  });

  it("lifted edges that say the same thing merge into one arrow that says it", () => {
    const m = buildModel(`pack aws
person c "C"
system s "S" {
  a = aws/lambda "A"
  b = aws/lambda "B"
  d = aws/lambda "D"
}
c -> s.a "calls"
c -> s.b "calls"
c -> s.d
view v { include * }`).model;
    const es = resolveView(m, m.views[0]).edges.filter((x) => x.from === "c");
    // nothing draws a count: the shared label stays, and the unlabelled edge
    // joins it rather than drawing a bare wire beside it
    expect(es.map((e) => [e.label, e.count])).toEqual([["calls", 3]]);
  });
});
