import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "../src/index.js";
import { BOOLEAN_FLAGS } from "../src/args.js";
import { watchPaths } from "../src/watch.js";
import { BACKOFF_MS, GRACE_MS } from "../src/update.js";

let dir: string;
let out: string[];
let err: string[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "squinch-cli-"));
  out = [];
  err = [];
  vi.spyOn(console, "log").mockImplementation((...a) => void out.push(a.join(" ")));
  vi.spyOn(console, "error").mockImplementation((...a) => void err.push(a.join(" ")));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const GOOD = `pack aws
system app "App" {
  api = aws/api-gateway "API"
  fn  = aws/lambda "Handler"
  api -> fn
}
view app {}
`;

describe("squinch cli", () => {
  it("init scaffolds a project that immediately checks clean", async () => {
    expect(await main(["init", dir])).toBe(0);
    expect(existsSync(join(dir, "diagram.squinch"))).toBe(true);
    expect(await main(["check", join(dir, "diagram.squinch")])).toBe(0);
  });

  it("init refuses to overwrite", async () => {
    await main(["init", dir]);
    expect(await main(["init", dir])).toBe(1);
    expect(err.join()).toContain("not overwriting");
  });

  it("skill installs the bundled SKILL.md for cross-agent discovery", async () => {
    expect(await main(["skill", dir])).toBe(0);
    const file = join(dir, ".agents", "skills", "squinch", "SKILL.md");
    expect(existsSync(file)).toBe(true);
    // Byte-equal to the canonical file once the install-time version stamp is
    // removed: still the freshness gate that fires locally when someone edits
    // SKILL.md and skips the generator.
    const canonical = readFileSync(
      new URL("../../skill/skills/squinch/SKILL.md", import.meta.url), "utf8");
    const written = readFileSync(file, "utf8");
    expect(written).toMatch(/<!-- installed by squinch \d+\.\d+\.\d+ /);
    expect(written.replace(/\n<!-- installed by squinch [^\n]*-->\n/, "")).toBe(canonical);
    // No Claude Code markers in an empty dir, so no .claude/ copy.
    expect(existsSync(join(dir, ".claude"))).toBe(false);
  });

  it("skill installs the whole directory — every reference file, byte-equal and unstamped", async () => {
    // SKILL.md points at references/; an install that wrote the body alone
    // would leave every pointer dangling. The canonical set is read off disk
    // rather than the generated constant, so a stale constant fails here too.
    expect(await main(["skill", dir])).toBe(0);
    const canonicalDir = fileURLToPath(new URL("../../skill/skills/squinch/references/", import.meta.url));
    const refs = readdirSync(canonicalDir).sort();
    expect(refs).toEqual(["backgrounds.md", "cookbook.md", "icons.md", "layout.md", "styling.md", "tables.md", "views.md"]);
    const installed = join(dir, ".agents", "skills", "squinch", "references");
    expect(readdirSync(installed).sort()).toEqual(refs);
    for (const r of refs)
      expect(readFileSync(join(installed, r), "utf8")).toBe(readFileSync(join(canonicalDir, r), "utf8"));
  });

  it("skill replaces references/ whole — a file an older install shipped does not linger", async () => {
    const refs = join(dir, ".agents", "skills", "squinch", "references");
    await main(["skill", dir]);
    writeFileSync(join(refs, "retired.md"), "from an older squinch\n");
    expect(await main(["skill", dir])).toBe(0);
    expect(existsSync(join(refs, "retired.md"))).toBe(false);
    expect(existsSync(join(refs, "cookbook.md"))).toBe(true);
  });

  it("skill detects Claude Code in the project and installs there too", async () => {
    writeFileSync(join(dir, "CLAUDE.md"), "# project\n");
    expect(await main(["skill", dir])).toBe(0);
    expect(existsSync(join(dir, ".agents", "skills", "squinch", "SKILL.md"))).toBe(true);
    expect(existsSync(join(dir, ".claude", "skills", "squinch", "SKILL.md"))).toBe(true);
    expect(err.join("\n")).toContain("detected Claude Code");
  });

  it("skill --claude forces the .claude/ copy without markers", async () => {
    expect(await main(["skill", dir, "--claude"])).toBe(0);
    expect(existsSync(join(dir, ".claude", "skills", "squinch", "SKILL.md"))).toBe(true);
    // Asked-for, not detected — no detection message.
    expect(err.join("\n")).not.toContain("detected Claude Code");
  });

  it("skill overwrites a stale install silently — the inverse of init", async () => {
    const file = join(dir, ".agents", "skills", "squinch", "SKILL.md");
    await main(["skill", dir]);
    writeFileSync(file, "stale");
    expect(await main(["skill", dir])).toBe(0);
    expect(readFileSync(file, "utf8")).not.toBe("stale");
  });

  it("skill --print emits the skill to stdout and writes nothing", async () => {
    expect(await main(["skill", dir, "--print"])).toBe(0);
    expect(out.join("\n")).toContain("name: squinch");
    expect(readdirSync(dir)).toEqual([]);
  });

  it("skill --print carries every file — the body first, each reference under a comment naming it", async () => {
    // One stream for a harness that pastes the skill into a prompt. The
    // comment is how a reader splits it back into the directory.
    expect(await main(["skill", dir, "--print"])).toBe(0);
    const text = out.join("\n");
    const canonicalDir = fileURLToPath(new URL("../../skill/skills/squinch/", import.meta.url));
    const body = readFileSync(join(canonicalDir, "SKILL.md"), "utf8");
    expect(text.indexOf("name: squinch")).toBeLessThan(text.indexOf("<!-- references/"));
    for (const r of ["cookbook.md", "icons.md"]) {
      const at = text.indexOf(`<!-- references/${r} -->\n`);
      expect(at, r).toBeGreaterThan(0);
      const content = readFileSync(join(canonicalDir, "references", r), "utf8").trimEnd();
      expect(text.slice(at + `<!-- references/${r} -->\n`.length).startsWith(content), r).toBe(true);
    }
    // the body is whole: every pointer the stream's reader will follow is in it
    for (const m of body.matchAll(/`(references\/[a-z-]+\.md)`/g)) expect(text).toContain(`<!-- ${m[1]} -->`);
  });

  // os.homedir() reads the env at call time, so pointing both platforms'
  // variables at the temp dir is enough — no module mocking.
  const asHome = async (run: () => Promise<unknown>) => {
    const home = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
    process.env.HOME = dir;
    process.env.USERPROFILE = dir;
    try {
      await run();
    } finally {
      process.env.HOME = home.HOME;
      process.env.USERPROFILE = home.USERPROFILE;
    }
  };

  it("skill --global writes the cross-agent dir under the home directory", async () => {
    // ~/.agents/skills is Codex's user scope, so --global has to reach it —
    // it used to write only Claude Code's.
    await asHome(async () => {
      expect(await main(["skill", "--global"])).toBe(0);
      expect(existsSync(join(dir, ".agents", "skills", "squinch", "SKILL.md"))).toBe(true);
      expect(existsSync(join(dir, ".claude"))).toBe(false);
    });
  });

  it("skill --global detects Claude Code for the account and installs there too", async () => {
    mkdirSync(join(dir, ".claude"));
    await asHome(async () => {
      expect(await main(["skill", "--global"])).toBe(0);
      expect(existsSync(join(dir, ".agents", "skills", "squinch", "SKILL.md"))).toBe(true);
      expect(existsSync(join(dir, ".claude", "skills", "squinch", "SKILL.md"))).toBe(true);
      expect(err.join("\n")).toContain("detected Claude Code");
    });
  });

  it("skill --global --claude forces the .claude/ copy without markers", async () => {
    await asHome(async () => {
      expect(await main(["skill", "--global", "--claude"])).toBe(0);
      expect(existsSync(join(dir, ".agents", "skills", "squinch", "SKILL.md"))).toBe(true);
      expect(existsSync(join(dir, ".claude", "skills", "squinch", "SKILL.md"))).toBe(true);
      expect(err.join("\n")).not.toContain("detected Claude Code");
    });
  });

  it("skill --global rejects a path — they contradict each other", async () => {
    expect(await main(["skill", dir, "--global"])).toBe(2);
    expect(err.join("\n")).toContain("drop the path");
  });

  it("check reports errors with fixes and exits 1", async () => {
    const f = join(dir, "bad.squinch");
    writeFileSync(f, `system s "S" {\n fn = aws/lambd "F"\n}`);
    expect(await main(["check", f])).toBe(1);
    expect(err.join("\n")).toContain("did you mean `aws/lambda`?");
  });

  it("check --format json emits a machine-readable payload", async () => {
    const f = join(dir, "bad.squinch");
    writeFileSync(f, `system s "S" {\n a = aws/lambda "A"\n a -> ghost\n}`);
    expect(await main(["check", f, "--format", "json"])).toBe(1);
    const payload = JSON.parse(out.join("\n"));
    expect(payload.ok).toBe(false);
    expect(payload.errors).toBe(1);
    expect(payload.diagnostics[0]).toMatchObject({
      severity: "error",
      file: "bad.squinch",
    });
    expect(payload.diagnostics[0].loc.line).toBe(3);
  });

  it("render writes a file with -o", async () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, GOOD);
    const target = join(dir, "d.svg");
    expect(await main(["render", f, "-o", target])).toBe(0);
    expect(readFileSync(target, "utf8")).toContain("<svg");
  });

  it("--sync writes both themes, stamped, and a picture snippet — no lockfile", async () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, GOOD);
    expect(await main(["render", f, "--sync"])).toBe(0);
    const files = readdirSync(dir).sort();
    expect(files).toContain("d.app.light.svg");
    expect(files).toContain("d.app.dark.svg");
    expect(files).not.toContain("squinch.lock");
    expect(out.join("\n")).toContain("prefers-color-scheme: dark");
    // determinism is per tool version, and the version travels in the render
    const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    for (const svg of ["d.app.light.svg", "d.app.dark.svg"])
      expect(readFileSync(join(dir, svg), "utf8")).toMatch(
        new RegExp(`^<svg[^>]*\\sdata-squinch="${manifest.version.replace(/\./g, "\\.")}">`),
      );
  });

  it("--sync removes the lockfile an older squinch left behind, and says so", async () => {
    // nothing reads it, and left behind it asserts a version forever
    const f = join(dir, "d.squinch");
    writeFileSync(f, GOOD);
    writeFileSync(join(dir, "squinch.lock"), JSON.stringify({ version: "0.2.0", files: { "d.app.light.svg": "abc" } }));
    expect(await main(["render", f, "--sync"])).toBe(0);
    expect(existsSync(join(dir, "squinch.lock"))).toBe(false);
    expect(err.join("\n")).toContain("removed");
    expect(err.join("\n")).toContain("data-squinch");
    // idempotent — watch re-runs the sync branch on every change
    err = [];
    expect(await main(["render", f, "--sync"])).toBe(0);
    expect(err.join("\n")).not.toContain("removed");
  });

  it("--sync leaves a squinch.lock it did not write alone", async () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, GOOD);
    writeFileSync(join(dir, "squinch.lock"), "not ours\n");
    expect(await main(["render", f, "--sync"])).toBe(0);
    expect(readFileSync(join(dir, "squinch.lock"), "utf8")).toBe("not ours\n");
    expect(err.join("\n")).not.toContain("removed");
    // --check never writes to the checkout, so it never removes one either
    writeFileSync(join(dir, "squinch.lock"), JSON.stringify({ version: "0.2.0", files: {} }));
    expect(await main(["render", f, "--check"])).toBe(0);
    expect(existsSync(join(dir, "squinch.lock"))).toBe(true);
  });

  it("--check passes when in sync and fails when stale", async () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, GOOD);
    await main(["render", f, "--sync"]);
    expect(await main(["render", f, "--check"])).toBe(0);

    writeFileSync(f, GOOD.replace("api -> fn", "api -> fn\n  fn -> api"));
    err = [];
    expect(await main(["render", f, "--check"])).toBe(1);
    expect(err.join("\n")).toContain("--sync");
  });

  it("--check compares the picture, not the version that drew it", async () => {
    // the stamp describes the render; it is not an input to "is this stale?".
    // A file drawn by an older squinch — or one from before the stamp existed
    // — that shows the same picture is in sync, and a version bump changes
    // nothing here
    const f = join(dir, "d.squinch");
    writeFileSync(f, GOOD);
    await main(["render", f, "--sync"]);
    const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    const light = join(dir, "d.app.light.svg");
    const svg = readFileSync(light, "utf8");
    expect(svg).toContain(`data-squinch="${manifest.version}"`);

    writeFileSync(light, svg.replace(`data-squinch="${manifest.version}"`, 'data-squinch="0.0.1"'));
    expect(await main(["render", f, "--check"])).toBe(0);

    writeFileSync(light, svg.replace(` data-squinch="${manifest.version}"`, ""));
    expect(await main(["render", f, "--check"])).toBe(0);

    // …but the picture still has to match
    writeFileSync(light, svg.replace(` data-squinch="${manifest.version}"`, "").replace("</svg>", "<!-- x --></svg>"));
    err = [];
    expect(await main(["render", f, "--check"])).toBe(1);
    expect(err.join("\n")).toContain("stale");
  });

  it("--check fails when the committed SVG is missing entirely", async () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, GOOD);
    expect(await main(["render", f, "--check"])).toBe(1);
    expect(err.join("\n")).toContain("stale or missing");
  });

  it("renders a directory as one merged project", async () => {
    writeFileSync(join(dir, "a.squinch"), `system a "A" {\n x = aws/lambda "X"\n}`);
    writeFileSync(join(dir, "b.squinch"), `system b "B" {\n y = aws/dynamodb "Y"\n}\na.x -> b.y`);
    writeFileSync(join(dir, "views.squinch"), `view all {\n include *\n}`);
    expect(await main(["check", dir])).toBe(0);
    expect(await main(["render", dir, "--view", "all", "-o", join(dir, "o.svg")])).toBe(0);
    expect(readFileSync(join(dir, "o.svg"), "utf8")).toContain("<svg");
  });

  it("icons search takes comma-separated queries in one call", async () => {
    expect(await main(["icons", "search", "queue,", "llm"])).toBe(0);
    expect(out.join("\n")).toContain("— queue");
    expect(out.join("\n")).toContain("— llm");
    expect(out.join("\n")).toContain("aws/simple-queue-service");
    expect(out.join("\n")).toContain("sys/llm");
    out = [];
    // one dud among live queries is not a failure — the sections say which
    expect(await main(["icons", "search", "lambda,", "zzzz"])).toBe(0);
    expect(out.join("\n")).toContain("no icons match `zzzz`");
  });

  it("icons search labels near-misses instead of answering nothing", async () => {
    expect(await main(["icons", "search", "object", "storage"])).toBe(0);
    expect(out.join("\n")).toContain("no exact match for `object storage` — closest:");
    expect(out.join("\n")).toContain("aws/simple-storage-service");
  });

  it("icons search finds ids and reports misses", async () => {
    expect(await main(["icons", "search", "lambda"])).toBe(0);
    expect(out.join()).toContain("aws/lambda");
    out = [];
    expect(await main(["icons", "search", "zzzz"])).toBe(1);
  });

  it("unknown command and missing path are usage errors", async () => {
    expect(await main(["frobnicate"])).toBe(2);
    expect(await main(["check"])).toBe(2);
    expect(await main(["render", join(dir, "missing.squinch")])).toBe(2);
  });
});

