# The gauntlet (end-to-end acceptance)

Forty-five architecture prompts — forty-four in prose, and one that hands
the agent a real repository. An agent, armed with only
[`packages/skill/skills/squinch/SKILL.md`](../packages/skill/skills/squinch/SKILL.md) and the `squinch` CLI,
must produce a clean diagram for each. **v1 ships at ≥ 80% (36/45) with zero human
layout fixes** (the original ≥ 8/10 bar, at the current prompt count).

> **Current standing: the committed corpus scores 45/45 on the deep scorer; the
> latest full round itself — run on the docs pass that checked every claim
> against the code, on the same engine as the round before — scored 43/45,
> with 30 of 45 answered in one `check` call and 39 of 45 clean on the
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

**The round of 2026-12-09 — 43/45 from the round itself, 45/45 committed; 30 of
45 with one `check` call, 39 of 45 clean on the first** (Sonnet). Run on the
docs pass before it merged: every document's claims checked against the code,
and the 0.26.0 changelog. The engine is the one the round before ran on. The
skill's share of the pass is four corrections — `secret` is the `sys` alias
for `lock-keyhole` (`sys/vault` is an icon of its own), `rhel` and `alpine`
alias `logos/redhat` and `logos/alpinelinux` rather than `logos/linux`, the
zone example in `references/icons.md` separates `contains` from `icon:` with a
`;`, and `references/styling.md` says why `comet` works on a solid edge.

**None of the four reached an agent.** No agent opened `references/icons.md`
(0 of 45, as round 31 measured), the two prompts that say "card vault" (08, 14)
ask for DynamoDB and got it, no prompt names a Linux distribution, and no
solution writes a zone with `contains` and `icon:` together. The one agent that
opened `references/styling.md`, 21, wrote `packets` and `pulse` and passed in
one call, as its previous answer had.

**The six first failures are the engine's existing messages, each fixed from
its fix line:** a fan-in written as one edge (13 and 24, each hitting it twice
before the third check passed), fourteen hops chained in one statement (32), a
`preview` child guessed (34, twice), `scope` on a leaf (39) and, new to this
list, an actor written id-first — `customer person "Customer"`, which the
parser reads as two statements (42). Four more passed their first check with a
warning and ran it again until it was silent: five "dashed sync edge" warnings
on one line (15), `cols` on one rank (26), an `include` that changed nothing
(33) and two subtitles too long (38). Five ran `check` again with nothing to
fix (14, 28, 35, 36, 41).

**Two prompts failed, and both are modelling.** 20 drew the nightly sync job as
an edge label rather than a node, the miss round 36 recorded for it, and 40
marked `appointments -> doctors` `zero-or-many` where the prompt gives no
optionality — the same line as the round before. Both keep their previous
answers. 22, which left the Databricks badge off last time, passed.

**38 takes this round's answer.** Every view in it flows downward, so the
off-centre port that kept the earlier answer — a jog in a rightward view — does
not arise; one wire from Checkout to Currency jogs as it leaves the Buying
frame, the layout engine's standing follow-up rather than a new finding. The
corpus is this round's answers for forty-three prompts and the previous ones
for 20 and 40.
