// SKILL.md is the whole contract with the product's primary consumer, and across
// four cold-agent rounds it produced more findings than any source file — a
// cookbook row keyed to the wrong diagnostic, an icon id that had moved, a
// construct implemented but never documented, an idiom whose second half did
// nothing. None of it was mechanically checked; `packages/cli/test/readme.test.ts`
// had already shown the technique in 35 lines.
//
// These tests check the guide against the engine rather than against a snapshot,
// so they fail when the *tool* drifts away from the doc, which is the direction
// drift actually travels.
//
// The skill is a directory (2026-10): SKILL.md is the body and `references/`
// holds the lookup material it points at — the cookbook and the per-pack icon
// lists. An agent can read any of it, so every check below that asks "is this
// documented" reads the whole set; the checks about the body's own shape (its
// frontmatter, its pointers) read SKILL.md alone.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative, sep } from "node:path";
import { backgroundList, buildModel, iconExists, packExists } from "../src/index.js";

// The skill lives in packages/skill, which is the plugin directory itself and
// so holds nothing but what a plugin may ship (the last describe below says
// what that is). Its tests live here, beside the engine they check it against.
const core = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = join(core, "..", "skill");
const DIR = join(pkg, "skills", "squinch");
const CORE = join(core, "src");

function walk(d: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}
/** Every file in the skill directory, SKILL.md first, keyed by the
 *  posix-relative path SKILL.md refers to it by. */
const FILES: Record<string, string> = Object.fromEntries(
  walk(DIR)
    .map((p) => relative(DIR, p).split(sep).join("/"))
    .sort((a, b) => (a === "SKILL.md" ? -1 : b === "SKILL.md" ? 1 : a.localeCompare(b)))
    .map((f) => [f, readFileSync(join(DIR, f), "utf8")]),
);
const SKILL = FILES["SKILL.md"];
const REFERENCES = Object.keys(FILES).filter((f) => f.startsWith("references/"));
/** The whole set, as an agent that follows every pointer would have read it. */
const ALL = Object.values(FILES).join("\n");
const COOKBOOK = FILES["references/cookbook.md"];

/** Fenced ```squinch blocks, in document order — SKILL.md's first. */
const blocks = [...ALL.matchAll(/```squinch\n([\s\S]*?)```/g)].map((m) => m[1]);

describe("the skill — icon references", () => {
  // Icon ids are the single most rot-prone thing in the guide: packs regenerate
  // with `npm run fetch`, vendors rename, and a dead id sends an agent hunting
  // for a service that "does not exist". Round 3 watched two agents conclude
  // SKILL.md was wrong when it was `icons search` that was broken.
  const refs = [
    ...new Set(
      [...ALL.matchAll(/\b(aws|azure|gcp|logos|sys|builtin|k8s)\/([a-z0-9][a-z0-9-]*)\b/g)].map(
        (m) => `${m[1]}/${m[2]}`,
      ),
    ),
  ];

  it("quotes a meaningful number of them, so this test cannot pass vacuously", () => {
    expect(refs.length).toBeGreaterThan(50);
  });

  it("every icon id it names resolves against the installed packs", () => {
    const dead = refs.filter((r) => {
      const [p, id] = r.split("/");
      return !packExists(p) || !iconExists(p, id);
    });
    expect(dead, `the skill names icons that no longer exist: ${dead.join(", ")}`).toEqual([]);
  });
});

describe("the skill — example blocks", () => {
  it("has the blocks this file assumes", () => {
    expect(blocks.length).toBeGreaterThanOrEqual(4);
  });

  // The blocks are deliberately *fragments* — later ones reference ids declared
  // in earlier ones — so "builds clean" is the wrong bar. What must hold is that
  // the grammar accepts every line: a shape the parser rejects is a shape an
  // agent will copy and then have to debug. That is exactly how the missing
  // `"Label" datastore { … }` ordering cost two rounds an iteration.
  it("every block is syntactically valid", () => {
    blocks.forEach((src, i) => {
      const syntax = buildModel(src).diagnostics.filter((d) =>
        d.message.startsWith("syntax error"),
      );
      expect(syntax.map((d) => `line ${d.loc.line}: ${d.message}`), `block ${i}`).toEqual([]);
    });
  });

  it("raises nothing but unresolved cross-references", () => {
    // Anything else — a bad icon, a rejected attr, a conflicting hint — means the
    // guide is teaching something the engine refuses.
    blocks.forEach((src, i) => {
      const bad = buildModel(src)
        .diagnostics.filter((d) => d.severity === "error" && !d.message.includes("unknown id"))
        .map((d) => `line ${d.loc.line}: ${d.message}`);
      expect(bad, `block ${i}`).toEqual([]);
    });
  });
});

