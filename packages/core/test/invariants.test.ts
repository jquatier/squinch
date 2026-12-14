// The beauty checklist, run over every diagram the repo owns.
//
// Until now the label-pill overlap check ran on 8 goldens and nothing else in
// DESIGN §9 ran at all. This sweeps 53 files — what ships, what stresses, and
// what cold agents actually wrote — and asserts the geometry directly rather
// than through the renderer's string output.
//
// One font, not two themes: `layoutView` is a pure function of
// `(model, view, font)`, and both shipping themes use the same ThemeFont, so
// sweeping themes would do identical work twice. The list stays a list — a
// second face means a second geometry, and this sweep is where that gets
// caught.
import { describe, it, expect } from "vitest";
import { buildProject } from "../src/index.js";
import { layoutView, noteFont, type Positioned } from "../src/layout/layout.js";
import { runWidth } from "../src/prose.js";
import { corpus } from "./helpers/corpus.js";
import { checkLayout, labelsOnWires, type Ctx } from "./invariants.js";

const FONTS = [{ name: "inter", font: { metrics: "inter" as const, scale: 1 } }];

const files = corpus();

describe("geometric invariants over the whole corpus", () => {
  it("finds the corpus, so this cannot pass vacuously", () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it("every view, in every shipping font, is well-formed", async () => {
    const violations: string[] = [];
    let views = 0;

    for (const f of files) {
      const built = buildProject([{ name: f.name, src: f.src }]);
      // A corpus file that does not build is a different test's problem
      // (`gauntlet score`, the lookbook build); skipping keeps this one about
      // geometry rather than re-reporting a parse error four ways.
      if (built.diagnostics.some((d) => d.severity === "error")) continue;

      const ctx: Ctx = {
        zoneMembers: new Map(built.model.zones.map((z) => [z.id, z.members])),
        channelTargets: new Set(
          built.model.views.flatMap((v) => v.layout.channels.map((c) => c.target)),
        ),
      };

      // auto views included: nothing else in CI lays one out, and the SPA dives
      // into them, so an auto view is a real surface with no other coverage
      // the architecture layout's own invariants; a sequence lays itself out
      // (test/sequence.test.ts holds its geometry)
      for (const view of built.model.views.filter((v) => v.type === "architecture"))
        for (const { name, font } of FONTS) {
          const { positioned } = await layoutView(built.model, view, font);
          views++;
          for (const v of checkLayout(positioned, ctx))
            violations.push(`${f.name}#${view.name} [${name}] ${v}`);
        }
    }

    // ~137 views today, one font. The floor exists so a corpus-discovery bug
    // cannot turn this sweep into a no-op that still reports green.
    expect(views).toBeGreaterThan(120);
    expect(violations, `${violations.length} geometric violation(s)`).toEqual([]);
  }, 60_000);
});

describe("labels over the whole corpus", () => {
  // A label is crossed by nothing but its own wire. Wires that run side by
  // side each carry a pill far wider than the 16px between them, so the layout
  // moves a label along its wire to where it is clear, or stands the wires
  // further apart (`lookbook/cases/42-mutual-pair.squinch#landscape`: three
  // labelled wires into one bus). Held over the corpus here rather than in
  // `checkLayout`, because a few views turned sideways still have a crossed
  // label — counted, so it cannot grow, as `labelOnWire` in the quality gate.
  it("no label sits on another edge's wire", async () => {
    const violations: string[] = [];
    for (const f of files) {
      const built = buildProject([{ name: f.name, src: f.src }]);
      if (built.diagnostics.some((d) => d.severity === "error")) continue;
      for (const view of built.model.views.filter((v) => v.type === "architecture")) {
        const { positioned } = await layoutView(built.model, view, FONTS[0].font);
        for (const v of labelsOnWires(positioned)) violations.push(`${f.name}#${view.name} ${v}`);
      }
    }
    expect(violations).toEqual([]);
  }, 60_000);
});

describe("the invariants themselves", () => {
  // A sweep that passes over a healthy corpus proves nothing on its own — it
  // would pass just as well if `checkLayout` returned `[]` unconditionally.
  // Each rule gets deliberately broken geometry and has to notice.
  const node = (path: string, x: number, y: number, w = 120, h = 64) =>
    ({ path, x, y, w, h, rank: 0, kind: "leaf", label: path, preview: [], tags: [] }) as any;

  const base = (over: Partial<Positioned> = {}): Positioned =>
    ({
      name: "v", width: 500, height: 300, lines: "orthogonal",
      nodes: [node("a", 0, 0), node("b", 200, 0)],
      edges: [], ports: [], frames: [], zones: [],
      ...over,
    }) as Positioned;

  const edge = (points: { x: number; y: number }[]) =>
    ({ id: "e1", from: "a", to: "b", async: false, animate: false, count: 1, tags: [], heads: "one", points }) as any;

  it("catches a non-integer coordinate", () => {
    expect(checkLayout(base({ nodes: [node("a", 10.5, 0)] })).join()).toContain("non-integer");
  });

  it("catches an off-grid node dimension", () => {
    expect(checkLayout(base({ nodes: [node("a", 0, 0, 121, 64)] })).join()).toContain("off the 8px grid");
  });

  it("catches a wire that lands on a table's field row", () => {
    // `b` is a table: a 64px head and four 24px rows. A wire into its west wall
    // at mid-height meets a row; one at the head's own middle is fine.
    const table = { ...node("b", 200, 0, 280, 160), fields: [{ name: "id", markers: [] }] } as any;
    const at = (y: number) => base({ nodes: [node("a", 0, 0), table], edges: [edge([{ x: 120, y }, { x: 200, y }])] });
    expect(checkLayout(at(80)).join()).toContain("lands on a field row of b");
    expect(checkLayout(at(32)).join()).not.toContain("field row");
  });

  it("catches a diagonal segment", () => {
    const p = base({ edges: [edge([{ x: 0, y: 0 }, { x: 40, y: 40 }])] });
    expect(checkLayout(p).join()).toContain("diagonal");
  });

  it("catches a short stub, at either end", () => {
    const short = [{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 200, y: 10 }, { x: 200, y: 100 }];
    expect(checkLayout(base({ edges: [edge(short)] })).join()).toContain("leaves 10 before turning");
    const shortEnd = [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 90 }];
    expect(checkLayout(base({ edges: [edge(shortEnd)] })).join()).toContain("enters after 10");
  });

  it("leaves a two-point edge alone — it never turns", () => {
    const p = base({ nodes: [node("a", 0, 0), node("b", 124, 0)], edges: [edge([{ x: 120, y: 32 }, { x: 124, y: 32 }])] });
    expect(checkLayout(p)).toEqual([]);
  });

  it("catches overlapping nodes", () => {
    const p = base({ nodes: [node("a", 0, 0), node("b", 40, 0)] });
    expect(checkLayout(p).join()).toContain("overlap");
  });

  it("catches sheets reaching a neighbour, and leaves a leaf's gap alone", () => {
    const card = (path: string, x: number, y = 0) =>
      ({ ...node(path, x, y, 200, 96), kind: "card" }) as any;
    // 12px of bleed below with only 6px of gap: the sheets land on the neighbour
    expect(checkLayout(base({ nodes: [card("a", 0), card("b", 0, 102)] })).join())
      .toContain("sheets behind a reach b");
    // the same pair at the spacing the layout actually uses is fine
    expect(checkLayout(base({ nodes: [card("a", 0), card("b", 0, 128)] }))).toEqual([]);
    // the sheets are inset at the sides and never bleed right, so a tight
    // neighbour beside the card is left alone
    expect(checkLayout(base({ nodes: [card("a", 0), card("b", 206)] }))).toEqual([]);
    // a label pill LABEL_GAP under the card lands in the sheets; one spaced
    // from the sheets' base is clear
    const pill = (y: number) => ({ id: "e", from: "a", to: "x", label: "REST", points: [{ x: 100, y: 96 }, { x: 100, y: 200 }], labelRect: { x: 80, y, w: 40, h: 18 } }) as any;
    const under = [card("a", 0), node("x", 40, 200)];
    expect(checkLayout(base({ nodes: under, edges: [pill(106)] })).join())
      .toContain("sheets behind a reach the label on e");
    expect(checkLayout(base({ nodes: under, edges: [pill(118)] }))).toEqual([]);
    // a leaf has no sheets, so the same tight gap is legal for one
    expect(checkLayout(base({ nodes: [node("a", 0, 0), node("b", 126, 0)] }))).toEqual([]);
  });

  it("catches a wire through a node, a frame or a zone that is not its own", () => {
    // a → b straight across, with something standing in the gutter between them
    const across = edge([{ x: 120, y: 32 }, { x: 400, y: 32 }]);
    const ab = [node("a", 0, 0), node("b", 400, 0)];
    expect(checkLayout(base({ nodes: [...ab, node("c", 200, 0, 120)], edges: [across] })).join())
      .toContain("wire e1 crosses node c");
    const box = { x: 200, y: -20, w: 120, h: 104, depth: 0 };
    expect(checkLayout(base({ nodes: ab, edges: [across], frames: [{ path: "f", label: "F", ...box }] })).join())
      .toContain("wire e1 crosses frame f");
    expect(checkLayout(base({ nodes: ab, edges: [across], zones: [{ id: "z", label: "Z", kind: "vpc", labelPos: "top-left", ...box }] as any })).join())
      .toContain("wire e1 crosses zone z");
    // a zone that holds one of the ends is the wire's own: it has to cross that wall
    const around = { id: "z", label: "Z", kind: "vpc", labelPos: "top-left", x: 380, y: -20, w: 160, h: 104, depth: 0 };
    expect(checkLayout(base({ nodes: ab, edges: [across], zones: [around] as any }))).toEqual([]);
  });

  it("catches a wire that ends short of the node it names", () => {
    // stops in the gutter, 20px before b's wall
    expect(checkLayout(base({ edges: [edge([{ x: 120, y: 32 }, { x: 180, y: 32 }])] })).join())
      .toContain("wire e1 ends at (180,32), not on b");
    // stops on the wall of the frame around b rather than on b
    const framed = base({
      nodes: [node("a", 0, 0), { ...node("f.b", 200, 0), frame: "f" }],
      frames: [{ path: "f", label: "F", x: 180, y: -20, w: 160, h: 104, depth: 0 }],
      edges: [{ ...edge([{ x: 120, y: 32 }, { x: 180, y: 32 }]), to: "f.b" }],
    });
    expect(checkLayout(framed).join()).toContain("not on f.b");
  });

  it("catches a child escaping its frame", () => {
    const p = base({
      nodes: [{ ...node("a", 400, 0), frame: "f" }],
      frames: [{ path: "f", label: "F", x: 0, y: 0, w: 200, h: 100, depth: 0 }],
    });
    expect(checkLayout(p).join()).toContain("escapes its frame");
  });

  it("catches a member escaping its zone", () => {
    const p = base({
      nodes: [node("a", 400, 0)],
      zones: [{ id: "z", label: "Z", kind: "vpc", labelPos: "top-left", x: 0, y: 0, w: 200, h: 100, depth: 0 }] as any,
    });
    const ctx = { zoneMembers: new Map([["z", ["a"]]]) };
    expect(checkLayout(p, ctx).join()).toContain("escapes its zone");
  });

  it("catches stacked ports — and exempts a channel target", () => {
    const ports = [
      { edge: "e1", node: "b", side: "north", x: 50, y: 0 },
      { edge: "e2", node: "b", side: "north", x: 50, y: 0 },
    ] as any;
    expect(checkLayout(base({ ports })).join()).toContain("stack at b");
    // merging N sources into one entry port is exactly what `channel` does
    expect(checkLayout(base({ ports }), { channelTargets: new Set(["b"]) })).toEqual([]);
    // and what a `wrap` trunk does, at whichever end its wires share — but a
    // wire that is not part of the trunk may not join them on that port
    const bus = (id: string) => ({ ...edge([{ x: 60, y: 64 }, { x: 60, y: 100 }, { x: 260, y: 100 }, { x: 260, y: 64 }]), id, via: "bus" });
    expect(checkLayout(base({ ports, edges: [bus("e1"), bus("e2")] }))).toEqual([]);
    expect(checkLayout(base({ ports, edges: [bus("e1"), { ...bus("e2"), via: undefined }] })).join()).toContain("stack at b");
  });

  it("catches a label overlapping a node, and two labels overlapping", () => {
    const withLabel = (rect: any) => ({ ...edge([{ x: 60, y: 64 }, { x: 60, y: 100 }, { x: 260, y: 100 }, { x: 260, y: 64 }]), label: "x", labelRect: rect });
    // on a node
    expect(checkLayout(base({ edges: [withLabel({ x: 10, y: 10, w: 60, h: 18 })] })).join())
      .toContain("overlaps node");
    // two labels on each other
    const p2 = base({ edges: [
      withLabel({ x: 200, y: 100, w: 60, h: 18 }),
      { ...withLabel({ x: 210, y: 104, w: 60, h: 18 }), id: "e2" },
    ] });
    expect(checkLayout(p2).join()).toContain("labels of");
    // clear of everything: fine
    expect(checkLayout(base({ edges: [withLabel({ x: 200, y: 120, w: 60, h: 18 })] }))).toEqual([]);
  });

  it("catches a label lying across another edge's wire", () => {
    const e1 = { ...edge([{ x: 60, y: 64 }, { x: 60, y: 200 }]), label: "x", labelRect: { x: 40, y: 120, w: 60, h: 18 } };
    const e2 = (x: number) => ({ ...edge([{ x, y: 64 }, { x, y: 200 }]), id: "e2" });
    expect(labelsOnWires(base({ edges: [e1, e2(76)] }))).toEqual(["label of e1 sits on the wire e2"]);
    expect(labelsOnWires(base({ edges: [e1, e2(110)] }))).toEqual([]);
  });

  it("catches a note whose text is wider than its box", () => {
    // The shape of a real bug: two functions sized notes, only one learned
    // about the glyph gutter, and the paths served by the other reserved a box
    // 19px narrower than the text drawn into it.
    const text = "a reasonably long note", wide = runWidth(text, "plain", noteFont({ metrics: "inter", scale: 1 }));
    const prose = { lines: [{ y: 11, bullet: false, segs: [{ x: 0, w: wide, text, style: "plain" }] }], width: Math.ceil(wide), height: 15 };
    const note = (w: number) => ({ i: 0, x: 0, y: 200, w, h: 27, prose });
    expect(checkLayout(base({ notes: [note(60)] } as any)).join()).toContain("but its box is 60");
    expect(checkLayout(base({ notes: [note(200)] } as any))).toEqual([]);
  });

  it("catches a chip or badge sitting on a node", () => {
    const onNode = { x: 10, y: 10, w: 80, h: 20 };
    expect(checkLayout(base({ chips: [{ ...onNode, label: "Z", zone: "z" }] } as any)).join())
      .toContain("chip z overlaps");
    expect(checkLayout(base({ badges: [{ ...onNode, edgeId: "e1", nums: [1] }] } as any)).join())
      .toContain("badge on e1 overlaps");
    // clear of nodes: fine
    expect(checkLayout(base({ chips: [{ x: 300, y: 200, w: 80, h: 20, label: "Z", zone: "z" }] } as any)))
      .toEqual([]);
  });

  it("passes clean geometry", () => {
    const good = base({
      edges: [edge([{ x: 60, y: 64 }, { x: 60, y: 100 }, { x: 260, y: 100 }, { x: 260, y: 64 }])],
    });
    expect(checkLayout(good)).toEqual([]);
  });
});
