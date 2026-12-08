import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Editor, type EditorApi } from "./Editor";
import { IconPalette } from "./IconPalette";
import { CreditsDialog } from "./Credits";
// The brand mark is served, not bundled: docs/assets/mark.svg is copied to
// public/favicon.svg by scripts/sync-media.ts and does double duty as the tab
// icon and the visible logo, here and on the static pages. One drawing, one
// file — there used to be four byte-identical copies of it in the tree.
const markUrl = `${import.meta.env.BASE_URL}favicon.svg`;
import { Presenter } from "./Presenter";
import { ViewBar } from "./ViewBar";
import { Stage, useReducedMotion, type Box, type Intent, type StageHandle } from "./Stage";
import { ZOOM_STEP } from "@squinch/core/browser";
import { compile, ensureRenderable, fileSlug, readShare, shareFragment, svgToPng, type Preview } from "./squinch";
import {
  themes, exportHTML, hop, upView as upViewFor, viewForPath as viewFor, viewBar,
  backdropURL, backgroundList, type BackdropCut,
} from "@squinch/core/browser";
import { EXAMPLES } from "./examples";

type Theme = "light" | "dark";
const THEME_CYCLE: Theme[] = ["light", "dark"];
const THEME_LABEL: Record<Theme, string> = { light: "Light", dark: "Dark" };

const STORAGE_KEY = "squinch:source";

// The background picker. `auto` is the file's own `background` line (none if
// it has none), `none` turns it off, and a name overrides the file — the same
// three states a render's `background` option has, auto being the option left
// unset.
const BG_KEY = "squinch:background";
const BACKGROUNDS = backgroundList();
const BG_LABEL = new Map(BACKGROUNDS.map((b) => [b.name, b.label]));
/** the order the arrows and the presenter's G walk: auto, none, then the set */
const BG_CYCLE = ["none", ...BACKGROUNDS.map((b) => b.name)];
const knownBg = (v: string | null | undefined): string | undefined =>
  v && BG_CYCLE.includes(v) ? v : undefined;
/** what a render's `background` option should be for a picker state */
const bgOption = (choice: string) => (choice === "auto" ? undefined : choice);

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** The document a link opens on: the source it carries (`s=`), else the
 *  example it names (`file=`). A name no example has opens nothing, and the
 *  playground starts as it would have without the link. */
function linkedSource(): string | undefined {
  const shared = readShare(location.hash);
  return shared.source ?? EXAMPLES.find((x) => fileSlug(x.name) === shared.file)?.source;
}

