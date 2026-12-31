/** Pienimmän riittävän ulokkeen haku: profiili, hitsi, levy ja kiinnitys. */
import { plateForces } from "./anchors";
import { CAST_PLATES } from "./plates";
import {
  actions, anchorsOf, betonEcm, caseActions, casesOf, design, fixingUtils, minimums, plateStress, profileUtils, slsDeflection, steelMass, tubeOf, withPlate,
  type CantileverInput, type Case, type ProfileSeries,
} from "./design";
import { CONCRETES } from "../seina/materials";
import { strength } from "../teras/materials";
import { I_SERIES, profilesOf, type Profile } from "../teras/profiles";

export type Family = "same" | "tube" | "I" | "all";
export type Fixing = "auto" | "bolt" | "cast" | "strong";
export interface SearchOptions { family: Family; fixing: Fixing }

export interface SearchResult {
  found: CantileverInput | null;
  mass: number; // kg
  switched: boolean; // ankkurit eivät riittäneet, joten kiinnitys vaihtui kiinnityslevyksi
  /** Syy, jos ratkaisua ei löydy: profiili ei riitä tai kiinnitys ei riitä. */
  reason: "profile" | "fixing" | null;
  /** Kokeillut etäisyydet akselilta betonin reunoihin [mm], joilla kiinnitys riittäisi: alareuna ensin, sitten ylä- ja sivureuna. */
  edgeNeeded: { up: number; down: number; side: number } | null;
  /** Osuus kuormasta, jonka paras kiinnitys kestää nykyisillä reunoilla (0–1). */
  share: number;
  /** Paras kokeiltu kiinnityslevy, kun ratkaisua ei löydy: näytetään kuvassa, vaikka se ei kestä. */
  tried: CantileverInput | null;
}

const PLATES = [10, 12, 15, 20, 25, 30, 35, 40, 50, 60];
const SPACING = [80, 100, 120, 140, 160, 180, 200, 220, 250, 280, 320, 360, 400, 450, 500];
const ceil10 = (x: number) => Math.ceil(x / 10 - 1e-9) * 10;

interface Pick { p: Profile; series: ProfileSeries; aw: number }
interface Fix { i: CantileverInput; hb: number; bb: number }

const over = (o: Record<string, { u: number }>) => Object.values(o).some((x) => !(x.u <= 1));

/** Profiilit kevyimmästä alkaen. Putkilla t ≥ 3 mm (EN 1993-1-8 7.1.1 vaatii vähintään 2,5 mm). */
function candidates(i: CantileverInput, family: Family): { p: Profile; series: ProfileSeries }[] {
  const series: ProfileSeries[] = family === "same" ? [i.series] : [...(family !== "I" ? (["SHS", "RHS"] as const) : []), ...(family !== "tube" ? I_SERIES : [])];
  return series.flatMap((s) => profilesOf(s, i.forming).filter((p) => p.kind === "I" || p.tw >= 3).map((p) => ({ p, series: s }))).sort((a, b) => a.p.mass - b.p.mass);
}

/** Pienin hitsi, jolla profiili kestää; null, jos profiili ei kestä tai hitsi ylittäisi seinämän tai uuman paksuuden. */
function profileFits(i: CantileverInput, c: { p: Profile; series: ProfileSeries }, cases: Case[]): Pick | null {
  const flat = c.series === "RHS" && i.series === "RHS" && i.flat;
  const n = { ...i, series: c.series, tube: c.p.name, flat, aw: 1 };
  if (Math.abs(slsDeflection(n)) > n.L / n.deflLimit) return null;
  let a = 0;
  for (const k of cases) {
    const { weldBase, ...rest } = profileUtils(n, caseActions(n, k).A);
    if (over(rest)) return null;
    a = Math.max(a, weldBase.u);
  }
  const aw = Math.max(3, Math.ceil(a - 1e-9));
  return aw <= Math.max(3, Math.floor(c.p.tw)) ? { ...c, aw } : null;
}

