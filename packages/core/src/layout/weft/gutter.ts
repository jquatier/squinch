// Wires between two neighbours on one rank (REQUIREMENTS §5.3, §5.6).
//
// Such a wire runs straight across the gutter between the two facing walls.
// Each gets its own place on each wall; a leaf's end slides to be level with
// the other end (a table's only within its head), and where both ends are
// fixed — two containers — the wire steps once in the gutter, on a column of
// its own, the gutter being a channel turned on its side. Labels sit on the
// wires, side by side in columns where they would collide.
//
// Everything here is measured from the top of the row and from the first
// box's far wall, so it can be worked out before anything has a position —
// which is what lets placement leave the gutter exactly the room it needs.
import { nearestFree } from "./frame.js";
import type { Flat, Kid, Sheet } from "./types.js";
import { stack, type Net } from "./tracks.js";

export interface Crossing {
  /** where the wire leaves `a`'s wall and meets `b`'s, from the top of the row */
  va: number; vb: number;
  /** the column it steps on, from `a`'s wall, when the two differ */
  step?: number;
  /** a wire that steps twice: from `step` across to level `v`, and on to `b`'s level on column `step` */
  twice?: { v: number; step: number };
  /** the middle of its label, from `a`'s wall */
  label?: number;
  /** The gutter's own room — the columns wires step on, the labels — lies
   *  past the lanes of `a`'s hooks on that wall, and short of the lanes of
   *  `b`'s: the last of the one, the first of the other, where there are
   *  any. A wire that steps there is on its far level only beyond `a`'s
   *  hooks, so it cannot lie along one of them. */
  after?: number; before?: number;
}
export interface Gutters {
  /** flat → how it crosses */
  of: Map<Flat, Crossing>;
  /** slot → clear room it needs before the next slot */
  room: Map<number, number>;
}

const PORT = 16, EDGE = 12;

/** `fixed(kid, wall, key)`: where a container's own wire meets its wall, from its top; `dv`: a box's top
 *  within its row; `keep(slot, wall, span, n)`: the room that wall's hooks take above and below the `n` wires
 *  that cross the gutter, on a wall `span` long (`sides.ts`: lanes that come down to the wall stand above them, lanes that go down, below). */
