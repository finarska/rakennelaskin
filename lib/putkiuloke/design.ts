/**
 * Betoniseinään ankkuroitu teräsputkiuloke, jonka päässä on pistekuorma, esimerkiksi betonisokkelin kannatus.
 * SFS-EN 1993-1-1, 1993-1-8, 1992-4 ja SFS-EN 1990 Suomen kansallisine liitteineen.
 * Yksiköt: N, mm, MPa; lähtötiedoissa kuormat kN kannaketta kohti. Momentti on positiivinen, kun yläpinta on vedetty.
 */
import type { Check } from "../seina/design";
import { LOAD_TYPES, ulsCombos, type LoadType } from "../seina/loads";
import { CONCRETES } from "../seina/materials";
import { AS, anchorModes, plateForces, type AnchorGeometry, type AnchorInput, type PlateForces } from "./anchors";
import { E_STEEL as E, G_STEEL as G, GAMMA, strength, type Steel } from "../teras/materials";
import { findProfile, makeRHS, type Profile } from "../teras/profiles";
import { classify, mRdY, vRd } from "../teras/section";
import { chi } from "../teras/stability";

export interface LoadLine {
  name: string; type: LoadType;
  F: number; // pystykuorma [kN/kannake], alaspäin +
  H: number; // vaakavoima putken akselilla [kN/kannake], ulospäin +
}

export interface CantileverInput extends AnchorInput {
  L: number; // seinän pinnasta putken päähän
  d: number; // kuorman keskikohta putken päästä
  ss: number; // kuorman tukipituus putken suunnassa
  series: "SHS" | "RHS"; tube: string; flat: boolean; forming: "cold" | "hot"; tubeGrade: Steel; aw: number;
  // pohjalevy
  plateGrade: Steel; hb: number; bb: number; tb: number; s1: number; s2: number;
  concrete: string; hc: number; cTop: number; cBot: number; cSide: number;
  KFI: number; deflLimit: number;
  loads: LoadLine[];
}

const RHO = 78.5e-6; // N/mm³
const GM2 = GAMMA.M2;
const fyOf = (g: Steel, t: number) => strength(g, t).fy;
const fuOf = (g: Steel, t: number, hollow = false) => strength(g, t, hollow).fu;

/** Valittu putki; flat = suorakaideputki lappeellaan. */
export function tubeOf(i: Pick<CantileverInput, "series" | "tube" | "flat" | "forming">): Profile | undefined {
  const p = findProfile(i.series, i.tube, i.forming);
  return p && i.flat && p.h !== p.b ? makeRHS(p.b, p.h, p.tw, i.forming) : p;
}
const tubeFy = (i: CantileverInput, T: Profile) => strength(i.tubeGrade, T.tw, true).fy;
const fi = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });

/** Hitsin mitoituslujuus fvw.d, EN 1993-1-8 4.5.3.3. */
export function weldStrength(g: Steel, t: number, hollow = false) {
  const bw = g === "S235" ? 0.8 : g === "S275" ? 0.85 : g === "S355" ? 0.9 : 1;
  return fuOf(g, t, hollow) / (Math.sqrt(3) * bw * GM2);
}

/** Omapaino [N] ja sen momentti seinän pinnan suhteen [Nmm]: putki ja pohjalevy. */
export function selfWeight(i: CantileverInput) {
  const tube = tubeOf(i)!.A * (i.L - i.tb) * RHO, plate = i.hb * i.bb * i.tb * RHO;
  return { V: tube + plate, M: (tube * (i.L + i.tb)) / 2 + (plate * i.tb) / 2 };
}

/** V ja M seinän pinnassa, Mr pohjalevyn ulkopinnassa, F ja H kuorman kohdalla. */
export interface Actions { F: number; H: number; V: number; M: number; Mr: number }

