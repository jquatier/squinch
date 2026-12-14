// The editor intelligence, tested without an editor.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  diagnosticsFor, allDiagnosticsFor, completionsAt, hoverAt, symbolsOf,
  blockStack, replacementIn, offsetAt, esc, previewBackground,
} from "../src/features.js";
import { backgroundList, render, viewIndex } from "@squinch/core";

const SRC = `pack aws

person ops "Operators"

system shop "Shop" {
  api = aws/api-gateway "API"
  db  = aws/dynamodb "Orders" datastore
  api -> db "writes"
}

zone vpc1 "VPC" vpc {
  contains shop
}

flow f1 "Checkout" {
  api -> db
}

view landscape {
  include *
  layout {
    rows [shop]
  }
}
`;
const at = (text: string) => ({ src: text.replace("|", ""), offset: text.indexOf("|") });

describe("diagnostics", () => {
  it("reports unknown icons with a range and a replacement", () => {
    const src = `pack aws\nsystem s "S" {\n fn = aws/lambd "Fn"\n}`;
    const [d] = diagnosticsFor(src).filter((x) => x.message.includes("unknown icon"));
    expect(d.severity).toBe("error");
    expect(d.range.start.line).toBe(2);
    expect(d.replacement).toBe("aws/lambda");
  });

  it("is clean on a valid document", () => {
    expect(diagnosticsFor(SRC).filter((d) => d.severity === "error")).toHaveLength(0);
  });

  it("surfaces layout-time errors too", async () => {
    const src = `pack aws
system s "S" {
  a = aws/lambda "A"
  b = aws/lambda "B"
  a -> b "read"
  a -> b "write"
}
view s {
  layout { route a -> b from east }
}
`;
    const ds = await allDiagnosticsFor(src);
    expect(ds.some((d) => d.message.includes("2 edges match"))).toBe(true);
  });

  it("lays out the auto views too — what the interactive export draws", async () => {
    // A system's interior is drawn only where the system is opened; no
    // declared view opens this one, but its auto view does, and two zones
    // that overlap inside it are an error only that layout can find.
    // Round 29: clean here, export failed.
    const src = `system catalog "Catalog" {
  products = aws/lambda "Products"
  bus      = aws/sqs "Index Queue"
  search   = aws/lambda "Search"
  products ~> bus
  bus ~> search
}
zone hot "Hot path" { contains catalog.products, catalog.bus }
zone slow "Async" { contains catalog.bus, catalog.search }
gw = aws/api-gateway "Gateway"
gw -> catalog.products
view landscape { include * }
`;
    const overlap = (await allDiagnosticsFor(src)).find((d) => d.message.includes("partially overlap"));
    expect(overlap?.range.start.line).toBe(0); // the `system` line, zero-based
  });

  it("extracts replacements only from did-you-mean fixes", () => {
    expect(replacementIn("did you mean `aws/lambda`?")).toBe("aws/lambda");
    expect(replacementIn("run `squinch icons search x`")).toBeUndefined();
    expect(replacementIn(undefined)).toBeUndefined();
  });
});

