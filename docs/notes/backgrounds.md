# Backgrounds

**A background is a named design drawn behind the diagram in place of the
flat canvas. It never means anything, it never changes a card, and unset it
changes nothing at all.**

```squinch
theme light
background aurora
```

One line, for the whole project. A view cannot set its own or turn it off:
that was allowed at first, and removed because the interactive export paints
one background behind every view, so a view with its own could not look in the
export as it did in a render. `background` inside a view is now a check error
that says to move the line to the top, and `background none` in a source is an
error that says to delete it — `none` is only what a host passes (the
playground's picker, the editor's setting) to turn the file's choice off.

SPEC §7 has the rules and DESIGN §6 has why a set of backgrounds is fine where
extra themes were retired. This note keeps how the set was made and how it was
made fast enough, so the next background starts from it.

## Where it lives

| Piece | File |
|---|---|
| The set, its picker groups and order (`GROUPS`), and what a host can list | `packages/core/src/backgrounds/index.ts` |
| The drawing kit: glows, blobs, rings, finishing, frame modes | `packages/core/src/backgrounds/paint.ts` |
| Hashing, value noise, sin/cos/exp tables, rounding | `packages/core/src/backgrounds/num.ts` |
| Small path data (relative tenths, Douglas–Peucker, rect runs) | `packages/core/src/backgrounds/path.ts` |
| The backgrounds themselves, in modules split by how they are drawn | `packages/core/src/backgrounds/set/*.ts` |
| Grammar (`FileBackground`; `BackgroundStmt` exists only to refuse one inside a view) and its checks | `src/grammar/squinch.grammar`, `src/model/build.ts` |
| The hook: the background in place of the canvas rect, the wire cuts, faded-card underlays | `packages/core/src/render/svg.ts` (`RC.background`) |
| Diff (cosmetic, subject `file`) | `packages/core/src/diff/diff.ts` |
| The playground picker, and the stage's still background | `apps/spa` (`Stage.tsx`) |
| The export's still background | `packages/core/src/render/html.ts` (`BACKDROP_CSS`) |
| Markup tests and goldens | `packages/core/test/backgrounds.test.ts` |
| Pixel tests: text contrast, resvg time | `packages/cli/test/backgrounds.test.ts` |

## Where the set came from

The set was drawn first as a Python prototype (`gen.py`, kept with the
round-three renders outside the repo) over three rounds of review on a contact
sheet of real diagrams: 31 candidates in the end, of which 28 shipped:
Rays and Halftone were cut there, and Signature after seeing it on real
diagrams. Orbit, Nebula and Flare came after, drawn straight in TypeScript
to sit beside Aurora and Horizon, picked from eleven candidates on the same
kind of sheet, Bokeh from a second round of eight, Nightside from a third (since dropped), Afterglow and Twilight from two rounds of sunsets, and Ecliptic and Traces from two rounds of themed backgrounds. The prototype is the visual reference, not the code
reference. Ported backgrounds were checked against its renders by eye and by mean
colour over regions, never byte for byte, because the port changed the
numerics on purpose.

What survived the rounds, and why:

- **Backgrounds, not pictures.** Every candidate that read as an illustration
  (anything with a subject the eye goes to before the diagram) was cut. A
  background is busiest at the edges and corners, where diagrams are sparse, and
  quiet behind the middle.
- **Pitches and fields.** A *pitch* is composed for the canvas (Aurora, Halo,
  Horizon, Dusk): it is placed in fractions of the width and height, and sizes
  its glows from `min(W, H)` so a tall or wide canvas does not stretch them. A
  *field* is a texture (Grid, Hex, Micro camo): it is drawn from absolute
  coordinates and hashed noise on absolute cells, so a canvas that grows only
  gains at its edge, and a diagram edit that adds a row does not reshuffle the
  whole background. A test holds fields to that.
- **Light and dark are one drawing.** The adaptive file can only swap colours,
  so a background draws identical markup in both themes and puts every theme
  difference into an rgba colour: a glow that is stronger in dark is a more
  opaque colour, never a different `opacity` attribute. The light theme's top
  lift is drawn in dark too, at alpha 0. A test diffs the two themes' skeletons.
- **Surfaces over a background.** Content cards stay opaque. Depth-0 frames take a
  translucent tint, or a veil where the background has line work that would run
  through the frame's contents. Which one is a field on the background's spec
  (`frame`), not something set while it draws: it was, and the renderer drew
  every background twice, once on a 64px canvas only to read it. Context and dimmed cards get an opaque canvas
  patch first, so 0.75 and 0.35 still read as faded rather than as glass. Where
  the flat canvas painted itself over a wire (zone chips, a frame title the
  wire passes behind) a background would show a grey slab, so the wires are masked
  there instead, with one mask for the whole body. A zone chip still gets a
  canvas plate its own size, since its beds are faint tints and its label
  would fade over a bright patch of background.

## A still background behind a moving camera