/** Yhden yhdistelmän voimasuureet. f = kuormarivien kertoimet, g = omapainon kerroin. */
export function actions(i: CantileverInput, f: number[], g: number, sw = selfWeight(i)): Actions {
  let F = 0, H = 0;
  i.loads.forEach((l, k) => { F += f[k] * l.F * 1e3; H += f[k] * l.H * 1e3; });
  const V = F + g * sw.V, M = F * (i.L - i.d) + g * sw.M;
  return { F, H, V, M, Mr: M - V * i.tb };
}

/**
 * Putken kylkien puristuskestävyys kuorman kohdalla, EN 1993-1-8 taulukko 7.11 (β = 1): kuorma tulee putken koko leveydeltä.
 * Kuorma jakautuu 2,5·t kumpaankin suuntaan, putken pään puolella enintään päähän asti.
 */
export function wallBearing(i: CantileverInput) {
  const T = tubeOf(i)!, fy = tubeFy(i, T), t = T.tw;
  const lam = (3.46 * (T.h / t - 2)) / (Math.PI * Math.sqrt(E / fy)); // (7.11 alaviite), θ = 90°
  const x = chi(lam, i.forming === "cold" ? "c" : "a");
  const len = i.ss + 2.5 * t + Math.min(2.5 * t, Math.max(0, i.d - i.ss / 2));
  return { R: x * fy * 2 * t * len, chi: x, lam, len };
}

export interface Util { u: number; value: string; limit: string }

