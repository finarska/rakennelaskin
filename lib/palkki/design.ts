/**
 * Teräsbetonipalkin mitoitus, SFS-EN 1992-1-1 + Suomen kansallinen liite.
 * Palomitoitus taulukko 5.5, SFS-EN 1992-1-2.
 */
import { CONCRETES, ES, creepCoefficient, type Cement } from "../seina/materials";
import { COVER_DUR, type Check, type Exposure } from "../seina/design";
import { beamEffects, type BeamLoad, type Effects, type System } from "./statics";
import { cracked, momentResistance, uncracked, type Layer, type TSection } from "./section";

export type Fire = "-" | "R 30" | "R 60" | "R 90" | "R 120" | "R 180" | "R 240";

export interface BeamInput {
  system: System;
  L: number; // jänneväli tai ulokkeen pituus [mm]
  bw: number; h: number; // mm
  flange: boolean;
  bf: number; hf: number; // laatan toimiva leveys ja paksuus [mm]
  concrete: string;
  fyk: number;
  reducedGamma: boolean;
  exposure: Exposure;
  life100: boolean;
  RH: number; t0: number; cement: Cement;
  KFI: number;
  fire: Fire;
  nB: number; phiB: number; // alapinnan tangot
  nT: number; phiT: number; // yläpinnan tangot
  useComp: boolean;
  phiS: number; legs: number; sS: number; // haat: halkaisija, leikkeet, jako
  cover: number; // nimellispeite hakaan
  dCdev: number;
  lbd: number; // ankkurointiin käytettävissä oleva pituus vapaalla tuella [mm]
  deflLimit: number; // L/deflLimit
  loads: BeamLoad[];
}

export interface Bars { layers: { fromFace: number; n: number }[]; As: number; a: number; clear: number }

export interface BeamResult {
  errors: string[];
  warnings: string[];
  ok: boolean;
  maxUtil: number;
  checks: Check[];
  effects: Effects | null;
  bottom: Bars | null;
  top: Bars | null;
  values: {
    fcd: number; fyd: number; fctm: number; Ecm: number; EcEff: number; phiInf: number; eps: number;
    dB: number; dT: number; AsB: number; AsT: number; Asw: number;
    MRdPos: number; MRdNeg: number; xPos: number; xNeg: number;
    VRdc: number; VRds: number; VRdMax: number; VRd: number; cot: number; VEd: number;
    comboPos: string; comboNeg: string; xMpos: number;
    w: number; wShrink: number; zeta: number; Mcr: number;
  } | null;
}

const DG = 16; // kiviaineksen suurin raekoko [mm]
const fi = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });

/** Taulukko 5.5, vapaasti tuetut palkit: [bmin, a]. */
export const FIRE_TABLE: Record<Exclude<Fire, "-">, [number, number][]> = {
  "R 30": [[80, 25], [120, 20], [160, 15], [200, 15]],
  "R 60": [[120, 40], [160, 35], [200, 30], [300, 25]],
  "R 90": [[150, 55], [200, 45], [300, 40], [400, 35]],
  "R 120": [[200, 65], [240, 60], [300, 55], [500, 50]],
  "R 180": [[240, 80], [300, 70], [400, 65], [600, 60]],
  "R 240": [[280, 90], [350, 80], [500, 75], [700, 70]],
};

/** Vaadittu keskiöetäisyys leveydellä b; null, jos palkki on liian kapea. */
export function fireAxis(fire: Exclude<Fire, "-">, b: number, oneLayer: boolean): number | null {
  const t = FIRE_TABLE[fire];
  if (b < t[0][0]) return null;
  let a = t[3][1];
  for (let k = 0; k < 3; k++) if (b < t[k + 1][0]) {
    a = t[k][1] + ((t[k + 1][1] - t[k][1]) * (b - t[k][0])) / (t[k + 1][0] - t[k][0]);
    break;
  }
  return a + (oneLayer && b <= t[2][0] ? 10 : 0); // nurkkatangon asd = a + 10 mm
}

/**
 * Keskiöetäisyyden lisäys [mm], kun teräsjännitys palossa ylittää taulukon oletuksen σs,fi = 0,6·fyk (θcr = 500 °C).
 * ks = σs,fi/fyk; kuva 5.1 käyrä 1 ja kaava (5.3). Pienemmästä jännityksestä ei hyvitetä.
 */