A static SVG or PNG carries its background, sized to its canvas. A host with a
camera does not: the interactive export and the playground (stage and
presenter) paint the background themselves, behind the camera, so panning, zooming
and diving move the diagram over a background that holds still. Each view used to
carry its own background at its own size, which scaled with the zoom and was redrawn
from scratch at every dive.

- `render(..., { background, backgroundBehind: true })` styles everything for
  the background exactly as before (frame tints, wire cuts, faded-card patches) but
  draws no background, so the canvas is transparent. Static output never sets it.
- `backdropSVG(name, w, h, theme)` paints the background alone, with
  `preserveAspectRatio="xMidYMid slice"`, for the host to lay behind the
  stage. Both hosts use two cuts, 1600×1000 and 1000×1600, drawn to cover the
  window, the tall one once the stage is taller than wide.
- The export puts them in its theme variables (`--sq-bd-l`, `--sq-bd-p`) as
  data URIs on a fixed `body::before`, not as an `<svg>`: every `<svg>` in that
  file is a view body or the sprite, and its tests count them. Leaving the
  background out of each view also makes the file smaller.
- The playground's SVG and PNG downloads render again with the background in, since
  the preview has none.

What it costs: the contrast gate checks text where the payments example puts
it, but a still background lets any label pass over any part of it while panning,
including a pitch's bright centre in dark. Edge labels sit on pills and card
text on cards; the zone chip was the one label on bare background, so it now has a
plate. A diagram's title and subtitle are still on bare background.

## Making it fast

resvg's cost grows with painted area, and much faster with filters and masks
over that area. The prototype's backgrounds took seconds to rasterize (Frost 13 s
against 67 ms for the bare diagram), almost all of it in canvas-wide blurs,
full-canvas grain and repainting patterns. The port keeps each look and drops
the cost; the test budget is 3.5 times the bare diagram, 5 for Aurora. What
worked, in rough order of what it saved:

- **A blurred shape is a gradient.** A Gaussian-blurred ellipse is a radial
  gradient with the blur's profile in its stops: `blob()` fits the blurred
  disc's edge with a logistic over eleven stops, and `ring()` puts a Gaussian
  band at a radius. Frost's five 110 px blurs and Halo's rings are these now,
  and look the same.
- **Paint only the box a glow covers.** `glow()`, `blob()` and `ring()` fill a
  rect clipped to where the gradient is not transparent (`boxed()`), not the
  whole canvas.
- **A mask is usually an opacity.** Ripple fades its arcs with a stroke
  opacity per quarter arc; Horizon's grid fades through a stroke gradient in
  user space; Dot camo's vignette is an overlay of the base colour drawn on
  top. Each replaced a canvas-wide mask.
- **A fixed pattern shrinks with the canvas.** A small diagram is shown
  larger than a big one, so Dot camo's 8px halftone read as a coarse screen
  with stray clusters there. Its tile is scaled by the canvas size, down to
  half, the way a pitch sizes its glows.
- **When a blur is the look, box it.** Aurora's curtains are blurred, and are
  the one background that keeps a filter: each curtain has its own blur, with the
  filter region fitted to the curtain (`filterUnits="userSpaceOnUse"`), and its
  rays are grouped by opacity. It is still the slowest, at about 3.6 times the
  bare diagram, which was judged worth the look.
- **Grain is opt-in and tiled.** The noise is filtered into one 256 px tile
  that repeats as a pattern, so its cost does not grow with the canvas, and
  it is never inside a mask.
- **Cache what does not depend on the canvas.** The camo noise lattice and
  its layers are computed once per process.

Size is the other budget: under 10 KB gzipped at the reference canvas
(1448×1040), so a background never costs more than the diagram it sits under.
Line work is where bytes go, so paths are simplified (`simplify`, a fraction
of a pixel), written as relative steps in tenths, merged into one path per
stroke style where they share one, and cut where they leave the canvas.

## Text over the brightest spots

The contrast test checks real text, on the payments example: every word of
secondary text keeps 4.5:1 against the background under it. It does not promise
that anywhere at all would. In dark, a label set on Aurora's curtains,
Horizon's line or Spectrum's band reads at about 1.6 to 3:1. Dimming them
enough to pass anywhere was tried (dark only, the bright parts alone) and
turned down (Dec 2026): it costs most of what makes them worth picking,
Horizon's line above all, and the bright parts sit where diagrams are
sparse. Text that lands there is the author's call, like any colour on any
background.

## Rules for a new background

- Use `num.ts` for every random draw and every sin, cos and exp, so output is
  the same on every platform. No `Math.random`.
- Put theme strength in colours (`p.L(light, dark)` inside `rgba`), never in
  geometry or opacity attributes.
- No canvas-wide filter or mask. If it needs a blur, try a gradient first.
- Run the core tests (goldens with `UPDATE_GOLDEN=1` after looking at it) and
  the CLI pixel tests, which check text contrast at the fixture's own text and
  the rasterize time.
- If it has line work, declare `frame: "veil"` on the spec; if it also
  replaces the canvas colour, give the veil that colour (Blueprint does).
- Add it to `BACKGROUNDS` in picker order, and update the count the README
  states (a test checks it) and the VS Code setting's list (a test checks
  that too).
