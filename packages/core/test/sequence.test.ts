// The sequence view type (`type sequence`, docs/notes/view-types.md): the
// attribute and what it asks of a view, the drawing, and every surface that
// has to know a view is not an architecture drawing — zoom, the view bar,
// diff and the HTML export.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { buildProject, renderProject, diffProjects, exportHTML } from "../src/index.js";
import { navViews, viewForPath, hop, crumbs, viewBar } from "../src/view/navigate.js";
import { VIEW_TYPES, VIEW_TYPE_SPECS } from "../src/view/types.js";
import { validateSVG } from "../src/render/validate.js";

const pkg = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXAMPLE = readFileSync(join(pkg, "examples/sequence.squinch"), "utf8");

const MODEL = `person customer "Customer"
system shop "Shop" {
  web = sys/app-window "Web"
  api = sys/code "API"
  bus = sys/code "Bus"
  web -> api "calls"
  api ~> bus "emits"
}
customer -> shop.web "browses"
flow buy "Buying" { customer -> shop.web -> shop.api }
flow look "Looking" { customer -> shop.web }
`;
const build = (views: string) => buildProject([{ name: "t.squinch", src: MODEL + views }]);
const diags = (views: string) =>
  build(views).diagnostics.map((d) => `${d.severity}: ${d.message}${d.fix ? ` | ${d.fix}` : ""}`);
const errors = (views: string) => diags(views).filter((d) => d.startsWith("error"));
const warnings = (views: string) => diags(views).filter((d) => d.startsWith("warning"));

describe("`type` on a view", () => {
  it("is architecture unless written", () => {
    const b = build(`view a { include * }`);
    expect(b.ok).toBe(true);
    expect(b.model.views.every((v) => v.type === "architecture")).toBe(true);
  });

  it("takes every registered type, and the registry describes each one", () => {
    expect(VIEW_TYPES).toEqual(["architecture", "sequence"]);
    for (const t of VIEW_TYPES) expect(VIEW_TYPE_SPECS[t].summary.length).toBeGreaterThan(10);
    const b = build(`view a {\n  type architecture\n}\nview s {\n  type sequence\n  show flow buy\n}`);
    expect(b.diagnostics).toEqual([]);
    expect(b.model.views.find((v) => v.name === "a")!.type).toBe("architecture");
    expect(b.model.views.find((v) => v.name === "s")!.type).toBe("sequence");
  });

  it("refuses an unknown type with a did-you-mean, or the list", () => {
    expect(errors(`view s {\n  type sequnce\n  show flow buy\n}`)).toEqual([
      "error: unknown view type `sequnce` | did you mean `sequence`?",
    ]);
    const [far] = errors(`view s {\n  type gantt\n}`);
    expect(far).toMatch(/^error: unknown view type `gantt` \| one of: `architecture` — .*; `sequence` — /);
  });

  it("refuses a C4 level, naming the construct that draws it", () => {
    for (const level of ["container", "Components", "dynamic", "system-context", "landscape"]) {
      const [e] = errors(`view s {\n  type ${level}\n}`);
      expect(e, level).toMatch(new RegExp(`^error: \`type ${level}\` names a C4 level, and a view's type is a drawing \\| `));
    }
    expect(errors(`view s {\n  type dynamic\n}`)[0]).toContain("`type sequence` with `show flow <id>`");
  });

  it("leaves `deployment` free for a drawing of its own, and never reads the object prototype", () => {
    expect(errors(`view s {\n  type deployment\n}`)).toEqual([
      expect.stringMatching(/^error: unknown view type `deployment` \| one of: `architecture`/),
    ]);
    for (const word of ["constructor", "toString", "__proto__"])
      expect(errors(`view s {\n  type ${word}\n}`)[0], word).toMatch(/^error: unknown view type/);
  });

  it("never lets a registered type and a refused C4 word overlap", async () => {
    const { C4_LEVELS } = await import("../src/view/types.js");
    for (const t of VIEW_TYPES) expect(C4_LEVELS.has(t), t).toBe(false);
  });

  it("asks for the word, not a string", () => {
    expect(errors(`view s {\n  type "sequence"\n  show flow buy\n}`)).toEqual([
      "error: `type \"sequence\"` — a view type is a word, not a string | drop the quotes: `type sequence`",
    ]);
  });

  it("writes the statement back out when a statement is written as an attribute", () => {
    expect(errors(`view a {\n  title: "Shop"\n}`)).toEqual([
      "error: `title:` — a view's settings are statements, not attributes | drop the colon: `title \"Shop\"`",
    ]);
  });

  it("refuses every `key:` — a view takes no attribute — and `type` twice, so a misspelt type never renders as another drawing", () => {
    expect(errors(`view a {\n  type: sequence\n  show flow buy\n}`)).toEqual([
      "error: `type:` — a view's settings are statements, not attributes | drop the colon: `type sequence`",
    ]);
    expect(errors(`view a {\n  kind: sequence\n}`)).toEqual([
      "error: `kind:` — a view's settings are statements, not attributes | which drawing a view is is `type architecture | sequence`; everything else it says is a statement — `title`, `scope`, `show flow`, …",
    ]);
    expect(errors(`view a {\n  typ: sequence\n}`)[0]).toContain("did you mean `type sequence`?");
    expect(errors(`view a {\n  description: "x"\n}`)[0]).toContain("a view's prose is `about`");
    expect(errors(`view a {\n  direction: right\n}`)).toEqual([
      "error: `direction:` — a view's settings are statements, not attributes | drop the colon and put it in the view's layout block: `layout { direction right }`",
    ]);
    expect(errors(`view s {\n  type architecture\n  type sequence\n  show flow buy\n}`)).toEqual([
      "error: `type` appears twice in this view | keep one `type` line",
    ]);
  });
});

