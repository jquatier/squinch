// Points squinch's listing in github/awesome-copilot at a new release.
//
//   node scripts/awesome-copilot.mjs <awesome-copilot checkout> <version>
//
// The listing was added by that repository's external-plugin review (issue
// #6826, merged as #6965) and lives in two files there: plugins/external.json,
// the source of truth, and .github/plugin/marketplace.json, generated from it.
// Their CONTRIBUTING.md takes version updates to an approved listing as a
// plain pull request editing those entries, and their bot re-runs the quality
// gates on it. This edits squinch's entry in both, and only `version` and the
// source `ref`: the description, keywords and the rest were what the
// maintainers approved, so a release does not change them behind their back.
//
// The edit is a splice, not a JSON rewrite, so the diff is the two lines in
// each file and nothing else; the result is parsed afterwards to prove it.
// Prints "updated" or "unchanged" (already at this version), and exits 1 when
// the entry is missing or the files would not parse.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [dir, version] = process.argv.slice(2);
if (!dir || !/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error("usage: node scripts/awesome-copilot.mjs <awesome-copilot checkout> <x.y.z>");
  process.exit(2);
}

const FILES = ["plugins/external.json", ".github/plugin/marketplace.json"];
const NAME = "squinch";

// The entry's plugin list: external.json is an array, marketplace.json keeps
// it under `plugins`.
const entryOf = (json) => (Array.isArray(json) ? json : json.plugins).find((p) => p.name === NAME);

let changed = false;
for (const rel of FILES) {
  const path = join(dir, rel);
  const text = readFileSync(path, "utf8");
  const before = entryOf(JSON.parse(text));
  if (!before) {
    console.error(`${rel}: no "${NAME}" entry — the listing has to exist before a release can update it`);
    process.exit(1);
  }
  if (before.version === version && before.source?.ref === `v${version}`) continue;

  // From the entry's name to the end of its source block: the only stretch
  // the two replacements may touch.
  const start = text.indexOf(`"name": "${NAME}"`);
  const end = text.indexOf("}", text.indexOf('"source": {', start));
  if (start < 0 || end < 0) {
    console.error(`${rel}: could not find the "${NAME}" entry's text`);
    process.exit(1);
  }
  const entry = text.slice(start, end)
    .replace(/"version": "[^"]*"/, `"version": "${version}"`)
    .replace(/"ref": "[^"]*"/, `"ref": "v${version}"`);
  const next = text.slice(0, start) + entry + text.slice(end);

  const after = entryOf(JSON.parse(next));
  if (after.version !== version || after.source?.ref !== `v${version}`) {
    console.error(`${rel}: the edit did not land (version ${after.version}, ref ${after.source?.ref})`);
    process.exit(1);
  }
  writeFileSync(path, next);
  changed = true;
}
console.log(changed ? "updated" : "unchanged");
