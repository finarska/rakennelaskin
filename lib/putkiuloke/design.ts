/**
 * Betoniseinään ankkuroitu teräsputkiuloke, jonka päähän on pultattu ohutlevyhylly.
 * SFS-EN 1993-1-1, 1993-1-8, 1992-4 ja SFS-EN 1990 Suomen kansallisine liitteineen.
 * Yksiköt: N, mm, MPa; lähtötiedoissa kuormat kN ja kN/m². Momentti on positiivinen, kun yläpinta on vedetty.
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
  q: number; // pintakuorma hyllyllä [kN/m²], alaspäin +
  F: number; a: number; // pistekuorma [kN] ja etäisyys päätylevyn ulkopinnasta [mm]
  H: number; // vaakavoima putken akselilla [kN/kannake], ulospäin +
}

export interface CantileverInput extends AnchorInput {
  zone: number; // seinän pinnasta hyllylevyn ulkopintaan
  series: "SHS" | "RHS"; tube: string; flat: boolean; forming: "cold" | "hot"; tubeGrade: Steel; aw: number;
  // hyllylevy
  L: number; lip: number; inner: number; ts: number; sheetGrade: Steel; s: number; as: number;
  sheetTop: number; p: number; low: number; // reuna–yläruuvi, ruuviväli, alaruuvi–kulma
  // päätylevy ja ruuvit
  be: number; te: number; exT: number; exB: number; yTop: number; w: number; db: number; boltClass: BoltClass;
  gusset: boolean; lg: number; tg: number; ag: number;
  // pohjalevy
  plateGrade: Steel; hb: number; bb: number; tb: number; s1: number; s2: number;
  concrete: string; hc: number; cTop: number; cBot: number; cSide: number;
  KFI: number; deflLimit: number;
  loads: LoadLine[];
}

export type BoltClass = "8.8" | "10.9" | "A4-70" | "A4-80";
export const BOLTS: Record<BoltClass, { fy: number; fu: number; av: number }> = {
  "8.8": { fy: 640, fu: 800, av: 0.6 }, "10.9": { fy: 900, fu: 1000, av: 0.5 },
  "A4-70": { fy: 450, fu: 700, av: 0.5 }, "A4-80": { fy: 600, fu: 800, av: 0.5 },
};
const HEAD: Record<number, number> = { 10: 16, 12: 18, 16: 24, 20: 30, 24: 36 }; // avainväli
const HOLE: Record<number, number> = { 10: 11, 12: 13, 16: 18, 20: 22, 24: 26 };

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

/** T-osan kestävyys murtotavoittain, EN 1993-1-8 taulukko 6.2. FtSum = rivin ruuvien vetokestävyys. */
export function tStub(m: number, e: number, lcp: number, lnc: number, t: number, fy: number, FtSum: number) {
  const n = Math.min(e, 1.25 * m), mp = (t * t * fy) / 4;
  const F1 = (4 * Math.min(lcp, lnc) * mp) / m;
  const F2 = (2 * lnc * mp + n * FtSum) / (m + n);
  return { F1, F2, F3: FtSum, R: Math.min(F1, F2, FtSum) };
}

/** Yhden ruuvin kestävyydet, EN 1993-1-8 taulukko 3.4. */
export function boltResistance(d: number, c: BoltClass) {
  const b = BOLTS[c], A = AS[d];
  return { Ft: (0.9 * b.fu * A) / GM2, Fv: (b.av * b.fu * A) / GM2 };
}

export interface SelfWeight { V: number; Mface: number; Vrest: number; Mrest: number }

/** Omapainot kannaketta kohti [N]. Mface hyllylevyn ulkopinnan suhteen, Mrest seinän pinnan suhteen. */
export function selfWeight(i: CantileverInput): SelfWeight {
  const T = tubeOf(i)!, hv = i.sheetTop + i.p + i.low, k = i.ts * i.s * RHO;
  const V = k * (hv + i.L + i.lip + i.inner);
  const Mface = k * ((i.L * i.L) / 2 + i.lip * i.L - (hv * i.ts) / 2 - (i.inner * i.inner) / 2);
  const parts: [number, number][] = [ // paino, etäisyys seinästä
    [i.hb * i.bb * i.tb * RHO, i.tb / 2],
    [T.A * tubeLength(i) * RHO, i.tb + tubeLength(i) / 2],
    [i.be * (i.exT + i.p + i.exB) * i.te * RHO, i.zone - i.ts - i.te / 2],
    [i.gusset ? (i.lg * gussetHeight(i) * i.tg * RHO) / 2 : 0, i.zone - i.ts - i.te - i.lg / 3],
  ];
  return { V, Mface, Vrest: parts.reduce((t, x) => t + x[0], 0), Mrest: parts.reduce((t, x) => t + x[0] * x[1], 0) };
}
export const tubeLength = (i: CantileverInput) => i.zone - i.tb - i.te - i.ts;
/** Putken alapinnasta päätylevyn alareunaan. */
export const gussetHeight = (i: CantileverInput) => i.p + i.exB - i.yTop - tubeOf(i)!.h / 2;