/** PNG dimensions live in the IHDR chunk, bytes 16..24 of a well-formed file. */
function pngSize(buf: Buffer): { w: number; h: number } {
  expect(buf.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

describe("png export", () => {
  const write = () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, GOOD);
    return f;
  };
  /** the same diagram as SVG, for comparing against its rasterization */
  const refSvg = async (f: string) => {
    await main(["render", f, "-o", join(dir, "ref.svg")]);
    return readFileSync(join(dir, "ref.svg"), "utf8");
  };

  it("infers png from the output extension, at the diagram's natural size", async () => {
    const f = write();
    const svg = await refSvg(f);
    const target = join(dir, "d.png");
    expect(await main(["render", f, "-o", target])).toBe(0);
    const { w } = pngSize(readFileSync(target));
    expect(w).toBe(Number(svg.match(/<svg[^>]*\swidth="(\d+)"/)![1]));
  });

  it("a `link:` changes no pixel: a PNG has nowhere to put one", async () => {
    const plain = write();
    const f = join(dir, "linked.squinch");
    writeFileSync(f, GOOD.replace(`"Handler"`, `"Handler" { link: "https://example.com/a?b=1&c=2" }`));
    expect(readFileSync(f, "utf8")).toContain("link:");
    expect(await main(["render", plain, "-o", join(dir, "plain.png")])).toBe(0);
    expect(await main(["render", f, "-o", join(dir, "linked.png")])).toBe(0);
    expect(readFileSync(join(dir, "linked.png")).equals(readFileSync(join(dir, "plain.png")))).toBe(true);
  });

  it("--scale and --width resize, keeping the aspect ratio", async () => {
    const f = write();
    await main(["render", f, "-o", join(dir, "1x.png")]);
    const base = pngSize(readFileSync(join(dir, "1x.png")));

    await main(["render", f, "--scale", "2", "-o", join(dir, "2x.png")]);
    expect(pngSize(readFileSync(join(dir, "2x.png")))).toEqual({ w: base.w * 2, h: base.h * 2 });

    await main(["render", f, "--width", "400", "-o", join(dir, "w.png")]);
    const wide = pngSize(readFileSync(join(dir, "w.png")));
    expect(wide.w).toBe(400);
    expect(wide.h / wide.w).toBeCloseTo(base.h / base.w, 1);
  });

  it("is deterministic, and never reads fonts from the machine", async () => {
    // The whole risk of rasterizing: resvg ignores the @font-face our SVGs
    // embed, so if the sfnt faces weren't wired up it would quietly substitute
    // an installed font — or drop the text — and still exit 0. Two renders
    // matching byte-for-byte only proves repeatability, so also assert the
    // text is actually *there*: a diagram with no glyphs drawn compresses far
    // smaller than one with them.
    const f = write();
    const svg = await refSvg(f);
    await main(["render", f, "-o", join(dir, "a.png")]);
    await main(["render", f, "-o", join(dir, "b.png")]);
    const a = readFileSync(join(dir, "a.png"));
    expect(a.equals(readFileSync(join(dir, "b.png")))).toBe(true);

    // Rasterizing the same SVG with an empty font set is what "resvg couldn't
    // find our faces" would look like. It must not match what we ship.
    const { Resvg } = await import("@resvg/resvg-js");
    const fontless = new Resvg(svg, {
      font: { loadSystemFonts: false, fontFiles: [], defaultFontFamily: "Inter" },
    }).render().asPng();
    expect(a.length).toBeGreaterThan(fontless.length);
  });

  it("rejects png to stdout, unknown formats, and conflicting sizes", async () => {
    const f = write();
    expect(await main(["render", f, "--format", "png"])).toBe(2);
    expect(err.join()).toContain("give it a destination");
    expect(await main(["render", f, "--format", "webp", "-o", join(dir, "x")])).toBe(2);
    expect(err.join()).toContain("use svg | png");
    expect(await main(["render", f, "--scale", "2", "--width", "400", "-o", join(dir, "x.png")])).toBe(2);
    expect(err.join()).toContain("pick one");
    expect(await main(["render", f, "--scale", "-1", "-o", join(dir, "x.png")])).toBe(2);
    expect(err.join()).toContain("positive number");
  });
});