export function App() {
  const [source, setSource] = useState(
    () => linkedSource() ?? localStorage.getItem(STORAGE_KEY) ?? EXAMPLES[0].source,
  );
  // A share link's background wins over this browser's last pick, so the
  // reader sees what the sender saw. A link with no `bg` says so too: the
  // sender was on Auto, the file's own background, and this browser's last
  // pick must not be laid over their diagram.
  const [bg, setBg] = useState(() => {
    const shared = readShare(location.hash);
    if (linkedSource() !== undefined) return knownBg(shared.background) ?? "auto";
    return knownBg(localStorage.getItem(BG_KEY)) ?? "auto";
  });
  const [theme, setTheme] = useState<Theme>(
    // first visit follows the OS; an explicit choice (cycleTheme persists it)
    // wins forever after
    () => (localStorage.getItem("squinch:theme") as Theme)
      ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),
  );
  const [view, setView] = useState<string>();
  const [preview, setPreview] = useState<Preview>({ diagnostics: [], ok: true, views: [] });
  const [lastGood, setLastGood] = useState<string>();
  /** the background the last-good render drew, which the stage continues */
  const [lastBg, setLastBg] = useState<string>();
  /** what the last-good render was asked for, so an export can draw the same
   *  picture again with its background in it — see `standalone` */
  const lastAsk = useRef<{ source: string; opts: Parameters<typeof compile>[1] } | undefined>(undefined);
  const [copied, setCopied] = useState<string>();
  // Phones open on the canvas: the editor is a 520px desktop pane, and on a
  // 390px screen it was the only thing you saw. It is one tap away.
  const [editorOpen, setEditorOpen] = useState(() => !matchMedia("(max-width: 767px)").matches);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const editorApi = useRef<EditorApi | null>(null);
  // Pan and zoom live in the stage's camera, not here: the scale changes per
  // frame during a pinch, and state up here would re-render the editor with it.
  // The pill drives the camera through a handle, the percentage is written
  // straight into its span, and only "is it fitted?" comes back as state.
  const stage = useRef<StageHandle>(null);
  const scaleReadout = useRef<HTMLButtonElement>(null);
  const [atFit, setAtFit] = useState(true);
  /** bumped when a different document is loaded, so the stage reframes it */
  const [docKey, setDocKey] = useState(0);
  const [intent, setIntent] = useState<Intent>();
  const [presenting, setPresenting] = useState(false);
  // How much of the current view's flow has been narrated. Presentation only:
  // while authoring you want the whole flow at once, not a story.
  const [flowStep, setFlowStep] = useState(1);
  // Wall-clock for the last successful compile+render, for the stage's
  // "rendered in N ms" readout. Display only — nothing reads it back.
  const [renderMs, setRenderMs] = useState<number>();
  const token = useRef(0);
  const reduced = useReducedMotion();

  const debounced = useDebounced(source, 180);
  // short: the arrows are clicked in runs while choosing, and only where the
  // run stops needs rendering
  const debouncedBg = useDebounced(bg, 90);

  // Which example the buffer *is*, derived rather than remembered: the select
  // used to pin `value=""`, so it snapped back to the placeholder the moment
  // you picked anything. Matching on content instead of storing a choice means
  // the dropdown also survives a reload (source comes back from localStorage),
  // and honestly returns to "Examples…" once you edit — at that point the
  // buffer is yours, not the example.
  const currentExample = useMemo(
    () => EXAMPLES.find((x) => x.source === source),
    [source],
  );

  const loadExample = useCallback((ex: (typeof EXAMPLES)[number]) => {
    setSource(ex.source);
    setView(undefined);
    setDocKey((k) => k + 1);
  }, []);

  // Prev/next walk the list in its declared order (grouped, so neighbours are
  // related cases). From an edited buffer there is no "current" to step from:
  // next starts the tour at the first example, prev at the last.
  const stepExample = useCallback(
    (dir: 1 | -1) => {
      const i = currentExample ? EXAMPLES.indexOf(currentExample) : dir === 1 ? -1 : EXAMPLES.length;
      loadExample(EXAMPLES[(i + dir + EXAMPLES.length) % EXAMPLES.length]);
    },
    [currentExample, loadExample],
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("squinch:theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, source);
  }, [source]);

  useEffect(() => {
    localStorage.setItem(BG_KEY, bg);
  }, [bg]);

  // what the picker shows selected: the file's own background while following
  // it (none when it has none), else the pick. "auto" stays the stored state, so
  // a file's `background` line is followed until someone picks.
  const picked =
    bg === "auto" ? (preview.background && BG_CYCLE.includes(preview.background) ? preview.background : "none") : bg;
  const stepBg = useCallback(
    (dir: 1 | -1) => setBg(BG_CYCLE[(BG_CYCLE.indexOf(picked) + dir + BG_CYCLE.length) % BG_CYCLE.length]),
    [picked],
  );

  useEffect(() => {
    let stale = false;
    const t0 = performance.now();
    const opts = { view, theme, flowStep: presenting ? flowStep : undefined, background: bgOption(debouncedBg) };
    // the stage paints the background itself, still behind the moving camera
    compile(debounced, { ...opts, backgroundBehind: true }).then((next) => {
      if (stale) return;
      setPreview(next);
      // last-good preview: never blank the canvas while typing
      if (next.svg) {
        setLastGood(next.svg);
        lastAsk.current = { source: debounced, opts };
        setLastBg(next.background);
        setRenderMs(Math.max(1, Math.round(performance.now() - t0)));
      }
    });
    return () => {
      stale = true;
    };
  }, [debounced, view, theme, presenting, flowStep, debouncedBg]);

  // Settle an "enter at the end" overshoot once the view's length is known.
  useEffect(() => {
    if (preview.flow && flowStep > preview.flow.steps) setFlowStep(preview.flow.steps);
  }, [preview.flow, flowStep]);

  const shown = preview.svg ?? lastGood;
  const shownBg = preview.svg ? preview.background : lastBg;
  // The background the stage keeps still behind the camera, so panning, zooming
  // and diving move the diagram over it rather than the background with the
  // diagram. The interactive export's own image (`backdropURL`), in the cut
  // the stage asks for: only that one is painted, and the other when the
  // stage changes shape — painting both cost a pick of Contour 40ms for a
  // picture nobody saw.
  const backdrop = useMemo(() => {
    const t = themes[theme];
    if (!shownBg || !t) return undefined;
    const painted: Partial<Record<BackdropCut, string>> = {};
    return (cut: BackdropCut) => (painted[cut] ??= backdropURL(shownBg, cut, t, "-bd"));
  }, [shownBg, theme]);
  const bgLabel = picked === "none" ? "None" : BG_LABEL.get(picked) ?? picked;
  // The light half of the adaptive pair for whatever is on screen: the theme
  // itself if it declares a dark counterpart, otherwise the one that declares
  // *it*. Read off the theme table rather than restated here, so adding a pair
  // needs one edit — and absent when a theme has neither, which is why the
  // export button is optional rather than assumed.
  const adaptiveBase = useMemo(
    () =>
      themes[theme]?.pairsWith
        ? theme
        : Object.values(themes).find((t) => t.pairsWith === theme)?.name,
    [theme],
  );
  const errors = preview.diagnostics.filter((d) => d.severity === "error");
  const warnings = preview.diagnostics.filter((d) => d.severity === "warning");

  const flash = (what: string) => {
    setCopied(what);
    setTimeout(() => setCopied(undefined), 1400);
  };

  const share = useCallback(() => {
    // the background travels only when one was picked; auto is the file's
    const fragment = shareFragment(source, bgOption(bg));
    navigator.clipboard.writeText(`${location.origin}${location.pathname}#${fragment}`);
    history.replaceState(null, "", `#${fragment}`);
    flash("Link copied");
  }, [source, bg]);

  const views = preview.views;
  const activeView = views.find((v) => v.name === view)?.name ?? views[0]?.name;
  const activeScope = views.find((v) => v.name === activeView)?.scope;

  /** Zoom target for a clicked element: the view scoped to that container. */
  const viewForPath = useCallback(
    (path: string) => viewFor(views, activeView, path),
    [views, activeView],
  );

  /** Every view change goes through here, so the canvas can animate the hop.
   *  The direction is derived from how the two scopes relate — not from which
   *  control was clicked — which means the breadcrumb, the view tabs and a
   *  click on a card all behave consistently. A lateral hop (same scope,
   *  different lens) comes back anchorless and the stage cuts instead. */
  const navigate = useCallback(
    (name: string, rect?: Box, enterAtEnd = false) => {
      if (!name || name === activeView) return;
      const { dir, anchor } = hop(views, activeView, name);
      setIntent({ token: ++token.current, dir, path: anchor, ...(dir === "in" && anchor ? { rect } : {}) });
      setView(name);
      // A slide opens on its first hop — unless you reversed into it, in which
      // case you arrive where you left, at the end, and can keep unwinding.
      // How many hops that is isn't known until it renders, so overshoot and
      // let the clamp below settle it; the renderer clamps too, so the first
      // frame is already right.
      setFlowStep(enterAtEnd ? Number.MAX_SAFE_INTEGER : 1);
    },
    [views, activeView],
  );

  /** Home, the path to here with a menu per hop, and the flows — what the
   *  view bar draws, here and in the presenter. */
  const bar = useMemo(() => viewBar(views, activeView), [views, activeView]);

  /** One altitude back up: the nearest ancestor that has a view of its own. */
  const upView = useMemo(
    () => upViewFor(views, activeView, activeScope),
    [views, activeView, activeScope],
  );

  /** Hand a blob URL to the browser as a download. The URL is revoked on a
   *  later tick, not immediately: the click only *starts* the save, and
   *  revoking synchronously can pull the data out from under it. */
  const save = useCallback((url: string, ext: string, variant?: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeView ?? "diagram"}.${variant ?? theme}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }, [activeView, theme]);

  /** The SVG a download carries. The preview leaves its background to the stage,
   *  so over a background the file is rendered again with it in —
   *  from what the picture on screen was asked for, not from the buffer, which
   *  may not build right now: a download is of what you can see. */
  const standalone = useCallback(async (): Promise<string | undefined> => {
    const ask = lastAsk.current;
    if (!shownBg || !ask) return shown;
    return (await compile(ask.source, ask.opts)).svg;
  }, [shown, shownBg]);

  const download = useCallback(async () => {
    if (!shown) return;
    const svg = await standalone();
    if (!svg) return flash("Could not export SVG");
    save(URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), "svg");
  }, [shown, standalone, save]);

  const downloadPng = useCallback(async () => {
    if (!shown) return;
    // The browser is the rasterizer here, and it honours the @font-face our
    // SVGs embed — so unlike the CLI there are no fonts to wire up. 2× because
    // a PNG's whole reason to exist is being pasted somewhere, usually a
    // retina screen.
    const svg = await standalone();
    const png = svg && (await svgToPng(svg, 2));
    if (!png) return flash("Could not export PNG");
    save(png, "png");
  }, [shown, standalone, save]);

  /** One file that follows the reader's colour scheme — for embedding
   *  somewhere the background isn't ours to pick. Compiled on demand rather
   *  than kept alongside the preview: the canvas only ever shows one palette,
   *  so carrying the other around all the time would be waste. */
  const downloadAdaptive = useCallback(async () => {
    if (!adaptiveBase) return;
    const r = await compile(source, { view: activeView, theme: adaptiveBase, adaptive: true, background: bgOption(bg) });
    if (!r.svg) return flash("Could not export adaptive SVG");
    save(
      URL.createObjectURL(new Blob([r.svg], { type: "image/svg+xml" })),
      "svg",
      "adaptive",
    );
  }, [adaptiveBase, source, activeView, save, bg]);

  /** Every view of the project in one file, with the dive between them — the
   *  altitude experience, portable. Renders view × palette up front, which is a
   *  second or so of work, hence the busy flag. */
  const [exporting, setExporting] = useState(false);
  const downloadHtml = useCallback(async () => {
    setExporting(true);
    try {
      // core renders synchronously, so the packs and every icon must be
      // resident first — the preview usually warmed them, but "usually" is not
      // a thing to ship an export on
      await ensureRenderable(source);
      const r = await exportHTML([{ name: "diagram.squinch", src: source }], {
        ...(activeView ? { view: activeView } : {}),
        // what is on screen, as everything else here exports
        ...(bgOption(bg) ? { background: bgOption(bg) } : {}),
        toolVersion: __SQUINCH_VERSION__,
      });
      if (!r.ok || !r.html) return flash("Could not build the interactive export");
      save(URL.createObjectURL(new Blob([r.html], { type: "text/html" })), "html", "interactive");
    } finally {
      setExporting(false);
    }
  }, [source, activeView, save, bg]);

  const onPick = useCallback(
    (path: string, box: Box) => {
      const target = viewForPath(path);
      if (target) navigate(target.name, box);
    },
    [viewForPath, navigate],
  );

  const cycleTheme = useCallback(
    () => setTheme((t) => THEME_CYCLE[(THEME_CYCLE.indexOf(t) + 1) % THEME_CYCLE.length]),
    [],
  );

  // Cmd/Ctrl-S exports, Cmd/Ctrl-\ toggles the editor pane
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        download();
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        setEditorOpen((o) => !o);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        setPresenting((p) => (p ? false : views.length > 0));
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [download, views.length]);

  if (presenting)
    return (
      <Presenter
        svg={shown}
        views={views}
        activeView={activeView}
        bar={bar}
        upView={upView}
        flow={preview.flow}
        flowStep={flowStep}
        onFlowStep={setFlowStep}
        animate={!reduced}
        intent={intent}
        onNavigate={navigate}
        onPick={onPick}
        onCycleTheme={cycleTheme}
        onCycleBackground={stepBg}
        background={bgLabel}
        backdrop={backdrop}
        onExit={() => setPresenting(false)}
      />
    );

  // What the file strip calls the buffer: the example's name as a filename
  // while the buffer IS that example, "untitled" once it has been edited.
  const fileName = currentExample
    ? `${currentExample.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.squinch`
    : "untitled.squinch";
  const lineCount = source.split("\n").length;

  return (
    // dvh, not vh: on iOS `100vh` is the height with the browser's toolbars
    // *hidden*, so while they show the layout runs underneath the bottom bar —
    // and takes the zoom pill, which sits at the bottom of the canvas, with it.
    <div className="flex h-screen flex-col bg-[var(--chrome)] text-[var(--fg)] supports-[height:100dvh]:h-dvh">
      {/* offscreen, not decorative — the editor UI has no visible page title,
          so this is the only thing giving the document an <h1> at all */}
      <h1 className="sr-only">Squinch — playground</h1>
      <header className="flex flex-none items-center gap-3.5 border-b border-[var(--line)] bg-[var(--pane)] px-4 py-2.5 max-md:gap-2 max-md:px-3">
        <a
          className="flex shrink-0 items-center gap-2 text-[13.5px] font-semibold tracking-[-0.02em] text-[var(--fg)]"
          href={import.meta.env.BASE_URL}
          title="Squinch — back to the site"
        >
          <img src={markUrl} width={19} height={19} alt="" />
          squinch
        </a>
        <span className="pg-chip max-md:!hidden">playground</span>

        {/* one control for which example you're on: the arrows live inside it
            rather than flanking a bare select */}
        <div className="ml-1.5 flex min-w-0 items-center gap-1.5">
          <div className="pg-group">
            <button onClick={() => stepExample(-1)} title="Previous example" aria-label="Previous example">
              ‹
            </button>
            <span className="div" />
            <select
              aria-label="Example"
              value={currentExample ? `${currentExample.group}/${currentExample.name}` : ""}
              onChange={(e) => {
                // keyed by group too: `landscape` is both an example project and
                // a lookbook case, and matching on name alone loaded the wrong one
                const ex = EXAMPLES.find((x) => `${x.group}/${x.name}` === e.target.value);
                if (ex) loadExample(ex);
              }}
            >
              <option value="">Examples…</option>
              {[...new Set(EXAMPLES.map((ex) => ex.group))].map((group) => (
                <optgroup key={group} label={group}>
                  {EXAMPLES.filter((ex) => ex.group === group).map((ex) => (
                    <option key={`${ex.group}/${ex.name}`} value={`${ex.group}/${ex.name}`}>
                      {ex.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <span className="div" />
            <button onClick={() => stepExample(1)} title="Next example" aria-label="Next example">
              ›
            </button>
          </div>
          {/* honest, not decorative: the buffer is written to localStorage on
              every change (the effect above), so there is never an unsaved
              state to show */}
          <span
            className="pg-mono flex items-center gap-1.5 pl-1 text-[11px] font-medium text-[var(--text-3)] max-md:hidden"
            title="Your source is kept in this browser's local storage"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--ok)]" />
            saved
          </span>
        </div>

        <div className="flex-1" />

        {/* phones follow the OS palette — the seg is a desktop luxury, and it
            is the ~90px that kept Share and Export off a 390px screen */}
        {/* which background the diagram sits on — the example picker's shape,
            so a run through the set is a run of clicks on one arrow */}
        <div className="pg-group max-md:!hidden" role="group" aria-label="Background">
          <button onClick={() => stepBg(-1)} title="Previous background" aria-label="Previous background">
            ‹
          </button>
          <span className="div" />
          <span className="pg-field">
          <span className="face" aria-hidden="true">
            <span className="key">Background: </span>
            {bgLabel}
          </span>
          <select
            value={picked}
            onChange={(e) => setBg(e.target.value)}
            title="The background the diagram sits on. Until you pick one, it follows the file's own `background` line."
            aria-label="Background"
          >
            <option value="none">None</option>
            {[...new Set(BACKGROUNDS.map((b) => b.group))].map((group) => (
              <optgroup key={group} label={group}>
                {BACKGROUNDS.filter((b) => b.group === group).map((b) => (
                  <option key={b.name} value={b.name} title={b.blurb}>
                    {b.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          </span>
          <span className="div" />
          <button onClick={() => stepBg(1)} title="Next background" aria-label="Next background">
            ›
          </button>
        </div>

        <div className="pg-seg max-md:!hidden" role="group" aria-label="Theme">
          {THEME_CYCLE.map((t) => (
            <button
              key={t}
              className={t === theme ? "on" : ""}
              aria-pressed={t === theme}
              onClick={() => setTheme(t)}
            >
              {THEME_LABEL[t]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 max-md:!hidden">
          <button onClick={() => setPaletteOpen(true)} className="pg-btn" title="⌘K — search pack icons, insert at cursor">
            Icons<span className="pg-kbd">⌘K</span>
          </button>
          <button
            onClick={() => views.length && setPresenting(true)}
            disabled={!views.length}
            className="pg-btn"
            title="⌘⏎ — full-screen the views as a deck; arrows to step, click a card to zoom in"
          >
            Present
          </button>
          <button onClick={share} className="pg-btn" title="Copy a link — the source travels in the URL fragment">
            Share
          </button>
          <ExportMenu
            onSvg={download}
            onPng={downloadPng}
            onAdaptive={adaptiveBase ? downloadAdaptive : undefined}
            onHtml={downloadHtml}
            busy={exporting}
          />
        </div>
      </header>

      <main className="flex min-h-0 flex-1 max-md:flex-col">
        {editorOpen && (
          <section className="flex w-[520px] min-w-0 flex-none flex-col border-r border-[var(--line)] bg-[var(--pane)] max-md:h-[46%] max-md:w-full max-md:border-b max-md:border-r-0">
            <div className="pg-mono flex flex-none items-center gap-2.5 border-b border-[var(--line)] px-3.5 py-2 text-[11.5px]">
              <span className="font-medium text-[var(--fg)]">{fileName}</span>
              <span className="text-[11px] text-[var(--text-mono-dim)]">{lineCount} lines</span>
              <span className="ml-auto text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-3)]">
                {views.length} {views.length === 1 ? "view" : "views"}
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              <Editor value={source} diagnostics={preview.diagnostics} onChange={setSource} apiRef={editorApi} />
            </div>
            <Diagnostics errors={errors} warnings={warnings} />
          </section>
        )}

        <Stage
          svg={shown}
          stale={!preview.ok}
          animate={!reduced}
          intent={intent}
          ref={stage}
          fitKey={docKey}
          readout={scaleReadout}
          onFitChange={setAtFit}
          onPick={onPick}
          onBlank={upView ? () => navigate(upView) : undefined}
          backdrop={backdrop}
        >
          {/* Everything over the stage is a floating translucent pill inset
              14/16px from the edges (design handoff §4). */}
          {/* An icon, not a labelled pill: the top edge belongs to the view
              bar, and the words cost it a hundred pixels on each side. */}
          <button
            onClick={() => setEditorOpen((o) => !o)}
            aria-label={editorOpen ? "Hide editor" : "Show editor"}
            aria-pressed={editorOpen}
            title={`${editorOpen ? "Hide" : "Show"} editor (⌘\\)`}
            className="pg-pill absolute left-4 top-3.5 z-10 flex h-9 w-9 items-center justify-center rounded-[9px] text-[var(--muted)] transition-colors hover:text-[var(--fg)]"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
              <rect x="2" y="2.75" width="12" height="10.5" rx="2" />
              <path d="M6.25 2.75v10.5" />
              {editorOpen && <path d="M2.75 3.5h3.5v9h-3.5z" fill="currentColor" stroke="none" opacity="0.35" />}
            </svg>
          </button>
          {/* The views belong to the diagram, not to the app: they are its
              altitudes, and switching one is a move within the picture rather
              than a global mode. Top-centre keeps them clear of the editor
              toggle on the left. The bar is the
              whole altitude ladder — home, the path to here with the views
              beside each hop in its menu, and the flows — so it stays one
              width at three views or forty, where the tabs it replaced ran
              off the edge. Clicking the backdrop still climbs one altitude. */}
          {views.length > 1 && (
            // Clear of the editor toggle, on both sides so it stays centred;
            // a fixed-width, click-through strip: the bar measures it to decide
            // how far to fold, and centres inside it
            <div className="pointer-events-none absolute left-1/2 top-3.5 z-10 flex w-[calc(100%-8rem)] -translate-x-1/2 justify-center max-md:left-auto max-md:right-3 max-md:w-[calc(100%-4.5rem)] max-md:translate-x-0">
              <ViewBar bar={bar} onNavigate={navigate} />
            </div>
          )}
          {/* Kept small: it is a hint, not a control, and the canvas is what
              the space is for. The privacy line that used to sit beside it
              lives in the diagnostics footer now, in the slot a problem's
              location takes when there is one. */}
          {views.length > 1 && (
            <div className="pg-pill absolute bottom-3.5 left-4 z-10 flex items-center gap-[7px] rounded-[7px] px-2.5 py-[4px] max-md:hidden">
              <span className="pg-mono text-[9px] font-medium uppercase tracking-[0.08em] text-[var(--text-3)]">
                Altitude
              </span>
              <span className="text-[11px] text-[var(--muted)]">click a system to open its internals</span>
            </div>
          )}
          {/* The stage's own readouts live with its zoom: how long the render
              took sits beside the scale it is drawn at. It used to hold the
              top-right corner, which the view bar needs more. */}
          <div className="absolute bottom-3.5 right-4 z-10 flex items-center gap-3">
            {renderMs !== undefined && (
              <span className="pg-pill pointer-events-none flex items-center gap-2 px-[11px] py-1.5 max-md:hidden">
                <span className="h-1.5 w-1.5 rounded-full [background:var(--grad-dot)]" />
                <span className="pg-mono text-[11.5px] font-medium tabular-nums text-[var(--muted)]">
                  rendered in {renderMs} ms
                </span>
              </span>
            )}
            <div className="pg-pill flex items-center gap-0.5 rounded-[9px] p-[3px] text-[12px]">
              <button
                onClick={() => stage.current?.fit()}
                title="Fit to window (0)"
                className={`rounded-md px-[11px] py-[5px] ${atFit ? "bg-[var(--control-active)] font-medium text-[var(--fg)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
              >
                Fit
              </button>
              <button
                onClick={() => stage.current?.zoomBy(1 / ZOOM_STEP)}
                className="h-[26px] w-7 rounded-md text-[13px] text-[var(--muted)] hover:text-[var(--fg)]"
                aria-label="Zoom out"
                title="Zoom out (− or ⌘/Ctrl −)"
              >
                −
              </button>
              {/* No children: the stage writes the percentage here per frame, and
                  a React child would be put back over it on the next render. */}
              <button
                ref={scaleReadout}
                onClick={() => stage.current?.setScale(1)}
                aria-label="Zoom to 100%"
                title="Actual size (1)"
                className="pg-mono w-11 rounded-md text-center text-[11.5px] font-medium tabular-nums text-[var(--muted)] hover:text-[var(--fg)]"
              />
              <button
                onClick={() => stage.current?.zoomBy(ZOOM_STEP)}
                className="h-[26px] w-7 rounded-md text-[13px] text-[var(--muted)] hover:text-[var(--fg)]"
                aria-label="Zoom in"
                title="Zoom in (+ or ⌘/Ctrl +, or ⌘/Ctrl+scroll)"
              >
                +
              </button>
            </div>
          </div>
          {copied && (
            <div className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-lg bg-[var(--fg)] px-3 py-1.5 text-[12px] text-[var(--chrome)]">
              {copied}
            </div>
          )}
        </Stage>
      </main>
      <IconPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onPick={(ref) => editorApi.current?.insert(ref)}
        onCredits={() => { setPaletteOpen(false); setCreditsOpen(true); }}
      />
      <CreditsDialog open={creditsOpen} onClose={() => setCreditsOpen(false)} />
    </div>
  );
}

/** One Export button over both formats. They are the same intent — get the
 *  picture out — and two of the header's six buttons was a lot of chrome to
 *  spend saying so. ⌘S still goes straight to SVG without opening anything.
 *
 *  Dismiss is bound on pointerdown rather than click so the menu is already
 *  gone by the time a click lands on whatever is underneath it. */
function ExportMenu({
  onSvg,
  onPng,
  onAdaptive,
  onHtml,
  busy,
}: {
  onSvg: () => void;
  onPng: () => void;
  /** absent when the current theme is in no adaptive pair */
  onAdaptive?: () => void;
  onHtml: () => void;
  /** the interactive export renders every view × palette, which takes a beat */
  busy?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("pointerdown", away);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("pointerdown", away);
      removeEventListener("keydown", esc);
    };
  }, [open]);

  const item =
    "block w-full px-3 py-1.5 text-left text-[12.5px] text-[var(--muted)] transition-colors hover:bg-[var(--control)] hover:text-[var(--fg)]";

  return (
    <div ref={wrap} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="pg-grad"
        title="Save the diagram — ⌘S for SVG"
      >
        Export<span className="text-[9px] opacity-75">▾</span>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-1.5 w-48 overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--surface)] py-1 shadow-[var(--panel-shadow)]"
        >
          <button
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false);
              onSvg();
            }}
          >
            SVG <span className="text-[var(--muted)] opacity-60">⌘S</span>
          </button>
          <button
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false);
              onPng();
            }}
          >
            PNG <span className="text-[var(--muted)] opacity-60">2×</span>
          </button>
          <button
            role="menuitem"
            disabled={!onAdaptive}
            title={
              onAdaptive
                ? "One file carrying both palettes — for embedding where you don't pick the background"
                : "Contrast has no dark counterpart to pair with"
            }
            className={`${item} disabled:opacity-40 disabled:hover:bg-transparent`}
            onClick={() => {
              setOpen(false);
              onAdaptive?.();
            }}
          >
            SVG <span className="text-[var(--muted)] opacity-60">light + dark</span>
          </button>
          <button
            role="menuitem"
            disabled={busy}
            title="One self-contained file with every view and the zoom between them — no server, no build"
            className={`${item} disabled:opacity-40 disabled:hover:bg-transparent`}
            onClick={() => {
              setOpen(false);
              onHtml();
            }}
          >
            {busy ? "Building…" : (
              <>Interactive <span className="text-[var(--muted)] opacity-60">HTML</span></>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

function Diagnostics({
  errors,
  warnings,
}: {
  errors: { message: string; fix?: string; loc: { line: number; col: number } }[];
  warnings: { message: string; loc: { line: number } }[];
}) {
  const count = errors.length + warnings.length;
  const first = errors[0] ?? warnings[0];
  return (
    <div className="flex-none border-t border-[var(--line)] bg-[var(--surface)]">
      <div className="flex items-center gap-2.5 px-3.5 py-[9px] text-[12px]">
        <span className="flex items-center gap-[7px] text-[var(--fg)]">
          <span
            className={`h-[7px] w-[7px] rounded-full ${
              errors.length ? "bg-[var(--err)]" : warnings.length ? "bg-[var(--warn)]" : "bg-[var(--ok)]"
            }`}
          />
          {count ? `${count} ${count === 1 ? "problem" : "problems"}` : "No problems"}
        </span>
        {first ? (
          <span className="pg-mono ml-auto text-[11.5px] tabular-nums text-[var(--text-3)]">
            {first.loc.line}{"col" in first.loc ? `:${first.loc.col}` : ""}
          </span>
        ) : (
          <span className="ml-auto text-[11px] text-[var(--text-3)]">nothing you draw ever leaves your browser</span>
        )}
      </div>
      {count > 0 && (
        <div className="max-h-40 overflow-auto px-3.5 pb-3">
          {errors.map((d, i) => (
            <div key={`e${i}`} className="flex items-start gap-2.5 pb-2 text-[12.5px] leading-normal text-[var(--muted)]">
              <span className="pg-mono mt-[3px] flex-none rounded border border-[var(--err-chip-line)] bg-[var(--err-chip-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--err)]">
                {d.loc.line}:{d.loc.col}
              </span>
              <span>
                {d.message}
                {d.fix && <span className="text-[var(--accent)]"> {d.fix}</span>}
              </span>
            </div>
          ))}
          {warnings.map((d, i) => (
            <div key={`w${i}`} className="flex items-start gap-2.5 pb-2 text-[12.5px] leading-normal text-[var(--muted)]">
              <span className="pg-mono mt-[3px] flex-none rounded border border-[var(--line)] bg-[var(--chip)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warn)]">
                {d.loc.line}
              </span>
              <span>{d.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