/** Kaikki murtorajatilan tarkistukset yhdelle yhdistelmälle. */
function utils(i: CantileverInput, A: Actions, sus: Actions): Record<string, Util> {
  const out: Record<string, Util> = {};
  const put = (id: string, E: number, R: number, value: string, limit: string) => { out[id] = { u: E / R, value, limit }; };
  const kN = (x: number) => fi(x / 1e3, 2), kNm = (x: number) => fi(x / 1e6, 2);
  const T = tubeOf(i)!, fy = tubeFy(i, T);

  // Putki seinän päässä
  {
    const Mr = Math.abs(A.Mr), Vr = Math.abs(A.V), N = Math.abs(A.H);
    const comp = Math.max(0, -A.H), cl = classify(T, fy, { N: comp, My: 1 }).cls;
    const VR = vRd(T, fy), NR = T.A * fy, n = N / NR;
    // Luokka 4: tarkistus merkitään ylittyväksi, koska tehollista poikkileikkausta ei lasketa.
    const M0 = mRdY(T, fy, cl, Vr) ?? 0;
    const aw = Math.min(0.5, (T.A - 2 * T.b * T.tw) / T.A); // 6.2.9.1(5)
    const MR = M0 * (cl <= 2 ? Math.min(1, Math.max(0, 1 - n) / (1 - 0.5 * aw)) : Math.max(0, 1 - n));
    // Ulokkeen nurjahdus puristavalla vaakavoimalla: Lcr = 2·Lt, momentti suurennettuna (6.3.1 ja 5.2.2).
    let amp = 1, x = 1;
    if (comp > 0) {
      const Ncr = (Math.PI ** 2 * E * Math.min(T.Iy, T.Iz)) / (2 * (i.L - i.tb)) ** 2, lam = Math.sqrt(NR / Ncr);
      if (lam > 0.2 && N / Ncr > 0.04) { x = chi(lam, i.forming === "cold" ? "c" : "a"); amp = N < Ncr ? 1 / (1 - N / Ncr) : 1e3; }
    }
    const uM = MR > 0 ? (Mr * amp) / MR : 1e3;
    const u = x < 1 && M0 > 0 ? N / (x * NR) + (Mr * amp) / M0 : uM;
    out.tubeM = { u: Math.max(u, uM, n), value: `MEd = ${kNm(Mr * amp)} kNm, NEd = ${kN(A.H)} kN`, limit: `MRd = ${kNm(MR)} kNm` };
    put("tubeV", Vr, VR, `VEd = ${kN(Vr)} kN`, `VRd = ${kN(VR)} kN`);
  }

  if (A.F > 0) {
    const b = wallBearing(i);
    put("wall", A.F, b.R, `FEd = ${kN(A.F)} kN`, `FRd = ${kN(b.R)} kN`);
  }

  // Putken hitsi pohjalevyyn: ympärihitsaus, leikkaus vain pystyhitseille
  {
    const W = (T.h * T.h) / 3 + T.b * T.h, Fn = Math.abs(A.Mr) / W + Math.abs(A.H) / (2 * (T.b + T.h)), Fv = Math.abs(A.V) / (2 * T.h);
    const R = Math.min(weldStrength(i.tubeGrade, T.tw, true), weldStrength(i.plateGrade, i.tb)) * i.aw, F = Math.hypot(Fn, Fv);
    put("weldBase", F, R, `Fw,Ed = ${fi(F)} N/mm`, `Fw,Rd = ${fi(R)} N/mm (a = ${fi(i.aw, 1)} mm)`);
  }

  // Ankkurit ja pohjalevy
  {
    const fck = CONCRETES[i.concrete], Ec = 22000 * ((fck + 8) / 10) ** 0.3;
    const pl = plateForces(A.H, A.M, { hb: i.hb, bb: i.bb, s1: i.s1, As: AS[i.da], Ec });
    const proxy = (x: Actions) => Math.abs(x.M) / i.s1 + Math.max(0, x.H) / 2;
    const same = Math.sign(sus.M) === Math.sign(A.M);
    const alpha = same && proxy(A) > 0 ? Math.min(1, proxy(sus) / proxy(A)) : 0;
    const modes = anchorModes(pl, A.V, alpha, i, anchorGeometry(i));
    for (const m of [...modes.tension, ...modes.shear]) put(m.id, m.E, m.R, `voima ${kN(m.E)} kN`, `kestävyys ${kN(m.R)} kN`);
    out.inter = { u: Math.max(modes.interSteel, modes.interConc), value: `teräs ${fi(modes.interSteel, 2)}, betoni ${fi(modes.interConc, 2)}`, limit: "enintään 1,00" };
    out.bearing = { u: pl.sigma / ((0.85 * fck) / 1.5), value: `σc = ${fi(pl.sigma, 1)} MPa`, limit: `fcd = ${fi((0.85 * fck) / 1.5, 1)} MPa` };
    // Pohjalevy kimmoisena, jotta jäykän levyn oletus pitää (EN 1992-4 6.2.1)
    const fyb = fyOf(i.plateGrade, i.tb), W = (i.tb * i.tb) / 6;
    const dz = Math.max(0, (i.s1 - T.h) / 2), dy = Math.max(0, (i.s2 - T.b) / 2), m = Math.hypot(dz, dy);
    const beff = Math.min(i.bb, 2 * (2 * m + 2 * i.da));
    const sT = (Math.max(pl.Ttop, pl.Tbot) * m) / (beff * W);
    const c = Math.max((i.hb - T.h) / 2, (i.bb - T.b) / 2), sC = (pl.sigma * c * c) / 2 / W;
    put("basePlate", Math.max(sT, sC), fyb, `σ = ${fi(Math.max(sT, sC))} MPa`, `fy = ${fi(fyb)} MPa`);
  }

  return out;
}

export const anchorGeometry = (i: CantileverInput): AnchorGeometry =>
  ({ s1: i.s1, s2: i.s2, cTop: i.cTop, cBot: i.cBot, cSide: i.cSide, h: i.hc, fck: CONCRETES[i.concrete] });

/** Putken pään taipuma [mm] ominaiskuormalla F [kN]; self = omapaino mukana. Kiinnitys on jäykkä. */
export function deflection(i: CantileverInput, F: number, self: boolean) {
  const T = tubeOf(i)!, L = i.L - i.tb, a = L - i.d, EI = E * T.Iy, P = F * 1e3;
  return (P * a ** 2 * (3 * L - a)) / (6 * EI) + (self ? (T.A * RHO * L ** 4) / (8 * EI) : 0);
}