describe("diff", () => {
  const BASE = `pack aws
system s "S" {
  api = aws/lambda "API"
  db  = aws/dynamodb "DB" datastore
  api -> db "writes"
}
`;
  const write = (name: string, src: string) => {
    const p = join(dir, name);
    writeFileSync(p, src);
    return p;
  };

  it("compares two paths and separates the weights", async () => {
    const before = write("before.squinch", BASE);
    const after = write("after.squinch", BASE.replace("api -> db", "api ~> db").replace(`"DB"`, `"Orders"`));
    expect(await main(["diff", before, after])).toBe(0);
    const text = out.join("\n");
    expect(text).toContain("structural");
    expect(text).toContain("1 structural, 1 cosmetic");
  });

  it("--format json is machine-readable", async () => {
    const before = write("before.squinch", BASE);
    const after = write("after.squinch", BASE.replace("api -> db", "api ~> db"));
    expect(await main(["diff", before, after, "--format", "json"])).toBe(0);
    const parsed = JSON.parse(out.join("\n"));
    expect(parsed.structural).toBe(1);
    expect(parsed.changes[0].weight).toBe("structural");
  });

  it("--fail-on gates CI by weight", async () => {
    const before = write("before.squinch", BASE);
    const structural = write("structural.squinch", BASE.replace("api -> db", "api ~> db"));
    const cosmetic = write("cosmetic.squinch", BASE.replace(`"DB"`, `"Orders"`));
    expect(await main(["diff", before, structural, "--fail-on", "structural"])).toBe(1);
    expect(await main(["diff", before, before, "--fail-on", "structural"])).toBe(0);
    // a label edit must not trip the structural gate — that is the whole point
    expect(await main(["diff", before, cosmetic, "--fail-on", "structural"])).toBe(0);
    expect(await main(["diff", before, cosmetic, "--fail-on", "any"])).toBe(1);
  });

  it("rejects an unknown format with a usable message", async () => {
    const before = write("before.squinch", BASE);
    expect(await main(["diff", before, before, "--format", "xml"])).toBe(2);
    expect(err.join("\n")).toContain("text | json | markdown");
  });
});