/** Ankkuriryhmät, joilla betoni ja ankkurit kestävät, pienimmästä levystä alkaen. Profiilin akselin paikka seinässä pysyy. */
function fixings(i: CantileverInput, cases: Case[], strong: boolean | null, first = false): Fix[] {
  const up = i.cTop + i.s1 / 2, down = i.cBot + i.s1 / 2, side = i.cSide + i.s2 / 2;
  const A = cases.map((c) => caseActions(i, c)).sort((a, b) => Math.abs(b.A.M) - Math.abs(a.A.M)), out: Fix[] = [];
  const ok = (n: CantileverInput) => {
    const m = minimums(n);
    return n.hc >= m.h && Math.min(n.cTop, n.cBot, n.cSide) >= m.c && Math.min(n.s1, n.s2) >= m.s && !A.some((x) => over(fixingUtils(n, x.A, x.sus, false)));
  };
  if (i.attach === "cast") {
    for (const p of CAST_PLATES) for (const turned of p.B === p.L ? [false] : [false, true]) {
      if (strong !== null && p.strong !== strong) continue;
      const n = withPlate(i, p, turned);
      if (Math.min(n.cTop, n.cBot, n.cSide) < 30 || !ok(n)) continue;
      out.push({ i: n, hb: n.hb, bb: n.bb });
      if (first) return out;
    }
    return out.sort((a, b) => steelMass(a.i) - steelMass(b.i));
  }
  for (const s1 of SPACING) for (const s2 of SPACING) {
    if (up - s1 / 2 < 30 || down - s1 / 2 < 30 || side - s2 / 2 < 30) continue;
    const e = Math.max(25, ceil10(1.5 * i.da)), hb = s1 + 2 * e, bb = s2 + 2 * e;
    const n = { ...i, s1, s2, hb, bb, cTop: up - s1 / 2, cBot: down - s1 / 2, cSide: side - s2 / 2 };
    if (!ok(n)) continue;
    out.push({ i: n, hb, bb });
    if (first) return out;
  }
  return out.sort((a, b) => a.hb * a.bb - b.hb * b.bb);
}

/** Kevein yhdistelmä profiileista ja luettelon kiinnityslevyistä. Levyn mitat ovat kiinteät. */
function combineCast(picks: Pick[], fixes: Fix[]): { i: CantileverInput; mass: number } | null {
  let best: { i: CantileverInput; mass: number } | null = null;
  for (const f of fixes) for (const q of picks) {
    const n: CantileverInput = { ...f.i, series: q.series, tube: q.p.name, flat: q.series === "RHS" && f.i.series === "RHS" && f.i.flat, aw: q.aw };
    const mass = steelMass(n);
    if (best && mass >= best.mass) break; // profiilit ovat kevyimmästä alkaen
    const T = tubeOf(n)!, room = 2 * Math.ceil(1.5 * q.aw + 5);
    if (T.h + room > n.hb || T.b + room > n.bb) continue;
    if (design(n).ok) best = { i: n, mass };
  }
  return best;
}

/** Kevein yhdistelmä profiileista ja ankkuriryhmistä. Levyn paksuus lasketaan suoraan, ja valinta varmistetaan koko laskelmalla. */
function combine(picks: Pick[], fixes: Fix[], cases: Case[]): { i: CantileverInput; mass: number } | null {
  if (fixes[0]?.i.attach === "cast") return combineCast(picks, fixes);
  let best: { i: CantileverInput; mass: number } | null = null;
  const minPlate = PLATES[0] * 7.85e-6;
  for (const f of fixes) {
    if (best && f.hb * f.bb * minPlate >= best.mass) break;
    const a = anchorsOf(f.i), Ec = betonEcm(CONCRETES[f.i.concrete]);
    const pls = cases.map((c) => { const A = actions(f.i, c.f, c.g); return { A, hb: 0, pl: null as ReturnType<typeof plateForces> | null }; });
    for (const q of picks) {
      const flat = q.p.h !== tubeHeight(f.i, q), h = flat ? q.p.b : q.p.h, b = flat ? q.p.h : q.p.b;
      const room = 2 * Math.ceil(1.5 * q.aw + 5);
      const hb = Math.max(f.hb, ceil10(h + room)), bb = Math.max(f.bb, ceil10(b + room));
      const low = q.p.A * (f.i.L - 60) * 7.85e-6 + hb * bb * minPlate;
      if (best && low >= best.mass) { if (q.p.A * (f.i.L - 60) * 7.85e-6 + f.hb * f.bb * minPlate >= best.mass) break; continue; }
      const n: CantileverInput = { ...f.i, series: q.series, tube: q.p.name, flat: q.series === "RHS" && f.i.series === "RHS" && f.i.flat, aw: q.aw, hb, bb, tb: 10 };
      let u = 0;
      for (const x of pls) {
        if (x.hb !== hb * 1e4 + bb) { x.pl = plateForces(x.A.H, x.A.M, { hb, bb, s1: n.s1, As: a.As, Ec }); x.hb = hb * 1e4 + bb; }
        u = Math.max(u, plateStress(n, x.pl!));
      }
      const need = PLATES.find((t) => u * (10 / t) ** 2 <= strength(n.plateGrade, t).fy);
      if (!need) continue;
      n.tb = Math.max(need, q.aw > 8 ? 12 : 10);
      let m = steelMass(n);
      if (best && m >= best.mass) continue;
      let ok = design(n).ok;
      // Omapaino ja jännevara muuttuvat hieman levyn mukana: kokeile vielä seuraavaa paksuutta.
      if (!ok) { const t = PLATES.find((x) => x > n.tb); if (t) { n.tb = t; m = steelMass(n); ok = (!best || m < best.mass) && design(n).ok; } }
      if (ok) best = { i: n, mass: m };
    }
  }
  return best;
}
const tubeHeight = (i: CantileverInput, q: Pick) => tubeOf({ ...i, series: q.series, tube: q.p.name, flat: q.series === "RHS" && i.series === "RHS" && i.flat })!.h;