export interface Actions { V: number; Mface: number; H: number; qE: number; FE: number; MF: number; Vw: number; Mw: number; Mr: number; Vr: number }

/** Yhden yhdistelmän voimasuureet. f = kuormarivien kertoimet, g = omapainon kerroin. */
export function actions(i: CantileverInput, f: number[], g: number, sw = selfWeight(i)): Actions {
  let qE = 0, FE = 0, MF = 0, H = 0;
  i.loads.forEach((l, k) => { qE += f[k] * l.q * 1e-3; FE += f[k] * l.F * 1e3; MF += f[k] * l.F * 1e3 * l.a; H += f[k] * l.H * 1e3; });
  const V = g * sw.V + qE * i.s * i.L + FE;
  const Mface = g * sw.Mface + (qE * i.s * i.L * i.L) / 2 + MF;
  const Vw = V + g * sw.Vrest, Mw = Mface + V * i.zone + g * sw.Mrest;
  return { V, Mface, H, qE, FE, MF, Vw, Mw, Vr: Vw, Mr: Mw - Vw * i.tb };
}

export interface Util { u: number; value: string; limit: string }

/** Kaikki murtorajatilan tarkistukset yhdelle yhdistelmälle. */
function utils(i: CantileverInput, A: Actions, sus: Actions, g: number): Record<string, Util> {
  const out: Record<string, Util> = {};
  const put = (id: string, E: number, R: number, value: string, limit: string) => { out[id] = { u: E / R, value, limit }; };
  const kN = (x: number) => fi(x / 1e3, 2), kNm = (x: number) => fi(x / 1e6, 2);
  const T = tubeOf(i)!, fy = tubeFy(i, T);
  const M = Math.abs(A.Mface), V = Math.abs(A.V), Np = Math.max(0, A.H);

  // Putki seinän päässä
  {
    const Mr = Math.abs(A.Mr), Vr = Math.abs(A.Vr), N = Math.abs(A.H);
    const comp = Math.max(0, -A.H), cl = classify(T, fy, { N: comp, My: 1 }).cls;
    const VR = vRd(T, fy), NR = T.A * fy, n = N / NR;
    // Luokka 4: tarkistus merkitään ylittyväksi, koska tehollista poikkileikkausta ei lasketa.
    const M0 = mRdY(T, fy, cl, Vr) ?? 0;
    const aw = Math.min(0.5, (T.A - 2 * T.b * T.tw) / T.A); // 6.2.9.1(5)
    const MR = M0 * (cl <= 2 ? Math.min(1, Math.max(0, 1 - n) / (1 - 0.5 * aw)) : Math.max(0, 1 - n));
    // Ulokkeen nurjahdus puristavalla vaakavoimalla: Lcr = 2·Lt, momentti suurennettuna (6.3.1 ja 5.2.2).
    let amp = 1, x = 1;
    if (comp > 0) {
      const Ncr = (Math.PI ** 2 * E * Math.min(T.Iy, T.Iz)) / (2 * tubeLength(i)) ** 2, lam = Math.sqrt(NR / Ncr);
      if (lam > 0.2 && N / Ncr > 0.04) { x = chi(lam, i.forming === "cold" ? "c" : "a"); amp = N < Ncr ? 1 / (1 - N / Ncr) : 1e3; }
    }
    const uM = MR > 0 ? (Mr * amp) / MR : 1e3;
    const u = x < 1 && M0 > 0 ? N / (x * NR) + (Mr * amp) / M0 : uM;
    out.tubeM = { u: Math.max(u, uM, n), value: `MEd = ${kNm(Mr * amp)} kNm, NEd = ${kN(A.H)} kN`, limit: `MRd = ${kNm(MR)} kNm` };
    put("tubeV", Vr, VR, `VEd = ${kN(Vr)} kN`, `VRd = ${kN(VR)} kN`);
  }

  // Putken hitsit pohjalevyyn ja päätylevyyn: ympärihitsaus, leikkaus vain pystyhitseille
  const tubeWeld = (id: string, Mx: number, Vx: number, t: number) => {
    const W = (T.h * T.h) / 3 + T.b * T.h, Fn = Math.abs(Mx) / W + Math.abs(A.H) / (2 * (T.b + T.h)), Fv = Math.abs(Vx) / (2 * T.h);
    const R = Math.min(weldStrength(i.tubeGrade, T.tw, true), weldStrength(i.plateGrade, t)) * i.aw, F = Math.hypot(Fn, Fv);
    put(id, F, R, `Fw,Ed = ${fi(F)} N/mm`, `Fw,Rd = ${fi(R)} N/mm (a = ${fi(i.aw, 1)} mm)`);
  };
  const Mend = A.Mface + A.V * (i.ts + i.te);
  tubeWeld("weldBase", A.Mr, A.Vr, i.tb);
  tubeWeld("weldEnd", Mend, A.V, i.te);

  // Ankkurit ja pohjalevy
  {
    const fck = CONCRETES[i.concrete], Ec = 22000 * ((fck + 8) / 10) ** 0.3;
    const pl = plateForces(A.H, A.Mw, { hb: i.hb, bb: i.bb, s1: i.s1, As: AS[i.da], Ec });
    const proxy = (x: Actions) => Math.abs(x.Mw) / i.s1 + Math.max(0, x.H) / 2;
    const same = Math.sign(sus.Mw) === Math.sign(A.Mw);
    const alpha = same && proxy(A) > 0 ? Math.min(1, proxy(sus) / proxy(A)) : 0;
    const modes = anchorModes(pl, A.Vw, alpha, i, anchorGeometry(i));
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

  // Hyllylevy
  const fys = fyOf(i.sheetGrade, i.ts), wpl = (i.ts * i.ts) / 4, down = A.Mface >= 0;
  const lipQ = i.ts * RHO * (i.L / 2 + i.lip) * i.L * g; // omapainon momentti [Nmm/mm]
  const mq = Math.abs((A.qE * i.L * i.L) / 2 + lipQ);
  const mSpan = mq + 0.51 * Math.abs(A.FE); // pistekuorma: ääretön ulokelaatta, juurimomentti 0,51·F
  const beff = Math.min(i.s, down ? i.be + 2 * i.low : i.w + 2 * i.low) - (down ? 0 : 2 * HOLE[i.db]);
  const mBr = M / beff, mE = Math.max(mSpan, mBr);
  put("sheetBend", mE, wpl * fys, `mEd = ${fi(mE / 1e3, 2)} kNm/m`, `mRd = ${fi((wpl * fys) / 1e3, 2)} kNm/m`);
  {
    const hv = i.sheetTop + i.p + i.low, It = ((hv + i.L + i.lip + i.inner) * i.ts ** 3) / 3;
    const Tq = (mq * i.s) / 2 + Math.abs(A.MF), tau = (Tq * i.ts) / It;
    const qv = Math.abs(A.V - A.FE) / i.s, Ms = (qv * i.s * i.s) / 8 + (Math.abs(A.FE) * i.s) / 4, sig = Ms / ((i.ts * hv * hv) / 6);
    const vm = Math.sqrt(sig * sig + 3 * tau * tau);
    put("sheetSpan", vm, fys, `τ = ${fi(tau)} MPa, σ = ${fi(sig)} MPa, yhdistetty ${fi(vm)} MPa`, `fy = ${fi(fys)} MPa`);
    const R = weldStrength(i.sheetGrade, i.ts) * i.as, F = Math.hypot(mE / i.ts, V / (2 * beff));
    put("sheetWeld", F, R, `Fw,Ed = ${fi(F)} N/mm`, `Fw,Rd = ${fi(R)} N/mm (a = ${fi(i.as, 1)} mm)`);
  }

  // Ruuvit. Kaksi rajatapausta: jäykkä levy (ylärivi vedettynä) ja taipuisa hyllylevy (alarivi vedettynä).
  const z = i.p + i.exB;
  let Tu = Np / 2, Tl = Np / 2, C = 0;
  if (down) {
    const M1 = (M * i.exB) / (2 * z); // jatkuva levykaista: päätylevyn alareuna, alarivi, ylärivi
    Tu += M / z;
    C = (M + M1) / i.exB;
    Tl += C + M1 / i.p;
  } else Tl += M / (HEAD[i.db] / 2 + i.ts); // kontakti heti ruuvin yläpuolella
  const bolt = boltResistance(i.db, i.boltClass);
  const fye = fyOf(i.plateGrade, i.te), fue = fuOf(i.plateGrade, i.te), fus = fuOf(i.sheetGrade, i.ts);
  const Bp = (0.6 * Math.PI * 1.05 * HEAD[i.db] * Math.min(i.ts * fus, i.te * fue)) / GM2;
  const FtR = Math.min(bolt.Ft, Bp), Ft = Math.max(Tu, Tl) / 2, Fv = V / 4;
  put("boltT", Ft, FtR, `Ft,Ed = ${kN(Ft)} kN/ruuvi`, `Ft,Rd = ${kN(FtR)} kN`);
  {
    const d0 = HOLE[i.db], bear = (t: number, fu: number, e1: number, e2: number) => {
      const ab = Math.min(1, e1 / (3 * d0), i.p / (3 * d0) - 0.25, BOLTS[i.boltClass].fu / fu);
      const k1 = Math.min(2.5, (2.8 * e2) / d0 - 1.7, (1.4 * i.w) / d0 - 1.7);
      return (k1 * ab * fu * i.db * t) / GM2;
    };
    const e2 = (i.be - i.w) / 2;
    const Fb = Math.min(bear(i.ts, fus, Math.min(i.sheetTop, i.low), 1e4), bear(i.te, fue, Math.min(i.exT, i.exB), e2));
    const FvR = Math.min(bolt.Fv, Fb);
    const u = Math.max(Fv / FvR, Fv / bolt.Fv + Ft / (1.4 * bolt.Ft));
    out.boltV = { u, value: `Fv,Ed = ${kN(Fv)} kN/ruuvi, veto ${kN(Ft)} kN`, limit: `Fv,Rd = ${kN(bolt.Fv)} kN, Fb,Rd = ${kN(Fb)} kN` };
  }

  // Päätylevy
  {
    const e = (i.be - i.w) / 2, r = 0.8 * Math.SQRT2;
    const mx = i.yTop - T.h / 2 - r * i.aw, ex = i.exT;
    const up = tStub(mx, ex, Math.min(2 * Math.PI * mx, Math.PI * mx + i.w, Math.PI * mx + 2 * e),
      Math.min(4 * mx + 1.25 * ex, e + 2 * mx + 0.625 * ex, 0.5 * i.be, 0.5 * i.w + 2 * mx + 0.625 * ex), i.te, fye, 2 * bolt.Ft);
    const cand: [number, string, string][] = [[Tu / up.R, `ylärivi ${kN(Tu)} kN`, `FT,Rd = ${kN(up.R)} kN`]];
    const dB = i.p - i.yTop - T.h / 2, Mg = M + (Np / 2) * Math.max(0, dB);
    if (i.gusset) {
      const m = (i.w - i.tg) / 2 - r * i.ag;
      const lo = tStub(m, e, Math.min(2 * Math.PI * m, Math.PI * m + 2 * i.exB),
        Math.min(4 * m + 1.25 * e, 2 * m + 0.625 * e + i.exB), i.te, fye, 2 * bolt.Ft);
      cand.push([Tl / lo.R, `alarivi ${kN(Tl)} kN`, `FT,Rd = ${kN(lo.R)} kN`]);
      const Mc = (C * i.be) / 8, McR = (i.exB * i.te * i.te * fye) / 4;
      cand.push([Mc / McR, `alareuna ${kNm(Mc)} kNm`, `MRd = ${kNm(McR)} kNm`]);

      const hg = gussetHeight(i), fyg = fyOf(i.plateGrade, i.tg);
      const sig = Mg / ((i.tg * i.lg * i.lg) / 6);
      // Pitkittäinen levy putken pinnassa, EN 1993-1-8 taulukko 7.13
      const n = Math.min(1, Math.abs(A.Mr) / (T.Wely * fy)), kn = Math.min(1, 1.3 * (1 - n));
      const N1 = kn * fy * T.tw ** 2 * ((2 * i.lg) / T.b + 4 * Math.sqrt(Math.max(0, 1 - i.tg / T.b)));
      const Mip = 0.5 * N1 * i.lg;
      const Fw = Mg / ((2 * Math.min(i.lg, hg) ** 2) / 6);
      const Rw = Math.min(weldStrength(i.plateGrade, i.tg), weldStrength(i.tubeGrade, T.tw, true)) * i.ag;
      const best = ([[sig / fyg, `σ = ${fi(sig)} MPa`, `fy = ${fi(fyg)} MPa`],
        [kn > 0 ? Mg / Mip : 1e3, `putken pinta ${kNm(Mg)} kNm`, `Mip,Rd = ${kNm(Mip)} kNm`],
        [Fw / Rw, `hitsi ${fi(Fw)} N/mm`, `Fw,Rd = ${fi(Rw)} N/mm`]] as [number, string, string][]).reduce((a, b) => (b[0] > a[0] ? b : a));
      out.gusset = { u: best[0], value: best[1], limit: best[2] };
    } else {
      const MR = (i.be * i.te * i.te * fye) / 4;
      cand.push([Mg / MR, `levy putken alla ${kNm(Mg)} kNm`, `MRd = ${kNm(MR)} kNm`]);
    }
    const b = cand.reduce((a, c) => (c[0] > a[0] ? c : a));
    out.endPlate = { u: b[0], value: b[1], limit: b[2] };
  }
  return out;
}

export const anchorGeometry = (i: CantileverInput): AnchorGeometry =>
  ({ s1: i.s1, s2: i.s2, cTop: i.cTop, cBot: i.cBot, cSide: i.cSide, h: i.hc, fck: CONCRETES[i.concrete] });

/** Hyllyn kärjen taipuma osina [mm], ominaiskuormilla q [kN/m²], F [kN] kohdassa a. */
export function deflection(i: CantileverInput, q: number, F: number, a: number, self: boolean) {
  const T = tubeOf(i)!, Lt = tubeLength(i), sw = selfWeight(i), k = self ? 1 : 0;
  const q0 = q * 1e-3, F0 = F * 1e3, gs = k * i.ts * RHO;
  const V = q0 * i.s * i.L + F0 + k * (sw.V + sw.Vrest), Mf = (q0 * i.s * i.L ** 2) / 2 + F0 * a + k * sw.Mface;
  const Me = Mf + V * (i.te + i.ts), EI = E * T.Iy;
  const theta = (V * Lt ** 2) / (2 * EI) + (Me * Lt) / EI;
  const tube = (V * Lt ** 3) / (3 * EI) + (Me * Lt ** 2) / (2 * EI) + theta * (i.L + i.te + i.ts);
  // Levyn kiertymä kannakkeella: jatkuva kaista alareuna–alarivi–ylärivi
  const beff = Math.min(i.s, i.be + 2 * i.low), Ib = (beff * i.ts ** 3) / 12;
  const local = ((Mf / (E * Ib)) * (Math.max(0, i.low - i.exB) + (i.exB / 3) * (1 - i.exB / (4 * (i.exB + i.p))))) * i.L;
  // Levyn vääntö kannakkeiden puolivälissä ja levyn oma taipuma
  const hv = i.sheetTop + i.p + i.low, It = ((hv + i.L + i.lip + i.inner) * i.ts ** 3) / 3;
  const m = ((q0 + gs) * i.L ** 2) / 2 + gs * i.lip * i.L;
  const twist = ((m * i.s ** 2) / 8 + (F0 * a * i.s) / 4) / (G * It) * i.L;
  const D = (E * i.ts ** 3) / (12 * (1 - 0.3 ** 2));
  const plate = ((q0 + gs) * i.L ** 4) / (8 * D) + (gs * i.lip * i.L ** 3) / (3 * D) + (0.168 * F0 * a * i.L) / D;
  return { tube, local, twist, plate, total: tube + local + twist + plate };
}
type Defl = ReturnType<typeof deflection>;

/** Käyttörajatilan ominaisyhdistelmä (6.14b) molempiin suuntiin. */
export function slsDeflection(i: CantileverInput): Defl {
  const add = (a: Defl, b: Defl, f: number): Defl => ({ tube: a.tube + f * b.tube, local: a.local + f * b.local, twist: a.twist + f * b.twist, plate: a.plate + f * b.plate, total: a.total + f * b.total });
  const d = i.loads.map((l) => deflection(i, l.q, l.F, l.a, false));
  let g = deflection(i, 0, 0, 0, true);
  i.loads.forEach((l, k) => { if (l.type === "G") g = add(g, d[k], 1); });
  const q = i.loads.map((l, k) => ({ l, d: d[k] })).filter((x) => x.l.type !== "G");
  let best = g;
  for (const sgn of [1, -1]) for (const lead of new Set(q.map((x) => x.l.type))) {
    let t = g;
    for (const x of q) if (x.d.total * sgn > 0) t = add(t, x.d, x.l.type === lead ? 1 : LOAD_TYPES[x.l.type].psi0);
    if (Math.abs(t.total) > Math.abs(best.total)) best = t;
  }
  return best;
}

const TITLES: [string, string, string][] = [
  ["tubeM", "Putken taivutus ja normaalivoima seinän päässä", "EN 1993-1-1, 6.2.5, 6.2.8, 6.2.9 ja 6.3.1"],
  ["tubeV", "Putken leikkaus", "EN 1993-1-1, 6.2.6"],
  ["weldBase", "Hitsi putki–pohjalevy", "EN 1993-1-8, 4.5.3.3"],
  ["weldEnd", "Hitsi putki–päätylevy", "EN 1993-1-8, 4.5.3.3"],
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
  ["boltT", "Päätylevyn ruuvit, veto ja lävistys", "EN 1993-1-8, taulukko 3.4"],
  ["boltV", "Päätylevyn ruuvit, leikkaus ja reunapuristus", "EN 1993-1-8, taulukko 3.4"],
  ["endPlate", "Päätylevyn taivutus", "EN 1993-1-8, 6.2.4 ja 6.2.6.5"],
  ["gusset", "Putken alapuolinen jäykistelevy hitseineen", "EN 1993-1-1, 6.2.5; EN 1993-1-8, taulukko 7.13"],
  ["sheetBend", "Hyllylevyn taivutus", "EN 1993-1-1, 6.2.5"],
  ["sheetSpan", "Hyllylevyn vääntö ja taivutus kannakkeiden välillä", "EN 1993-1-1, 6.2.7"],
  ["sheetWeld", "Hyllylevyn kulmahitsi, molemmin puolin", "EN 1993-1-8, 4.5.3.3"],
];

export interface CantileverResult {
  errors: string[]; warnings: string[]; ok: boolean; maxUtil: number; checks: Check[];
  values: {
    Vw: number; Mw: number; Hmax: number; combo: string; plate: PlateForces; fy: number; cls: number; self: number;
    Lt: number; defl: Defl; limit: number;
  } | null;
}

export function validate(i: CantileverInput): string[] {
  const e: string[] = [];
  const range = (v: number, a: number, b: number, n: string) => {
    if (!Number.isFinite(v) || v < a || v > b) e.push(`${n} pitää olla välillä ${fi(a, a % 1 ? 1 : 0)}–${fi(b, b % 1 ? 1 : 0)}.`);
  };
  const T = tubeOf(i);
  if (!T) return ["Valitse putki luettelosta."];
  range(i.zone, 80, 1000, "Etäisyyden seinästä hyllylevyyn (mm)");
  range(i.L, 50, 1000, "Hyllyn ulkoneman (mm)"); range(i.lip, 0, 200, "Reunataitteen (mm)"); range(i.inner, 0, 500, "Sisäpuolisen laipan (mm)");
  range(i.ts, 2, 20, "Hyllylevyn paksuuden (mm)"); range(i.s, 200, 4000, "Kannakevälin (mm)");
  range(i.sheetTop, 15, 500, "Mitan levyn yläreunasta yläruuviin (mm)"); range(i.p, 60, 600, "Ruuvirivien välin (mm)"); range(i.low, 15, 500, "Mitan alaruuvista kulmaan (mm)");
  range(i.be, 60, 600, "Päätylevyn leveyden (mm)"); range(i.te, 5, 40, "Päätylevyn paksuuden (mm)");
  range(i.exT, 10, 200, "Päätylevyn yläreunan ja ruuvin välin (mm)"); range(i.exB, 10, 200, "Päätylevyn alareunan ja ruuvin välin (mm)");
  range(i.yTop, 0, 500, "Mitan putken akselista yläruuviin (mm)"); range(i.w, 30, 500, "Ruuvien vaakavälin (mm)");
  range(i.lg, 30, 500, "Jäykistelevyn pituuden (mm)"); range(i.tg, 4, 30, "Jäykistelevyn paksuuden (mm)");
  range(i.aw, 3, 15, "Putken hitsin a-mitan (mm)"); range(i.as, 2, 15, "Hyllylevyn hitsin a-mitan (mm)"); range(i.ag, 3, 15, "Jäykistelevyn hitsin a-mitan (mm)");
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
    if (![l.q, l.F, l.a, l.H].every(Number.isFinite)) e.push(`Kuormarivillä "${l.name}" on virheellinen luku.`);
    else if (l.F !== 0 && (l.a < 0 || l.a > i.L)) e.push(`Kuormarivin "${l.name}" pistekuorma ei ole hyllyllä.`);
  }
  if (e.length) return e;
  if (tubeLength(i) < 30) e.push("Putkelle ei jää pituutta: suurenna etäisyyttä seinästä tai ohenna levyjä.");
  if (T.b > i.bb || T.h > i.hb) e.push("Putki ei mahdu pohjalevylle.");
  if (T.b > i.be) e.push("Putki on leveämpi kuin päätylevy.");
  const clear = i.yTop - T.h / 2 - 0.8 * Math.SQRT2 * i.aw;
  if (clear < 0.55 * HEAD[i.db]) e.push("Päätylevyn yläruuvit osuvat putkeen tai sen hitsiin: nosta ruuviriviä.");
  if (i.p - i.yTop - T.h / 2 < 0.55 * HEAD[i.db] + 1.2 * i.aw) e.push("Päätylevyn alaruuvit osuvat putkeen tai sen hitsiin: suurenna riviväliä.");
  if (i.w + 2.4 * HOLE[i.db] > i.be + 1e-9) e.push("Päätylevyn ruuvien reunaetäisyys sivulla on alle 1,2·d0.");
  if (Math.min(i.exT, i.exB, i.sheetTop, i.low) < 1.2 * HOLE[i.db]) e.push("Päätylevyn tai hyllylevyn ruuvien reunaetäisyys pystysuunnassa on alle 1,2·d0.");
  if (i.w < 2.4 * HOLE[i.db]) e.push("Ruuvien vaakaväli on alle 2,4·d0.");
  if (i.gusset && (i.w - i.tg) / 2 - 0.8 * Math.SQRT2 * i.ag < 0.55 * HEAD[i.db]) e.push("Alaruuvit osuvat jäykistelevyyn: suurenna ruuvien vaakaväliä.");
  if (i.gusset && i.lg > tubeLength(i)) e.push("Jäykistelevy on pidempi kuin putki.");
  if (i.low < i.exB) e.push("Päätylevy ulottuu hyllylevyn kulman alapuolelle: pienennä alareunan mittaa.");
  if (i.sheetTop < i.exT) e.push("Päätylevy ulottuu hyllylevyn yläreunan yläpuolelle.");
  if (i.s1 + 2.4 * i.da > i.hb || i.s2 + 2.4 * i.da > i.bb) e.push("Ankkurit ovat liian lähellä pohjalevyn reunaa.");
  const dz = (i.s1 - T.h) / 2, dy = (i.s2 - T.b) / 2;
  if (Math.max(dz, dy) < 1.2 * i.da + 1.2 * i.aw) e.push("Ankkurin mutteri osuu putkeen tai sen hitsiin: suurenna ankkuriväliä.");
  return e;
}