describe("block context", () => {
  it("knows which block the cursor is in", () => {
    const inLayout = at(SRC.replace("    rows [shop]", "    |"));
    expect(blockStack(inLayout.src, inLayout.offset).pop()).toBe("layout");
    const inView = at(SRC.replace("  include *", "  |"));
    expect(blockStack(inView.src, inView.offset).pop()).toBe("view");
    const inSystem = at(SRC.replace(`  api -> db "writes"`, "  |"));
    expect(blockStack(inSystem.src, inSystem.offset).pop()).toBe("system");
    const top = at(SRC + "|");
    expect(blockStack(top.src, top.offset).pop()).toBe("file");
  });

  it("reads past a block string's braces and quotes, which span lines", () => {
    const src = `view v {\n  about """\n    A { brace and a "quote"\n  """\n  |\n}\n`;
    const after = at(src);
    expect(blockStack(after.src, after.offset).pop()).toBe("view");
    const inside = at(`view v {\n  about """\n    A { | \n  """\n}\n`);
    expect(blockStack(inside.src, inside.offset).pop()).toBe("view");
  });

  it("sees a layout block nested in a system as both", () => {
    const src = `system s "S" {\n  x = box "X"\n  layout {\n    |\n  }\n}\n`;
    const p = at(src);
    const stack = blockStack(p.src, p.offset);
    expect(stack.slice(-2)).toEqual(["system", "layout"]);
  });

  it("knows a leaf's fields block, and completes only a ref target inside it", () => {
    const src = `system s "S" {\n  customers = box "C"\n  orders = box "O" {\n    fields {\n      status enum(a, |\n    }\n  }\n}\n`;
    const p = at(src);
    expect(blockStack(p.src, p.offset).slice(-2)).toEqual(["attrs", "fields"]);
    // the comma inside a type is not an edge fan-out: no path completions
    expect(completionsAt(p.src, p.offset)).toEqual([]);
    const ref = at(src.replace("status enum(a, |", "customer_id uuid ref cust|"));
    expect(completionsAt(ref.src, ref.offset).map((c) => c.label)).toContain("customers");
  });

  it("completes legend keys and coloured tags inside `legend { }`, never edge targets", () => {
    const src = `system s "S" { api = box "API" }\nview v {\n  color #money red\n  color #edge blue\n  legend {\n    |\n  }\n}\n`;
    const p = at(src);
    expect(blockStack(p.src, p.offset).slice(-2)).toEqual(["view", "legend"]);
    expect(completionsAt(p.src, p.offset).map((c) => c.label)).toEqual([
      "->", "~>", "<->", "--", "aggregated", "external", "context", "#edge", "#money",
    ]);
    // `-|` narrows to the arrows that start with it, and inserts the rest
    const dash = at(src.replace("    |", "    -|"));
    expect(completionsAt(dash.src, dash.offset).map((c) => [c.label, c.insert])).toEqual([["->", ">"], ["--", "-"]]);
    // after `->` the line is a label: no paths, no keys
    const label = at(src.replace("    |", "    -> |"));
    expect(completionsAt(label.src, label.offset)).toEqual([]);
    const inside = at(src.replace("    |", '    -> "Req, |'));
    expect(completionsAt(inside.src, inside.offset)).toEqual([]);
    // a second entry on the same line starts after the label
    const next = at(src.replace("    |", '    -> "Request"  #m|'));
    expect(completionsAt(next.src, next.offset).map((c) => c.label)).toEqual(["#money"]);
  });

  it("ignores braces inside strings and comments", () => {
    const src = `system s "a { b" {\n  // } not a close\n  x = box "X"\n`;
    expect(blockStack(src, src.length).pop()).toBe("system");
  });
});

describe("completion", () => {
  it("completes icon ids after a pack slash", () => {
    const { src, offset } = at(`pack aws\nsystem s "S" {\n  fn = aws/lamb|\n}`);
    const items = completionsAt(src, offset);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.kind === "icon")).toBe(true);
    expect(items.map((i) => i.label)).toContain("aws/lambda");
    expect(items.find((i) => i.label === "aws/lambda")!.insert).toBe("da");
  });

  it("offers packs at an icon position", () => {
    const { src, offset } = at(`pack aws\nsystem s "S" {\n  fn = |\n}`);
    const labels = completionsAt(src, offset).map((i) => i.label);
    expect(labels).toContain("aws/");
    expect(labels).toContain("box");
  });

  it("completes node paths after an arrow", () => {
    const { src, offset } = at(SRC.replace(`  api -> db "writes"`, "  api -> |"));
    const labels = completionsAt(src, offset).map((i) => i.label);
    expect(labels).toContain("shop.db");
  });

  it("inside a system's layout block offers only the interior vocabulary, and a system offers `layout`", () => {
    const inner = at(`system s "S" {\n  x = box "X"\n  layout {\n    |\n  }\n}\n`);
    const labels = completionsAt(inner.src, inner.offset).map((i) => i.label);
    expect(labels).toEqual(expect.arrayContaining(["rows", "cols", "place"]));
    expect(labels).not.toContain("lines");
    expect(labels).not.toContain("route");
    const body = at(`system s "S" {\n  x = box "X"\n  la|\n}\n`);
    expect(completionsAt(body.src, body.offset).map((i) => i.label)).toContain("layout");
  });

  it("offers layout keywords inside a layout block, view keywords inside a view", () => {
    const inLayout = at(SRC.replace("    rows [shop]", "    ro|"));
    expect(completionsAt(inLayout.src, inLayout.offset).map((i) => i.label)).toContain("rows");
    const inView = at(SRC.replace("  include *", "  hig|"));
    expect(completionsAt(inView.src, inView.offset).map((i) => i.label)).toContain("highlight");
  });

  it("offers top-level keywords at file scope", () => {
    const { src, offset } = at(SRC + "zo|");
    expect(completionsAt(src, offset).map((i) => i.label)).toContain("zone");
  });

  it("offers a view's `type:`, its values with what each draws, and the flows `show flow` can name", () => {
    const key = at(SRC.replace("  include *\n", "  ty|\n"));
    expect(completionsAt(key.src, key.offset)).toContainEqual(
      expect.objectContaining({ label: "type:", insert: "pe: " }));
    const val = at(SRC.replace("  include *\n", "  type: se|\n"));
    expect(completionsAt(val.src, val.offset)).toEqual([
      expect.objectContaining({ label: "sequence", kind: "value", insert: "quence" }),
    ]);
    const flow = at(SRC.replace("  include *\n", "  show flow |\n"));
    expect(completionsAt(flow.src, flow.offset)).toEqual([
      { label: "f1", kind: "value", detail: "Checkout · 1 step", insert: "f1" },
    ]);
  });

  it("completes the nine hues after `color:` and after `color #tag`", () => {
    const attr = at(SRC.replace("  include *", "  include *\n  color #pci r|"));
    expect(completionsAt(attr.src, attr.offset).map((i) => i.label)).toEqual(["red"]);
    const all = at(SRC.replace("  include *", "  include *\n  color #pci |"));
    expect(completionsAt(all.src, all.offset).map((i) => i.label)).toEqual([
      "red", "amber", "green", "teal", "blue", "violet", "pink", "gray", "accent",
    ]);
    const onNode = at(SRC + "x = box \"X\" { color: vi|");
    expect(completionsAt(onNode.src, onNode.offset).map((i) => i.label)).toEqual(["violet"]);
    const verb = at(SRC.replace("  include *", "  col|"));
    expect(completionsAt(verb.src, verb.offset).map((i) => i.label)).toContain("color");
  });
});

