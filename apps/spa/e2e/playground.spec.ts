// Does the playground load, and does it work.
//
// The pure logic it used to own — scope arithmetic, the dive geometry, the
// share codec — is unit tested, most of it in core now. What is left in
// `App.tsx`, `Stage.tsx` and `Presenter.tsx` is a thousand lines of React and
// DOM that `pnpm -r test` cannot reach, and whose only assertion until now was
// that it compiles.
//
// Kept small on purpose, and kept off the canvas: what a diagram looks like is
// the golden suite's job and the corpus gallery's job. These check the wiring
// between the editor, the compiler and the canvas.
import { test, expect, type Page } from "@playwright/test";

/** The compile is debounced 180ms and layout takes a beat; wait for the thing
 *  itself rather than a magic number. */
const canvas = (page: Page) => page.locator("main svg, .canvas svg").first();
const nodes = (page: Page) => page.locator("[data-path]");

test("loads, compiles and draws — with a clean console", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("/playground/");
  await expect(canvas(page)).toBeVisible();
  await expect(nodes(page).first()).toBeVisible();
  await expect(page.getByText("No problems")).toBeVisible();
  expect(errors, `console errors on load:\n${errors.join("\n")}`).toEqual([]);
});

test("an example loads and its views are in the bar", async ({ page }) => {
  await page.goto("/playground/");
  await page.getByRole("combobox", { name: "Example" }).selectOption("Examples/Microservices");

  // the view bar is built from the compiled model, so its presence is evidence
  // the whole pipeline ran, not just that a string got into the editor
  const bar = page.getByRole("navigation", { name: "Views" });
  await expect(bar.getByRole("button", { name: "landscape", exact: true })).toHaveAttribute("aria-current", "page");
  await bar.getByRole("button", { name: "4 inside" }).click();
  const menu = bar.getByRole("menu");
  for (const v of ["Catalog Service", "Order Service", "Account Service", "web"])
    await expect(menu.getByRole("menuitemradio", { name: new RegExp(`^${v}`) })).toBeVisible();
  // and the flows are filed apart, not in the path: the shop draws its one
  // flow twice (numbered on the boxes, and as a sequence), so the hop is a
  // menu of two with the same label, and the menu says which is the sequence
  const flows = bar.getByRole("button", { name: "Flows" });
  await expect(flows).toHaveAttribute("aria-haspopup", "menu");
  await flows.click();
  const flowMenu = bar.getByRole("menu");
  await expect(flowMenu.getByRole("menuitemradio", { name: /^Placing an order/ })).toHaveCount(2);
  await expect(flowMenu.getByRole("menuitemradio", { name: /^Placing an order.*sequence/ })).toHaveCount(1);
  await flows.click();
  await expect(flowMenu).toHaveCount(0);
  await expect(nodes(page).first()).toBeVisible();
});

test("switching view redraws the canvas", async ({ page }) => {
  await page.goto("/playground/");
  await page.getByRole("combobox", { name: "Example" }).selectOption("Examples/Microservices");
  await expect(page.locator('[data-path="orders"]')).toBeVisible();

  const bar = page.getByRole("navigation", { name: "Views" });
  await bar.getByRole("button", { name: "4 inside" }).click();
  await bar.getByRole("menuitemradio", { name: /^Order Service/ }).click();
  // the orders view shows that system's internals, which the landscape does not
  await expect(page.locator('[data-path="orders.api"]')).toBeVisible();
  // and the system itself is the boundary drawn around them, no longer a card
  await expect(page.locator('[data-path="orders"][data-kind="card"]')).toHaveCount(0);
  await expect(page.locator('[data-path="orders"][data-kind="frame"]')).toHaveCount(1);
  // and the bar now stands there, with its siblings one click away
  await expect(bar.getByRole("button", { name: "Order Service" })).toHaveAttribute("aria-current", "page");
});

test("clicking a card zooms, and the home button offers the way back", async ({ page }) => {
  await page.goto("/playground/");
  await page.getByRole("combobox", { name: "Example" }).selectOption("Examples/Microservices");
  // the card, not its label: the click handler binds to closest([data-path]),
  // and a <text> glyph is not reliably the hit-test winner over the canvas rect
  await page.locator('[data-path="orders"]').click();

  await expect(page.locator('[data-path="orders.api"]')).toBeVisible();
  const back = page.getByRole("button", { name: "landscape", exact: true });
  await expect(back.first()).toBeVisible();
  // and the ghost layer from the dive does not outlive it
  await expect(page.locator("[aria-hidden] svg")).toHaveCount(0, { timeout: 3000 });
});

