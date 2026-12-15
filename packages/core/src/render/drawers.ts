// One drawer per view type (view/types.ts). A drawer lays its view out once,
// theme-free, and hands back what renderProject needs to finish the job the
// same way for every type: the width the header measures against, the title
// it sets, the diagnostics the layout raised, the flow a host can step
// through, and a function that draws the laid-out view in any theme — called
// once, or twice for an adaptive pair, off the one geometry.
//
// Adding a view type is a row in VIEW_TYPE_SPECS and a row here; the table is
// a `Record<ViewType, …>`, so the compiler refuses a type with no drawer.
import type { Theme } from "../themes/index.js";
import type { Diagnostic, SModel, SView } from "../model/types.js";
import type { ViewType } from "../view/types.js";
import { layoutView } from "../layout/layout.js";
import { renderSVG } from "./svg.js";
import { layoutSequence, renderSequenceSVG, sequenceDiagnostics } from "./sequence.js";

/** The render options that are the host's, not the view's. */
export interface DrawOpts {
  embedFonts?: boolean;
  flowStep?: number;
  collectDefs?: Map<string, string>;
  defsScope?: string;
  toolVersion?: string;
  background?: string;
  backgroundBehind?: boolean;
}

export interface Prepared {
  /** The drawing's own width, which the header's title is measured against. */
  width: number;
  /** The title the header sets, if any. */
  title?: string;
  diagnostics: Diagnostic[];
  /** The flow this drawing steps through, and how many steps render. */
  flow?: { label: string; steps: number };
  draw: (t: Theme) => string;
}

export type Drawer = (model: SModel, view: SView, font: Theme["font"], opts: DrawOpts) => Promise<Prepared>;

const background = (opts: DrawOpts) => ({
  ...(opts.background ? { background: opts.background } : {}),
  ...(opts.background && opts.backgroundBehind ? { backgroundBehind: true } : {}),
});

const architecture: Drawer = async (model, view, font, opts) => {
  const { positioned, diagnostics } = await layoutView(model, view, font);
  return {
    width: positioned.width,
    title: view.title,
    diagnostics,
    ...(positioned.flow
      ? {
          flow: {
            label: positioned.flow.label,
            // distinct hops that render *here*, which is what `flowStep` counts
            steps: new Set(Object.values(positioned.flow.byEdge).flat()).size,
          },
        }
      : {}),
    draw: (t) =>
      renderSVG(positioned, t, {
        highlight: view.highlight,
        notes: view.notes,
        titleblock: view.titleblock,
        title: view.title,
        about: view.about,
        embedFonts: opts.embedFonts,
        flowStep: opts.flowStep,
        collectDefs: opts.collectDefs,
        defsScope: opts.defsScope,
        toolVersion: opts.toolVersion,
        ...background(opts),
      }),
  };
};

const sequence: Drawer = async (model, view, font, opts) => {
  // The build guarantees the flow: a sequence view without exactly one
  // resolved `show flow` never gets this far.
  const flow = model.flows.find((f) => f.id === view.showFlow)!;
  const lay = layoutSequence(model, view, flow, font);
  // A sequence is a story, and a story has a name: the flow's own label when
  // the view gives none, then the flow's id.
  const title = view.title ?? flow.label ?? flow.id;
  return {
    width: lay.width,
    title,
    diagnostics: sequenceDiagnostics(view, lay),
    flow: { label: flow.label ?? flow.id, steps: lay.messages.length },
    draw: (t) =>
      renderSequenceSVG(lay, t, {
        title,
        titleblock: view.titleblock,
        about: view.about,
        embedFonts: opts.embedFonts,
        flowStep: opts.flowStep,
        collectDefs: opts.collectDefs,
        defsScope: opts.defsScope,
        toolVersion: opts.toolVersion,
        ...background(opts),
      }),
  };
};

export const DRAWERS: Record<ViewType, Drawer> = { architecture, sequence };