export function fireExtra(ks: number) {
  const tcr = 500 - ((Math.max(0.6, Math.min(1, ks)) - 0.6) / 0.4) * 150;
  return 0.1 * (500 - tcr);
}

/** Tangot kerroksittain, vähintään 8.2(2):n vapaa väli (k1 = 1, k2 = 3 mm). */
export function arrange(n: number, phi: number, i: Pick<BeamInput, "bw" | "cover" | "phiS">): Bars {
  const s = Math.max(phi, DG + 3, 20), wIn = i.bw - 2 * (i.cover + i.phiS);
  const per = Math.max(1, Math.floor((wIn + s + 1e-9) / (phi + s)));
  const layers: Bars["layers"] = [];
  for (let left = n, y = i.cover + i.phiS + phi / 2; left > 0; left -= per, y += phi + s) layers.push({ fromFace: y, n: Math.min(per, left) });
  const n1 = layers[0].n;
  return {
    layers, As: (n * Math.PI * phi * phi) / 4,
    a: layers.reduce((t, l) => t + l.n * l.fromFace, 0) / n,
    clear: n1 > 1 ? (wIn - n1 * phi) / (n1 - 1) : wIn - phi,
  };
}

export function validate(i: BeamInput): string[] {
  const e: string[] = [];
  const range = (v: number, a: number, b: number, n: string, int = false) => {
    if (!Number.isFinite(v) || v < a || v > b || (int && !Number.isInteger(v))) e.push(`${n} pitää olla ${int ? "kokonaisluku " : ""}välillä ${fi(a)}–${fi(b)}.`);
  };
  range(i.L, 500, 30000, "Jännevälin (mm)");
  range(i.bw, 100, 3000, "Palkin leveyden (mm)");
  range(i.h, 150, 3000, "Palkin korkeuden (mm)");
  if (i.flange) {
    range(i.hf, 40, 1000, "Laatan paksuuden (mm)");
    range(i.bf, 100, 10000, "Toimivan leveyden (mm)");
    if (i.bf < i.bw) e.push("Toimivan leveyden pitää olla vähintään palkin leveys.");
    if (i.hf >= i.h) e.push("Laatan paksuuden pitää olla pienempi kuin palkin korkeus.");
  }
  range(i.nB, 2, 40, "Alapinnan tankojen määrän", true);
  range(i.nT, 2, 40, "Yläpinnan tankojen määrän", true);
  range(i.phiB, 6, 40, "Alapinnan tangon halkaisijan (mm)");
  range(i.phiT, 6, 40, "Yläpinnan tangon halkaisijan (mm)");
  range(i.phiS, 5, 20, "Haan halkaisijan (mm)");
  range(i.legs, 2, 12, "Haan leikkeiden määrän", true);
  range(i.sS, 40, 1000, "Hakajaon (mm)");
  range(i.cover, 5, 150, "Betonipeitteen (mm)");
  range(i.dCdev, 0, 30, "Mittapoikkeaman Δcdev (mm)");
  range(i.RH, 20, 100, "Suhteellisen kosteuden (%)");
  range(i.t0, 1, 1000, "Kuormituksen alkamisiän (d)");
  range(i.lbd, 0, 5000, "Ankkurointipituuden (mm)");
  range(i.deflLimit, 100, 1000, "Taipumarajan jakajan");
  if (i.loads.length > 12) e.push("Kuormarivejä voi olla enintään 12.");
  for (const l of i.loads) {
    if (![l.q, l.P, l.a].every(Number.isFinite)) e.push(`Kuormarivillä "${l.name}" on virheellinen luku.`);
    else if (l.P !== 0 && (l.a < 0 || l.a > i.L)) e.push(`Kuormarivin "${l.name}" pistekuorma ei ole palkin matkalla.`);
  }
  if (!e.length) {
    if (i.bw - 2 * (i.cover + i.phiS) < 2 * Math.max(i.phiB, i.phiT) + 20) e.push("Tangot eivät mahdu palkin leveyteen: levennä palkkia tai pienennä tankokokoa.");
    else {
      const B = arrange(i.nB, i.phiB, i), T = arrange(i.nT, i.phiT, i);
      const end = (b: Bars, phi: number) => b.layers[b.layers.length - 1].fromFace + phi / 2;
      if (end(B, i.phiB) > i.h / 2 || end(T, i.phiT) > i.h / 2) e.push("Raudoitus ei mahdu palkkiin: tankokerrokset ulottuvat palkin puolivälin yli.");
    }
  }
  return e;
}

