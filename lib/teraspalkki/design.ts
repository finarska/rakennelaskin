/**
 * Teräspalkin mitoitus, SFS-EN 1993-1-1, 1993-1-5 ja 1993-1-2 + Suomen kansalliset liitteet.
 * Rasitukset lib/palkki/statics (kN, m), kestävyydet lib/teras (N, mm).
 */
import { beamEffects, deflectionShape, effect, type BeamLoad, type Effects, type System } from "../palkki/statics";
import type { Check } from "../seina/design";
import { LOAD_TYPES, type LoadType } from "../seina/loads";
import { chiFi, kyT, sectionFactor, unprotectedTemp } from "../teras/fire";
import { E_STEEL, strength, type Steel } from "../teras/materials";
import { findProfile, profilesOf, type AnySeries, type Profile } from "../teras/profiles";
import { classify, modulus, mRdY, patchRd, vBwRd, vPlRd, vRd, type SectionClass } from "../teras/section";
import { canLTB, ltbFactor, mbRd } from "../teras/stability";

export type Restraint = "none" | "points" | "top" | "full";
export const RESTRAINTS: Record<Restraint, string> = {
  none: "Vain tuilla", points: "Tasavälein", top: "Yläpinta jatkuvasti", full: "Kiepahdus estetty",
};
export type LoadLevel = "top" | "mid" | "bottom";
export type SteelFire = "-" | "R 15" | "R 30" | "R 60" | "R 90" | "R 120";

export interface SteelBeamInput {
  system: System;
  L: number; // mm
  series: AnySeries;
  profile: string;
  forming: "cold" | "hot"; // vain putket
  steel: Steel;
  KFI: number;
  restraint: Restraint;
  nSeg: number; // kiepahdusvälien määrä, kun tuet tasavälein
  level: LoadLevel; // kuorman vaikutuskorkeus
  stiffened: boolean; // uumajäykisteet tuilla ja pistekuormien kohdalla
  ssSupport: number; ssLoad: number; // tukipinnan ja pistekuorman pituus palkin suunnassa [mm]
  deflLimit: number;
  camber: number; // esikorotus [mm]
  fire: SteelFire;
  protectedFire: boolean;
  sides: 3 | 4;
  loads: BeamLoad[];
}

export interface Ltb { L: number; Mcr: number; lambda: number; chi: number; MbRd: number; MEd: number; combo: string; from: number }

export interface SteelBeamResult {
  errors: string[];
  warnings: string[];
  ok: boolean;
  maxUtil: number;
  checks: Check[];
  profile: Profile | null;
  effects: Effects | null;
  values: {
    fy: number; cls: SectionClass; MRd: number; MRdPos: number; MRdNeg: number; VRd: number; VEd: number;
    ltb: Ltb | null; w: number; wQ: number; f1: number;
    thetaCr: number | null; thetaA: number | null; AmV: number;
    RA: number; RB: number | null;
  } | null;
}

const fi = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });

export function validate(i: SteelBeamInput): string[] {
  const e: string[] = [];
  const range = (v: number, a: number, b: number, n: string, int = false) => {
    if (!Number.isFinite(v) || v < a || v > b || (int && !Number.isInteger(v))) e.push(`${n} pitää olla ${int ? "kokonaisluku " : ""}välillä ${fi(a)}–${fi(b)}.`);
  };
  range(i.L, 300, 40000, i.system === "cantilever" ? "Ulokkeen pituuden (mm)" : "Jännevälin (mm)");
  if (i.restraint === "points") range(i.nSeg, 1, 40, "Kiepahdusvälien määrän", true);
  if (!i.stiffened) { range(i.ssSupport, 10, 1000, "Tukipinnan pituuden (mm)"); range(i.ssLoad, 0, 1000, "Pistekuorman pituuden (mm)"); }
  range(i.deflLimit, 100, 1000, "Taipumarajan jakajan");
  range(i.camber, 0, 500, "Esikorotuksen (mm)");
  if (i.loads.length > 12) e.push("Kuormarivejä voi olla enintään 12.");
  for (const l of i.loads) {
    if (![l.q, l.P, l.a].every(Number.isFinite)) e.push(`Kuormarivillä "${l.name}" on virheellinen luku.`);
    else if (l.P !== 0 && (l.a < 0 || l.a > i.L)) e.push(`Kuormarivin "${l.name}" pistekuorma ei ole palkin matkalla.`);
  }
  if (!findProfile(i.series, i.profile, i.forming)) e.push("Valitse profiili.");
  return e;
}