export function design(i: CantileverInput): CantileverResult {
  const errors = validate(i);
  if (errors.length) return { errors, warnings: [], ok: false, maxUtil: 0, checks: [], values: null };
  const T = tubeOf(i)!, sw = selfWeight(i), worst: Record<string, Util> = {}, seen = new Set<string>();
  let gov: { A: Actions; combo: string } | null = null, Hmax = 0, Hmin = 0;
  for (const c of ulsCombos(i.loads, i.KFI)) {
    const A = actions(i, c.f, c.gSelf, sw), key = [A.V, A.Mface, A.H, A.FE, A.MF, A.qE, c.gSelf].map((x) => x.toPrecision(9)).join();
    if (seen.has(key)) continue;
    seen.add(key);
    const sus = actions(i, c.f.map((f, k) => f * (i.loads[k].type === "G" ? 1 : LOAD_TYPES[i.loads[k].type].psi2)), c.gSelf, sw);
    for (const [id, u] of Object.entries(utils(i, A, sus, c.gSelf))) if (!worst[id] || u.u > worst[id].u) worst[id] = u;
    if (!gov || Math.abs(A.Mw) > Math.abs(gov.A.Mw)) gov = { A, combo: c.label };
    if (Math.abs(A.H) > Math.abs(Hmax)) Hmax = A.H;
    Hmin = Math.min(Hmin, A.H);
  }
  const checks: Check[] = TITLES.filter(([id]) => worst[id]).map(([id, title, clause]) => {
    const w = worst[id];
    return { id, title, clause, value: w.value, limit: w.limit, util: w.u, ok: w.u <= 1 + 1e-9 };
  });
  const defl = slsDeflection(i), limit = (i.zone + i.L) / i.deflLimit;
  checks.push({
    id: "defl", title: "Hyllyn kärjen taipuma", clause: "EN 1990, ominaisyhdistelmä", value: `${fi(Math.abs(defl.total), 1)} mm${defl.total < 0 ? " ylöspäin" : ""}`,
    limit: `raja ${fi(limit, 1)} mm`, util: Math.abs(defl.total) / limit, ok: Math.abs(defl.total) <= limit + 1e-9,
  });
  const c = Math.min(i.cTop, i.cBot, i.cSide), geo = i.hc >= i.hmin && c >= i.cmin && Math.min(i.s1, i.s2) >= i.smin;
  checks.push({
    id: "geo", title: "Ankkurin vähimmäismitat", clause: "Tuotteen ETA", util: null, ok: geo,
    value: `h = ${fi(i.hc)}, c = ${fi(c)}, s = ${fi(Math.min(i.s1, i.s2))} mm`, limit: `vähintään ${fi(i.hmin)}, ${fi(i.cmin)} ja ${fi(i.smin)} mm`,
  });
  const warnings: string[] = [];
  if (i.gusset && (i.lg * gussetHeight(i)) / Math.hypot(i.lg, gussetHeight(i)) / i.tg > 14 * Math.sqrt(235 / fyOf(i.plateGrade, i.tg))) warnings.push("Jäykistelevy on hoikka (c/t yli 14ε), joten se voi lommahtaa. Paksunna levyä.");
  if (i.gusset && i.tg / T.b > 0.2) warnings.push("Jäykistelevyn paksuus ylittää 0,2 kertaa putken leveyden, joten putken pinnan kaava ei ole voimassa.");
  const Fz = i.loads.some((l) => l.F !== 0);
  if (!Fz) warnings.push("Hyllyllä ei ole pistekuormaa. Jos sille voi astua tai siihen voi nojata tikkaat, lisää huoltokuorma, esimerkiksi 1,0 kN hyllyn kärkeen.");
  const maxUtil = Math.max(...checks.map((x) => x.util ?? 0));
  const plate = plateForces(gov!.A.H, gov!.A.Mw, { hb: i.hb, bb: i.bb, s1: i.s1, As: AS[i.da], Ec: 22000 * ((CONCRETES[i.concrete] + 8) / 10) ** 0.3 });
  const fy = tubeFy(i, T), cls = classify(T, fy, { N: Math.max(0, -Hmin), My: 1 }).cls;
  if (cls === 4) warnings.push("Putki kuuluu poikkileikkausluokkaan 4, jota laskuri ei mitoita. Valitse paksumpi seinämä.");
  return {
    errors, warnings, checks, maxUtil, ok: checks.every((x) => x.ok),
    values: { Vw: gov!.A.Vw, Mw: gov!.A.Mw, Hmax, combo: gov!.combo, plate, fy, cls, self: sw.V + sw.Vrest, Lt: tubeLength(i), defl, limit },
  };
}