export function gutters(s: Sheet, dv: number[], fixed: (kid: Kid, wall: "e" | "w", key: string) => number | undefined, keep: (slot: number, wall: "e" | "w", span: number, n: number) => { above: number; below: number } = () => ({ above: 0, below: 0 })): Gutters {
  const of = new Map<Flat, Crossing>(), room = new Map<number, number>();
  const pairs = new Map<string, Flat[]>();
  for (const f of s.flats) if (f.straight) (pairs.get(`${f.a}|${f.b}`) ?? pairs.set(`${f.a}|${f.b}`, []).get(`${f.a}|${f.b}`)!).push(f);

  for (const flats of pairs.values()) {
    const a = s.slots[flats[0].a], b = s.slots[flats[0].b];
    /** The stretch of a leaf's wall a wire may land on. */
    const reach = (slot: typeof a, wall: "e" | "w"): [number, number] => {
      const k = slot.kid!, lo = dv[slot.i] + 8, hi = dv[slot.i] + Math.min(k.h, k.faceV ?? k.h) - 8;
      if (lo > hi) return [dv[slot.i] + k.h / 2, dv[slot.i] + k.h / 2];
      // less the room the wall's hooks stand in — except that wires carrying a label keep a full step apart,
      // the hooks taking what is left (a label is deeper than a shared step: it would lie on its neighbour)
      const hooks = keep(slot.i, wall, hi - lo, flats.length), need = flats.some((f) => f.label) ? (flats.length - 1) * PORT : 0;
      const spare = hi - lo - need, cut = hooks.above + hooks.below;
      if (cut <= spare) return [lo + hooks.above, hi - hooks.below];
      if (spare <= 0) return [lo, hi]; // the labelled wires alone fill the wall: theirs, and the hooks take what places are free
      const above = spare > 0 ? Math.floor((hooks.above * spare) / cut) : 0;
      return [lo + above, lo + above + Math.max(need, hi - lo - cut)];
    };
    const [ra, rb] = [reach(a, "e"), reach(b, "w")];
    const taken = { a: [] as number[], b: [] as number[] };
    /** The free place on a wall nearest `v`, within `[lo, hi]`: a step from every other, or where the reach is
     *  too short for that, as far from them as it allows. */
    const free = (used: number[], v: number, [lo, hi]: [number, number]): number => nearestFree(used, v, lo, hi) ?? v;
    const clamp = (v: number, [lo, hi]: [number, number]) => Math.max(lo, Math.min(hi, v));

    const ends = flats.map((f) => ({ f, fa: fixed(a.kid!, "e", f.key), fb: fixed(b.kid!, "w", f.key) }));
    // ends a container has fixed come first; a leaf's end then comes level if its wall allows
    for (const e of ends) {
      if (e.fa !== undefined) taken.a.push(dv[a.i] + e.fa);
      if (e.fb !== undefined) taken.b.push(dv[b.i] + e.fb);
    }
    const loose: typeof ends = [];
    for (const e of ends) {
      if (e.fa !== undefined && e.fb !== undefined) of.set(e.f, { va: dv[a.i] + e.fa, vb: dv[b.i] + e.fb });
      else if (e.fa !== undefined) { const va = dv[a.i] + e.fa, vb = free(taken.b, clamp(va, rb), rb); taken.b.push(vb); of.set(e.f, { va, vb }); }
      else if (e.fb !== undefined) { const vb = dv[b.i] + e.fb, va = free(taken.a, clamp(vb, ra), ra); taken.a.push(va); of.set(e.f, { va, vb }); }
      else loose.push(e);
    }
    // two leaves: level, about the middle of what their walls share
    const lo = Math.max(ra[0], rb[0]), hi = Math.min(ra[1], rb[1]);
    const mid = lo <= hi ? Math.round((lo + hi) / 2) : undefined;
    // …and far enough apart that none runs through another's label: a label
    // lies along its wire in a downward sheet, but across it in a rightward
    // one, where it is as deep as it is long
    const deep = Math.max(0, ...loose.map((e) => e.f.label?.v ?? 0)), far = Math.max(PORT, Math.ceil((deep / 2 + 4) / 8) * 8);
    // Two labels or more, each longer across the gutter than it is deep (a
    // downward sheet's): wires a whole label apart where the walls allow it,
    // so the labels stack in one column (below) and the gutter is as wide as
    // the widest of them, not as all of them side by side. Turned rightward a
    // label is as deep as it is long, and side by side is the narrower way.
    const tagged = loose.filter((e) => e.f.label), stacked = Math.ceil((deep + 4) / 8) * 8;
    const labelled = tagged.every((e) => e.f.label!.u > e.f.label!.v) ? tagged.length : 0;
    const fits = (step: number) => loose.length > 1 && lo <= hi && (loose.length - 1) * step <= hi - lo;
    const pitch = labelled > 1 && fits(stacked) ? stacked : fits(far) ? far : PORT;
    loose.forEach((e, i) => {
      const off = Math.round((i - (loose.length - 1) / 2) * pitch);
      const va = free(taken.a, clamp((mid ?? Math.round((ra[0] + ra[1]) / 2)) + off, ra), ra);
      const vb = free(taken.b, clamp(mid === undefined ? Math.round((rb[0] + rb[1]) / 2) + off : va, rb), rb);
      taken.a.push(va); taken.b.push(vb);
      of.set(e.f, { va, vb });
    });

    // steps, each on its own column; then labels, in columns where they would collide
    const net = (id: string, top: number, bot: number, under?: string): Net => ({ id, tops: [top], bots: [bot], lo: Math.min(top, bot), hi: Math.max(top, bot), thick: 0, ...(under ? { under } : {}) });
    let bent: Net[] = flats.flatMap((f) => { const c = of.get(f)!; return c.va === c.vb ? [] : [net(f.wire, c.va, c.vb)]; });
    let cols = stack(bent);
    // Two wires trading levels — one leaving `a` where the other meets `b`,
    // and the other way round — clash in any order of columns: each would lie
    // along the other's stub. Where both ends are fixed (two containers, whose
    // rows share their levels) nothing can step aside, so one of the two steps
    // twice, as in a channel (`lay.ts`): across to a level no wire of the
    // gutter stands on, between its own two, on a column before the other
    // wire's, and on from there on one after it.
    const mids = new Map<string, number>();
    for (let tries = 0; cols.clash && tries < flats.length; tries++) {
      const levels = flats.flatMap((f) => [of.get(f)!.va, of.get(f)!.vb]);
      let done = false;
      for (const n of [cols.clash.upper, cols.clash.lower]) {
        if (n.under || mids.has(n.id) || n.hi - n.lo < 2 * PORT) continue;
        const mid = nearestFree(levels, n.lo + Math.round((n.hi - n.lo) / 16) * 8, n.lo + PORT, n.hi - PORT, [16, 8], true);
        if (mid === undefined) continue;
        mids.set(n.id, mid);
        bent = bent.flatMap((x) => x.id !== n.id ? [x] : [net(x.id, x.tops[0], mid), net(`${x.id}~`, mid, x.bots[0], x.id)]);
        cols = stack(bent);
        done = true;
        break;
      }
      if (!done) break;
    }
    if (cols.clash) cols = stack(bent, true);
    for (const f of flats) if (cols.track.has(f.wire)) {
      const c = of.get(f)!, mid = mids.get(f.wire);
      c.step = PORT * (1 + cols.track.get(f.wire)!);
      if (mid !== undefined) c.twice = { v: mid, step: PORT * (1 + cols.track.get(`${f.wire}~`)!) };
    }
    let width = bent.length ? PORT * (cols.count + 1) : 0;
    const columns: { v: number; h: number }[][] = [], wide: number[] = [];
    for (const f of [...flats].filter((x) => x.label).sort((p, q) => of.get(p)!.vb - of.get(q)!.vb)) {
      const v = of.get(f)!.vb, h = f.label!.v;
      let c = columns.findIndex((col) => col.every((l) => Math.abs(l.v - v) >= (l.h + h) / 2 + 4));
      if (c < 0) { c = columns.length; columns.push([]); wide.push(0); }
      columns[c].push({ v, h });
      wide[c] = Math.max(wide[c], f.label!.u);
    }
    if (columns.length) {
      const start = (bent.length ? width - PORT / 2 : 0) + EDGE;
      const left = wide.map((_, c) => start + wide.slice(0, c).reduce((n, w) => n + w + 8, 0));
      for (const f of flats) if (f.label) {
        const v = of.get(f)!.vb, c = columns.findIndex((col) => col.some((l) => l.v === v && l.h === f.label!.v));
        of.get(f)!.label = left[c] + wide[c] / 2;
      }
      width = left[left.length - 1] + wide[wide.length - 1] + EDGE;
    }
    // the lanes of hooks out of the two facing walls stand in the gutter too, each beside its own box
    const row = s.rows[a.row], between = row.slice(s.at[a.i] + 1, s.at[b.i]);
    const after = between.filter((m) => s.slots[m].beside?.box === a.i && s.slots[m].beside!.wall === "e").pop();
    const before = between.find((m) => s.slots[m].beside?.box === b.i && s.slots[m].beside!.wall === "w");
    for (const f of flats) Object.assign(of.get(f)!, after === undefined ? {} : { after }, before === undefined ? {} : { before });
    room.set(after ?? a.i, Math.max(room.get(after ?? a.i) ?? 0, width));
  }
  return { of, room };
}
