// An edge label works like a leaf's name: its pill widens to 240, then the
// label takes a second line, and only then is it cut, with a warning and the
// full text in a tooltip. An edge's `subtitle:` — what the call runs over —
// draws as a quieter line under the label, and a zoomed-out arrow keeps it
// only when every edge it stands for says the same.
import { describe, it, expect } from "vitest";
import { buildModel, render, validateSVG } from "../src/index.js";
import { measure, pillLines, PILL_TEXT_W } from "../src/metrics.js";
import { resolveView } from "../src/view/resolve.js";

const LONG = "Gets bank account information from and makes payments using";
const FAR_TOO_LONG = "word ".repeat(40).trim();

const edge = (label: string, attrs = "") =>
  `a = sys/server "A"\nb = sys/database "B"\na -> b "${label}" ${attrs}\nview v { include * }\n`;
const svg = async (src: string) => {
  const r = await render(src, { theme: "light", view: "v" });
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  expect(r.ok).toBe(true);
  expect(validateSVG(r.svg!).ok).toBe(true);
  return r.svg!;
};
const renderWarnings = async (src: string) =>
  (await render(src, { theme: "light", view: "v" })).diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);
const warnings = (src: string) =>
  buildModel(src).diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);

describe("pillLines", () => {
  it("leaves a label that fits on one line", () => {
    expect(pillLines("Makes API requests to", 11)).toEqual({ lines: ["Makes API requests to"], cut: false });
  });

  it("breaks a long label where its two lines come out most even", () => {
    const { lines, cut } = pillLines(LONG, 11);
    expect(cut).toBe(false);
    expect(lines).toEqual(["Gets bank account information", "from and makes payments using"]);
    for (const l of lines) expect(measure(l, 11, "400")).toBeLessThanOrEqual(PILL_TEXT_W);
  });

  it("cuts only what two lines cannot hold", () => {
    const { lines, cut } = pillLines(FAR_TOO_LONG, 11);
    expect(cut).toBe(true);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith("…")).toBe(true);
  });

  it("cuts a single word wider than the pill instead of letting it run out", () => {
    const { lines, cut } = pillLines("x".repeat(80), 11);
    expect(cut).toBe(true);
    expect(measure(lines[0], 11, "400")).toBeLessThanOrEqual(PILL_TEXT_W);
  });
});

describe("edge labels wrap", () => {
  it("draws a long label whole, on two lines, with no tooltip", async () => {
    const out = await svg(edge(LONG));
    expect(out).toContain(">Gets bank account information<");
    expect(out).toContain(">from and makes payments using<");
    expect(out).not.toContain(`<title>${LONG}</title>`);
  });

  it("cuts past two lines, says so at check time, and keeps the whole label in a tooltip", async () => {
    expect(warnings(edge(FAR_TOO_LONG))).toContain(`edge label is ${FAR_TOO_LONG.length} characters — it will be cut off`);
    expect(await svg(edge(FAR_TOO_LONG))).toContain(`<title>${FAR_TOO_LONG}</title>`);
  });

  it("does not warn on a label that wraps whole", () => {
    expect(warnings(edge(LONG)).filter((m) => m.startsWith("edge label"))).toEqual([]);
  });
});

describe("edge subtitles", () => {
  it("draws the subtitle as a line under the label", async () => {
    const out = await svg(edge("Makes API requests to", `{ subtitle: "JSON/HTTPS" }`));
    expect(out).toMatch(/>Makes API requests to<\/text><text [^>]*font-size="10"[^>]*>JSON\/HTTPS</);
  });

  it("the C4 word for it points at subtitle", () => {
    const src = edge("Makes API requests to", `{ technology: "JSON/HTTPS" }`);
    const d = buildModel(src).diagnostics.find((x) => x.message === "unknown edge attribute `technology`");
    expect(d?.fix).toBe("did you mean `subtitle`?");
  });

  it("warns on a subtitle with no label to hang from", () => {
    const src = `a = sys/server "A"\nb = sys/database "B"\na -> b { subtitle: "gRPC" }\nview v { include * }\n`;
    expect(warnings(src).some((m) => m.startsWith("`subtitle:` on an edge without a label is not drawn"))).toBe(true);
  });

  it("warns on a subtitle too long for its line", () => {
    const long = "HTTPS with mutual TLS through the regional partner gateway fleet";
    expect(warnings(edge("Calls", `{ subtitle: "${long}" }`))).toContain(`edge subtitle is ${long.length} characters — it will be cut off`);
  });

  it("a zoomed-out arrow keeps a subtitle only when every edge it stands for agrees", () => {
    const src = (b: string) => `system s "S" {\n x = sys/server "X"\n y = sys/server "Y"\n}\nz = sys/database "Z"\n`
      + `s.x -> z "reads" { subtitle: "SQL" }\ns.y -> z "reads" { subtitle: "${b}" }\nview v { include * }\n`;
    const lifted = (b: string) => {
      const m = buildModel(src(b)).model!;
      return resolveView(m, m.views.find((v) => v.name === "v")!).edges;
    };
    expect(lifted("SQL").map((e) => e.subtitle)).toEqual(["SQL"]);
    expect(lifted("gRPC").map((e) => e.subtitle)).toEqual([undefined]);
  });
});