describe("a sequence view's flow", () => {
  it("is required, and the fix lists the flows", () => {
    expect(errors(`view s {\n  type sequence\n}`)).toEqual([
      "error: a sequence view draws one flow, and `s` shows none | add `show flow <id>` — one of: buy, look",
    ]);
  });

  it("names the only flow when there is one, and says to declare one when there is none", () => {
    const one = buildProject([{ name: "t", src: MODEL.replace(/flow look.*\n/, "") + `view s {\n  type sequence\n}` }]);
    expect(one.diagnostics.map((d) => d.fix)).toEqual(["add `show flow buy`"]);
    const none = buildProject([{ name: "t", src: MODEL.replace(/flow .*\n/g, "") + `view s {\n  type sequence\n}` }]);
    expect(none.diagnostics[0].fix).toMatch(/^declare the flow at the top level/);
  });

  it("says nothing more when the flow it names does not resolve", () => {
    expect(errors(`view s {\n  type sequence\n  show flow nope\n}`)).toEqual([
      expect.stringMatching(/^error: unknown flow `nope`/),
    ]);
  });

  it("is one per view: an error where the view is its flow, a warning (no longer silent) elsewhere", () => {
    expect(errors(`view s {\n  type sequence\n  show flow buy\n  show flow look\n}`)).toEqual([
      "error: `show flow look` is the second flow in this view — a view shows one | keep one `show flow` line, and draw `look` in a view of its own",
    ]);
    const arch = build(`view a {\n  show flow buy\n  show flow look\n}`);
    expect(arch.ok).toBe(true);
    expect(warnings(`view a {\n  show flow buy\n  show flow look\n}`)).toEqual([
      expect.stringMatching(/^warning: `show flow look` is the second flow in this view — a view shows one \| keep one `show flow` line — this one wins today/),
    ]);
    expect(arch.model.views.find((v) => v.name === "a")!.showFlow).toBe("look");
  });

  it("can't be empty: the view says so at its `show flow`, and nothing crashes", async () => {
    const src = MODEL + `flow none "Nothing" { }\nview s {\n  type sequence\n  show flow none\n}`;
    const b = buildProject([{ name: "t", src }]);
    expect(b.diagnostics.filter((d) => d.severity === "error").map((d) => d.message)).toEqual([
      "flow `none` has no steps, so a sequence view has nothing to draw",
    ]);
    const r = await renderProject([{ name: "t", src }], { view: "s" });
    expect(r.ok).toBe(false);
  });
});

