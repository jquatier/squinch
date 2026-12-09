# The gauntlet (end-to-end acceptance)

Forty-five architecture prompts — forty-four in prose, and one that hands
the agent a real repository. An agent, armed with only
[`packages/skill/skills/squinch/SKILL.md`](../packages/skill/skills/squinch/SKILL.md) and the `squinch` CLI,
must produce a clean diagram for each. **v1 ships at ≥ 80% (36/45) with zero human
layout fixes** (the original ≥ 8/10 bar, at the current prompt count).

> **Current standing: the committed corpus scores 45/45 on the deep scorer; the
> latest full round itself — the first with a scoped view's boundary, labelled
> zoomed-out arrows, an edge's `subtitle:` and `show descriptions` — scored
> 43/45, with 28 of 45 answered in one `check` call and 38 of 45 clean on the
> first.** The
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

**The round of 2026-12-08 — 43/45 from the round itself, 45/45 committed; 28 of
45 with one `check` call, 38 of 45 clean on the first** (Sonnet). Run before
the scope-boundary work merged: a scoped view draws its system as a boundary,
zoomed-out arrows keep their labels in place of a ×n count, an edge takes a
`subtitle:`, and `show descriptions` draws each box's description inside it.
Two prompts are new, one per piece of syntax, and neither names it.

**Both new prompts passed in one call.** 44 gives every call a verb and what it
runs over ("books trips through the Trip API over HTTPS") and asks for the
protocol to be "the quieter of the two": its agent wrote `subtitle:` on all six
edges that name one and packed none into a label. 45 is a diagram for a printed handbook,
"so nobody can hover over anything": its agent opened `references/views.md`,
wrote a description on every box and added `show descriptions`. Each has a new
expectation in the scorer, `minEdgeSubtitles` and `requireDescriptionsShown`.

**No agent hit a diagnostic about anything the branch added.** The seven first
failures were the engine's existing messages, each fixed from its fix line:
`channel` inside a container's block (13), a `channel` line with several
targets (15), a fan-in written as one edge (26), chained edges (30, 32), a
`preview` child guessed (34) and `scope` on a leaf (39). Ten more ran `check`
again with nothing to fix.

**Two prompts failed, and both are modelling.** 22 left the Databricks badge
off again, and 40 marked a relationship `zero-or-many` where the prompt gives
no optionality. Both keep their previous answers.

**38 keeps its previous answer too, for the layout.** This round's Online
Boutique scored, but turned rightward it drew one off-centre port, the jog
round 40 set aside as a follow-up for the layout engine. The corpus is this
round's answers for the other forty-two.

**One thing a zoomed view still leaves out.** In a solo run of 44 before the
round, the agent drew Firebase pushing offers to a driver, and its scoped view
dropped both the driver and the arrow: an outsider is drawn only when it has
an edge into the scope. 0.25.1 draws the same picture, so it is not new; what
is new is that `include driver, fcm` in the view brings the arrow back.