describe("round-3 gauntlet findings", () => {
  const write = () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, `${GOOD}\nview other { scope app }\n`);
    return f;
  };

  it("a view name that doesn't exist is an error, not a different diagram", async () => {
    // It used to fall through to the implicit default: exit 0, an SVG written,
    // and none of the named view's settings applied. In a loop driven by exit
    // codes a typo bought you a plausible, wrong picture and said nothing.
    const f = write();
    expect(await main(["render", f, "--view", "ap", "-o", join(dir, "x.svg")])).toBe(2);
    expect(err.join()).toContain("unknown view `ap`");
    expect(err.join()).toContain("did you mean");
    expect(existsSync(join(dir, "x.svg"))).toBe(false);
  });

  it("check reports the views, so `render every view` is actionable", async () => {
    const f = write();
    expect(await main(["check", f, "--format", "json"])).toBe(0);
    const payload = JSON.parse(out.join("\n"));
    expect(payload.views.map((v: { name: string }) => v.name)).toContain("other");
    out = [];
    err = [];
    await main(["check", f]);
    expect(err.join("\n")).toContain("views:");
  });

  it("a project with no views at all checks clean — no phantom `default`", async () => {
    // The round-3 fix above turned an unknown `--view` into a hard error, which
    // armed a sentinel the CLI had been handing itself: with nothing declared,
    // the view list ended in a literal "default" that every caller then asked
    // the renderer for. A valid top-level diagram failed with "unknown view
    // `default`, this project declares no views" — the tool contradicting
    // itself in one sentence. Five of twenty round-4 agents hit it.
    const f = join(dir, "flat.squinch");
    writeFileSync(f, `person u "U"\nweb = aws/ec2 "Web"\nu -> web\n`);
    expect(await main(["check", f, "--format", "json"])).toBe(0);
    const payload = JSON.parse(out.join("\n"));
    expect(payload.ok).toBe(true);
    expect(payload.diagnostics).toEqual([]);
  });

  it("…and still syncs under the `default` label", async () => {
    // `default` remains the filename for that case — it is a label, not a view.
    const f = join(dir, "flat2.squinch");
    writeFileSync(f, `person u "U"\nweb = aws/ec2 "Web"\nu -> web\n`);
    expect(await main(["render", f, "--sync"])).toBe(0);
    expect(existsSync(join(dir, "flat2.default.light.svg"))).toBe(true);
    expect(existsSync(join(dir, "flat2.default.dark.svg"))).toBe(true);
    expect(await main(["render", f, "--check"])).toBe(0);
  });

  it("icon search names the short forms it found the icon under", async () => {
    expect(await main(["icons", "search", "--pack", "azure", "key vault"])).toBe(0);
    const line = out.join("\n");
    expect(line).toContain("azure/key-vaults");
    expect(line).toContain("azure/key-vault"); // the alias SKILL.md teaches
  });

  // ── render flags that had no coverage ────────────────────────────────────

  it("--adaptive emits one file carrying both palettes", async () => {
    // `prefers-color-scheme` in one SVG, merged positionally off a single
    // layout (src/render/adaptive.ts) — so it must be one file, not two, and
    // it must carry the media query that switches them.
    const f = join(dir, "adapt.squinch");
    writeFileSync(f, `a = box "A"\nb = box "B"\na -> b\n`);
    const o = join(dir, "adapt.svg");
    expect(await main(["render", f, "--adaptive", "-o", o])).toBe(0);
    const svg = readFileSync(o, "utf8");
    expect(svg).toContain("prefers-color-scheme");
    expect(svg.startsWith("<svg")).toBe(true);
  });

  it("an html export says when --theme cost it the palette switch", async () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, GOOD);
    const o = join(dir, "x.html");
    const render = async (...flags: string[]) => {
      err.length = 0;
      expect(await main(["render", f, ...flags, "-o", o])).toBe(0);
      return { html: readFileSync(o, "utf8"), noted: err.some((l) => l.startsWith("note: --theme")) };
    };
    const themed = await render("--theme", "light");
    expect(themed.html).not.toContain('id="sq-theme"');
    expect(themed.noted).toBe(true);
    // no flag keeps both; one name in --themes asked for exactly one palette
    const plain = await render();
    expect(plain.html).toContain('id="sq-theme"');
    expect(plain.noted).toBe(false);
    expect((await render("--themes", "light")).noted).toBe(false);
  });

  it("--theme overrides the theme declared in the file", async () => {
    // the precedence `--theme dark` depends on: a file-level `theme` is the
    // default, the flag is the override
    const f = join(dir, "themed.squinch");
    writeFileSync(f, `theme dark\na = box "A"\nb = box "B"\na -> b\n`);
    // the declared theme is the default; --theme is the override
    const asDeclared = join(dir, "declared.svg");
    const overridden = join(dir, "over.svg");
    expect(await main(["render", f, "-o", asDeclared])).toBe(0);
    expect(await main(["render", f, "--theme", "light", "-o", overridden])).toBe(0);
    expect(readFileSync(asDeclared, "utf8")).not.toBe(readFileSync(overridden, "utf8"));
  });

  it("--background is accepted and produces a valid PNG", async () => {
    // Deliberately not asserting the bytes differ: every theme paints its own
    // canvas rect, so a PNG of a Squinch diagram is already opaque and the
    // flag has nothing to show through. The help text used to promise
    // "default: transparent", which was never true; it now says so.
    const f = join(dir, "bg.squinch");
    writeFileSync(f, `a = box "A"\nb = box "B"\na -> b\n`);
    const p1 = join(dir, "clear.png");
    const p2 = join(dir, "white.png");
    expect(await main(["render", f, "-o", p1])).toBe(0);
    expect(await main(["render", f, "-o", p2, "--background", "#ff0000"])).toBe(0);
    for (const p of [p1, p2]) expect(readFileSync(p).subarray(1, 4).toString()).toBe("PNG");
  });

  it("rejects an unknown --theme by name, before rendering anything", async () => {
    const f = join(dir, "badtheme.squinch");
    writeFileSync(f, `a = box "A"\nb = box "B"\na -> b\n`);
    expect(await main(["render", f, "--theme", "drak", "-o", join(dir, "x.svg")])).not.toBe(0);
    expect(existsSync(join(dir, "x.svg"))).toBe(false);
  });
  it("-o *.html builds the interactive export, format inferred", async () => {
    const f = join(dir, "zoom.squinch");
    writeFileSync(f, `system s "S" {\n  a = box "A"\n  b = box "B"\n  a -> b\n}\nview top { include * }\nview inner { scope s }\n`);
    const out = join(dir, "zoom.html");
    expect(await main(["render", f, "-o", out])).toBe(0);
    const html = readFileSync(out, "utf8");
    expect(html.startsWith("<!doctype html>")).toBe(true);
    // both views in one file, and the viewer beside them
    expect(html).toContain('data-key="inner|light"');
    expect(html).toContain('id="sq-data"');
    expect(html.match(/<script/g)).toHaveLength(2);
    // the version stamp: once, on <html>, never on a body
    expect(html.match(/data-squinch=/g)).toHaveLength(1);
    expect(html).toMatch(/<html [^>]*data-squinch="/);
  });

  it("refuses --adaptive for html, and says why", async () => {
    // an interactive export carries real palettes and a real switch; folding
    // two into one SVG makes its sq-t* class names collide across views
    const f = join(dir, "ad.squinch");
    writeFileSync(f, `a = box "A"\nb = box "B"\na -> b\nview v { include * }\n`);
    expect(await main(["render", f, "-o", join(dir, "ad.html"), "--adaptive"])).not.toBe(0);
    expect(existsSync(join(dir, "ad.html"))).toBe(false);
    expect(err.join("\n")).toContain("--adaptive has no meaning for html");
  });

  it("html needs a destination — it is a document, not a stream", async () => {
    const f = join(dir, "nodest.squinch");
    writeFileSync(f, `a = box "A"\nb = box "B"\na -> b\nview v { include * }\n`);
    expect(await main(["render", f, "--format", "html"])).not.toBe(0);
  });
});