/** Määräävä kiepahdusväli. Kukin yhdistelmä lasketaan omalla momenttikuviollaan. */
function worstLtb(i: SteelBeamInput, p: Profile, W: number, fy: number, rows: BeamLoad[]): Ltb | null {
  if (i.restraint === "full" || !canLTB(p)) return null;
  const Lm = i.L / 1000, zg = i.level === "top" ? p.h / 2 : i.level === "bottom" ? -p.h / 2 : 0;
  const free = i.system === "cantilever" && i.restraint !== "points";
  const n = i.restraint === "points" ? i.nSeg : 1, seg = i.L / n;
  const leads = [...new Set(rows.filter((r) => r.type !== "G").map((r) => r.type))];
  const cases: { sup: number; lead: LoadType | null; label: string }[] = [
    { sup: 1.35 * i.KFI, lead: null, label: "6.10a" }, { sup: 1.15 * i.KFI, lead: null, label: "6.10b" },
    ...leads.map((lead) => ({ sup: 1.15 * i.KFI, lead, label: `6.10b, määräävä: ${LOAD_TYPES[lead].label}` })),
  ];
  let worst: Ltb | null = null;
  const seen = new Set<string>();
  for (let k = 0; k < n; k++) {
    const x0 = k * seg;
    const pts = Array.from({ length: 25 }, (_, j) => (x0 + (j * seg) / 24) / 1000)
      .concat(rows.filter((r) => r.P && r.a > x0 && r.a < x0 + seg).map((r) => r.a / 1000));
    const m = rows.map((r) => pts.map((x) => effect(i.system, r, Lm, Math.min(x, Lm)).M));
    for (const s of i.restraint === "top" ? [-1] : [1, -1]) for (const c of cases) {
      const fac = (j: number, at: number) => {
        const v = s * m[j][at], t = rows[j].type;
        if (t === "G") return v >= 0 ? c.sup : 0.9;
        return c.lead && v > 0 ? 1.5 * i.KFI * (t === c.lead ? 1 : LOAD_TYPES[t].psi0) : 0;
      };
      let at = 0, top = -Infinity;
      pts.forEach((_, q) => { const v = rows.reduce((t, _r, j) => t + fac(j, q) * s * m[j][q], 0); if (v > top) { top = v; at = q; } });
      if (top <= 1e-9) continue;
      const f = rows.map((_, j) => fac(j, at)), key = `${k}|${s}|${f.join()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const clip = i.restraint === "top"; // tuettu yläpinta: vain alapinnan puristus kiepauttaa
      const M = (x: number) => {
        const v = rows.reduce((t, r, j) => t + (f[j] ? f[j] * effect(i.system, r, Lm, Math.min(Lm, (x0 + x) / 1000)).M : 0), 0) * 1e6;
        return clip ? Math.min(0, v) : v;
      };
      const MEd = Math.max(...pts.map((x) => Math.abs(M(x * 1000 - x0))));
      const a = ltbFactor(p, {
        M, L: seg, ends: free ? "cantilever" : "fork",
        q: rows.map((r, j) => ({ q: f[j] * r.q, zg: j === 0 ? 0 : zg })), // rivi 0 = omapaino, painopisteessä
        P: rows.flatMap((r, j) => (r.P && f[j] && r.a > x0 && (r.a < x0 + seg || (free && r.a === i.L)) ? [{ P: f[j] * r.P * 1e3, s: r.a - x0, zg }] : [])),
      });
      const b = mbRd(p, W, fy, a * MEd);
      if (!worst || MEd / b.MbRd > worst.MEd / worst.MbRd) worst = { L: seg, Mcr: a * MEd, ...b, MEd, combo: c.label, from: x0 };
    }
  }
  return worst;
}

export function designSteelBeam(i: SteelBeamInput): SteelBeamResult {
  const errors = validate(i);
  const none = (e: string[]): SteelBeamResult => ({ errors: e, warnings: [], ok: false, maxUtil: Infinity, checks: [], profile: null, effects: null, values: null });
  if (errors.length) return none(errors);
  const p = findProfile(i.series, i.profile, i.forming)!;
  const { fy } = strength(i.steel, p.tmax, p.kind !== "I");
  const self = (p.mass * 9.81) / 1000;
  const rows: BeamLoad[] = [{ name: "Omapaino", type: "G", q: self, P: 0, a: 0 }, ...i.loads];
  const eff = beamEffects(i.system, i.L, self, i.loads, i.KFI);
  const Lm = i.L / 1000, warnings: string[] = [], checks: Check[] = [];
  const add = (id: string, title: string, clause: string, value: string, limit: string, util: number | null, ok: boolean) => checks.push({ id, title, clause, value, limit, util, ok });

  const { cls, parts } = classify(p, fy, { My: 1 });
  const W = modulus(p, cls, "y");
  if (W === null) return none([`${p.name} kuuluu teräksellä ${i.steel} taivutuksessa poikkileikkausluokkaan 4 (${parts.filter((x) => x.cls === 4).map((x) => `${x.name} c/t = ${fi(x.ct, 1)}`).join(", ")}). Laskuri ei käsittele luokkaa 4: valitse paksumpi profiili.`]);
  if (i.loads.length === 0) warnings.push("Palkilla on vain oma paino: lisää kuormat.");

  // Taivutus ja leikkaus
  const M0 = mRdY(p, fy, cls)! / 1e6, VRd = vRd(p, fy) / 1e3, vpl = vPlRd(p, fy, "z") / 1e3, vbw = vBwRd(p, fy);
  const Vabs = eff.xs.map((_, k) => Math.max(Math.abs(eff.Vmax[k]), Math.abs(eff.Vmin[k])));
  const Mabs = eff.xs.map((_, k) => Math.max(Math.abs(eff.Mmax[k]), Math.abs(eff.Mmin[k])));
  const top = (a: number[]) => a.reduce((b, v, k) => (v > a[b] ? k : b), 0);
  const km = top(Mabs), kv = top(Vabs), VEd = Vabs[kv];
  add("m", "Taivutus", "EC3 6.2.5", `MEd = ${fi(Mabs[km], 1)} kNm, x = ${fi(eff.xs[km], 2)} m`, `MRd = ${fi(M0, 1)} kNm, ${cls <= 2 ? "plastinen" : "kimmoinen"}`, Mabs[km] / M0, Mabs[km] <= M0);
  add("v", "Leikkaus", vbw === null ? "EC3 6.2.6" : "EC3 6.2.6, EN 1993-1-5 luku 5", `VEd = ${fi(VEd, 1)} kN`, `VRd = ${fi(VRd, 1)} kN`, VEd / VRd, VEd <= VRd);
  if (VEd > 0.5 * vpl) {
    const u = eff.xs.map((_, k) => { const r = mRdY(p, fy, cls, Vabs[k] * 1e3)! / 1e6; return Mabs[k] < 1e-9 ? 0 : r > 0 ? Mabs[k] / r : Infinity; });
    const k = top(u), r = mRdY(p, fy, cls, Vabs[k] * 1e3)! / 1e6;
    add("mv", "Taivutus ja leikkaus yhdessä", "EC3 6.2.8", `MEd = ${fi(Mabs[k], 1)} kNm, VEd = ${fi(Vabs[k], 1)} kN, x = ${fi(eff.xs[k], 2)} m`, `MV,Rd = ${fi(r, 1)} kNm`, u[k], u[k] <= 1);
  }
  if (vbw !== null && VEd > 0.5 * (vbw / 1e3)) warnings.push("Uuma on hoikka ja leikkaus suuri: tarkista taivutuksen ja leikkauslommahduksen yhteisvaikutus erikseen (EN 1993-1-5 kohta 7.1).");

  // Kiepahdus
  const ltb = worstLtb(i, p, W, fy, rows);
  if (ltb) add("ltb", "Kiepahdus", "EC3 6.3.2, FI: käyrät ja f = 1,0", `MEd = ${fi(ltb.MEd / 1e6, 1)} kNm, väli ${fi(ltb.L)} mm`,
    `Mb,Rd = ${fi(ltb.MbRd / 1e6, 1)} kNm, χLT = ${fi(ltb.chi, 2)}`, ltb.MEd / ltb.MbRd, ltb.MEd <= ltb.MbRd);
  if (i.restraint === "full" && canLTB(p)) warnings.push("Kiepahdus on oletettu estetyksi. Varmista, että puristettu laippa on tuettu sivusuunnassa koko matkalla.");

  // Uuman paikallinen kestävyys tuilla ja pistekuormien kohdalla
  const last = eff.xs.length - 1;
  if (p.kind === "I" && !i.stiffened) {
    const R = Math.max(i.system === "simple" ? Vabs[0] : 0, i.system === "simple" || i.system === "propped" ? Vabs[last] : 0);
    if (R > 0) {
      const F = patchRd(p, fy, i.ssSupport, true)! / 1e3;
      add("fs", "Uuma tuella ilman jäykistettä", "EN 1993-1-5 6", `FEd = ${fi(R, 1)} kN`, `FRd = ${fi(F, 1)} kN, tukipinta ${fi(i.ssSupport)} mm`, R / F, R <= F);
    }
    const at = [...new Set(i.loads.filter((l) => l.P && l.a > 0 && (l.a < i.L || i.system === "cantilever")).map((l) => l.a))];
    const loc = at.map((a) => {
      const here = i.loads.filter((l) => l.P && l.a === a);
      const force = (s: 1 | -1) => {
        const G = here.filter((l) => l.type === "G").reduce((t, l) => t + s * l.P, 0), Q = here.filter((l) => l.type !== "G" && s * l.P > 0);
        const g = (sup: number) => (G >= 0 ? sup : 0.9) * G;
        return Math.max(g(1.35 * i.KFI), ...[...new Set(Q.map((l) => l.type))].map((lead) => g(1.15 * i.KFI) + Q.reduce((t, l) => t + 1.5 * i.KFI * (l.type === lead ? 1 : LOAD_TYPES[l.type].psi0) * s * l.P, 0)));
      };
      const F = Math.max(force(1), force(-1)), end = Math.min(a, i.system === "cantilever" ? i.L - a : i.L - a) < p.h;
      const FRd = patchRd(p, fy, i.ssLoad, end)! / 1e3;
      const k = eff.xs.reduce((b, x, n) => (Math.abs(x - a / 1000) < Math.abs(eff.xs[b] - a / 1000) ? n : b), 0);
      const e1 = Mabs[k] / ((p.Wply * fy) / 1e6), e2 = F / FRd;
      return { a, F, FRd, e1, e2, u: Math.max(e2, (e2 + 0.8 * e1) / 1.4) };
    });
    if (loc.length) {
      const w = loc.reduce((a, b) => (b.u > a.u ? b : a));
      add("fp", "Uuma pistekuorman kohdalla ilman jäykistettä", "EN 1993-1-5 6 ja 7.2", `FEd = ${fi(w.F, 1)} kN, x = ${fi(w.a / 1000, 2)} m`, `FRd = ${fi(w.FRd, 1)} kN, η2 + 0,8·η1 = ${fi(w.e2 + 0.8 * w.e1, 2)} ≤ 1,4`, w.u, w.u <= 1);
    }
  }
  if (p.kind !== "I" && !i.stiffened) warnings.push("Putken seinämän paikallista kestävyyttä tuella ja pistekuormien kohdalla ei tarkisteta.");

  // Taipuma, ominaisyhdistelmä
  const EI = (E_STEEL * p.Iy) / 1e9; // kNm²
  const sh = rows.map((r) => deflectionShape(i.system, eff.xs, eff.xs.map((x) => effect(i.system, r, Lm, x).M)).map((w) => (w / EI) * 1000));
  const leads = [...new Set(i.loads.filter((l) => l.type !== "G").map((l) => l.type))];
  let w = 0, wQ = 0;
  for (const s of [1, -1]) for (const lead of leads.length ? leads : [null]) eff.xs.forEach((_, k) => {
    let g = 0, q = 0;
    rows.forEach((r, j) => { if (r.type === "G") g += s * sh[j][k]; else q += (r.type === lead ? 1 : LOAD_TYPES[r.type].psi0) * Math.max(0, s * sh[j][k]); });
    // esikorotus vähennetään taipuman muodossa: suurimman taipuman kohdassa täysi arvo
    w = Math.max(w, g + q); wQ = Math.max(wQ, q);
  });
  const wNet = Math.max(0, w - i.camber), wMax = i.L / i.deflLimit;
  add("w", i.camber ? "Taipuma esikorotuksen jälkeen" : "Taipuma, ominaisyhdistelmä", "EC3 7.2.1, FI: taulukko", `w = ${fi(wNet, 1)} mm`, `≤ L/${fi(i.deflLimit)} = ${fi(wMax, 1)} mm`, wNet / wMax, wNet <= wMax);
  if (i.camber) add("wq", "Taipuma muuttuvista kuormista", "EC3 7.2.1", `w = ${fi(wQ, 1)} mm`, `≤ L/${fi(i.deflLimit)} = ${fi(wMax, 1)} mm`, wQ / wMax, wQ <= wMax);

  // Ominaistaajuus Rayleighin osamäärällä, massa = pysyvät + ψ2·muuttuvat (tuuli pois)
  const qpF = rows.map((r) => (r.type === "G" ? 1 : LOAD_TYPES[r.type].psi2));
  const wqp = eff.xs.map((_, k) => rows.reduce((t, _r, j) => t + qpF[j] * sh[j][k], 0) / 1000);
  let num = 0, den = 0;
  const qm = Math.max(0, rows.reduce((t, r, j) => t + qpF[j] * r.q, 0));
  eff.xs.forEach((x, k) => { if (k) { const dx = x - eff.xs[k - 1]; num += (qm * dx * (Math.abs(wqp[k]) + Math.abs(wqp[k - 1]))) / 2; den += (qm * dx * (wqp[k] ** 2 + wqp[k - 1] ** 2)) / 2; } });
  rows.forEach((r, j) => { if (r.P > 0) { const k = eff.xs.reduce((b, x, n) => (Math.abs(x - r.a / 1000) < Math.abs(eff.xs[b] - r.a / 1000) ? n : b), 0); num += qpF[j] * r.P * Math.abs(wqp[k]); den += qpF[j] * r.P * wqp[k] ** 2; } });
  const f1 = den > 0 ? Math.sqrt((9.81 * num) / den) / (2 * Math.PI) : Infinity;
  if (f1 < 3 && i.loads.some((l) => ["A", "B", "C", "D"].includes(l.type))) warnings.push(`Palkin ominaistaajuus on arviolta ${fi(f1, 1)} Hz eli alle 3 Hz. Tarkista välipohjan värähtely.`);

  // Palo
  let thetaCr: number | null = null, thetaA: number | null = null;
  const sf = sectionFactor(p, i.sides);
  if (i.fire !== "-") {
    const clsFi = classify(p, fy / 0.85 ** 2, { My: 1 }).cls; // ε = 0,85·√(235/fy)
    const Wfi = clsFi === 4 ? p.Wely : modulus(p, clsFi, "y")!;
    const Mfi = Math.max(eff.MfiMax, -eff.MfiMin), MfiL = i.restraint === "top" ? -eff.MfiMin : Mfi;
    const psiFi = (t: LoadType) => (t === "G" ? 1 : Math.max(LOAD_TYPES[t].psi2, { S1: 0.4, S2: 0.5, W: 0.2 }[t as string] ?? 0));
    const Vfi = Math.max(...eff.xs.map((x) => rows.reduce((t, r) => t + psiFi(r.type) * Math.abs(effect(i.system, r, Lm, x).V), 0)));
    const holds = (t: number) => {
      const M = (kyT(t) * Wfi * fy) / 1e6;
      return Mfi <= M && (!ltb || MfiL <= M * chiFi(ltb.lambda, fy, t)) && Vfi <= kyT(t) * VRd;
    };
    thetaCr = 20;
    for (let t = 20; t <= 1200 && holds(t); t += 1) thetaCr = t;
    if (clsFi === 4) thetaCr = Math.min(thetaCr, 350);
    thetaA = unprotectedTemp(sf.AmV, sf.ksh, Number(i.fire.slice(2)));
    if (!i.protectedFire) add("fire", `Palo ${i.fire}, suojaamaton`, "EN 1993-1-2 4.2.3, 4.2.5", `θa = ${fi(thetaA)} °C`, `≤ θcr = ${fi(thetaCr)} °C`, thetaA / thetaCr, thetaA <= thetaCr);
    else if (thetaCr <= 20) add("fire", `Palo ${i.fire}, palosuojattu`, "EN 1993-1-2 4.2.3", "Ei kestä palotilanteen kuormia", "", null, false);
    else warnings.push(`Palosuojaus ${i.fire} mitoitetaan erikseen: kriittinen lämpötila ${fi(thetaCr)} °C, poikkileikkaustekijä Am/V = ${fi(sf.AmV)} 1/m (profiilin mukaan).`);
  }

  const utils = checks.map((c) => c.util ?? 0);
  return {
    errors: [], warnings, checks, profile: p, effects: eff, ok: checks.every((c) => c.ok), maxUtil: Math.max(...utils),
    values: { fy, cls, MRd: M0, MRdPos: M0, MRdNeg: M0, VRd, VEd, ltb, w, wQ, f1, thetaCr, thetaA, AmV: sf.AmV, RA: Vabs[0], RB: i.system === "cantilever" ? null : Vabs[last] },
  };
}

/** Kevein saman sarjan profiili, joka täyttää kaikki tarkistukset. */
export function suggest(i: SteelBeamInput): SteelBeamInput | null {
  for (const p of profilesOf(i.series, i.forming).sort((a, b) => a.mass - b.mass)) {
    const n = { ...i, profile: p.name };
    if (designSteelBeam(n).ok) return n;
  }
  return null;
}

export const DEFAULT_INPUT: SteelBeamInput = {
  system: "simple", L: 6000, series: "IPE", profile: "IPE 330", forming: "cold", steel: "S355", KFI: 1,
  restraint: "none", nSeg: 2, level: "top", stiffened: false, ssSupport: 100, ssLoad: 100,
  deflLimit: 400, camber: 0, fire: "-", protectedFire: true, sides: 3,
  loads: [
    { name: "Laatta", type: "G", q: 8, P: 0, a: 0 },
    { name: "Hyötykuorma", type: "A", q: 6, P: 0, a: 0 },
  ],
};