/** Käyttörajatilan ominaisyhdistelmä (6.14b) molempiin suuntiin. */
export function slsDeflection(i: CantileverInput): number {
  const d = i.loads.map((l) => ({ type: l.type, w: deflection(i, l.F, false) }));
  const g = d.reduce((t, x) => t + (x.type === "G" ? x.w : 0), deflection(i, 0, true)), q = d.filter((x) => x.type !== "G");
  let best = g;
  for (const sgn of [1, -1]) for (const lead of new Set(q.map((x) => x.type))) {
    const w = q.reduce((t, x) => t + (x.w * sgn > 0 ? x.w * (x.type === lead ? 1 : LOAD_TYPES[x.type].psi0) : 0), g);
    if (Math.abs(w) > Math.abs(best)) best = w;
  }
  return best;
}

const TITLES: [string, string, string][] = [
  ["tubeM", "Putken taivutus ja normaalivoima seinän päässä", "EN 1993-1-1, 6.2.5, 6.2.8, 6.2.9 ja 6.3.1"],
  ["tubeV", "Putken leikkaus", "EN 1993-1-1, 6.2.6"],
  ["wall", "Putken kylkien puristus kuorman kohdalla", "EN 1993-1-8, taulukko 7.11"],
  ["weldBase", "Hitsi putki–pohjalevy", "EN 1993-1-8, 4.5.3.3"],
  ["steelN", "Ankkurin teräs, veto", "EN 1992-4, 7.2.1.3"],
  ["pull", "Ankkurin ulosveto", "EN 1992-4, 7.2.1.5"],
  ["bond", "Tartunta ja betonikartio, veto", "EN 1992-4, 7.2.1.6"],
  ["cone", "Betonikartion murtuminen", "EN 1992-4, 7.2.1.4"],
  ["split", "Betonin halkeaminen", "EN 1992-4, 7.2.1.7"],
  ["steelV", "Ankkurin teräs, leikkaus", "EN 1992-4, 7.2.2.3"],
  ["pry", "Betonin vipumurto (pry-out)", "EN 1992-4, 7.2.2.4"],
  ["edge", "Betonin reunan murtuminen", "EN 1992-4, 7.2.2.5"],
  ["inter", "Ankkurien veto ja leikkaus yhdessä", "EN 1992-4, 7.2.3"],
  ["bearing", "Betonin puristus pohjalevyn alla", "EN 1992-1-1, 3.1.6"],
  ["basePlate", "Pohjalevyn taivutus, kimmoinen", "EN 1992-4, 6.2.1"],
];

export interface CantileverResult {
  errors: string[]; warnings: string[]; ok: boolean; maxUtil: number; checks: Check[];
  values: {
    A: Actions; combo: string; plate: PlateForces; cls: number; self: number;
    Fk: number; Hk: number; // ominaiskuormien summat [kN]
    defl: number; limit: number;
  } | null;
}