describe("the skill — grammar coverage", () => {
  const grammar = readFileSync(join(CORE, "grammar", "squinch.grammar"), "utf8");
  const keywords = [...new Set([...grammar.matchAll(/kw<"([a-z-]+)">/g)].map((m) => m[1]))];
  /** Statement *verbs* — the first keyword of a production. Their argument
   *  words (`off`, `east`, `descriptions`) are values, not things you reach
   *  for, and a single example cannot show both arms of an enum anyway. */
  const verbs = [
    ...new Set([...grammar.matchAll(/\w+(?:Stmt|Decl|Block)\s*\{\s*kw<"([a-z-]+)">/g)].map((m) => m[1])),
  ];

  it("documents every keyword the grammar accepts", () => {
    // `cols` shipped implemented-but-undocumented and was therefore unusable —
    // no agent could reach for a word it had never been shown.
    expect(keywords.length).toBeGreaterThan(20);
    const missing = keywords.filter((k) => !new RegExp(`\\b${k}\\b`).test(ALL));
    expect(missing, `grammar keywords absent from the skill: ${missing.join(", ")}`).toEqual([]);
  });

  it("shows every keyword the cookbook recommends in a fenced block", () => {
    // Round 4's lesson: fixing the prose was not enough, because agents copy the
    // reference block. A verb the cookbook names but no example shows is a verb
    // that will be spelled wrong.
    // The cookbook is its own file now, so "the table" is the whole of it; a
    // verb it recommends may be shown in any file's block — the body's, or
    // the cookbook's own.
    expect(COOKBOOK, "references/cookbook.md is load-bearing").toBeTruthy();
    const shown = blocks.join("\n");
    const named = verbs.filter((k) => new RegExp(`\`[^\`]*\\b${k}\\b`).test(COOKBOOK));
    const unshown = named.filter((k) => !new RegExp(`\\b${k}\\b`).test(shown));
    expect(unshown, `recommended by the cookbook but in no example: ${unshown.join(", ")}`).toEqual(
      [],
    );
  });
});

describe("the skill — diagnostic coverage", () => {
  /** Every diagnostic the engine can emit, as its leading literal words. */
  function engineMessages(): string[] {
    const files: string[] = [];
    (function walk(d: string) {
      for (const e of readdirSync(d)) {
        const p = join(d, e);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith(".ts") && !p.includes("grammar/parser")) files.push(p);
      }
    })(CORE);
    const out = new Set<string>();
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      // Two blind spots, both found by diagnostics slipping through them:
      //  - it read template literals only, so any message written as a plain
      //    string was invisible — twelve were.
      //  - it split arguments on `[^,]+`, so any call whose location argument
      //    contained a comma (`ctx.loc({ from: a, to: b })`) never matched.
      // Now: find the call, then walk to the third argument counting depth, so
      // punctuation inside an argument cannot hide a message from this gate.
      const starts: { at: number; quote: string }[] = [];
      for (const m of src.matchAll(/message:\s*([`"])/g))
        starts.push({ at: m.index! + m[0].length, quote: m[1] });
      for (const m of src.matchAll(/\b(?:error|warn)\(/g)) {
        let i = m.index! + m[0].length, depth = 0, args = 0;
        for (; i < src.length && args < 2; i++) {
          const c = src[i];
          if ("([{".includes(c)) depth++;
          else if (")]}".includes(c)) { if (depth === 0) break; depth--; }
          else if (c === "," && depth === 0) args++;
          else if (c === '"' || c === "`" || c === "'") {
            const q = c;
            while (++i < src.length && src[i] !== q) if (src[i] === "\\") i++;
          }
        }
        while (i < src.length && /\s/.test(src[i])) i++;
        if (args === 2 && (src[i] === "`" || src[i] === '"'))
          starts.push({ at: i + 1, quote: src[i] });
      }
      for (const { at, quote } of starts) {
        const m = { index: at, 0: "" } as unknown as RegExpMatchArray;
        // Every literal run in the template, not just the one before the first
        // `${}`. Taking only the prefix skipped every message that *opens* with
        // an interpolation — `` `${x} runs upward — row …` `` — which is 23 of
        // 41 of them, so the check covered three quarters of what it claimed.
        // `runs upward` was in the blind spot, and is what a round-5 agent hit.
        const parts: string[] = [];
        let lit = "";
        for (let i = m.index! + m[0].length; i < src.length; i++) {
          const c = src[i];
          if (c === "\\") { lit += src[i + 1] === quote ? quote : ""; i++; continue; }
          if (quote === "`" && c === "$" && src[i + 1] === "{") {
            parts.push(lit); lit = "";
            // skip the expression, counting braces so `${a ? `${b}` : c}` closes
            let depth = 1;
            i++;
            while (depth && ++i < src.length) {
              if (src[i] === "{") depth++;
              else if (src[i] === "}") depth--;
            }
            continue;
          }
          if (c === quote) { parts.push(lit); break; }
          lit += c;
        }
        // strip the punctuation that abuts an interpolation, so this matches the
        // cookbook's `"hint conflict … runs upward"` elision style
        const clean = (s: string) => s.trim().replace(/^[\s:`—-]+|[\s:`—-]+$/g, "");
        // the longest run identifies the message; the prefix stays keyed too,
        // since that is what the existing cookbook rows are written against
        const runs = parts.map(clean).filter((s) => s.length >= 4);
        if (!runs.length) continue;
        // the prefix, because that is what the existing cookbook rows are
        // written against, and the longest run, because that is what identifies
        // a message which opens with an interpolation
        out.add(runs[0]);
        out.add(runs.reduce((a, b) => (b.length > a.length ? b : a)));
      }
    }
    return [...out].sort();
  }

  /** Diagnostics whose own `fix:` fully answers them — a did-you-mean or an
   *  exact substitution. A cookbook row would only restate the message. */
  const SELF_EXPLANATORY = new Set([
    "unknown icon", "unknown id", "unknown pack", "unknown view", "unknown theme",
    "unknown flow", "unknown zone kind", "unknown color", "unknown zone label position",
    "unknown density", "unknown lines style", "duplicate id", "duplicate flow",
    "duplicate zone", "duplicate edge", "syntax error near", "ambiguous flow step",
    "contradictory place hints", "flow", "theme", "zone", "zones", "exclude #",
    // `pack … from` (local packs are not built): the fix is "drop `from …`",
    // and the skill never teaches the clause, so there is nothing to add.
    "from …` — local packs are not built yet, so the path is not read",
    // Newly visible once the extractor stopped reading only the prefix. Each
    // carries a fix that names the exact substitution — the members to copy,
    // the themes that pair, the `detail` to write — so a cookbook row would
    // only restate it. The ones that needed a technique got one instead.
    "has no members", "has no steps", "listed twice in zone",
    "is a zone, not a node",
    // `color:` (2026-08): the hex refusal lists the hues, the legacy-role
    // message writes the replacement line out, and the two warnings name the
    // tag to drop — nothing a cookbook row could add.
    "color` takes a hue, never hex", "is not a color — zones are tinted by kind",
    "is stated twice with different hues — the last wins",
    "has no dark counterpart to pair with", "has no visible members in view",
    "is included, but", "is already here as a context card", "edges match `route",
    "nothing is tagged #",
    // Edge attr validation: every one names its own repair — the value list,
    // the did-you-mean, or both fixes spelled out ("add style: dashed, or use
    // animate: pulse"). SKILL.md teaches the vocabulary itself in the rules
    // block; the diagnostics finish the loop on their own.
    "unknown edge style", "unknown animate value", "unknown edge attribute",
    // node attr keys (2026-09): same shape, same did-you-mean
    "unknown node attribute", "unknown container attribute", "unknown zone attribute",
    "unknown note attribute", "unknown note style",
    "needs a visible pattern to travel, and this edge is solid",
    // Newly visible once the extractor stopped reading template literals only:
    // a diagnostic written as a plain string was invisible to this gate for as
    // long as it has existed, so twelve of them were never checked. Every one
    // below carries a fix that *is* the answer — the literal statement to
    // write (`theme dark`, `title "My Diagram"`, `detail web.app`) or the two
    // ways out spelled in full. A cookbook row would only restate them.
    "align` needs at least two elements", "channel` needs at least two sources",
    "detail` needs a path", "scope` needs a single container path",
    "theme` needs a theme name", "title` needs a quoted string", "about` needs a quoted string",
    "async edges are dashed by design — `style: solid` would erase the convention",
    "a dashed sync edge is indistinguishable from an async one — dashes are the async convention",
    "animate: packets` draws its own sparse pattern — `style:` has nothing to add",
    "nothing to export — this project declares no views",
    "only` changed nothing — everything here already matches",
    "only` filtered out everything — this view renders empty",
    // Visible only once the argument walk became depth-aware: a call whose
    // location argument held a comma — `ctx.loc({ from: a, to: b })` — used to
    // slip the gate entirely. Two of these predate this session; three were
    // added by the syntax work and would have shipped unchecked. Each one
    // writes the corrected line out in full, which is the bar for this list.
    "names the person twice", "appears twice — the second wins",
    "description` appears twice — the second wins", "duplicate view",
    "has the same id as a",
    "the `{` must sit on the declaration's own line — statements end at newline", "comma splits the tag list — tags separate with spaces",
    "has a space in its value, so it needs quotes",
    "layout` block at the top level — layout hints live inside a view",
    // A container's own layout block (2026-09): each refusal writes the line
    // to move or the block to write it in, and the SKILL section above the
    // cookbook teaches the construct itself.
    "describes a view, not a container's interior", "is outside",
    "a container's layout block only arranges its own members",
    "is inside", ", not a direct member of", "already has a `layout` block",
    "appears twice in this block — one",
    // `wrap` (2026-09): the fix lines write the alternative out in full
    "both assign bands in this view", "the band width must be a whole number of at least 2",
    // `wrap` in a container's own block (2026-11): the same two-way choice
    "both assign bands in",
    // round 23: the fix writes the joined line
    "bands must sit on one line — the statement ends at newline",
    // The expand family (flexibility sweep, 2026-08): each fix writes the
    // corrected view out in full — the `scope`+`expand` pair to split off, the
    // `detail` to use instead, the line to drop — so a cookbook row would only
    // restate it.
    ", which this view also expands — a view opens one level of depth",
    "is not among the scope's direct children — nothing opens",
    "targets a leaf — only containers open",
    // The fix names the substitution ("use an ASCII equivalent") and the
    // escape hatch, which is the bar for this list.
    ", which the bundled font cannot draw",
    // `preview` (2026-09), the attr and the verb: every fix writes the line to
    // paste — the did-you-mean child, the `preview: [a b c]` list, the one of
    // `preview x` / `expand x` to keep, the line to drop — and the SKILL
    // section on the detailed card teaches the construct itself.
    "preview names", ", which is not a direct child of",
    "preview lists", "children — a card calls out",
    "preview` is none, auto or a list of children",
    "in one view — a card is collapsed or open, not both",
    "targets a leaf with no fields — only a container or a leaf with `fields` has rows to preview",
    "is not among the cards this view shows — nothing to detail",
    "preview *` already details every card — the explicit `preview` lines are redundant",
    "preview *` detailed nothing — no cards are visible here",
    // `link` (2026-10): the fix writes the URL form, or says where the link goes
    "link` must be an http or https URL, not", "link` is a leaf attribute",
    // `fields` (2026-11, docs/notes/fields.md): every fix writes the corrected
    // line — the `ref` spelling, the dotted names for a nested block, the type
    // slot filled in, the block moved onto the table — or names the one line to
    // drop. The SKILL's Columns paragraph teaches the construct; the cookbook
    // carries the four that need a technique (nothing drawn, `schema {`, `--`,
    // pasted ORM syntax, `scope <leaf>`).
    ", which is not a field of", "a field reference is written `ref",
    "a field reference is written `ref`, not an arrow", "a schema belongs to a leaf",
    "duplicate field", "field tags are parsed but not drawn yet",
    "fields — a compact table shows", "says `preview: none", "fields` is a block, not an attribute", "fields` on",
    "fields` on a person — a schema belongs to a store", "has a second `fields` block",
    "has no meaning in a field line", "has no type", "has two captions — the second wins",
    "is not among the leaves this view draws — no rows to show",
    "lists something that reads as an endpoint", "needs the id it points at",
    "picks fields, and it has none", "preview` is none, auto or a list of fields", "preview` on",
    "{ }` nests fields — a nested field is a dotted name",
    // Relationship marks (2026-11): every one writes the whole corrected edge
    // line — both ends filled in, the near word translated, the arrow
    // swapped — or the one word to change (`to: zero-or-one`).
    "a relationship is marked at both ends or neither",
    "is `nullable", "is a side, and", "on an edge counts rows", "says every",
    "is declared twice with different relationship marks",
    "is not an edge attribute — a relationship is marked at each end",
    "reads backwards against the column",
    "relationship marks replace the arrowhead, and",
    "relationship marks sit between two tables, and",
    "relationship marks sit on a plain solid edge",
    "unknown relationship mark",
    // …and at layout time: each fix names the attribute to make agree or the
    // line to drop. The crowded-wall warning needs a technique; it is in the
    // cookbook.
    "as one wire, and they mark that end differently",
    "lines straight` draws no relationship marks",
    // `route a -> b from east from west`: the fix says which word to keep one of
    "route` gives two",
    // `legend { }` (2026-11): each fix names the one change — the label to
    // write, the line to keep or delete, the tag's colour line or its spelling
    "a view takes one `legend` — this is the second",
    "is coloured in no view, so its legend entry can never show",
    "is highlighted, not coloured — a legend keys a colour, and a highlight needs no key",
    "is in this legend twice",
    "legend off` does nothing — a view has no legend unless it writes one",
    "needs a label — what does it mean in this view?",
    "this `legend { }` is empty",
    // `background` (2026-12): an unknown name lists the set with a
    // did-you-mean; the rest write the line to keep, move or delete.
    "unknown background", "background` needs a background name",
    "this file already sets a `background",
    "background", "disagrees with `background",
    "background` is set once for the whole project, not per view",
    "background none` sets nothing — a file with no `background` line already draws on the flat canvas",
    // View types (2026-12, docs/notes/view-types.md): each fix writes the line
    // — the did-you-mean or the list of types, the `show flow` to add with the
    // flows to pick from, the colon to drop, the line to keep, the name to use.
    // views.md teaches the construct, and carries the two that need it: a
    // statement a type does not draw, and a C4 level written as a type.
    "unknown view type", "unknown view attribute", "type` appears twice in this view",
    "a view type is a word, not a string", "view has nothing to draw",
    "is a statement, not an attribute", "view draws one flow, and",
    "is the second flow in this view — a view shows one",
    "view can't take the name", "it is the container's own view",
    // the architecture view's own `legend auto` line, said by the sequence
    // view in the same words; its fix writes the block
    "a legend shows only the entries you write, so `legend auto` draws nothing — this view draws",
  ]);

  it("every diagnostic that needs a technique is in the cookbook", () => {
    // The reverse of the usual check. Round 4's finding #4 was a cookbook row
    // keyed to a *different* diagnostic's text, which misroutes in both
    // directions; this catches the other half — a diagnostic that ships without
    // the agent ever being told what to do about it.
    const messages = engineMessages();
    expect(messages.length).toBeGreaterThan(20);
    const undocumented = messages
      .filter((m) => !SELF_EXPLANATORY.has(m))
      .filter((m) => !ALL.includes(m));
    expect(
      undocumented,
      `engine diagnostics with no guidance in the skill: ${undocumented.map((u) => JSON.stringify(u)).join(", ")}`,
    ).toEqual([]);
  });

  it("the allowlist stays honest — every entry is still a real diagnostic", () => {
    // Otherwise a renamed message silently drops out of the check above by
    // leaving a stale allowlist entry behind.
    const messages = new Set(engineMessages());
    const stale = [...SELF_EXPLANATORY].filter((m) => !messages.has(m));
    expect(stale, `allowlisted messages the engine no longer emits: ${stale.join(", ")}`).toEqual(
      [],
    );
  });
});