describe("flags never swallow the work", () => {
  // A gate that exits 0 without gating is worse than one that crashes. Both
  // bugs here shipped: every boolean flag consumed the token after it, so
  // `render --check <path>` lost its path, and `-v` matched the version flag
  // and returned 0 having validated nothing.
  const BAD = `a = box "A"\na -> nope\nview v { include * }\n`;

  it("a boolean flag before the path leaves the path alone", async () => {
    const f = join(dir, "ok.squinch");
    writeFileSync(f, GOOD);
    expect(await main(["render", "--sync", f])).toBe(0);
    expect(readdirSync(dir).some((n) => n.endsWith(".svg"))).toBe(true);
  });

  it("`check -v <path>` checks, and fails on a broken project", async () => {
    const f = join(dir, "bad.squinch");
    writeFileSync(f, BAD);
    expect(await main(["check", "-v", f])).not.toBe(0);
    expect(out.join("\n")).not.toBe("0.0.0"); // not the version, silently
  });

  it("bare --version prints just the version", async () => {
    expect(await main(["--version"])).toBe(0);
    expect(out.join("\n").split("\n")).toHaveLength(1);
    expect(out.join("\n")).not.toContain("Usage");
  });

  it("BOOLEAN_FLAGS agrees with what USAGE documents", async () => {
    // USAGE writes a value-taking flag as `--theme <name>` and a boolean as a
    // bare `--check`. Any documented bare flag missing from the set would eat
    // the next token again, so the two must not drift.
    const src = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
    const documented = [...src.matchAll(/^ {2}(--?[a-z][a-z-]*)( <[^>]+>)?/gm)];
    expect(documented.length, "parsed no flags out of USAGE — the regex is stale").toBeGreaterThan(8);
    const missing = documented
      .filter(([, , arg]) => !arg)
      .map(([, flag]) => flag.replace(/^--?/, ""))
      .filter((f) => !BOOLEAN_FLAGS.has(f));
    expect(missing, `documented as taking no argument but absent from BOOLEAN_FLAGS: ${missing.join(", ")}`).toEqual([]);
  });
});