export function validate(i: CantileverInput): string[] {
  const e: string[] = [];
  const range = (v: number, a: number, b: number, n: string) => {
    if (!Number.isFinite(v) || v < a || v > b) e.push(`${n} pitää olla välillä ${fi(a, a % 1 ? 1 : 0)}–${fi(b, b % 1 ? 1 : 0)}.`);
  };
  const T = tubeOf(i);
  if (!T) return ["Valitse putki luettelosta."];
  range(i.L, 60, 2000, "Ulokkeen pituuden (mm)"); range(i.d, 0, 1900, "Kuorman etäisyyden putken päästä (mm)"); range(i.ss, 10, 1000, "Kuorman tukipituuden (mm)");
  range(i.aw, 3, 15, "Putken hitsin a-mitan (mm)");
  range(i.hb, 80, 800, "Pohjalevyn korkeuden (mm)"); range(i.bb, 80, 800, "Pohjalevyn leveyden (mm)"); range(i.tb, 6, 60, "Pohjalevyn paksuuden (mm)");
  range(i.s1, 40, 700, "Ankkuririvien välin (mm)"); range(i.s2, 40, 700, "Ankkurien vaakavälin (mm)");
  range(i.hc, 80, 1000, "Betonin paksuuden (mm)");
  range(i.cTop, 30, 1e5, "Ylärivin reunaetäisyyden (mm)"); range(i.cBot, 30, 1e5, "Alarivin reunaetäisyyden (mm)"); range(i.cSide, 30, 1e5, "Sivureunan etäisyyden (mm)");
  range(i.hef, 40, 500, "Ankkurin tehollisen syvyyden hef (mm)");
  range(i.NRks, 1, 1000, "Ankkurin NRk,s:n (kN)"); range(i.VRks, 1, 1000, "Ankkurin VRk,s:n (kN)");
  if (i.anchor === "mek") range(i.NRkp, 0.5, 500, "Ankkurin NRk,p:n (kN)");
  else { range(i.tauRk, 1, 40, "Tartuntalujuuden τRk (MPa)"); range(i.tauUcr, 1, 40, "Tartuntalujuuden τRk,ucr (MPa)"); range(i.psi0sus, 0, 1, "Kertoimen ψ0sus"); }
  range(i.k8, 1, 2, "Kertoimen k8"); range(i.gInst, 1, 1.4, "Osavarmuusluvun γinst");
  range(i.gMsN, 1, 3, "Osavarmuusluvun γMs,N"); range(i.gMsV, 1, 3, "Osavarmuusluvun γMs,V");
  range(i.hmin, 50, 1000, "Ankkurin hmin:n (mm)"); range(i.cmin, 20, 1000, "Ankkurin cmin:n (mm)"); range(i.smin, 20, 1000, "Ankkurin smin:n (mm)");
  if (!i.cracked) range(i.ccrSp, 20, 2000, "Ankkurin ccr,sp:n (mm)");
  if (i.loads.length > 8) e.push("Kuormarivejä voi olla enintään 8.");
  for (const l of i.loads) {
    if (![l.F, l.H].every(Number.isFinite)) e.push(`Kuormarivillä "${l.name}" on virheellinen luku.`);
  }
  if (e.length) return e;
  if (i.L - i.tb < 30) e.push("Putkelle ei jää pituutta: suurenna ulokkeen pituutta tai ohenna pohjalevyä.");
  else if (i.L - i.d - i.ss / 2 < i.tb || i.ss > i.L - i.tb) e.push("Kuorma osuu pohjalevyyn: pienennä kuorman etäisyyttä putken päästä tai tukipituutta.");
  if (T.b > i.bb || T.h > i.hb) e.push("Putki ei mahdu pohjalevylle.");
  if (i.s1 + 2.4 * i.da > i.hb || i.s2 + 2.4 * i.da > i.bb) e.push("Ankkurit ovat liian lähellä pohjalevyn reunaa.");
  const dz = (i.s1 - T.h) / 2, dy = (i.s2 - T.b) / 2;
  if (Math.max(dz, dy) < 1.2 * i.da + 1.2 * i.aw) e.push("Ankkurin mutteri osuu putkeen tai sen hitsiin: suurenna ankkuriväliä.");
  return e;
}