/** Kutistuma εcs(∞): kuivumiskutistuma (3.1.4(6), liite B.2) ja sisäinen kutistuma (3.12). */
export function shrinkage(fck: number, h0: number, RH: number, cement: Cement) {
  const [d1, d2] = { S: [3, 0.13], N: [4, 0.12], R: [6, 0.11] }[cement];
  const ecd0 = 0.85 * (220 + 110 * d1) * Math.exp((-d2 * (fck + 8)) / 10) * 1e-6 * 1.55 * (1 - (RH / 100) ** 3);
  const t: [number, number][] = [[100, 1], [200, 0.85], [300, 0.75], [500, 0.7]];
  let kh = 0.7;
  if (h0 <= 100) kh = 1;
  else for (let k = 0; k < 3; k++) if (h0 >= t[k][0] && h0 < t[k + 1][0]) kh = t[k][1] + ((t[k + 1][1] - t[k][1]) * (h0 - t[k][0])) / (t[k + 1][0] - t[k][0]);
  return kh * ecd0 + 2.5 * (fck - 10) * 1e-6;
}

export function wLimit(x: Exposure) {
  return x === "X0" || x === "XC1" ? 0.4 : x === "XD2/XS2" || x === "XD3/XS3" ? 0.2 : 0.3; // FI: taulukko 3
}

const effectsOf = (i: BeamInput) => beamEffects(i.system, i.L, (25 * i.bw * i.h) / 1e6, i.loads, i.KFI);

