# The gauntlet (end-to-end acceptance)

Forty-six architecture prompts — forty-five in prose, and one that hands
the agent a real repository. An agent, armed with only
[`packages/skill/skills/squinch/SKILL.md`](../packages/skill/skills/squinch/SKILL.md) and the `squinch` CLI,
must produce a clean diagram for each. **v1 ships at ≥ 80% (37/46) with zero human
layout fixes** (the original ≥ 8/10 bar, at the current prompt count).

> **Current standing: the committed corpus scores 46/46 on the deep scorer; the
> latest full round itself — run on the branch that adds sequence views, the
> refined edge motion and the 8px leaf radius, with the first prompt that asks
> for a sequence diagram — scored 45/46, with 28 of 46 answered in one `check`
> call and 38 of 46 clean on the first.** The
> solutions those agents wrote are committed in `solutions/` and re-scored by CI
> on every push, so the claim is inspectable rather than asserted.
>
> The rest of this file is the maintainer's log for running a round, and it
> argues with itself on purpose — a perfect score that surfaced no bugs is
> treated here as the weaker result. That is the intended standard, not a
> disclaimer about the number above.

- `prompts.json` — the prompts plus machine-checkable expectations
  (structure, icons, tags, views). A prompt about real code names a `repo` —
  a URL and a full commit sha, never a branch — and `run.ts` copies that
  checkout into the box beside the prompt; its `labels` and `edges`
  expectations then check the services and calls the code actually has.
- `solutions/` — the current certification set: one solution per prompt, authored cold by
  fresh agents. Each round overwrites it, so what is committed is always the
  latest reviewed run. CI regression-tests this corpus on every push.
- `run.ts` — the round itself: one sandboxed `claude -p` session per prompt.
  The protocol it enforces is documented in its own header, next to the code
  that enforces it.
- `score.ts` — deterministic scorer: builds each solution, renders every
  declared view, validates the SVG, checks expectations. No model, no network.

## Running a round

```bash
npx tsx gauntlet/run.ts
```

One cold agent per prompt, each in a sandbox holding nothing but
`SKILL.md` and its `references/`, the prompt, and a `squinch` binary (and, for
the prompt that names a `repo`, that checkout) — this repo is not reachable from
inside, so there are no examples and no previous answers to copy. Takes a few
minutes and costs real money; it is maintainer-only and never runs in CI.

```bash
npx tsx gauntlet/run.ts 03 17 --keep     # a subset, keeping the sandboxes
npx tsx gauntlet/run.ts --model opus     # a different model
npx tsx gauntlet/score.ts                # the free half: score what is committed
npx tsx gauntlet/score.ts --deep         # + every theme, PNG, determinism
```

The report is keyed on the thing worth knowing: **check calls per prompt**. One
call, exit 0, no warnings means the skill carried that prompt with no fixes.
Anything above one prints the diagnostic the agent hit, which is the raw
material for a `SKILL.md` edit — or, as often, for an engine fix. That loop,
not the score, is what a round is worth.

A failed session leaves the committed solution untouched and reports
`no-solution`: losing a good diagram to one rate-limited session is the worst
thing a maintenance script can do. `--prune` opts into strict overwrite.

Only the latest round is written up. Every round's findings became a code or
docs change in the same commit, so the fixes are the durable record and the
write-ups were duplicating git history; earlier rounds are in it if you want
them.

The value is in the findings, not the number. A run that scores full marks and
surfaces a crash is a better run than one that scores full marks and surfaces
nothing.

## Latest round

**The round of 2026-12-13 — 45/46 from the round itself, 46/46 committed; 28 of
46 with one `check` call, 38 of 46 clean on the first** (Sonnet). Run on the
integration branch for sequence views (`type sequence`), the refined edge
motion and the 8px leaf radius, the day `type` became a statement. The prompt
count is 46: 46 asks for a sequence diagram by its everyday name — "time runs
down the page, one arrow per call" — and the scorer's `requireSequenceView`
holds it to `type sequence` with a `show flow`, so numbering the flow on
boxes does not pass.

**46 passed, in four calls, and its first failure became a feature.** The
agent opened `references/views.md` (the SKILL.md pointer's "drawn down the
page" matched the prompt's words), found the view type, and wrote a nine-step
flow with every step labelled — `customer -> identity.web "Request reset"` —
which was eight bare syntax errors. It dropped the labels, but the journey
crosses the same edge twice, so steps 1 and 6 both read "Reset request or
link", and the agent wrote the real step names into `about` as a numbered
list: prose doing the drawing's job. A step may now carry its own label, in
exactly the form the agent wrote (SPEC §3 Flows). Re-run alone on the same
day, a second cold agent passed in one `check` call with nine steps and nine
labels of their own, "Open reset link" and "Post token" where the duplicates
had been, and no `about`; that answer is the committed one, and the round's
numbers above are the full round's. views.md was opened by 4 of 46, the
three that needed it among them.

**Eight first failures, seven of them the engine's existing messages:** a
fan-in written as one edge (13, 24, 35), four hops chained in one statement
(30), a `preview` child guessed (34), a `channel` with one source fanning out
to four (15, a bare syntax error plus the "needs at least two sources"
warning), `<~` written as a reverse async arrow (06, a bare syntax error),
and 46's step labels. Four more passed their first check with a warning and
ran it again until it was silent: a `color #tag` on a tag nothing visible
wears (16 and 38), `badge:` on a container (22) and an `include` that changed
nothing (39). Six ran `check`
again with nothing to fix (21, 26, 33, 41, 42, 43). The two bare syntax
errors, `<~` and a one-source `channel`, are the candidates for a diagnostic.

**One prompt failed, and it is modelling.** 20 drew four nodes against the
prompt's five — the nightly sync job folded into an edge, the miss every
round since 36 has recorded for it — and keeps its previous answer. 40, a
miss the last two rounds, passed in one call and takes this round's; so does
22. The corpus is this round's answers for forty-five prompts and the
previous one for 20.

**38 is kept, and the harness's leak check is the finding.** It reported
three outside-sandbox reads. All three are `cd ..` between `repo/src` and
`repo/kubernetes-manifests` inside the box's own checkout: the `../` pattern
in `ESCAPES` fires on in-box navigation when a prompt plants a repository.
The transcript was read before the answer was kept; the pattern is left as it
is, since a false alarm that costs one transcript read beats a quieter check.
