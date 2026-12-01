// Backgrounds (`src/backgrounds/`, docs/notes/backgrounds.md): named backgrounds
// drawn behind a diagram. What is held here, mechanically:
//
// - the set is well-formed: names are identifiers, labels and groups exist;
// - every background renders valid SVG in both themes, deterministically,
//   pairs into one adaptive file, and shares one document in the HTML export;
// - a light and a dark background differ only in colour, so their ids agree;
// - each background fits its size budget, and a field keeps what it had when the
//   canvas grows;
// - the language: `background` once for the project and refused in a view,
//   `none` refused in a source, unknown names, a second line, two files
//   disagreeing;
// - a render with no background is untouched (the goldens hold that);
// - a host that paints the background behind the diagram (the interactive export)
//   gets SVGs without it and one still background for the window.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  backdropSVG, backdropURL, backgroundList, buildProject, exportHTML, render, renderProject, themes,
} from "../src/index.js";
import { BACKGROUNDS, frameFill, paintBackground } from "../src/backgrounds/index.js";
import { MARK } from "../src/backgrounds/mark.generated.js";
import { validateSVG } from "../src/render/validate.js";
import { liftMark } from "../scripts/gen-backgrounds-mark.js";

const root = new URL("../../../", import.meta.url);
const FIXTURE = readFileSync(new URL("examples/payments/payments.squinch", root), "utf8");
const NAMES = BACKGROUNDS.map((b) => b.name);
const shape = (s: string) => s.replace(/\b(fill|stroke|stop-color|color|flood-color)="[^"]*"/g, '$1=""');

describe("the background set", () => {
  it("names are identifiers, unique, with a label, group and blurb", () => {
    expect(new Set(NAMES).size).toBe(NAMES.length);
    for (const b of backgroundList()) {
      expect(b.name, b.name).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(b.name).not.toBe("none");
      expect(b.label.length, b.name).toBeGreaterThan(0);
      expect(b.group.length, b.name).toBeGreaterThan(0);
      expect(b.blurb.length, b.name).toBeGreaterThan(20);
    }
  });

  it("is grouped by what a background looks like, each group in one run", () => {
    // The picker, the editor's setting and the skill's reference all list the
    // set in this order under these headings. The first grouping followed the
    // order the set was designed in and opened with a group called "Earlier".
    const groups = [...new Set(BACKGROUNDS.map((b) => b.group))];
    expect(groups).toEqual(["Squinch", "Light and colour", "Sky and space", "Grids and paper", "Line work", "Pattern and texture"]);
    // no group is split: its members are consecutive
    expect(BACKGROUNDS.map((b) => b.group).filter((g, i, a) => g !== a[i - 1])).toEqual(groups);
    expect(BACKGROUNDS[0].name).toBe("mark");
  });

  it("is the size the README says", () => {
    const readme = readFileSync(new URL("README.md", root), "utf8");
    expect(readme).toMatch(new RegExp(`picks one of ${NAMES.length} named backgrounds`));
  });

  it("draws the mark from docs/assets/mark.svg, not a copy of its own", () => {
    // The brand mark is drawn once (CLAUDE.md). The generated module is a
    // lift of it; re-run scripts/gen-backgrounds-mark.ts after a change.
    const fresh = liftMark(readFileSync(new URL("docs/assets/mark.svg", root), "utf8"));
    expect(JSON.parse(JSON.stringify(MARK))).toEqual(fresh);
  });
});

