import type { Painter } from "./paint.js";

/** One background in the set. */
export interface BackgroundSpec {
  /** what a source writes: `background aurora`. A valid `Ident`. */
  name: string;
  /** what a picker shows */
  label: string;
  /** the picker's group */
  group: string;
  /** `pitch`: one composition sized to the canvas (glows, a horizon).
   *  `field`: a texture that tiles from the canvas origin, so a canvas that
   *  grows keeps everything it had and only adds at the new edge. */
  kind: "pitch" | "field";
  /** How a depth-0 container frame is filled over this ground. Unset, a
   *  faint tint the ground shows through, which suits a glow. `veil`: a
   *  mostly opaque sheet in the theme's own recession, for a ground with line
   *  work that would otherwise run through the frame's contents. `{ veil }`:
   *  the same sheet in the ground's colour (light, dark), for a ground that
   *  replaces the canvas colour — the theme's grey on Blueprint's blue reads
   *  as a slab. Declared here rather than set while drawing, so the renderer
   *  can style frames without drawing a ground to ask it. */
  frame?: "veil" | { veil: readonly [light: string, dark: string] };
  /** one sentence, for docs and the picker's tooltip */
  blurb: string;
  draw(p: Painter): void;
}