describe("view titles", () => {
  const titled = (title: string) => `a = sys/server "A"\nb = sys/database "B"\na -> b\nview v { title "${title}" }\n`;
  const width = (out: string) => Number(/<svg [^>]*width="(\d+)"/.exec(out)![1]);
  const SHORT_BODY = "Edge labels: wrapped, with a subtitle";
  const TWO = "The quarterly regulatory reconciliation batch process and its settlement records, end to end";
  const TOO_LONG = "word ".repeat(60).trim();

  it("widens a narrow canvas to hold the title on one line", async () => {
    const out = await svg(titled(SHORT_BODY));
    expect(out).toContain(`>${SHORT_BODY}<`);
    expect(width(out)).toBeGreaterThanOrEqual(Math.ceil(measure(SHORT_BODY, 19, "600")) + 36);
  });

  it("takes a second line past 600, and draws it whole", async () => {
    const out = await svg(titled(TWO));
    expect(out).not.toContain(`>${TWO}<`);
    expect(out).not.toContain(`<title>${TWO}</title>`);
    expect(width(out)).toBeLessThanOrEqual(600 + 36);
    expect((await renderWarnings(titled(TWO))).filter((m) => m.startsWith("title of view"))).toEqual([]);
  });

  it("cuts past two lines, says so at check time, and keeps the whole title in a tooltip", async () => {
    expect(await renderWarnings(titled(TOO_LONG))).toContain(`title of view \`v\` is ${TOO_LONG.length} characters — it will be cut off`);
    expect(await svg(titled(TOO_LONG))).toContain(`<title>${TOO_LONG}</title>`);
  });
});

describe("review fixes", () => {
  const edgesOf = (src: string, view = "v") => {
    const m = buildModel(src).model!;
    return resolveView(m, m.views.find((v) => v.name === view)!);
  };

  it("an unlabelled lifted edge rides along without stripping another arrow's styling", () => {
    const g = edgesOf(`system a "A" {\n x = sys/server "X"\n z = sys/server "Z"\n}\nsystem b "B" {\n y = sys/server "Y"\n w = sys/server "W"\n}\n`
      + `a.x ~> b.y "events" { subtitle: "Kafka" color: red }\na.x -> b.y "query" { subtitle: "gRPC" }\na.z -> b.w\nview v { include * }\n`);
    const events = g.edges.find((e) => e.label === "events")!;
    expect(events).toMatchObject({ async: true, subtitle: "Kafka", color: "red", count: 2 });
    expect(g.edges.find((e) => e.label === "query")).toMatchObject({ subtitle: "gRPC" });
    expect(g.edges).toHaveLength(2);
  });

  it("past three labels a pair draws one arrow naming the first and counting the rest", async () => {
    const labels = ["price check", "decrement stock", "reads products", "nightly reconcile"];
    const src = `system o "Orders" {\n a = sys/server "A"\n}\nsystem c "Catalog" {\n b = sys/server "B"\n}\n`
      + labels.map((l) => `o.a -> c.b "${l}"`).join("\n") + `\nview v { include * }\n`;
    const g = edgesOf(src);
    expect(g.edges).toHaveLength(1);
    expect(g.edges[0]).toMatchObject({ label: "price check +3 more", labels });
    const out = await svg(src);
    expect(out).toContain(`<title>${labels.join("\n")}</title>`);
    // three labels still draw side by side
    expect(edgesOf(src.replace(/o\.a -> c\.b "nightly reconcile"\n/, "")).edges).toHaveLength(3);
  });

  it("no tooltip on a label that wraps whole at a slash or a doubled space", async () => {
    for (const label of ["https://api.example.com/v1/orders/{orderId}/line-items/{lineItemId}/x",
      "Records the order and its  line items in the ledger table"]) {
      expect(await svg(edge(label))).not.toContain("<title>");
      expect(warnings(edge(label))).toEqual([]);
    }
  });

  it("warns once for a fan-out, not once per target", () => {
    const src = `a = sys/server "A"\nb = sys/server "B"\nc = sys/server "C"\na -> b, c "${FAR_TOO_LONG}"\nview v { include * }\n`;
    expect(warnings(src).filter((m) => m.startsWith("edge label is"))).toHaveLength(1);
  });

  it("a wide diagram gives its title its own width, and the check does not warn", async () => {
    const LONG_TITLE = "word ".repeat(40).trim();
    const wide = Array.from({ length: 9 }, (_, i) => `n${i} = sys/server "Service number ${i}"`).join("\n")
      + `\nview v { title "${LONG_TITLE}"\n include * }\n`;
    expect(await renderWarnings(wide)).toEqual([]);
    expect(await svg(wide)).not.toContain("<title>");
    // the same title over a narrow diagram is cut, and said to be
    expect(await renderWarnings(`a = sys/server "A"\nview v { title "${LONG_TITLE}"\n include * }\n`))
      .toContain(`title of view \`v\` is ${LONG_TITLE.length} characters — it will be cut off`);
  });

  it("warns on a titleblock subtitle that will be cut", async () => {
    const src = `a = sys/server "A"\nview v { include *\n titleblock { subtitle: "${FAR_TOO_LONG}" } }\n`;
    expect(await renderWarnings(src)).toContain(`titleblock subtitle of view \`v\` is ${FAR_TOO_LONG.length} characters — it will be cut off`);
  });

  it("drops the boundary when exclude leaves nothing outside the scope", () => {
    const g = edgesOf(`system bank "Bank" {\n web = sys/server "Web"\n api = sys/server "API"\n}\next = sys/server "Ext"\n`
      + `bank.api -> ext "calls"\nview v { scope bank\n exclude bank.api }\n`);
    expect(g.frames).toEqual([]);
    expect(g.nodes.map((n) => n.path)).toEqual(["bank.web"]);
  });

  it("an element detail brings up from deeper sits inside the boundary", () => {
    const g = edgesOf(`system a "A" {\n x = sys/server "X"\n container s "S" {\n  l = sys/server "L"\n  m = sys/server "M"\n }\n}\next = sys/server "Ext"\n`
      + `a.x -> ext "out"\na.s.l -> a.x "in"\nview v { scope a\n detail a.s.l }\n`);
    expect(g.nodes.find((n) => n.path === "a.s.l")?.frame).toBe("a");
  });
});