test("presenting, B puts the bar away and the top edge brings it back", async ({ page }) => {
  await page.goto("/playground/");
  await page.getByRole("combobox", { name: "Example" }).selectOption("Examples/Microservices");
  await expect(nodes(page).first()).toBeVisible();
  await page.getByRole("button", { name: /Present/ }).click();

  const bar = page.getByRole("navigation", { name: "Views" });
  await expect(bar).toBeVisible();
  await page.keyboard.press("b");
  await expect(bar).toHaveCount(0);
  const handle = page.getByRole("button", { name: "Show the view bar" });
  // moved to by hand: the handle is gone the instant the hover works
  const h = (await handle.boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: "Hide the view bar" }).click();
  await expect(bar).toHaveCount(0);
});

test("on a phone the bar folds to fit, clear of the editor toggle", async ({ page }) => {
  // It used to load at full width and run off the left edge: the fold and the
  // reset-on-change ran in one commit and cancelled out, so nothing measured.
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/playground/");
    await page.getByRole("combobox", { name: "Example" }).selectOption("Examples/Microservices");
    const bar = page.getByRole("navigation", { name: "Views" });
    await expect(bar).toBeVisible();
    const toggle = (await page.getByRole("button", { name: /editor/ }).boundingBox())!;
    await expect.poll(async () => (await bar.boundingBox())!.x).toBeGreaterThan(toggle.x + toggle.width);
    const box = (await bar.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    // folded or not, the way in keeps its name for a screen reader
    await expect(bar.getByRole("button", { name: "4 inside" })).toBeVisible();
  }
});

test("a syntax error reports itself and keeps the last good drawing", async ({ page }) => {
  // the failure this guards is a blank canvas mid-keystroke: the compile fails
  // on half-typed input constantly, and the editor would be unusable if the
  // picture vanished every time
  await page.goto("/playground/");
  await expect(nodes(page).first()).toBeVisible();
  const before = await nodes(page).count();

  await page.locator(".cm-content").click();
  await page.keyboard.press("End");
  await page.keyboard.type("\n%%% not squinch %%%");

  // the diagnostics footer counts problems ("1 problem") rather than
  // labelling each line "error"
  await expect(page.getByText(/\d+ problem/).first()).toBeVisible();
  await expect(nodes(page)).toHaveCount(before);
});

test("the wordmark takes you back to the landing", async ({ page }) => {
  await page.goto("/playground/");
  await page.getByTitle("Squinch — back to the site").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "squinch" })).toBeVisible();
});

// ── the camera (docs/notes/pan-zoom.md) ──────────────────────────────────────
//
// The gestures themselves are tested against the interactive export, in two
// engines — it is the same controller, bundled. What is checked here is the
// wiring that only the playground has: React must not fight the camera, the
// editor must keep its own keys, and an edit is not a reason to lose your place.
// Chromium only, so the React arm/fire path gets no WebKit run; say so if that
// ever matters.

const VP = "main section[data-cam]";
type Cam = { x: number; y: number; k: number };
const camOf = (page: Page) =>
  page.evaluate((vp): Cam => {
    const t = (document.querySelector(vp)!.firstElementChild as HTMLElement).style.transform;
    const m = /translate\(([-\d.e]+)px, ([-\d.e]+)px\) scale\(([-\d.e]+)\)/.exec(t)!;
    return { x: +m[1], y: +m[2], k: +m[3] };
  }, VP);
/** The camera has stopped moving: its transform is unchanged for three frames.
 *  Never a fixed sleep — a tween's duration is not a promise on a loaded runner. */