describe("hover", () => {
  it("describes an icon reference", () => {
    const off = SRC.indexOf("aws/api-gateway") + 5;
    expect(hoverAt(SRC, off)!.markdown).toContain("pack `aws`");
  });

  it("describes a node by its bare name", () => {
    const off = SRC.indexOf(`  db  =`) + 3;
    const h = hoverAt(SRC, off)!;
    expect(h.markdown).toContain("Orders");
    expect(h.markdown).toContain("shop.db");
  });

  it("shows a leaf's subtitle beside its label", () => {
    const src = SRC.replace(`api = aws/api-gateway "API"`, `api = aws/api-gateway "API" { subtitle: "REST · v2" }`);
    const off = src.indexOf("  api =") + 3;
    expect(hoverAt(src, off)!.markdown).toContain("**API** — REST · v2");
  });

  it("returns nothing for whitespace", () => {
    expect(hoverAt(SRC, SRC.indexOf("\n\n") + 1)).toBeUndefined();
  });
});

describe("symbols", () => {
  it("outlines systems with children, plus zones, flows and views", () => {
    const syms = symbolsOf(SRC);
    const shop = syms.find((s) => s.name === "shop")!;
    expect(shop.kind).toBe("system");
    expect(shop.children!.map((c) => c.name).sort()).toEqual(["api", "db"]);
    expect(syms.find((s) => s.name === "vpc1")!.kind).toBe("zone");
    expect(syms.find((s) => s.name === "f1")!.kind).toBe("flow");
    expect(syms.find((s) => s.name === "landscape")!.kind).toBe("view");
    expect(syms.find((s) => s.name === "ops")!.kind).toBe("node");
  });
});

describe("positions", () => {
  it("round-trips offsets", () => {
    const off = SRC.indexOf("zone vpc1");
    expect(offsetAt(SRC, { line: SRC.slice(0, off).split("\n").length - 1, character: 0 })).toBe(off);
  });
});

describe("preview webview safety", () => {
  // The panel runs with `enableScripts: true` and inlines both the rendered SVG
  // and user-authored view names. `errorHtml` escaped from the start and
  // `html` did not; the asymmetry is the kind that becomes live the day the
  // grammar loosens. These pin the properties the panel actually relies on.
  it("escapes every character that could break out of an attribute or a tag", () => {
    expect(esc(`<img src=x onerror="alert(1)">`))
      .toBe("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(esc("a & b")).toBe("a &amp; b");
    expect(esc("it's")).toBe("it&#39;s");
  });

  it("leaves ordinary view names untouched, so escaping costs nothing", () => {
    for (const name of ["landscape", "orders-pci", "web_app", "a.b"]) expect(esc(name)).toBe(name);
  });

  it("view names cannot contain markup in the first place", () => {
    // The grammar's Ident is the reason this is belt-and-braces rather than a
    // live hole. If this ever fails, the escaping above became load-bearing.
    const names = viewIndex(`system s "S" { a = aws/lambda "A" }\nview v { scope s }\n`)
      .map((v) => v.name);
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) expect(n).toMatch(/^[A-Za-z_][\w-]*(\.[A-Za-z_][\w-]*)*$/);
  });

  it("the SVG inlined into the panel never carries a script", async () => {
    const r = await render(`system s "S" { a = aws/lambda "A" }\n`, { theme: "light" });
    expect(r.ok).toBe(true);
    expect(r.svg).not.toContain("<script");
    expect(r.svg).not.toMatch(/\son\w+=/); // no inline event handlers either
  });
});