describe("line endings and paths, cross-platform", () => {
  // These cover a *user's* CRLF checkout, which our own .gitattributes means
  // even a Windows CI runner would not reproduce.
  it("--check accepts a CRLF-on-disk render, and says why", async () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, GOOD);
    expect(await main(["render", f, "--sync"])).toBe(0);
    const svg = join(dir, "d.app.light.svg");
    const lf = readFileSync(svg, "utf8");
    expect(lf.includes("\r"), "squinch must write LF").toBe(false);

    // what a Windows checkout hands back
    writeFileSync(svg, lf.replace(/\n/g, "\r\n"));
    err = [];
    expect(await main(["render", f, "--check"]), "CRLF on disk is not staleness").toBe(0);
    expect(err.join("\n")).toContain("CRLF line endings");
    expect(err.join("\n")).toContain(".gitattributes");
  });

  it("--check still fails when the content really is stale", async () => {
    const f = join(dir, "s.squinch");
    writeFileSync(f, GOOD);
    expect(await main(["render", f, "--sync"])).toBe(0);
    const svg = join(dir, "s.app.light.svg");
    // CRLF *and* a real edit: normalization must not swallow the second one
    writeFileSync(svg, readFileSync(svg, "utf8").replace(/\n/g, "\r\n").replace("</svg>", "<!--x--></svg>"));
    expect(await main(["render", f, "--check"])).toBe(1);
  });

  it("reports paths with forward slashes", async () => {
    const f = join(dir, "p.squinch");
    writeFileSync(f, GOOD);
    out = [];
    expect(await main(["render", f, "--sync"])).toBe(0);
    // `written` goes to stdout; on Windows path.relative yields backslashes and
    // this output lands in someone else's pull request via the Action.
    expect(out.join("\n")).not.toContain("\\");
  });
});

describe("watchPaths survives an atomic save", () => {
  // VS Code (and vim with backupcopy=no) saves by writing a temp file and
  // renaming it over the target. A watcher armed on the *file* loses the entry
  // and goes permanently deaf on Windows, with no error to notice.
  //
  // What this can and cannot prove, precisely: on macOS FSEvents watches by
  // *path*, so even the old file-watching implementation eventually fires after
  // a rename — just slowly. Reintroduce the bug here and this test still
  // passes. It discriminates on **Windows**, where the watcher holds the
  // replaced directory entry and goes permanently deaf, which is what the CI
  // job is for. Locally it is a smoke test, not the guard.
  //
  // Timing: fs.watch takes a moment to arm and FSEvents coalesces, so these
  // poll to a deadline rather than sleeping a fixed span. A fixed 300ms wait
  // failed about one run in five — and a flaky test guarding a platform bug is
  // worse than none, because the next red gets shrugged off.
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const until = async (cond: () => boolean, ms = 4000) => {
    const deadline = Date.now() + ms;
    while (!cond() && Date.now() < deadline) await sleep(25);
    return cond();
  };

  it("fires when the file is replaced by rename", async () => {
    const target = join(dir, "atomic.squinch");
    writeFileSync(target, GOOD);
    let fired = 0;
    const w = watchPaths(target, () => void fired++, 10);
    try {
      await sleep(50); // let the watch establish before touching the file
      const tmp = join(dir, "atomic.squinch.tmp");
      writeFileSync(tmp, GOOD + "\n// edited\n");
      renameSync(tmp, target);
      expect(await until(() => fired > 0), "watcher went deaf after an atomic save").toBe(true);
    } finally {
      w.close();
    }
  });

  it("ignores churn that is not part of the project", async () => {
    let fired = 0;
    const w = watchPaths(dir, () => void fired++, 10);
    try {
      await sleep(50);
      writeFileSync(join(dir, "editor.swp"), "noise");
      // a fixed wait is right for proving a *non*-event: there is nothing to
      // poll for, and 400ms is well past the 10ms debounce
      await sleep(400);
      expect(fired, "a .swp write should not re-render").toBe(0);
      writeFileSync(join(dir, "real.squinch"), GOOD);
      expect(await until(() => fired > 0)).toBe(true);
    } finally {
      w.close();
    }
  });
});