const atRest = (page: Page) =>
  page.evaluate((vp) => new Promise<void>((done) => {
    const el = document.querySelector(vp)!.firstElementChild as HTMLElement;
    let last = "", still = 0;
    const tick = () => {
      const t = el.style.transform;
      still = t === last ? still + 1 : 0;
      last = t;
      if (still >= 3) done(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), VP);
const readout = (page: Page) => page.getByRole("button", { name: "Zoom to 100%" });
const microservices = async (page: Page) => {
  await page.goto("/playground/");
  await page.getByRole("combobox", { name: "Example" }).selectOption("Examples/Microservices");
  await expect(page.locator('[data-path="orders"]')).toBeVisible();
  await page.waitForTimeout(400); // let the first fit land
};

test("a drag pans the canvas over a plain ground, and does not navigate", async ({ page }) => {
  await microservices(page);
  const before = await camOf(page);
  const b = (await page.locator('[data-path="orders"]').first().boundingBox())!;
  const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 30, c.y, { steps: 4 });
  await page.mouse.move(c.x + 110, c.y - 50, { steps: 6 });
  await page.mouse.up();
  await atRest(page);
  const after = await camOf(page);
  expect(after.x - before.x).toBeCloseTo(110, 0);
  expect(after.y - before.y).toBeCloseTo(-50, 0);
  await expect(page.locator('[data-path="orders.api"]')).toHaveCount(0); // still the landscape
  // the stage is the diagram's own canvas colour and nothing else — no grid
  // for the camera to carry along
  const bg = await page.locator(VP).evaluate((s) => getComputedStyle(s).backgroundImage);
  expect(bg).toBe("none");
});

test("the zoom pill drives the camera, and the readout tracks it", async ({ page }) => {
  await microservices(page);
  const fit = await camOf(page);
  await expect(readout(page)).toHaveText(`${Math.round(fit.k * 100)}%`);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await atRest(page);
  const one = await camOf(page);
  expect(one.k / fit.k).toBeCloseTo(1.25, 2);
  await expect(readout(page)).toHaveText(`${Math.round(one.k * 100)}%`);
  await readout(page).click(); // the percentage is the "actual size" button
  await atRest(page);
  expect((await camOf(page)).k).toBeCloseTo(1, 3);
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await atRest(page);
  expect((await camOf(page)).k).toBeCloseTo(fit.k, 3);
});

test("the editor keeps its own keys, and an edit keeps your place", async ({ page }) => {
  await microservices(page);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await atRest(page);
  const placed = await camOf(page);
  const show = page.getByRole("button", { name: /Show editor/ });
  if (await show.count()) await show.click();
  await page.locator(".cm-content").click();
  await page.keyboard.type("// - + 0 1 = _\n");
  await page.waitForTimeout(700); // debounce + compile + render
  const after = await camOf(page);
  expect(after.k).toBeCloseTo(placed.k, 6); // `0` did not fit, `+` did not zoom
  // …and outside a text field the same key does work
  await page.locator(VP).evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("0");
  await atRest(page);
  expect((await camOf(page)).k).toBeLessThan(placed.k);
});

test("⌘/Ctrl + − 0 zoom the diagram from anywhere, and a clicked zoom button keeps +", async ({ page }) => {
  await microservices(page);
  const fit = await camOf(page);
  const show = page.getByRole("button", { name: /Show editor/ });
  if (await show.count()) await show.click();
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+Equal");
  await atRest(page);
  expect((await camOf(page)).k / fit.k).toBeCloseTo(1.25, 2); // the chord works from the editor
  await page.keyboard.press("ControlOrMeta+Digit0");
  await atRest(page);
  expect((await camOf(page)).k).toBeCloseTo(fit.k, 3);
  // focus now sits on the pill's +, which used to swallow the bare key
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.keyboard.press("Equal");
  await atRest(page);
  expect((await camOf(page)).k / fit.k).toBeCloseTo(1.5625, 2);
});

test("a dive from a zoomed view arrives fitted; loading another example refits", async ({ page }) => {
  await microservices(page);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await atRest(page);
  await page.locator('[data-path="orders"]').first().click();
  await expect(page.locator('[data-path="orders.api"]')).toBeVisible();
  await expect(page.locator("[aria-hidden] svg")).toHaveCount(0, { timeout: 3000 });
  const inside = () => page.locator(VP).evaluate((s) => {
    const v = s.getBoundingClientRect(), l = s.firstElementChild!.children[1].getBoundingClientRect();
    return l.left >= v.left && l.right <= v.right + 1 && l.top >= v.top;
  });
  expect((await camOf(page)).k).toBeLessThanOrEqual(1);
  expect(await inside()).toBe(true);

  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await atRest(page);
  await page.getByRole("combobox", { name: "Example" }).selectOption({ index: 3 });
  await page.waitForTimeout(1200);
  expect((await camOf(page)).k).toBeLessThanOrEqual(1);
  expect(await inside()).toBe(true);
});