export function designBeam(i: BeamInput, given?: Effects): BeamResult {
  const errors = validate(i);
  if (errors.length) return { errors, warnings: [], ok: false, maxUtil: Infinity, checks: [], effects: null, bottom: null, top: null, values: null };

  const warnings: string[] = [], checks: Check[] = [];
  const add = (id: string, title: string, clause: string, value: string, limit: string, util: number | null, ok: boolean) =>
    checks.push({ id, title, clause, value, limit, util, ok });

  const fck = CONCRETES[i.concrete];
  const gc = i.reducedGamma ? 1.35 : 1.5, gs = i.reducedGamma ? 1.1 : 1.15;
  const fcd = (0.85 * fck) / gc, fyd = i.fyk / gs;
  const fctm = 0.3 * fck ** (2 / 3), Ecm = 22000 * ((fck + 8) / 10) ** 0.3;
  const h0 = (i.bw * i.h) / (i.bw + i.h);
  const phiInf = creepCoefficient(fck, h0, i.RH, i.t0, i.cement);
  const EcEff = Ecm / (1 + phiInf), ae = ES / EcEff;
  const eps = shrinkage(fck, h0, i.RH, i.cement);
  const eff = given ?? effectsOf(i);
  const L = i.L / 1000;

  const B = arrange(i.nB, i.phiB, i), T = arrange(i.nT, i.phiT, i);
  const barA = (p: number) => (Math.PI * p * p) / 4;
  const fromComp = (b: Bars, p: number): Layer[] => b.layers.map((l) => ({ y: i.h - l.fromFace, As: l.n * barA(p) }));
  const near = (b: Bars, p: number): Layer[] => b.layers.map((l) => ({ y: l.fromFace, As: l.n * barA(p) }));
  const bf = i.flange ? i.bf : i.bw, hf = i.flange ? i.hf : 0;
  const pos: TSection = { h: i.h, bw: i.bw, bf, hf, tension: fromComp(B, i.phiB), compression: i.useComp ? near(T, i.phiT) : [] };
  const neg: TSection = { h: i.h, bw: i.bw, bf: i.bw, hf: 0, bt: bf, ht: hf, tension: fromComp(T, i.phiT), compression: i.useComp ? near(B, i.phiB) : [] };
  const dB = i.h - B.a, dT = i.h - T.a;

  // Taivutus
  const kMax = eff.Mmax.reduce((b, v, k) => (v > eff.Mmax[b] ? k : b), 0);
  const kMin = eff.Mmin.reduce((b, v, k) => (v < eff.Mmin[b] ? k : b), 0);
  const Mpos = Math.max(0, eff.Mmax[kMax]), Mneg = Math.max(0, -eff.Mmin[kMin]);
  const hasPos = Mpos > 1e-6, hasNeg = Mneg > 1e-6;
  const rp = momentResistance(pos, fcd, fyd), rn = momentResistance(neg, fcd, fyd);
  const MRdPos = rp.M / 1e6, MRdNeg = rn.M / 1e6;
  if (hasPos) add("mpos", "Taivutus, alapinta vedetty", "EC2 6.1", `MEd = ${fi(Mpos, 1)} kNm, x = ${fi(eff.xs[kMax], 2)} m`, `MRd = ${fi(MRdPos, 1)} kNm`, Mpos / MRdPos, Mpos <= MRdPos);
  if (hasNeg) add("mneg", "Taivutus, yläpinta vedetty", "EC2 6.1", `MEd = −${fi(Mneg, 1)} kNm, x = ${fi(eff.xs[kMin], 2)} m`, `MRd = ${fi(MRdNeg, 1)} kNm`, Mneg / MRdNeg, Mneg <= MRdNeg);
  if ((hasPos && rp.epsS < fyd / ES) || (hasNeg && rn.epsS < fyd / ES))
    warnings.push("Vetoteräs ei myödä murtorajatilassa, joten murtuminen on hauras. Kasvata poikkileikkausta tai betonin lujuutta.");

  // Leikkaus: mitoituskohta etäisyydellä d tuesta, ellei pistekuorma ole tätä lähempänä (6.2.1(8))
  const uses = i.system === "simple" ? [{ d: dB, As: B.As }] : i.system === "cantilever" ? [{ d: dT, As: T.As }] : [{ d: dB, As: B.As }, { d: dT, As: T.As }];
  const d = Math.min(...uses.map((u) => u.d)), dm = d / 1000;
  const Vabs = eff.xs.map((_, k) => Math.max(Math.abs(eff.Vmax[k]), Math.abs(eff.Vmin[k])));
  const hasP = (a: number, b: number) => i.loads.some((l) => l.P !== 0 && l.a > 0 && l.a / 1000 >= a && l.a / 1000 <= b);
  const x1 = hasP(0, dm) ? 0 : dm, x2 = i.system === "cantilever" ? L : hasP(L - dm, L) ? L : L - dm;
  const V0 = Math.max(...Vabs);
  let VEd = 0;
  if (x1 >= x2) VEd = V0;
  else eff.xs.forEach((x, k) => {
    if (x >= x1 && x <= x2) VEd = Math.max(VEd, Vabs[k]);
    // rajakohta kahden laskentapisteen välissä
    if (k && [x1, x2].some((c) => c > eff.xs[k - 1] && c < x)) VEd = Math.max(VEd, Vabs[k - 1], Vabs[k]);
  });
  const k = Math.min(2, 1 + Math.sqrt(200 / d));
  const rhoL = Math.min(0.02, Math.min(...uses.map((u) => u.As / (i.bw * u.d))));
  const VRdc = (Math.max((0.18 / gc) * k * Math.cbrt(100 * rhoL * fck), 0.035 * k ** 1.5 * Math.sqrt(fck)) * i.bw * d) / 1e3;
  const z = 0.9 * d, Asw = i.legs * barA(i.phiS);
  const nu1 = 0.6 * (1 - fck / 250);
  const vMax = (cot: number) => (i.bw * z * nu1 * fcd) / (cot + 1 / cot) / 1e3;
  let cot = 2.5;
  if (vMax(cot) < V0) { // suurin cot θ, jolla puristussauva kestää
    const c = (i.bw * z * nu1 * fcd) / 1e3 / V0;
    cot = c >= 2 ? Math.min(2.5, (c + Math.sqrt(c * c - 4)) / 2) : 1;
  }
  const perCot = ((Asw / i.sS) * z * fyd) / 1e3;
  const VRds = perCot * cot, VRdMax = vMax(cot);
  const VRd = Math.max(VRdc, Math.min(VRds, VRdMax));
  add("v", "Leikkaus", "EC2 6.2.2, 6.2.3", `VEd = ${fi(VEd, 1)} kN`,
    VRdc >= VEd ? `VRd,c = ${fi(VRdc, 1)} kN, vähimmäishaat riittävät` : `VRd,s = ${fi(VRds, 1)} kN, cot θ = ${fi(cot, 2)}`, VEd / VRd, VEd <= VRd);
  add("vmax", "Puristussauvan kestävyys tuella", "EC2 6.2.3(3)", `VEd = ${fi(V0, 1)} kN`, `VRd,max = ${fi(VRdMax, 1)} kN`, V0 / VRdMax, V0 <= VRdMax * (1 + 1e-9));

  // Haat
  const rhoW = Asw / (i.bw * i.sS), rhoWMin = (0.08 * Math.sqrt(fck)) / i.fyk;
  add("rhow", "Hakojen vähimmäismäärä", "EC2 9.2.2(5)", `ρw = ${fi(rhoW * 100, 3)} %`, `≥ ${fi(rhoWMin * 100, 3)} %`, rhoWMin / rhoW, rhoW >= rhoWMin);
  const comp = i.useComp ? 15 * Math.min(hasPos ? i.phiT : Infinity, hasNeg ? i.phiB : Infinity) : Infinity;
  const slMax = Math.min(0.75 * d, comp);
  add("sl", "Hakajako", i.useComp ? "EC2 9.2.2(6), 9.2.1.2(3)" : "EC2 9.2.2(6)", `${fi(i.sS)} mm`,
    `≤ ${i.useComp ? "min(0,75d; 15ø)" : "0,75d"} = ${fi(slMax)} mm`, i.sS / slMax, i.sS <= slMax);
  const st = (i.bw - 2 * i.cover - i.phiS) / (i.legs - 1), stMax = Math.min(0.75 * d, 600);
  add("st", "Haan leikkeiden väli poikittain", "EC2 9.2.2(8)", `${fi(st)} mm`, `≤ min(0,75d; 600) = ${fi(stMax)} mm`, st / stMax, st <= stMax);

  // Pääraudoituksen vähimmäismäärä ja tankovälit
  const asMin = (bt: number, dd: number) => Math.max((0.26 * fctm) / i.fyk, 0.0013) * bt * dd;
  if (hasPos) { const m = asMin(i.bw, dB); add("asB", "Alapinnan raudoitus vähintään", "EC2 9.2.1.1(1)", `As = ${fi(B.As)} mm²`, `≥ ${fi(m)} mm²`, m / B.As, B.As >= m); }
  if (hasNeg) {
    const ht = Math.min(hf, i.h / 2), bt = i.bw + ((bf - i.bw) * ht) / (i.h / 2); // vetovyöhykkeen keskileveys
    const m = asMin(bt, dT); add("asT", "Yläpinnan raudoitus vähintään", "EC2 9.2.1.1(1)", `As = ${fi(T.As)} mm²`, `≥ ${fi(m)} mm²`, m / T.As, T.As >= m);
  }
  const clr = (b: Bars, phi: number) => ({ c: b.clear, m: Math.max(phi, DG + 3, 20) });
  const cb = clr(B, i.phiB), ct = clr(T, i.phiT);
  add("clear", "Tankojen vapaa väli", "EC2 8.2(2), dg = 16 mm, FI: k2 = 3 mm", `ala ${fi(cb.c)} mm, ylä ${fi(ct.c)} mm`, `≥ ${fi(cb.m)} mm ja ${fi(ct.m)} mm`, null, cb.c >= cb.m && ct.c >= ct.m);

  // Ankkurointi vapaalla tuella (9.2.1.4, 8.4): kaikki alapinnan tangot viedään tuelle
  if (i.system === "simple" || i.system === "propped") {
    const free = [eff.xs.length - 1, ...(i.system === "simple" ? [0] : [])];
    const Vs = Math.max(...free.map((q) => Vabs[q]));
    const cReq = Math.min(2.5, Math.max(1, VEd / perCot));
    const FE = VRdc >= V0 ? Vs / 0.9 : (Vs * cReq) / 2; // al = d ilman leikkausraudoitusta, muuten z·cot θ/2
    const sig = (FE * 1e3) / B.As;
    const fbd = 2.25 * (i.phiB > 32 ? (132 - i.phiB) / 100 : 1) * ((0.7 * fctm) / gc);
    const cd = Math.min(B.clear / 2, i.cover + i.phiS);
    const a2 = Math.min(1, Math.max(0.7, 1 - (0.15 * (cd - i.phiB)) / i.phiB));
    const lb = ((i.phiB / 4) * sig) / fbd;
    const req = Math.max(a2 * lb, 0.3 * lb, 10 * i.phiB, 100);
    add("anch", "Alapinnan ankkurointi vapaalla tuella", "EC2 9.2.1.4, 8.4", `lbd = ${fi(i.lbd)} mm käytettävissä`,
      sig > fyd ? `Vetovoima FE = ${fi(FE)} kN ylittää terästen kestävyyden` : `≥ ${fi(req)} mm, FE = ${fi(FE)} kN`, i.lbd > 0 ? req / i.lbd : Infinity, i.lbd >= req && sig <= fyd);
  }

  // Käyttörajatila
  const wLim = wLimit(i.exposure);
  const side = (s: TSection, b: Bars, phi: number, Mqp: number, Mch: number) => {
    const c = cracked(s, ae), c0 = cracked(s, ES / Ecm), u = uncracked(s, ae);
    const yMax = Math.max(...s.tension.map((l) => l.y));
    const sigS = (M: number) => (ae * M * 1e6 * (yMax - c.x)) / c.I;
    const sigC = (M: number) => (M * 1e6 * c0.x) / c0.I;
    const dd = i.h - b.a;
    const hcef = Math.min(2.5 * (i.h - dd), (i.h - c.x) / 3, i.h / 2);
    const As = b.layers.filter((l) => l.fromFace <= hcef).reduce((t, l) => t + l.n * barA(phi), 0) || b.layers[0].n * barA(phi);
    const rho = As / (i.bw * hcef);
    const cLong = i.cover + i.phiS, ss = sigS(Mqp);
    const sp = b.clear + phi;
    const sr = sp <= 5 * (cLong + phi / 2) ? 3.4 * cLong + (0.425 * 0.8 * 0.5 * phi) / rho : 1.3 * (i.h - c.x); // (7.11), (7.14)
    const de = Math.max((ss - ((0.4 * fctm) / rho) * (1 + (ES / Ecm) * rho)) / ES, (0.6 * ss) / ES); // (7.9), kt = 0,4
    const Mcr = (fctm * u.I) / (i.h - u.x) / 1e6;
    const zeta = Mch > Mcr ? 1 - 0.5 * (Mcr / Mch) ** 2 : 0; // (7.19), β = 0,5
    const shr = { simple: L * L / 8, cantilever: L * L / 2, propped: L * L / 27, fixed: 0 }[i.system] * 1e6;
    const wOf = (I: number) => (eff.D * 1e12) / (EcEff * I), wS = (Ss: number, I: number) => (eps * ae * Math.abs(Ss) * shr) / I; // (7.21)
    const wShrink = zeta * wS(c.Ss, c.I) + (1 - zeta) * wS(u.Ss, u.I);
    return { sigSch: sigS(Mch), sigCch: sigC(Mch), sigCqp: sigC(Mqp), wk: sr * de, sr, Mcr, zeta, w: zeta * wOf(c.I) + (1 - zeta) * wOf(u.I) + wShrink, wShrink };
  };
  const sls = [
    ...(hasPos ? [{ id: "B", n: "alapinta", ...side(pos, B, i.phiB, eff.MqpMax, eff.MchMax) }] : []),
    ...(hasNeg ? [{ id: "T", n: "yläpinta", ...side(neg, T, i.phiT, -eff.MqpMin, -eff.MchMin) }] : []),
  ];
  for (const s of sls) {
    add(`wk${s.id}`, `Halkeamaleveys, ${s.n}`, "EC2 7.3.4, FI: wmax pitkäaikaiselle", `wk = ${fi(s.wk, 2)} mm`, `≤ ${fi(wLim, 1)} mm`, s.wk / wLim, s.wk <= wLim);
    add(`ss${s.id}`, `Teräsjännitys käyttörajatilassa, ${s.n}`, "EC2 7.2(5), FI: k3 = 0,6", `σs = ${fi(s.sigSch)} MPa`, `≤ 0,6·fyk = ${fi(0.6 * i.fyk)} MPa`, s.sigSch / (0.6 * i.fyk), s.sigSch <= 0.6 * i.fyk);
  }
  const sc = Math.max(0, ...sls.map((s) => s.sigCch));
  if (i.exposure.startsWith("XD")) add("sc", "Betonin puristusjännitys käyttörajatilassa", "EC2 7.2(2)", `σc = ${fi(sc, 1)} MPa`, `≤ 0,6·fck = ${fi(0.6 * fck, 1)} MPa`, sc / (0.6 * fck), sc <= 0.6 * fck);
  // Jäykkä pää: varmalla puolella koko palkille käytetään kentän ja tuen jäykkyyksistä pienempää
  const worst = sls.length ? sls.reduce((a, b) => (b.w > a.w ? b : a)) : { w: 0, wShrink: 0, zeta: 0, Mcr: 0 };
  const wAll = i.L / i.deflLimit;
  add("defl", "Taipuma, pitkäaikainen yhdistelmä", "EC2 7.4.3", `w = ${fi(worst.w, 1)} mm`, `≤ L/${fi(i.deflLimit)} = ${fi(wAll, 1)} mm`, worst.w / wAll, worst.w <= wAll);

  // Betonipeite
  const cDur = COVER_DUR[i.exposure] + (i.life100 && !["X0", "XC1"].includes(i.exposure) ? 5 : 0);
  const need = (p: number) => Math.max(p, cDur, 10) + i.dCdev;
  const cReq = Math.max(need(i.phiS), need(Math.max(i.phiB, i.phiT)) - i.phiS);
  add("cover", "Betonipeitteen nimellisarvo", "EC2 4.4.1, FI: taulukko cmin,dur", `cnom = ${fi(i.cover)} mm hakaan`,
    `≥ ${fi(cReq)} mm (cmin,dur ${fi(cDur)} + Δcdev ${fi(i.dCdev)}, tartunta huomioitu)`, null, i.cover >= cReq);

  // Palo
  if (i.fire !== "-") {
    const f = i.fire;
    const parts = [
      ...(hasPos ? [{ n: "ala", b: B, ks: eff.MfiMax / MRdPos / gs }] : []),
      ...(hasNeg ? [{ n: "ylä", b: T, ks: -eff.MfiMin / MRdNeg / gs }] : []),
    ].map((p) => { const t = fireAxis(f, i.bw, p.b.layers.length === 1); return { ...p, req: t === null ? null : t + fireExtra(p.ks) }; });
    const bmin = FIRE_TABLE[f][0][0], ks = Math.max(0, ...parts.map((p) => p.ks));
    add("fire", `Palonkesto ${f}, palo kolmelta sivulta`, "EN 1992-1-2 5.2, 5.6, taulukko 5.5",
      `b = ${fi(i.bw)} mm, ${parts.map((p) => `a = ${fi(p.b.a)} mm (${p.n})`).join(", ")}, teräsjännitys palossa ${fi(ks, 2)}·fyk`,
      i.bw < bmin ? `b ≥ ${bmin} mm` : ks > 1 ? "Raudoitus ei kestä palotilanteen kuormaa" : parts.map((p) => `a ≥ ${fi(Math.ceil(p.req!))} mm (${p.n})`).join(", "), null,
      parts.every((p) => p.req !== null && p.b.a >= p.req && p.ks <= 1));
  }

  if (sls.some((s) => s.sigCqp > 0.45 * fck)) warnings.push("Betonin jännitys pitkäaikaisella yhdistelmällä on yli 0,45·fck: viruma on epälineaarista ja taipuma voi olla laskettua suurempi (EC2 7.2(3)).");
  if (i.system === "cantilever" ? i.L < 1.5 * i.h : i.L < 3 * i.h) warnings.push("Palkki on korkea jänneväliinsä nähden: se on mitoitettava seinämäisenä palkkina, esimerkiksi ristikkomallilla (EC2 5.3.1(3)).");
  if (i.bw > 5 * i.h) warnings.push("Leveys on yli 5 × korkeus: rakenne on mitoitettava laattana (EC2 5.3.1(4)).");
  if (i.h >= 1000) warnings.push("Palkin korkeus on vähintään 1 m: kyljet tarvitsevat lisäksi halkeilua rajoittavan pintaraudoituksen (EC2 7.3.3(3)).");
  if (i.flange) {
    const l0 = { simple: 1, cantilever: 2, propped: 0.85, fixed: 0.7 }[i.system] * i.L;
    if (i.bf > i.bw + 0.4 * l0) warnings.push(`Toimiva leveys on suurempi kuin EC2 5.3.2.1 enintään sallii (bw + 0,4·l0 = ${fi(i.bw + 0.4 * l0)} mm).`);
  }
  if (i.system === "propped" || i.system === "fixed") warnings.push("Jäykkä pää edellyttää, että tukirakenne ottaa tukimomentin vastaan ja yläteräkset ankkuroidaan siihen. Jatkuvan palkin kuormitustapauksia laskuri ei tutki.");
  if (i.system === "simple" && Mneg > 1e-6) warnings.push("Kuormitus nostaa palkkia osalla yhdistelmistä. Tarkista palkin kiinnitys tukiin.");

  const utils = checks.filter((c) => ["mpos", "mneg", "v", "vmax", "wkB", "wkT", "ssB", "ssT", "sc", "defl", "anch"].includes(c.id)).map((c) => c.util ?? 0);
  return {
    errors: [], warnings, checks, effects: eff, bottom: B, top: T, ok: checks.every((c) => c.ok), maxUtil: Math.max(...utils),
    values: {
      fcd, fyd, fctm, Ecm, EcEff, phiInf, eps, dB, dT, AsB: B.As, AsT: T.As, Asw: (Asw * 1000) / i.sS,
      MRdPos, MRdNeg, xPos: rp.x, xNeg: rn.x, VRdc, VRds, VRdMax, VRd, cot, VEd,
      comboPos: eff.comboMax[kMax], comboNeg: eff.comboMin[kMin], xMpos: eff.xs[kMax],
      w: worst.w, wShrink: worst.wShrink, zeta: worst.zeta, Mcr: worst.Mcr,
    },
  };
}