describe("card descriptions", () => {
  const BANK = "Allows customers to view information about their bank accounts and make payments via the web.";
  const card = (desc: string) =>
    `system bank "Internet Banking System" {\n description: "${desc}"\n icon: sys/landmark\n web = sys/server "Web"\n}\nc = sys/server "C"\nc -> bank\nview v { include * }\n`;
  const cardW = (out: string) => {
    const g = /<g data-path="bank" data-kind="card">\s*<rect x="\d+" y="\d+" width="(\d+)"/.exec(out);
    return Number(g![1]);
  };

  it("a short description stays one line on a card of the usual width", async () => {
    const out = await svg(card("Online banking for customers."));
    expect(out).toContain(">Online banking for customers.<");
    expect(cardW(out)).toBeLessThanOrEqual(320);
  });

  it("a long one takes two lines, and the card widens only as far as keeps them whole", async () => {
    const out = await svg(card(BANK));
    expect(out).toContain(">Allows customers to view information about their<");
    expect(out).toContain(">bank accounts and make payments via the web.<");
    expect(cardW(out)).toBe(360);
    expect(warnings(card(BANK)).filter((m) => m.startsWith("description of"))).toEqual([]);
  });

  it("past 400 on two lines it is cut, says so at check time, and keeps the whole text on hover", async () => {
    const long = `${BANK} ${BANK}`;
    expect(warnings(card(long))).toContain(`description of \`bank\` is ${long.length} characters — it will be cut off on its card`);
    const out = await svg(card(long));
    expect(cardW(out)).toBe(400);
    expect(out).toContain(long);
  });

  it("an external leaf keeps its subtitle when it is drawn as context", () => {
    const m = buildModel(`system s "S" {\n a = sys/server "A"\n}\next = sys/server "Ext" external { subtitle: "Software System" }\nother = sys/server "Other" { subtitle: "Internal" }\n`
      + `s.a -> ext\ns.a -> other\nview v { scope s\n include ext, other }\n`).model!;
    const g = resolveView(m, m.views.find((v) => v.name === "v")!);
    expect(g.nodes.find((n) => n.path === "ext")).toMatchObject({ kind: "context-leaf", subtitle: "Software System" });
    expect(g.nodes.find((n) => n.path === "other")?.subtitle).toBeUndefined();
  });
});