/** Kuvan mukainen esimerkki. Kuvasta puuttuvat mitat, kuormat ja ankkurin arvot ovat oletuksia. */
export const DEFAULT_INPUT: CantileverInput = {
  zone: 260, series: "SHS", tube: "100x100x5", flat: false, forming: "cold", tubeGrade: "S355", aw: 4,
  L: 400, lip: 50, inner: 125, ts: 6, sheetGrade: "S355", s: 800, as: 3, sheetTop: 75, p: 210, low: 60,
  be: 150, te: 12, exT: 26, exB: 40, yTop: 73, w: 90, db: 12, boltClass: "8.8", gusset: true, lg: 100, tg: 8, ag: 4,
  plateGrade: "S355", hb: 200, bb: 200, tb: 15, s1: 140, s2: 140,
  concrete: "C25/30", hc: 180, cTop: 85, cBot: 125, cSide: 1000,
  anchor: "mek", da: 12, hef: 70, NRks: 40, VRks: 25, NRkp: 12, tauRk: 7, tauUcr: 12, psi0sus: 0.6, k8: 2, gInst: 1, gMsN: 1.5, gMsV: 1.25,
  cracked: true, denseRebar: false, ccrSp: 140, hmin: 140, cmin: 70, smin: 70,
  KFI: 1, deflLimit: 100,
  loads: [
    { name: "Lumi", type: "S1", q: 2, F: 0, a: 0, H: 0 },
    { name: "Tuuli, imu", type: "W", q: -1.5, F: 0, a: 0, H: 0.5 },
  ],
};