describe("the Marketplace manifest", () => {
  // The listing is a surface like any other, and its failures are invisible
  // from here: a declared-but-missing icon ships a broken card, and vsce
  // packages whatever the manifest names without checking it exists.
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

  it("reads the preview's background setting, leaving unknown names to the file", () => {
    expect(previewBackground("file")).toBeUndefined();
    expect(previewBackground(undefined)).toBeUndefined();
    expect(previewBackground("none")).toBe("none");
    expect(previewBackground("tide")).toBe("tide");
    // hand-edited settings.json, or a name a later release dropped: no error
    // in the preview, just the file's own choice
    expect(previewBackground("rays")).toBeUndefined();
  });

  it("offers every background in the preview setting, and only those", () => {
    // The manifest is static and the set lives in core: a background added
    // there must show in the Settings dropdown, and a label must stay paired.
    const prop = pkg.contributes.configuration.properties["squinch.preview.background"];
    const names = backgroundList().map((b) => b.name);
    expect(prop.enum).toEqual(["file", "none", ...names]);
    expect(prop.enumItemLabels).toEqual(["As the file says", "None", ...backgroundList().map((b) => b.label)]);
    expect(prop.default).toBe("file");
  });

  it("surfaces the preview everywhere a reader right-clicks", () => {
    // The command existed for months reachable only from the palette and the
    // title-bar icon — "why can't I right-click a .squinch file?" was the bug.
    // Every menu entry must name the preview command and gate on squinch, or
    // the entry appears on every file in the workspace.
    const menus = pkg.contributes.menus as Record<string, { command: string; when: string }[]>;
    for (const place of ["editor/title", "editor/context", "editor/title/context", "explorer/context"]) {
      const entry = menus[place]?.find((m) => m.command === "squinch.preview");
      expect(entry, `no preview entry in ${place}`).toBeTruthy();
      expect(entry!.when, `${place} entry is unguarded`).toMatch(/squinch/);
    }
  });

  it("declares an icon that is actually there, at Marketplace size", () => {
    expect(pkg.icon, "no icon — the listing gets a grey placeholder").toBeTruthy();
    const icon = join(root, pkg.icon);
    expect(existsSync(icon), `${pkg.icon} is declared but missing`).toBe(true);
    // PNG header: width and height are big-endian u32 at bytes 16 and 20.
    const buf = readFileSync(icon);
    expect(buf.subarray(1, 4).toString()).toBe("PNG");
    // 128 is the Marketplace minimum; 256 is its retina recommendation and
    // what ships (re-derived from the 1440px logo source, 2026-08)
    expect([buf.readUInt32BE(16), buf.readUInt32BE(20)], "the Marketplace wants ≥128, ships 256")
      .toEqual([256, 256]);
  });

  it("is not excluded from the package", () => {
    // .vscodeignore drops src/test/scripts; the icon must survive.
    const ignore = readFileSync(join(root, ".vscodeignore"), "utf8");
    expect(ignore.split("\n").map((l) => l.trim())).not.toContain(pkg.icon);
  });

  it("carries the fields a listing is judged on", () => {
    for (const field of ["displayName", "description", "publisher", "categories", "keywords", "repository", "license"])
      expect(pkg[field], `manifest is missing ${field}`).toBeTruthy();
  });
});

describe("fields in the editor", () => {
  const SCHEMA = `system s "S" {\n  customers = box "C"\n  orders = box "O" {\n    preview: [st|]\n    fields {\n      id uuid pk\n      status text\n    }\n  }\n}\nview v { scope s\n  preview |\n}\n`;
  it("completes a leaf's own field names inside its `preview: [`", () => {
    const src = SCHEMA.replace("  preview |\n", "  preview x\n");
    const p = at(src);
    expect(completionsAt(p.src, p.offset).map((c) => c.label)).toEqual(["status"]);
  });
  it("offers a leaf with fields to the `preview` verb, and not one without", () => {
    const src = SCHEMA.replace("[st|]", "[st]");
    const p = at(src);
    const labels = completionsAt(p.src, p.offset).map((c) => c.label);
    expect(labels).toContain("s.orders");
    expect(labels).not.toContain("s.customers");
  });
  it("says how many fields a leaf has on hover", () => {
    const src = SCHEMA.replace("[st|]", "[st]").replace("  preview |\n", "  preview orders\n");
    const h = hoverAt(src, src.indexOf("preview orders") + "preview o".length)!;
    expect(h.markdown).toContain("2 fields — drawn in a view scoped to its container");
  });
});