describe("the skill directory", () => {
  // The body points at the references and nothing else does: a reference
  // file no pointer names is unreachable to an agent that reads SKILL.md
  // first, and a pointer to a file that is not there sends it hunting.
  it("has the reference files: the two the split made, the backgrounds, and the four the 500-line trim made", () => {
    expect(REFERENCES).toEqual([
      "references/backgrounds.md", "references/cookbook.md", "references/icons.md",
      "references/layout.md", "references/styling.md", "references/tables.md", "references/views.md",
    ]);
  });

  it("SKILL.md stays under the Agent Skills spec's 500 lines", () => {
    // The spec's recommendation, and a gate: the awesome-copilot marketplace's
    // intake lint (vally) refuses a SKILL.md over 500 lines. Lookup material
    // goes to references/, behind a pointer that says when to read it.
    expect(SKILL.split("\n").length).toBeLessThanOrEqual(500);
  });

  it("SKILL.md names every reference file, and names no file that is missing", () => {
    const named = [...new Set([...SKILL.matchAll(/`(references\/[a-z-]+\.md)`/g)].map((m) => m[1]))];
    expect(named.sort()).toEqual([...REFERENCES].sort());
  });

  it("every pointer says when to open the file", () => {
    // The Agent Skills guidance: a reference is read on a condition the body
    // states, not browsed. Each pointer sits in a sentence with its trigger.
    expect(SKILL).toMatch(/not\s+self-explanatory, open `references\/cookbook\.md`/);
    expect(SKILL).toMatch(/Read `references\/icons\.md` when you need an icon id outside the AWS basics/);
    expect(SKILL).toMatch(/Read `references\/backgrounds\.md` when you need to pick one/);
    expect(SKILL).toMatch(/what is \*in\* it\. When it\s+does[\s\S]{0,80}read\s+`references\/tables\.md` before you write it/);
    expect(SKILL).toMatch(/Read `references\/styling\.md` when you set a colour/);
    expect(SKILL).toMatch(/Read `references\/views\.md` when the reader wants/);
    expect(SKILL).toMatch(/Read\s+`references\/layout\.md` when you arrange/);
  });

  it("keeps in the body the rules whose breach passes check silently", () => {
    // The 500-line trim moved detail out, but an agent that can write a
    // feature from the body never opens its reference (round 31: no cold
    // agent opened one in fifty sessions). These rules are what the gauntlet
    // scores and no diagnostic catches, so they stay in SKILL.md itself.
    const body = SKILL.replace(/\s+/g, " ");
    expect(body).toContain("a `highlight #tag` needs no key"); // 08, round 39
    expect(body).toContain("a tables request that states none draws none"); // 36, 41
    expect(body).toMatch(/one node inside the service that owns it, with no container/); // 37
    expect(body).toContain("`cols` and `align` work across bands, never within one"); // 26
    expect(body).toMatch(/hints relating two of its members replace that block whole/); // 30, 31
    expect(body).toContain("`preview` beside `expand` on the same container is an error");
    expect(body).toContain("Zones nest by sharing members, never by naming each other");
  });

  it("each reference file opens with a title, a when-to-read line and a table of contents", () => {
    for (const f of REFERENCES) {
      const text = FILES[f];
      expect(text, f).toMatch(/^# .+\n\nOpen this when /);
      const toc = /\n## Contents\n\n((?:- \[[^\]]+\]\(#[a-z0-9-]+\).*\n)+)/.exec(text);
      expect(toc, `${f} has no table of contents`).toBeTruthy();
      // every entry resolves to a heading in the same file, GitHub-slugged
      const headings = new Set(
        [...text.matchAll(/^## (.+)$/gm)].map((m) =>
          m[1].toLowerCase().replace(/[^a-z0-9 -]/g, "").replace(/ /g, "-"),
        ),
      );
      for (const m of toc![1].matchAll(/\(#([a-z0-9-]+)\)/g))
        expect(headings.has(m[1]), `${f}: contents entry #${m[1]} has no heading`).toBe(true);
    }
  });

  it("the body is shorter than the lookup material it shed", () => {
    // The split exists so the body fits what a harness keeps after compaction.
    // A hard token budget would be arbitrary; what must not quietly happen is
    // the tables growing back into SKILL.md. The cookbook table and the
    // per-pack lists live in references/ — the body may summarise, not list.
    expect(SKILL).not.toMatch(/^\| Symptom \| Fix \|$/m);
    expect(SKILL.length).toBeLessThan(ALL.length - SKILL.length + 20_000);
  });

  it("the cookbook keeps every row in a themed table", () => {
    // Rows moved verbatim, grouped under headings the contents list. A row
    // outside a table is a row no symptom search will find as a pair.
    const rows = COOKBOOK.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Symptom"));
    expect(rows.length).toBeGreaterThan(50);
    for (const r of rows) expect(r.split(" | ").length, r.slice(0, 60)).toBeGreaterThanOrEqual(2);
  });
});

describe("the plugin manifest", () => {
  // packages/skill is one directory published as two plugins off one skills/
  // dir: Claude Code (`/plugin install squinch@squinch`) reads
  // .claude-plugin/plugin.json, and Codex — with Cursor, Copilot, Kiro and
  // VS Code — reads the root plugin.json in the Agent Plugins 1.0 format.
  // The marketplace-side contract for both — the relative source, the skill
  // file existing — is asserted in core's guardrails; this is the plugins'
  // own half.
  const claude = () => JSON.parse(readFileSync(join(pkg, ".claude-plugin", "plugin.json"), "utf8"));
  const portable = () => JSON.parse(readFileSync(join(pkg, "plugin.json"), "utf8"));

  it("plugin.json is well-formed and names this skill", () => {
    const plugin = claude();
    expect(plugin.name).toBe("squinch");
    expect(plugin.version, "the one-version guardrail rewrites this — it must exist").toBeTruthy();
    expect(plugin.description).toContain("squinch CLI");
  });

  it("the Agent Plugins manifest declares the schema it is validated against", () => {
    const plugin = portable();
    expect(plugin.$schema).toBe("https://agent-plugins.org/schemas/1.0.0/plugin.schema.json");
    expect(plugin.name).toBe("squinch");
    expect(plugin.version, "the one-version guardrail rewrites this — it must exist").toBeTruthy();
    expect(plugin.description).toContain("squinch CLI");
  });

  it("the Agent Plugins manifest carries no key the closed schema rejects", () => {
    // Agent Plugins 1.0 fixes the permitted top-level set — anything else is
    // invalid, and a client that validates would refuse the install. Vendor
    // extras belong under `extensions`, namespaced, not at the top level.
    const permitted = ["$schema", "name", "version", "description", "author",
      "homepage", "repository", "license", "keywords", "extensions"];
    expect(Object.keys(portable()).filter((k) => !permitted.includes(k))).toEqual([]);
  });

  it("the two plugin manifests agree on what they are naming", () => {
    // Two files describing one product is two chances for it to drift, so the
    // agreement is asserted rather than remembered. version.mjs moves both.
    const [a, b] = [claude(), portable()];
    expect([a.name, a.version, a.description]).toEqual([b.name, b.version, b.description]);
  });

  it("the OpenAI listing stays inside the directory's limits", () => {
    // OpenAI's plugin directory (one listing for ChatGPT and Codex) reads its
    // settings from extensions.com.openai in the root plugin.json, and its
    // upload checks reject a package over these limits — the numbers are the
    // final-submission ones from developers.openai.com/plugins/deploy/
    // submission-errors, which are tighter than its package-validation ones.
    // The skill runs the squinch CLI on the user's machine, so the plugin is
    // Desktop only (deploy/desktop-only): without requires_local_executor it
    // would be offered where nothing can run it.
    const plugin = portable();
    const openai = plugin.extensions?.["com.openai"];
    expect(openai?.requires_local_executor).toBe(true);
    const ui = openai.interface;
    const oneLine = (s: unknown) => typeof s === "string" && s.trim() !== "" && !/[\r\n]/.test(s);
    for (const [key, max] of [["displayName", 30], ["shortDescription", 30], ["developerName", 80]] as const) {
      expect(oneLine(ui[key]), `${key} must be one non-empty line`).toBe(true);
      expect(ui[key].length, `${key} is over ${max} characters`).toBeLessThanOrEqual(max);
    }
    // The long description is the plugin description, word for word, as in
    // the Claude listing: one text to keep true, not two.
    expect(ui.longDescription).toBe(plugin.description);
    expect(ui.longDescription.length).toBeLessThanOrEqual(4000);
    expect(["Productivity", "Creativity", "Developer Tools", "Business & Operations",
      "Data & Analytics", "Communication", "Education & Research", "Security", "Finance",
      "Healthcare", "Travel", "Entertainment", "Other"]).toContain(ui.category);
    for (const key of ["websiteURL", "supportURL", "privacyPolicyURL"]) {
      expect(ui[key], `${key} must be HTTPS`).toMatch(/^https:\/\/[^\s@]+$/);
      expect(ui[key].length).toBeLessThanOrEqual(1024);
    }
    // The privacy and support links say the same thing in both directories.
    expect([ui.privacyPolicyURL, ui.supportURL]).toEqual([claude().privacyPolicyUrl, claude().supportUrl]);
    // Icons: a ./ path to a file in the package, square PNG, 48–4096 px, 5 MiB.
    // Not under .claude-plugin/, which the OpenAI ZIP leaves out.
    for (const key of ["logo", "composerIcon"]) {
      expect(ui[key], `${key} must be a ./ path outside .claude-plugin`).toMatch(/^\.\/(?!\.claude-plugin\/)[^.][\w./-]*\.png$/);
      const png = readFileSync(join(pkg, ui[key]));
      expect(png.subarray(1, 4).toString("latin1"), `${key} is not a PNG`).toBe("PNG");
      const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
      expect(w, `${key} must be square`).toBe(h);
      expect(w).toBeGreaterThanOrEqual(48);
      expect(w).toBeLessThanOrEqual(4096);
      expect(png.length).toBeLessThanOrEqual(5 * 1024 * 1024);
    }
    // Package-level limits the same upload checks apply.
    expect(plugin.description.length).toBeLessThanOrEqual(1024);
    expect(plugin.keywords.length).toBeLessThanOrEqual(25);
    const skillDescription = /^description: (.*)$/m.exec(SKILL)?.[1] ?? "";
    expect(skillDescription.length).toBeLessThanOrEqual(1024);
    expect(`${plugin.name}:squinch`.length).toBeLessThanOrEqual(64);
  });

  it("the plugin directory holds only what the plugin directory accepts", () => {
    // Anthropic's plugin directory takes Markdown, text, JSON, YAML and raster
    // images from an unverified publisher, and refuses the rest: scripts and
    // source files, any package manager's manifest with fields beyond its short
    // list (`scripts`, `devDependencies`), an .svg that is not the icon. The
    // submission was refused once for this folder's package.json, tsconfig,
    // vitest config and this very test, which is why they live in core now.
    // node_modules is skipped because it is never committed — a stale one from
    // before the move would otherwise fail this on a maintainer's machine.
    const files = (function walk(d: string): string[] {
      return readdirSync(d).flatMap((e) => {
        const p = join(d, e);
        if (e === "node_modules") return [];
        return statSync(p).isDirectory() ? walk(p) : [relative(pkg, p).split(sep).join("/")];
      });
    })(pkg);
    const refused = files.filter(
      (f) =>
        !/\.(md|json|png)$/.test(f) ||
        /(^|\/)(package|package-lock|tsconfig)\.json$/.test(f) ||
        /(^|\/)(claude|agents)\.md$/i.test(f),
    );
    expect(refused, `files the plugin directory would refuse: ${refused.join(", ")}`).toEqual([]);
    expect(files.filter((f) => f.startsWith(".claude-plugin/")).sort())
      .toEqual([".claude-plugin/icon.png", ".claude-plugin/plugin.json"]);
  });

  it("no text file in the plugin names an image it ships", () => {
    // Anthropic's plugin directory lets images through without reading them
    // as code, so it refuses any Markdown or text that names one by path
    // (UNREAD_ASSET_REFERENCED: a shell pointed at the file could run its
    // bytes). It refused this README once for a line naming the OpenAI icon.
    // The manifests are the exception: the listings must point at their icons.
    const files = (function walk(d: string): string[] {
      return readdirSync(d).flatMap((e) => {
        const p = join(d, e);
        if (e === "node_modules") return [];
        return statSync(p).isDirectory() ? walk(p) : [relative(pkg, p).split(sep).join("/")];
      });
    })(pkg);
    const images = files.filter((f) => !/\.(md|json)$/.test(f));
    const offenders = files.filter((f) => /\.md$/.test(f)).flatMap((f) => {
      const text = readFileSync(join(pkg, f), "utf8");
      return images.filter((img) => text.includes(img)).map((img) => `${f} names ${img}`);
    });
    expect(offenders).toEqual([]);
  });

  it("the skill's directory name matches its frontmatter name", () => {
    // The Agent Skills spec keys discovery on the directory: <dir>/SKILL.md
    // where <dir> is the skill's name. A rename of either half strands the
    // other.
    const name = /^name:\s*(\S+)/m.exec(SKILL)?.[1];
    expect(name).toBe("squinch");
  });
});

describe("the skill — backgrounds", () => {
  // The list is written by hand (a few words each, not the picker's blurbs),
  // so it is checked against the set: a background added, dropped or renamed
  // without the list fails here, not in an agent's `check`.
  const FILE = FILES["references/backgrounds.md"];
  const sets = FILE.slice(FILE.indexOf("\n## The set"));
  it("lists every background once, in the picker's groups and order", () => {
    const listed: [string, string][] = [];
    let group = "";
    for (const line of sets.split("\n")) {
      const h = /^### (.+)$/.exec(line);
      if (h) group = h[1];
      const row = /^\| `([a-z-]+)` \|/.exec(line);
      if (row) listed.push([group, row[1]]);
    }
    expect(listed).toEqual(backgroundList().map((b) => [b.group, b.name]));
  });
  it("names only real backgrounds in its advice", () => {
    const names = new Set(backgroundList().map((b) => b.name));
    const advice = FILE.slice(0, FILE.indexOf("\n## The set"));
    const bad = [...advice.matchAll(/`([a-z-]+)`/g)].map((m) => m[1]).filter((n) => n !== "background" && !names.has(n));
    expect(bad).toEqual([]);
  });
});