describe("what a sequence view does not draw", () => {
  it("warns on each statement it ignores, at the statement, with its fix", () => {
    const b = build(`view s {
  type sequence
  show flow buy
  scope shop
  only #x
  include *
  exclude shop.bus
  expand shop
  detail shop.api
  preview shop
  context off
  highlight #x
  color #x red
  note top-right "hi"
  layout { rows [web] }
  show descriptions
}`);
    const ws = b.diagnostics.filter((d) => d.severity === "warning");
    const words = ws.map((d) => /^`([^`]+)` has no effect in a sequence view$/.exec(d.message)?.[1]);
    expect(words).toEqual([
      "scope", "only", "include", "exclude", "expand", "detail", "preview", "context",
      "highlight", "color", "note", "layout", "show descriptions",
    ]);
    for (const w of ws) expect(w.fix, w.message).toBeTruthy();
    // each at its own line, not the view's
    expect(new Set(ws.map((w) => w.loc.line)).size).toBe(ws.length);
    // and none of them reaches navigation as an altitude
    expect(b.model.views.find((v) => v.name === "s")!.scope).toBeUndefined();
  });

  it("is silent on what it draws", () => {
    expect(diags(`view s {
  type sequence
  show flow buy
  title "Buying"
  about "In order."
  theme light
  titleblock { version: "1" }
  legend {
    -> "Request"
  }
}`)).toEqual([]);
  });

  it("can't take a container's name — that is the container's own view", () => {
    expect(errors(`view shop {\n  type sequence\n  show flow buy\n}`)).toEqual([
      "error: a sequence view can't take the name `shop` — it is the container's own view | name it for what it shows, `shop-sequence` say; `view shop` is the drawing a reader zooms into",
    ]);
  });

  it("leaves the container's auto view in place, so zoom still lands on boxes", () => {
    const b = build(`view buying {\n  type sequence\n  show flow buy\n}`);
    expect(b.model.views.find((v) => v.auto && v.scope === "shop")).toBeDefined();
  });
});

describe("the sequence drawing", () => {
  const files = [{ name: "sequence.squinch", src: EXAMPLE }];

  it("renders, valid, with one head per participant and one arrow per step", async () => {
    const r = await renderProject(files, { view: "place-sequence", theme: "light" });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    expect(validateSVG(r.svg!).error).toBeUndefined();
    const flow = buildProject(files).model.flows.find((f) => f.id === "place")!;
    const parts = new Set(flow.steps.flatMap((s) => [s.from, s.to]));
    const heads = [...r.svg!.matchAll(/<g data-path="([^"]+)" data-kind="(?:person|leaf)"/g)].map((m) => m[1]);
    expect(new Set(heads)).toEqual(parts);
    expect(heads.length).toBe(parts.size);
    expect(r.svg!.match(/data-kind="step"/g)).toHaveLength(flow.steps.length);
    expect(r.flow).toEqual({ label: "Placing an order", steps: flow.steps.length });
  });

  it("draws a step's own label over its arrow, and the edge's where the step has none", async () => {
    const r = await renderProject(files, { view: "place-sequence", theme: "light" });
    // the last hop is labelled for itself in the example; its edge says "order confirmed"
    expect(r.svg).toContain("Confirmation to the shopper");
    expect(r.svg).not.toContain("order confirmed");
    expect(r.svg).toContain("authorize card");
  });

  it("titles itself with the flow's label, and sets `about` and the authored legend", async () => {
    const r = await renderProject(files, { view: "place-sequence", theme: "light" });
    expect(r.svg).toContain(">Placing an order<");
    expect(r.svg).toContain("Payment is authorized before the order is written.");
    for (const l of ["Request", "Event"]) expect(r.svg).toContain(`>${l}<`);
    expect(r.svg).toMatch(/>Someone else(&#39;|&apos;|')s system</);
  });

  it("wraps a person's long name onto a second line, as any head does", async () => {
    const long = "Personal Banking Customer";
    const src = MODEL.replace('person customer "Customer"', `person customer "${long}"`) +
      `view s { type sequence\n show flow buy }`;
    const r = await renderProject([{ name: "s", src }], { view: "s", theme: "light" });
    expect(r.ok).toBe(true);
    const head = r.svg!.match(/<g data-path="customer" data-kind="person"[\s\S]*?<\/g>\n?(?=<g|<\/g)/)?.[0] ?? "";
    const words = [...head.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).join(" ");
    expect(words).toBe(long);
    expect(head.match(/<text /g)!.length).toBe(2);
  });

  it("draws what the flow's edges say: both heads on `<->`, none on `--`, an edge's hue and style", async () => {
    const src = `system s "S" {
  a = sys/code "A"
  b = sys/code "B"
  c = sys/code "C"
  d = sys/code "D"
  b <-> a "sync"
  a -- c "shares"
  a -> d "dots" { style: dotted, color: red }
}
flow f { s.a -> s.b -> s.a -> s.c }
flow g { s.a -> s.d }
view q {
  type sequence
  show flow f
  legend { <-> "Both ways"  -- "Shared" }
}
view r {
  type sequence
  show flow g
}`;
    const r = await renderProject([{ name: "t", src }], { view: "q", theme: "light" });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    const steps = [...r.svg!.matchAll(/<g data-kind="step" data-step="(\d+)">([\s\S]*?)<\/g>\n?(?=<g data-kind="step"|<\/g>|$)/g)];
    const heads = (n: number) => (steps[n - 1][2].match(/<path [^>]*Z"/g) ?? []).length;
    // step 2 walks `b <-> a` backwards, and still reads its label
    expect(steps[1][2]).toContain(">sync<");
    expect([heads(1), heads(2), heads(3)]).toEqual([2, 2, 0]);
    for (const l of ["Both ways", "Shared"]) expect(r.svg).toContain(`>${l}<`);
    const dotted = await renderProject([{ name: "t", src }], { view: "r", theme: "light" });
    expect(dotted.svg).toMatch(/<line [^>]*stroke-dasharray="2 3"/);
  });

  it("draws a step to itself as a loop, with its label clear of the canvas edge, and says nothing about it", async () => {
    const src = MODEL.replace('  bus = sys/code "Bus"', '  bus = sys/code "Bus"\n  api -> api "retries the whole request after a short pause"') +
      `flow loop { customer -> shop.web -> shop.api -> shop.api }\nview s {\n  type sequence\n  show flow loop\n}`;
    const b = buildProject([{ name: "t", src }]);
    expect(b.diagnostics.map((d) => d.message).filter((m) => m.includes("itself"))).toEqual([]);
    const r = await renderProject([{ name: "t", src }], { view: "s", theme: "light" });
    expect(r.ok).toBe(true);
    const width = Number(r.svg!.match(/<svg [^>]*width="(\d+)"/)![1]);
    const rects = [...r.svg!.matchAll(/<rect x="(-?[\d.]+)" y="[\d.]+" width="([\d.]+)" height="(\d+)"/g)]
      .map((m) => Number(m[1]) + Number(m[2]));
    expect(Math.max(...rects)).toBeLessThanOrEqual(width);
    // without a sequence that walks it, the architecture still says it is not drawn
    const arch = buildProject([{ name: "t", src: src.replace(/view s[\s\S]*$/, "") }]);
    expect(arch.diagnostics.map((d) => d.message)).toContain("`shop.api` connects to itself — a self-edge is not drawn");
  });

  it("keeps a cut label whole in a tooltip", async () => {
    const long = "this label goes on and on far past the width any pill is allowed to take, and then keeps going for a third and a fourth line before it is cut";
    const src = MODEL.replace('web -> api "calls"', `web -> api "${long}"`) + `view s {\n  type sequence\n  show flow buy\n}`;
    const r = await renderProject([{ name: "t", src }], { view: "s", theme: "light" });
    expect(r.svg).toContain(`<title>${long}</title>`);
  });

  it("draws no legend the author did not write", async () => {
    const src = EXAMPLE.replace(/  legend \{[\s\S]*?\n  \}\n/, "");
    const r = await renderProject([{ name: "s", src }], { view: "place-sequence", theme: "light" });
    expect(r.ok).toBe(true);
    expect(r.svg).not.toContain(">Request<");
  });

  it("is deterministic, and draws both palettes off one layout", async () => {
    const a = await renderProject(files, { view: "place-sequence", theme: "dark" });
    const b = await renderProject(files, { view: "place-sequence", theme: "dark" });
    expect(a.svg).toBe(b.svg);
    const light = await renderProject(files, { view: "place-sequence", theme: "light" });
    const size = (s: string) => /<svg[^>]* width="(\d+)" height="(\d+)"/.exec(s)!.slice(1).join("x");
    expect(size(light.svg!)).toBe(size(a.svg!));
  });

  it("gets the page every view gets: adaptive, a background, the version stamp", async () => {
    const ad = await renderProject(files, { view: "place-sequence", adaptive: true });
    expect(ad.ok).toBe(true);
    expect(ad.svg).toContain("prefers-color-scheme: dark");
    const bg = await renderProject(files, { view: "place-sequence", theme: "light", background: "mark" });
    expect(bg.ok, JSON.stringify(bg.diagnostics)).toBe(true);
    expect(bg.background).toBe("mark");
    expect(validateSVG(bg.svg!).error).toBeUndefined();
    const st = await renderProject(files, { view: "place-sequence", toolVersion: "9.9.9" });
    expect(st.svg).toMatch(/<svg [^>]*data-squinch="9\.9\.9"/);
  });

  it("steps: arrows after the current one dim, the current one is accented", async () => {
    const r = await renderProject(files, { view: "place-sequence", theme: "light", flowStep: 3 });
    const steps = [...r.svg!.matchAll(/<g data-kind="step" data-step="(\d+)"( opacity="[^"]+")?/g)];
    expect(steps.filter((m) => m[2]).map((m) => +m[1])).toEqual([4, 5, 6, 7, 8]);
  });

  it("lays out without overlap: heads apart, every pill clear of every other", async () => {
    const r = await renderProject(files, { view: "place-sequence", theme: "light" });
    const svg = r.svg!;
    const rects = (re: RegExp) => [...svg.matchAll(re)].map((m) => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] }));
    const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
      a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const heads = rects(/<g data-path="[^"]+" data-kind="(?:person|leaf)"[^>]*>\n<rect x="(-?\d+)" y="(-?\d+)" width="(\d+)" height="(\d+)"/g);
    expect(heads.length).toBeGreaterThan(5);
    // pills only: the legend band's swatches share the corner radius
    const pills = rects(/<rect x="(-?\d+)" y="(-?\d+)" width="(\d+)" height="(\d+)" rx="2"/g).filter((p) => p.h >= 18);
    expect(pills.length).toBeGreaterThan(5);
    for (const [i, a] of heads.entries()) for (const b of heads.slice(i + 1)) expect(hit(a, b)).toBe(false);
    for (const [i, a] of pills.entries()) for (const b of pills.slice(i + 1)) expect(hit(a, b)).toBe(false);
    for (const p of pills) for (const h of heads) expect(hit(p, h)).toBe(false);
  });

  it("warns on `legend auto` in the words every view uses", async () => {
    const src = EXAMPLE.replace(/  legend \{[\s\S]*?\n  \}\n/, "  legend auto\n");
    const r = await renderProject([{ name: "s", src }], { view: "place-sequence" });
    expect(r.diagnostics.map((d) => d.message)).toContain(
      "a legend shows only the entries you write, so `legend auto` draws nothing — this view draws `->`, `~>` and `external`",
    );
  });
});

describe("navigation", () => {
  const src = `view buying {\n  type sequence\n  show flow buy\n}\nview landscape {\n  include *\n}`;
  const views = navViews(build(src).model);

  it("carries the type, and files a sequence under the flows", () => {
    const seq = views.find((v) => v.name === "buying")!;
    // the bar shows the title the drawing shows: the flow's label
    expect(seq).toMatchObject({ type: "sequence", altitude: false, flow: "Buying", title: "Buying" });
    expect(seq.scope).toBeUndefined();
    expect(views.find((v) => v.name === "landscape")!.type).toBeUndefined();
    expect(viewBar(views, "buying").flows.map((f) => f.view)).toContain("buying");
  });

  it("never zooms into a sequence, and never treats one as the top", () => {
    expect(viewForPath(views, "landscape", "shop")?.name).toBe("shop");
    // declared first and scopeless, the sequence is still not the landscape
    expect(crumbs(views, "shop")[0]).toEqual({ label: "landscape", view: "landscape" });
    expect(viewBar(views, "shop").home).toBe("landscape");
  });

  it("cuts, never dives, to or from a sequence", () => {
    expect(hop(views, "landscape", "buying")).toEqual({ dir: "in" });
    expect(hop(views, "buying", "shop")).toEqual({ dir: "in" });
    expect(hop(views, "landscape", "shop")).toEqual({ dir: "in", anchor: "shop" });
  });
});

describe("diff", () => {
  const a = (body: string) => [{ name: "t", src: MODEL + body }];

  it("reports a change of type once, as structural", () => {
    const d = diffProjects(a(`view v {\n  show flow buy\n}`), a(`view v {\n  type sequence\n  show flow buy\n}`));
    const vs = d.changes.filter((c) => c.subject === "view");
    expect(vs).toEqual([expect.objectContaining({ kind: "changed", weight: "structural", detail: "view v type", before: "architecture", after: "sequence" })]);
  });

  it("counts a sequence's flow as what it shows", () => {
    const d = diffProjects(
      a(`view v {\n  type sequence\n  show flow buy\n}`),
      a(`view v {\n  type sequence\n  show flow look\n}`),
    );
    expect(d.changes.filter((c) => c.subject === "view").map((c) => c.weight)).toEqual(["structural"]);
  });

  it("classes a step's label changing as cosmetic, and the walk changing as structural", () => {
    const relabelled = MODEL.replace("customer -> shop.web -> shop.api }", 'customer -> shop.web "Open" -> shop.api }');
    const d = diffProjects([{ name: "t", src: MODEL }], [{ name: "t", src: relabelled }]);
    expect(d.changes.filter((c) => c.subject === "flow")).toEqual([
      expect.objectContaining({ kind: "changed", weight: "cosmetic", detail: "buy step labels", before: ", ", after: "Open, " }),
    ]);
    const rewalked = MODEL.replace("customer -> shop.web -> shop.api }", "customer -> shop.web }");
    expect(diffProjects([{ name: "t", src: MODEL }], [{ name: "t", src: rewalked }]).changes.filter((c) => c.subject === "flow").map((c) => c.weight)).toEqual(["structural"]);
  });

  it("does not count a line the sequence ignores as a change to what it shows", () => {
    const d = diffProjects(
      a(`view v {\n  type sequence\n  show flow buy\n}`),
      a(`view v {\n  type sequence\n  show flow buy\n  include shop.bus\n  highlight #x\n}`),
    );
    expect(d.changes.filter((c) => c.weight === "structural")).toEqual([]);
  });
});

describe("the HTML export", () => {
  it("includes a sequence view and its steps", async () => {
    const r = await exportHTML([{ name: "sequence.squinch", src: EXAMPLE }], { views: "declared" });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    expect(r.manifest.views).toContain("place-sequence");
    expect(r.manifest.flows["place-sequence"]).toBe(8);
  });
});