/** Etsii kevyimmän riittävän ratkaisun. Kuormat, mitta L, lujuudet, betoni ja akselin paikka seinässä pysyvät annettuina. */
export function search(i: CantileverInput, o: SearchOptions): SearchResult {
  const cases = casesOf(i), all = candidates(i, o.family), none: SearchResult = { found: null, mass: 0, switched: false, reason: "profile", edgeNeeded: null, share: 0, tried: null };
  const run = (x: CantileverInput, strong: boolean) => {
    const picks = all.map((c) => profileFits(x, c, cases)).filter((c): c is Pick => c !== null);
    return { picks, best: picks.length ? combine(picks, fixings(x, cases, strong), cases) : null };
  };
  let any = false, last: Pick[] = [];
  const modes: Exclude<Fixing, "auto">[] = o.fixing === "auto" ? ["bolt", "cast", "strong"] : [o.fixing], tryAll = o.fixing === "auto" ? null : o.fixing === "strong";
  for (const m of modes) {
    const attach = m === "bolt" ? "bolt" : "cast", r = run({ ...i, attach }, m === "strong");
    any ||= r.picks.length > 0; last = r.picks;
    if (r.best) return { found: r.best.i, mass: r.best.mass, switched: attach === "cast" && o.fixing === "auto", reason: null, edgeNeeded: null, share: 1, tried: null };
  }
  if (!any) return none;
  // Kiinnitys ei riitä: mikä osa kuormasta menisi läpi, ja kuinka kauas betonin reunojen pitäisi siirtyä?
  const x: CantileverInput = { ...i, attach: o.fixing === "bolt" ? "bolt" : "cast" };
  const part = (k: number): CantileverInput => ({ ...x, loads: x.loads.map((l) => ({ ...l, F: l.F * k, H: l.H * k })) });
  const scaled = (k: number) => { const n = part(k); return fixings(n, casesOf(n), tryAll, true).length > 0; };
  let share = 0;
  for (let step = 0.5; step > 0.01; step /= 2) if (scaled(share + step)) share += step;
  let tried: CantileverInput | null = null;
  if (x.attach === "cast" && share > 0) {
    const n = part(share), b = combine(last, fixings(n, casesOf(n), tryAll), casesOf(n));
    if (b) tried = { ...b.i, loads: i.loads };
  }
  const up = i.cTop + i.s1 / 2, down = i.cBot + i.s1 / 2, side = i.cSide + i.s2 / 2;
  const works = (u: number, d: number, w: number) => fixings({ ...x, cTop: u - i.s1 / 2, cBot: d - i.s1 / 2, cSide: w - i.s2 / 2 }, cases, tryAll, true).length > 0;
  const FAR = 5000, tries = (now: number) => [now, ...[150, 200, 250, 300, 350, 400, 500, 600, 800, 1000, 1250, 1500, 2000, 3000, FAR].filter((c) => c > now)];
  let edgeNeeded: SearchResult["edgeNeeded"] = null;
  const d = tries(down).find((c) => works(Math.max(up, FAR), c, Math.max(side, FAR)));
  if (d !== undefined) {
    const u = tries(up).find((c) => works(c, d, Math.max(side, FAR)))!;
    edgeNeeded = { up: u, down: d, side: tries(side).find((c) => works(u, d, c))! };
  }
  return { ...none, reason: "fixing", share, edgeNeeded, tried };
}
