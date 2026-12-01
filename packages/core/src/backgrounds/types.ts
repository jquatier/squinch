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
  /** one sentence, for docs and the picker's tooltip */
  blurb: string;
  draw(p: Painter): void;
}