describe.each(NAMES)("background %s", (name) => {
  it("renders valid SVG in both themes, deterministically", async () => {
    for (const theme of ["light", "dark"]) {
      const a = await render(FIXTURE, { theme, background: name });
      expect(a.ok, `${name}/${theme}`).toBe(true);
      expect(a.background).toBe(name);
      expect(validateSVG(a.svg!).ok, `${name}/${theme}`).toBe(true);
      expect(a.svg).toContain(`data-background="${name}"`);
      const b = await render(FIXTURE, { theme, background: name });
      expect(b.svg).toBe(a.svg);
    }
  });

  it("differs between light and dark only in colour", () => {
    const l = paintBackground(name, 1448, 1040, themes.light);
    const d = paintBackground(name, 1448, 1040, themes.dark);
    expect(shape(d.defs + d.layer)).toBe(shape(l.defs + l.layer));
  });

  it("pairs into one adaptive file", async () => {
    const r = await render(FIXTURE, { adaptive: true, background: name });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    expect(validateSVG(r.svg!).ok).toBe(true);
  });

  it("stays within its size budget", () => {
    // ~10 KB gzipped at the reference canvas, so a background never costs
    // more than the diagram it sits under.
    for (const t of [themes.light, themes.dark]) {
      const g = paintBackground(name, 1448, 1040, t);
      const gz = gzipSync(g.defs + g.layer).length;
      expect(gz, `${name}: ${gz} bytes gzipped`).toBeLessThan(10 * 1024);
    }
  });

  it("keeps what it adds to an interactive export under a ceiling", () => {
    // The export embeds the background four times: a wide and a tall cut, in each
    // palette. The budget above looks at one background at one size, so nothing
    // looked at this, which is what a reader actually downloads. The ceiling
    // is where the heaviest stood when it was set (Nebula, 393 KB; most are
    // under 60) — a record of today, so a background that grows past it is a
    // decision rather than an accident.
    let bytes = 0;
    for (const t of [themes.light, themes.dark])
      for (const cut of ["wide", "tall"] as const) bytes += backdropURL(name, cut, t, `-bd-${t.name}`).length;
    expect(bytes, `${name}: ${Math.round(bytes / 1024)} KB in an export`).toBeLessThan(420 * 1024);
  });

  it("paints a still backdrop for a wide and a tall window, deterministically", () => {
    for (const t of [themes.light, themes.dark])
      for (const [w, h] of [[1600, 1000], [1000, 1600]]) {
        const a = backdropSVG(name, w, h, t, "-bd");
        expect(validateSVG(a).ok, `${name}/${t.name} ${w}x${h}`).toBe(true);
        expect(a).toContain('preserveAspectRatio="xMidYMid slice"');
        expect(backdropSVG(name, w, h, t, "-bd")).toBe(a);
      }
  });

  it("draws at the smallest and the largest canvases", () => {
    for (const [w, h] of [[64, 64], [384, 470], [4000, 2500]]) {
      const g = paintBackground(name, w, h, themes.dark);
      expect(validateSVG(`<svg xmlns="http://www.w3.org/2000/svg"><defs>${g.defs}</defs>${g.layer}</svg>`).ok).toBe(true);
    }
  });
});

describe("facets", () => {
  // It paints no base under its triangles, so they have to reach every edge.
  // They did not: jitter pulled the last row and column inward, and a canvas
  // ending late in a 130px cell (1400 wide, 760 tall) showed wedges of nothing.
  it("covers the whole canvas, at sizes that end anywhere in a cell", () => {
    const inside = (px: number, py: number, t: number[]) => {
      const side = (i: number, j: number) => (t[j] - t[i]) * (py - t[i + 1]) - (t[j + 1] - t[i + 1]) * (px - t[i]);
      const a = side(0, 2), b = side(2, 4), c = side(4, 0);
      return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0);
    };
    for (const [w, h] of [[1448, 1040], [1400, 900], [1000, 760], [640, 480], [1290, 1160], [1600, 1000], [1000, 1600]]) {
      const tris = [...paintBackground("facets", w, h, themes.dark).layer.matchAll(/points="([^"]*)"/g)]
        .map((m) => m[1].split(/[ ,]/).map(Number));
      const edge: [number, number][] = [];
      for (let x = 0.5; x < w; x += 3) edge.push([x, 0.5], [x, h - 0.5]);
      for (let y = 0.5; y < h; y += 3) edge.push([0.5, y], [w - 0.5, y]);
      const bare = edge.filter(([x, y]) => !tris.some((t) => inside(x, y, t)));
      expect(bare, `${w}x${h}`).toEqual([]);
    }
  });
});

describe("fields keep what they had when the canvas grows", () => {
  const fields = BACKGROUNDS.filter((b) => b.kind === "field").map((b) => b.name);
  it.each(fields)("%s", (name) => {
    // Only the size-dependent attributes (the canvas-sized rects, and the
    // centre, radius and transform of the vignette and the top lift) may
    // move; the texture does not.
    const strip = (s: string) =>
      s.replace(/sq-bg-[a-z-]+-[0-9a-f]{8}-/g, "")
        .replace(/ (x|y|width|height|cx|cy|r)="-?[\d.]+"/g, "")
        .replace(/ gradientTransform="[^"]*"/g, "");
    const a = paintBackground(name, 1448, 1040, themes.light);
    const b = paintBackground(name, 1456, 1048, themes.light);
    expect(strip(b.defs + b.layer)).toBe(strip(a.defs + a.layer));
  });
});

