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
    expect(warnings(titled(TWO)).filter((m) => m.startsWith("title of view"))).toEqual([]);
  });

  it("cuts past two lines, says so at check time, and keeps the whole title in a tooltip", async () => {
    expect(warnings(titled(TOO_LONG))).toContain(`title of view \`v\` is ${TOO_LONG.length} characters — it will be cut off`);
    expect(await svg(titled(TOO_LONG))).toContain(`<title>${TOO_LONG}</title>`);
  });
});