describe("the reported version is the real one", () => {
  // Every rendered SVG carries the tool version as `data-squinch`, and the
  // determinism contract pins output per version — so a literal in the source
  // would keep claiming whatever it said at the time through every release,
  // and a reader could not tell which renderer produced their SVGs.
  const manifest = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ) as { version: string };

  it("--version prints what package.json says", async () => {
    await main(["--version"]);
    expect(out.join("\n").trim()).toBe(manifest.version);
  });

  it("every rendered SVG records it", async () => {
    const f = join(dir, "v.squinch");
    writeFileSync(f, GOOD);
    const target = join(dir, "v.svg");
    expect(await main(["render", f, "-o", target])).toBe(0);
    expect(readFileSync(target, "utf8")).toContain(`data-squinch="${manifest.version}"`);
  });

  it("is read from the manifest, not retyped", () => {
    // The literal is the bug; this is what stops it coming back.
    const src = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/const VERSION\s*(:\s*string)?\s*=\s*["'`]/);
  });
});

describe("update notices through the CLI", () => {
  // The notice is read by an agent in tool output, so it must be the last
  // thing on stderr, never on stdout (which carries SVG, JSON and the README
  // snippet), never beside a failure, and a field — not a line — when the
  // caller asked for JSON. Every dependency is injected: these tests read no
  // env, no clock and no network.
  const NOW = 1_800_000_000_000;
  const update = (over: Record<string, unknown> = {}) => {
    const cacheDir = join(dir, "cache");
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(join(cacheDir, "update.json"), JSON.stringify({ checkedAt: NOW, latest: "9.9.9" }));
    return { env: {}, home: join(dir, "home"), cwd: dir, now: () => NOW, fetch: undefined, cacheDir, ...over };
  };
  const manifest = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ) as { version: string };
  const write = () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, GOOD);
    return f;
  };

  it("a clean check ends with the update line on stderr", async () => {
    expect(await main(["check", write()], { update: update() })).toBe(0);
    expect(err.at(-1)).toBe(
      `update: squinch 9.9.9 is available (running ${manifest.version}) — npm i -g squinch@latest, then squinch skill`,
    );
    expect(out.join("\n")).not.toContain("update:");
  });

  it("check --format json carries it as a field and prints no line", async () => {
    expect(await main(["check", write(), "--format", "json"], { update: update() })).toBe(0);
    const payload = JSON.parse(out.join("\n"));
    expect(payload.update).toEqual({
      name: "squinch",
      current: manifest.version,
      latest: "9.9.9",
      command: "npm i -g squinch@latest, then squinch skill",
    });
    expect(err.join("\n")).not.toContain("update:");
  });

  it("never sits beside a failure", async () => {
    const f = join(dir, "bad.squinch");
    writeFileSync(f, `a = box "A"\na -> nope\nview v { include * }\n`);
    expect(await main(["check", f], { update: update() })).toBe(1);
    expect(err.join("\n")).not.toContain("update:");
    out = [];
    err = [];
    expect(await main(["check", f, "--format", "json"], { update: update() })).toBe(1);
    expect(JSON.parse(out.join("\n")).update).toBeUndefined();
  });

  it("--version keeps stdout to the version alone", async () => {
    expect(await main(["--version"], { update: update() })).toBe(0);
    expect(out).toEqual([manifest.version]);
    expect(err.join("\n")).toContain("update: squinch 9.9.9");
  });

  it("stdout artifacts stay pure: the SVG pipe and the README snippet", async () => {
    const f = write();
    expect(await main(["render", f], { update: update() })).toBe(0);
    expect(out.join("\n").startsWith("<svg")).toBe(true);
    expect(out.join("\n")).not.toContain("update:");
    expect(err.at(-1)).toMatch(/^update: /);
    out = [];
    err = [];
    expect(await main(["render", f, "--sync"], { update: update() })).toBe(0);
    expect(out.join("\n")).toContain("README snippet");
    expect(out.join("\n")).not.toContain("update:");
  });

  it("--help beside a command prints usage and no notice", async () => {
    expect(await main(["check", "--help"], { update: update() })).toBe(0);
    expect(err).toEqual([]);
  });

  it("a skill installed by another squinch is named until `squinch skill` refreshes it", async () => {
    const proj = join(dir, "proj");
    mkdirSync(proj);
    expect(await main(["skill", proj])).toBe(0);
    const file = join(proj, ".agents", "skills", "squinch", "SKILL.md");
    writeFileSync(file, readFileSync(file, "utf8").replace(/installed by squinch [^ ]+ /, "installed by squinch 0.1.0 "));
    err = [];
    const f = write();
    expect(await main(["check", f], { update: update({ cwd: join(proj, "diagrams-not-there") }) })).toBe(0);
    expect(err.join("\n")).toContain(`skill: ${file} was installed by squinch 0.1.0, this is ${manifest.version} — re-run squinch skill`);
    expect(await main(["skill", proj])).toBe(0);
    err = [];
    expect(await main(["check", f], { update: update({ cwd: proj }) })).toBe(0);
    expect(err.join("\n")).not.toContain("skill:");
  });

  it("`squinch skill` does not report the copy it just replaced as stale", async () => {
    // The stamps were read before dispatch, so `skill --global` over a 0.10.1
    // install wrote fresh copies and then printed `installed by squinch 0.10.1
    // … re-run squinch skill` about them.
    const proj = join(dir, "proj");
    mkdirSync(proj);
    expect(await main(["skill", proj])).toBe(0);
    const file = join(proj, ".agents", "skills", "squinch", "SKILL.md");
    writeFileSync(file, readFileSync(file, "utf8").replace(/installed by squinch [^ ]+ /, "installed by squinch 0.1.0 "));
    err = [];
    expect(await main(["skill", proj], { update: update({ cwd: proj }) })).toBe(0);
    expect(err.join("\n")).not.toContain("skill:");
    expect(readFileSync(file, "utf8")).toContain(`installed by squinch ${manifest.version} `);
  });

  describe("the registry refresh", () => {
    // A stale cache with no `latest` — exactly what every `check` used to
    // leave behind: the attempt stamp, and nothing it learned.
    const stale = (fetchImpl: unknown) => {
      const u = update({ fetch: fetchImpl });
      writeFileSync(join(u.cacheDir, "update.json"), JSON.stringify({ checkedAt: NOW - BACKOFF_MS }));
      return u;
    };
    const cached = () => JSON.parse(readFileSync(join(dir, "cache", "update.json"), "utf8"));
    /** A registry that answers after the command is done — the command's work
     *  is synchronous, so in the real CLI no fetch can answer sooner. */
    const answersIn = (ms: number, version: string) =>
      vi.fn(() => new Promise<Response>((r) =>
        setTimeout(() => r({ ok: true, json: async () => ({ version }) } as unknown as Response), ms)));

    it("a check that started one waits for its answer, so the next run can show the notice", async () => {
      // Regression: `cli.ts` exits the moment `main` returns, and `main` used
      // to return without waiting — `latest` was never written by a `check`.
      const u = stale(answersIn(20, "9.9.9"));
      expect(await main(["check", write()], { update: u })).toBe(0);
      expect(u.fetch).toHaveBeenCalledTimes(1);
      expect(cached()).toEqual({ checkedAt: NOW, latest: "9.9.9" });
      err = [];
      expect(await main(["check", write()], { update: update({ fetch: answersIn(20, "9.9.9") }) })).toBe(0);
      expect(err.at(-1)).toMatch(/^update: squinch 9\.9\.9 is available/);
    });

    it("a failed command still lets its refresh finish", async () => {
      const f = join(dir, "bad.squinch");
      writeFileSync(f, `a = box "A"\na -> nope\nview v { include * }\n`);
      expect(await main(["check", f], { update: stale(answersIn(20, "9.9.9")) })).toBe(1);
      expect(cached().latest).toBe("9.9.9");
    });

    describe("costs", () => {
      beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
      afterEach(() => vi.useRealTimers());
      const track = (p: Promise<number>) => {
        const s = { done: false, code: -1 };
        void p.then((c) => Object.assign(s, { done: true, code: c }));
        return s;
      };

      it("a hung registry costs at most GRACE_MS, and the exit code survives it", async () => {
        const u = stale(vi.fn(() => new Promise<Response>(() => {})));
        const run = track(main(["--version"], { update: u }));
        await vi.advanceTimersByTimeAsync(GRACE_MS - 1);
        expect(run.done).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(run).toEqual({ done: true, code: 0 });
        expect(cached()).toEqual({ checkedAt: NOW }); // the attempt, backing off
      });

      it("a fresh cache costs nothing: no fetch, no wait", async () => {
        const u = update({ fetch: vi.fn(() => new Promise<Response>(() => {})) });
        const run = track(main(["--version"], { update: u }));
        await vi.advanceTimersByTimeAsync(0);
        expect(run).toEqual({ done: true, code: 0 });
        expect(u.fetch).not.toHaveBeenCalled();
      });
    });
  });

  it("is silent under CI", async () => {
    expect(await main(["check", write()], { update: update({ env: { CI: "true" } }) })).toBe(0);
    expect(err.join("\n")).not.toContain("update:");
    expect(err.at(-1)).toMatch(/^views: /);
  });
});