/** Kevein kokeilluista raudoituksista, jolla raudoituksesta riippuvat tarkistukset täyttyvät; strict vaatii myös peitteen, palon ja ankkuroinnin. */
export function suggest(i: BeamInput, strict = false): BeamInput | null {
  if (validate({ ...i, nB: 2, nT: 2, phiB: 10, phiT: 10, phiS: 8, sS: 200 }).length) return null;
  const eff = effectsOf(i);
  const neg = Math.min(...eff.Mmin) < -1e-6, pos = Math.max(...eff.Mmax) > 1e-6;
  const list = (min: number) => [10, 12, 16, 20, 25, 32].filter((p) => p >= min)
    .flatMap((p) => Array.from({ length: 11 }, (_, k) => ({ p, n: k + 2 }))).sort((a, b) => a.n * a.p ** 2 - b.n * b.p ** 2 || a.n - b.n);
  const bottoms = pos ? list(12) : [{ p: 10, n: 2 }, { p: 12, n: 2 }], tops = neg ? list(12) : [{ p: 10, n: 2 }, { p: 12, n: 2 }];
  const spacings = [300, 250, 200, 175, 150, 125, 100, 75];
  const weight = (c: BeamInput) => c.nB * c.phiB ** 2 + c.nT * c.phiT ** 2 + (c.legs * c.phiS ** 2 * (i.h + i.bw / 2)) / c.sS;
  // Peite ja palo riippuvat lähtötiedoista, joita ehdotus ei muuta; ankkurointi vapautetaan vasta, jos muuta ratkaisua ei ole
  for (const free of strict ? [[]] : [["cover", "fire"], ["cover", "fire", "anch"]]) {
    let best: BeamInput | null = null;
    for (const phiS of [8, 10, 12]) {
      let found: BeamInput | null = null;
      for (const b of bottoms) {
        for (const t of tops) {
          const base = { ...i, nB: b.n, phiB: b.p, nT: t.n, phiT: t.p, phiS };
          let skipTop = false;
          for (const sS of spacings) {
            const c = { ...base, sS }, r = designBeam(c, eff);
            if (r.errors.length) { skipTop = true; break; }
            const bad = r.checks.filter((x) => !x.ok && !(free as string[]).includes(x.id)).map((x) => x.id);
            if (!bad.length) { found = c; break; }
            if (bad.some((x) => !["v", "rhow", "sl", "anch"].includes(x))) { skipTop = bad.some((x) => ["mpos", "asB", "wkB", "ssB", "st", "vmax"].includes(x)); break; }
          }
          if (found || skipTop) break;
        }
        if (found) break;
      }
      if (found && (!best || weight(found) < weight(best))) best = found;
    }
    if (best) return best;
  }
  return null;
}

export const DEFAULT_INPUT: BeamInput = {
  system: "simple", L: 6000, bw: 300, h: 500, flange: false, bf: 1200, hf: 200,
  concrete: "C30/37", fyk: 500, reducedGamma: false, exposure: "XC1", life100: false, RH: 50, t0: 28, cement: "N",
  KFI: 1, fire: "R 60", nB: 4, phiB: 20, nT: 2, phiT: 12, useComp: false, phiS: 8, legs: 2, sS: 200,
  cover: 25, dCdev: 10, lbd: 250, deflLimit: 250,
  loads: [
    { name: "Laatta", type: "G", q: 15, P: 0, a: 0 },
    { name: "Hyötykuorma", type: "A", q: 10, P: 0, a: 0 },
  ],
};