describe("goldens", () => {
  // A fingerprint per background and theme of a whole render, so a change to
  // a background is a reviewed change. UPDATE_GOLDEN=1 to rebless, after looking.
  const file = new URL("golden/backgrounds.json", import.meta.url);
  it("match", async () => {
    const got: Record<string, string> = {};
    for (const name of NAMES)
      for (const theme of ["light", "dark"]) {
        const r = await render(FIXTURE, { theme, background: name });
        got[`${name}.${theme}`] = createHash("sha256").update(r.svg!).digest("hex");
      }
    if (process.env.UPDATE_GOLDEN || !existsSync(file)) {
      writeFileSync(file, JSON.stringify(got, null, 2) + "\n");
      return;
    }
    expect(got).toEqual(JSON.parse(readFileSync(file, "utf8")));
  });
});

describe("rendering over a background", () => {
  it("leaves a render with no background as it was", async () => {
    const plain = await render(FIXTURE, { theme: "dark" });
    const none = await render(FIXTURE, { theme: "dark", background: "none" });
    expect(none.svg).toBe(plain.svg);
    expect(plain.svg).not.toContain("sq-bg-");
    expect(none.background).toBeUndefined();
  });

  it("cuts the wires under zone chips instead of painting the canvas over them", async () => {
    const r = await render(FIXTURE, { theme: "light", background: "mark" });
    expect(r.svg).toMatch(/<mask id="sq-knock-[0-9a-f]{8}"/);
    expect(r.svg).toMatch(/<g mask="url\(#sq-knock-/);
    // no canvas-coloured slab is left behind
    expect(r.svg).not.toContain(`fill="${themes.light.canvas}"/>`.replace("/>", "") + ` rx="4"`);
  });

  it("puts an opaque patch under faded cards, so they do not read as glass", async () => {
    const src = `system a "A" { x = sys/server "X" }\nsystem b "B" { y = sys/server "Y" }\na.x -> b.y\nview a { scope a }`;
    const r = await render(src, { theme: "dark", background: "tide" });
    expect(r.ok).toBe(true);
    // the context card for b
    expect(r.svg).toMatch(new RegExp(`<rect x="[\\d.]+" y="[\\d.]+" width="[\\d.]+" height="[\\d.]+" rx="8" fill="${themes.dark.canvas}"/>\\n<g data-path="b" data-kind="context-card" opacity="0.75">`));
  });

  it("shares one HTML document across views and both palettes", async () => {
    const r = await exportHTML([{ name: "payments.squinch", src: FIXTURE }], { background: "watermark" });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    // The chrome keeps the theme's own canvas colour. It took the background's
    // edge colour while each view carried its background and the window showed
    // bars round it; the still backdrop covers the window, and nothing but
    // one nav button could be seen to change.
    expect(r.html).toContain(`--sq-canvas:${themes.dark.canvas}`);
  });

  it("sets zone chips on a canvas plate, so a bright background can't wash out the label", async () => {
    for (const theme of ["light", "dark"] as const) {
      const svg = (await render(FIXTURE, { theme, background: "flare" })).svg!;
      const chips = [...svg.matchAll(/<g data-kind="zone-chip"[^>]*>([\s\S]*?)<\/g>/g)];
      expect(chips.length).toBeGreaterThan(0);
      for (const [, body] of chips)
        expect(body.startsWith("<rect ") && body.slice(0, body.indexOf(">")).includes(`fill="${themes[theme].canvas}"`)).toBe(true);
    }
  });

  it("leaves the background out for a host that paints it behind", async () => {
    const full = await render(FIXTURE, { theme: "light", background: "mark" });
    const behind = await render(FIXTURE, { theme: "light", background: "mark", backgroundBehind: true });
    expect(behind.ok).toBe(true);
    expect(behind.background).toBe("mark");
    expect(validateSVG(behind.svg!).ok).toBe(true);
    expect(behind.svg).not.toContain('data-kind="background"');
    expect(behind.svg).not.toContain("sq-bg-");
    // still styled for the background: the wires are cut, not painted over
    expect(behind.svg).toMatch(/<g mask="url\(#sq-knock-/);
    expect(behind.svg!.length).toBeLessThan(full.svg!.length);
    // and with no background it changes nothing
    const plain = await render(FIXTURE, { theme: "dark" });
    expect((await render(FIXTURE, { theme: "dark", backgroundBehind: true })).svg).toBe(plain.svg);
  });

  it("keeps the background still behind the camera in the HTML export", async () => {
    const files = [{ name: "payments.squinch", src: FIXTURE }];
    const r = await exportHTML(files, { background: "horizon" });
    expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
    // no view carries its own background: one is painted behind the stage
    expect(r.html).not.toContain('data-kind="background"');
    expect(r.html).toContain("body::before{");
    expect(r.html).toContain("@media (orientation:portrait)");
    for (const t of ["light", "dark"])
      expect(r.html).toMatch(new RegExp(`:root\\[data-theme="${t}"\\]\\{[^}]*--sq-bd-l:url\\("data:image/svg\\+xml,[^"]+"\\);--sq-bd-p:url\\("data:image/svg\\+xml,`));
    expect((await exportHTML(files, { background: "horizon" })).html).toBe(r.html);
    // and none without a background
    const plain = await exportHTML(files, { background: "none" });
    expect(plain.html).not.toContain("--sq-bd-");
    expect(plain.html).not.toContain("body::before");
  });

  it("fills frames by what the background declares, without drawing it", () => {
    // tint unless the spec says veil; a coloured veil for a coloured background
    expect(frameFill("aurora", themes.dark)).toBe("#FFFFFF08");
    expect(frameFill("aurora", themes.light)).toBe("#0000000B");
    expect(frameFill("contour", themes.dark)).toBe(`${themes.dark.surfaceAlt}C7`);
    expect(frameFill("blueprint", themes.dark)).toBe("#132640D9");
    expect(frameFill("blueprint", themes.light)).toBe("#E3EAF1D9");
    const veiled = BACKGROUNDS.filter((b) => b.frame).map((b) => b.name).sort();
    expect(veiled).toEqual(["blueprint", "circuit", "contour", "field", "grid", "iso", "micro-camo", "ripple"]);
  });
});

describe("the background statement", () => {
  const diag = (src: string | { name: string; src: string }[]) => {
    const files = typeof src === "string" ? [{ name: "a.squinch", src }] : src;
    return buildProject(files).diagnostics.filter((d) => d.severity === "error");
  };
  const SYS = `system s "S" { a = sys/server "A" }\n`;

  it("sets one background for every view, which only a host overrides", async () => {
    const src = `background mark\n${SYS}view s { title "S" }\nview t { scope s }`;
    expect(diag(src)).toEqual([]);
    for (const view of ["s", "t"])
      expect((await renderProject([{ name: "a", src }], { view })).background).toBe("mark");
    // the caller's choice wins, and `none` is how a caller turns it off
    expect((await renderProject([{ name: "a", src }], { view: "t", background: "grid" })).background).toBe("grid");
    expect((await renderProject([{ name: "a", src }], { view: "t", background: "none" })).background).toBeUndefined();
  });

  it("refuses a background inside a view, saying where the line goes", () => {
    // It was allowed for a week: a view could override the file's background or
    // turn it off. The interactive export paints one background behind every
    // view, so it could not show what a render of that view showed.
    const [moved] = diag(`${SYS}view s { background tide }`);
    expect(moved.message).toBe("`background` is set once for the whole project, not per view");
    expect(moved.fix).toBe("move it to the top of the file, beside `theme`: `background tide`");
    const [extra] = diag(`background mark\n${SYS}view s { background none }`);
    expect(extra.fix).toBe("delete this line — the file's `background mark` is drawn behind every view");
    expect(diag(`${SYS}view s { background none }`)[0].fix).toContain("every view already draws on the flat canvas");
    // one error a line, and a name that is not one still gets a line to write
    const both = diag(`${SYS}view s { background tyde\n background mark }`);
    expect(both.map((d) => d.fix)).toEqual([
      "move it to the top of the file, beside `theme`: `background mark`",
      "move it to the top of the file, beside `theme`: `background mark`",
    ]);
  });

  it("refuses `background none` in a source: no line is none", () => {
    const [d] = diag(`background none\n${SYS}`);
    expect(d.message).toContain("`background none` sets nothing");
    expect(d.fix).toBe("delete this line");
  });

  it("refuses an unknown name with a did-you-mean", async () => {
    const [d] = diag(`background marc\n${SYS}`);
    expect(d.message).toBe("unknown background `marc`");
    expect(d.fix).toContain("`mark`");
    const r = await render(SYS, { background: "tyde" });
    expect(r.ok).toBe(false);
    expect(r.diagnostics.at(-1)!.fix).toContain("`tide`");
  });

  it("refuses a second line in one file", () => {
    expect(diag(`background mark\nbackground tide\n${SYS}`)[0].message).toBe("this file already sets a `background`");
  });

  it("refuses two files that disagree, naming the first", () => {
    const [d] = diag([
      { name: "a.squinch", src: `background mark\n${SYS}` },
      { name: "b.squinch", src: `background tide\n` },
    ]);
    expect(d.message).toBe("`background tide` disagrees with `background mark` in a.squinch");
    expect(diag([
      { name: "a.squinch", src: `background mark\n${SYS}` },
      { name: "b.squinch", src: `background mark\n` },
    ])).toEqual([]);
  });

  it("is still an identifier everywhere else", () => {
    // `background` is a keyword by @extend, like `theme`: a node may be called it
    expect(diag(`system background "B" { a = sys/server "A" }`)).toEqual([]);
  });
});