export function design(i: CantileverInput): CantileverResult {
  const errors = validate(i);
  if (errors.length) return { errors, warnings: [], ok: false, maxUtil: 0, checks: [], values: null };
  const T = tubeOf(i)!, sw = selfWeight(i), worst: Record<string, Util> = {}, seen = new Set<string>();
  let gov: { A: Actions; combo: string } | null = null, Hmin = 0;
  for (const c of ulsCombos(i.loads, i.KFI)) {
    const A = actions(i, c.f, c.gSelf, sw), key = [A.F, A.H, c.gSelf].map((x) => x.toPrecision(9)).join();
    if (seen.has(key)) continue;
    seen.add(key);
    const sus = actions(i, c.f.map((f, k) => f * (i.loads[k].type === "G" ? 1 : LOAD_TYPES[i.loads[k].type].psi2)), c.gSelf, sw);
    for (const [id, u] of Object.entries(utils(i, A, sus))) if (!worst[id] || u.u > worst[id].u) worst[id] = u;
    if (!gov || Math.abs(A.M) > Math.abs(gov.A.M)) gov = { A, combo: c.label };
    Hmin = Math.min(Hmin, A.H);
  }
  const checks: Check[] = TITLES.filter(([id]) => worst[id]).map(([id, title, clause]) => {
    const w = worst[id];
    return { id, title, clause, value: w.value, limit: w.limit, util: w.u, ok: w.u <= 1 + 1e-9 };
  });
  const defl = slsDeflection(i), limit = i.L / i.deflLimit;
  checks.push({
    id: "defl", title: "Putken pään taipuma", clause: "EN 1990, ominaisyhdistelmä", value: `${fi(Math.abs(defl), 2)} mm${defl < 0 ? " ylöspäin" : ""}`,
    limit: `raja ${fi(limit, 2)} mm`, util: Math.abs(defl) / limit, ok: Math.abs(defl) <= limit + 1e-9,
  });
  const c = Math.min(i.cTop, i.cBot, i.cSide), geo = i.hc >= i.hmin && c >= i.cmin && Math.min(i.s1, i.s2) >= i.smin;
  checks.push({
    id: "geo", title: "Ankkurin vähimmäismitat", clause: "Tuotteen ETA", util: null, ok: geo,
    value: `h = ${fi(i.hc)}, c = ${fi(c)}, s = ${fi(Math.min(i.s1, i.s2))} mm`, limit: `vähintään ${fi(i.hmin)}, ${fi(i.cmin)} ja ${fi(i.smin)} mm`,
  });
  const warnings: string[] = [];
  const maxUtil = Math.max(...checks.map((x) => x.util ?? 0));
  const plate = plateForces(gov!.A.H, gov!.A.M, { hb: i.hb, bb: i.bb, s1: i.s1, As: AS[i.da], Ec: 22000 * ((CONCRETES[i.concrete] + 8) / 10) ** 0.3 });
  const fy = tubeFy(i, T), cls = classify(T, fy, { N: Math.max(0, -Hmin), My: 1 }).cls;
  if (cls === 4) warnings.push("Putki kuuluu poikkileikkausluokkaan 4, jota laskuri ei mitoita. Valitse paksumpi seinämä.");
  return {
    errors, warnings, checks, maxUtil, ok: checks.every((x) => x.ok),
    values: {
      A: gov!.A, combo: gov!.combo, plate, cls, self: sw.V, defl, limit,
      Fk: i.loads.reduce((t, l) => t + l.F, 0), Hk: i.loads.reduce((t, l) => t + l.H, 0),
    },
  };
}

/** Esimerkki. Kuormat, putken koko ja ankkurin arvot ovat oletuksia. */
export const DEFAULT_INPUT: CantileverInput = {
  L: 260, d: 0, ss: 80, series: "SHS", tube: "100x100x5", flat: false, forming: "cold", tubeGrade: "S355", aw: 4,
  plateGrade: "S355", hb: 200, bb: 200, tb: 15, s1: 140, s2: 140,
  concrete: "C25/30", hc: 180, cTop: 85, cBot: 125, cSide: 1000,
  anchor: "mek", da: 12, hef: 70, NRks: 40, VRks: 25, NRkp: 12, tauRk: 7, tauUcr: 12, psi0sus: 0.6, k8: 2, gInst: 1, gMsN: 1.5, gMsV: 1.25,
  cracked: true, denseRebar: false, ccrSp: 140, hmin: 140, cmin: 70, smin: 70,
  KFI: 1, deflLimit: 200,
  loads: [{ name: "Betonisokkeli", type: "G", F: 5, H: 0 }],
};