describe("check lays out what the export draws", () => {
  // Round 29: a system's interior is drawn only where the system is opened,
  // and no declared view opened this one — so `check` and `--sync` never laid
  // it out, and an error only its automatic view can reach surfaced at
  // `render -o x.html`, the last step. Two zones that overlap inside the
  // system are that kind of error: the landscape shows one card and neither.
  const SRC = `gw = aws/api-gateway "Gateway"

system catalog "Catalog" {
  products = aws/lambda "Products"
  bus      = aws/sqs "Index Queue"
  search   = aws/lambda "Search"
  products ~> bus
  bus ~> search
}

zone hot "Hot path" { contains catalog.products, catalog.bus }
zone slow "Async" { contains catalog.bus, catalog.search }

gw -> catalog.products
`;

  it("an error only an auto view reaches fails check, at the system it belongs to", async () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, SRC);
    expect(await main(["check", f, "--format", "json"])).toBe(1);
    const payload = JSON.parse(out.join("\n"));
    expect(payload.diagnostics).toHaveLength(1);
    expect(payload.diagnostics[0].message).toContain("partially overlap");
    expect(payload.diagnostics[0].loc.line).toBe(3); // the `system` line: the auto view has no source of its own
  });

  it("layout errors name the file they belong to, in both formats", async () => {
    // Layout-stage diagnostics carried a line and no file: `input:7:3`, which
    // in a directory of several files points nowhere. The view's own hint
    // lives in one file and the system in the other.
    const p = join(dir, "proj");
    mkdirSync(p);
    writeFileSync(join(p, "catalog.squinch"), SRC.slice(SRC.indexOf("system"), SRC.indexOf("gw ->")));
    writeFileSync(join(p, "views.squinch"),
      `gw = aws/api-gateway "Gateway"\nmon = aws/cloudwatch "Monitor"\ngw -> catalog.products\nmon -> gw "poll"\nmon -> gw "alert"\n\n` +
      `view landscape {\n  include *\n  layout { route mon -> gw from east }\n}\n`);
    expect(await main(["check", p, "--format", "json"])).toBe(1);
    const errors = JSON.parse(out.join("\n")).diagnostics.filter((d: { severity: string }) => d.severity === "error");
    const files = errors.map((d: { file: string; loc: { line: number } }) => `${d.file}:${d.loc.line}`);
    expect(files.sort()).toEqual(["catalog.squinch:1", "views.squinch:9"]);
    err = [];
    await main(["check", p]);
    expect(err.join("\n")).toContain("catalog.squinch:1:1");
    expect(err.join("\n")).toContain("views.squinch:9:");
    expect(err.join("\n")).not.toContain("input:");
  });

  it("narrowing one zone checks clean and exports", async () => {
    const f = join(dir, "d.squinch");
    writeFileSync(f, SRC.replace("contains catalog.bus, catalog.search", "contains catalog.search"));
    expect(await main(["check", f])).toBe(0);
    expect(await main(["render", f, "-o", join(dir, "d.html")])).toBe(0);
  });
});
