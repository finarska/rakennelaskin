/**
 * Betoniseinään kiinnitetty teräsuloke (putki tai I-profiili), jonka päässä on pistekuorma, esimerkiksi betonisokkelin kannatus.
 * SFS-EN 1993-1-1, 1993-1-8, 1992-4 ja SFS-EN 1990 Suomen kansallisine liitteineen.
 * Yksiköt: N, mm, MPa; lähtötiedoissa kuormat kN kannaketta kohti. Momentti on positiivinen, kun yläpinta on vedetty.
 */
import type { Check } from "../seina/design";
import { LOAD_TYPES, ulsCombos, type LoadType } from "../seina/loads";
import { CONCRETES } from "../seina/materials";
import { AS, anchorModes, plateForces, studValues, type AnchorGeometry, type AnchorInput, type PlateForces } from "./anchors";
import { CAST_PLATES, findPlate, plateMin, studOf, tableFactors, type Plate } from "./plates";
import { E_STEEL as E, GAMMA, strength, type Steel } from "../teras/materials";
import { findProfile, makeRHS, type AnySeries, type Profile } from "../teras/profiles";
import { classify, modulus, mRdY, patchRd, vRd } from "../teras/section";
import { canLTB, chi, ltbFactor, mbRd } from "../teras/stability";

export interface LoadLine {
  name: string; type: LoadType;
  F: number; // pystykuorma [kN/kannake], alaspäin +
  H: number; // vaakavoima putken akselilla [kN/kannake], ulospäin +
}

export type ProfileSeries = Exclude<AnySeries, "CHS">;

export interface CantileverInput extends AnchorInput {
  L: number; // seinän pinnasta putken päähän
  d: number; // kuorman keskikohta putken päästä
  ss: number; // kuorman tukipituus putken suunnassa
  series: ProfileSeries; tube: string; flat: boolean; forming: "cold" | "hot"; tubeGrade: Steel; aw: number;
  // kiinnitys: "bolt" = pohjalevy jälkiasennetuin ankkurein, "cast" = betoniin valettu kiinnityslevy, johon profiili hitsataan
  attach: "bolt" | "cast"; ds: number; hefS: number; // tapin halkaisija ja tehollinen syvyys
  castPlate: string; turned: boolean; // luettelon kiinnityslevy; turned = pidempi sivu vaakaan. Mitat asettaa withPlate.
  plateGrade: Steel; hb: number; bb: number; tb: number; s1: number; s2: number;
  concrete: string; hc: number; cTop: number; cBot: number; cSide: number;
  KFI: number; deflLimit: number;
  loads: LoadLine[];
}

const RHO = 78.5e-6; // N/mm³
const GM2 = GAMMA.M2;
const fyOf = (g: Steel, t: number) => strength(g, t).fy;
const fuOf = (g: Steel, t: number, hollow = false) => strength(g, t, hollow).fu;

/** Valittu profiili; flat = suorakaideputki lappeellaan. */
const profileCache = new Map<string, Profile | undefined>();
export function tubeOf(i: Pick<CantileverInput, "series" | "tube" | "flat" | "forming">): Profile | undefined {
  const key = `${i.series}/${i.tube}/${i.flat}/${i.forming}`;
  if (!profileCache.has(key)) {
    const p = findProfile(i.series, i.tube, i.forming);
    profileCache.set(key, p && p.kind === "RHS" && i.flat && p.h !== p.b ? makeRHS(p.b, p.h, p.tw, i.forming) : p);
  }
  return profileCache.get(key);
}
const tubeFy = (i: CantileverInput, T: Profile) => strength(i.tubeGrade, T.tmax, T.kind !== "I").fy;
/** Levyn ulkonema seinän pinnasta: kiinnityslevy on betonin pinnan tasossa. */
const plateOut = (i: CantileverInput) => (i.attach === "cast" ? 0 : i.tb);
/** Ankkurien arvot: tuotteen arvot tai tapin mitoista lasketut. */
export function anchorsOf(i: CantileverInput): AnchorInput & { As: number } {
  if (i.attach === "bolt") return { ...i, cast: false, As: AS[i.da] };
  const p = findPlate(i.castPlate)!, v = studValues(p.d, p.hef, i.cracked, CONCRETES[i.concrete], studOf(p)), k = tableFactors(p, i.denseRebar);
  // Halkeaminen: ccr,sp = 1,5·hef (tekninen ohje: tarkistus jää pois yhdellä tapilla, kun c ≥ 1,5·hef, ja ryhmällä, kun c ≥ 1,8·hef).
  return { ...i, ...v, VRks: v.VRks * k.shear, k8: v.k8 * k.shear, coneFactor: k.cone, ccrSp: 1.5 * p.hef };
}

const plateDims = (p: Plate, turned: boolean) => ({
  hb: turned ? p.B : p.L, bb: turned ? p.L : p.B, tb: p.t, s1: turned ? p.sB : p.sL, s2: turned ? p.sL : p.sB, ds: p.d, hefS: p.hef, plateGrade: "S355" as const,
});
type Axis = Pick<CantileverInput, "s1" | "s2" | "cTop" | "cBot" | "cSide">;
/** Uudet ankkurivälit niin, että ulokkeen akselin paikka betonissa säilyy. */
export const keepAxis = (i: Axis, s1: number, s2: number): Axis => ({ s1, s2, cTop: i.cTop + (i.s1 - s1) / 2, cBot: i.cBot + (i.s1 - s1) / 2, cSide: i.cSide + (i.s2 - s2) / 2 });
/** Vaihtaa kiinnitykseksi luettelon kiinnityslevyn. */
export function withPlate(i: CantileverInput, p: Plate, turned: boolean): CantileverInput {
  const d = plateDims(p, turned && p.B !== p.L);
  return { ...i, ...d, ...keepAxis(i, d.s1, d.s2), attach: "cast", castPlate: p.id, turned: turned && p.B !== p.L };
}
/** Pienin sarjan levy, johon profiili mahtuu hitsinsä kanssa; muuten suurin. */
export function firstPlate(i: CantileverInput, strong: boolean): Plate {
  const T = tubeOf(i), set = CAST_PLATES.filter((p) => p.strong === strong);
  const p = set.find((p) => !T || (p.L >= T.h + 40 && p.B >= T.b + 40)) ?? set[set.length - 1];
  // Samankokoisista syvin, joka mahtuu betoniin.
  return set.filter((q) => q.B === p.B && q.L === p.L && q.hef + studOf(q).th + 20 <= i.hc).pop() ?? p;
}
const fi = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });

/** Hitsin mitoituslujuus fvw.d, EN 1993-1-8 4.5.3.3. */
export function weldStrength(g: Steel, t: number, hollow = false) {
  const bw = g === "S235" ? 0.8 : g === "S275" ? 0.85 : g === "S355" ? 0.9 : 1;
  return fuOf(g, t, hollow) / (Math.sqrt(3) * bw * GM2);
}

/** Omapaino [N] ja sen momentti seinän pinnan suhteen [Nmm]: putki ja pohjalevy. */
export function selfWeight(i: CantileverInput) {
  const o = plateOut(i), tube = tubeOf(i)!.A * (i.L - o) * RHO, plate = i.hb * i.bb * o * RHO; // valettu levy kuuluu seinään
  return { V: tube + plate, M: (tube * (i.L + o)) / 2 + (plate * o) / 2 };
}

/** V ja M seinän pinnassa, Mr pohjalevyn ulkopinnassa, F ja H kuorman kohdalla. */
export interface Actions { F: number; H: number; V: number; M: number; Mr: number }

/** Yhden yhdistelmän voimasuureet. f = kuormarivien kertoimet, g = omapainon kerroin. */
export function actions(i: CantileverInput, f: number[], g: number, sw = selfWeight(i)): Actions {
  let F = 0, H = 0;
  i.loads.forEach((l, k) => { F += f[k] * l.F * 1e3; H += f[k] * l.H * 1e3; });
  const V = F + g * sw.V, M = F * (i.L - i.d) + g * sw.M;
  return { F, H, V, M, Mr: M - V * plateOut(i) };
}

/**
 * I-profiilin uuman pistekuormakestävyys, EN 1993-1-5 luku 6, kuorma vapaan pään lähellä.
 * Putken kylkien puristuskestävyys kuorman kohdalla, EN 1993-1-8 taulukko 7.11 (β = 1): kuorma tulee putken koko leveydeltä.
 * Kuorma jakautuu 2,5·t kumpaankin suuntaan, putken pään puolella enintään päähän asti.
 */
export function wallBearing(i: CantileverInput) {
  const T = tubeOf(i)!, fy = tubeFy(i, T), t = T.tw;
  if (T.kind === "I") return { R: patchRd(T, fy, i.ss, true)!, chi: 1, lam: 0, len: i.ss };
  const lam = (3.46 * (T.h / t - 2)) / (Math.PI * Math.sqrt(E / fy)); // (7.11 alaviite), θ = 90°
  const x = chi(lam, i.forming === "cold" ? "c" : "a");
  const len = i.ss + 2.5 * t + Math.min(2.5 * t, Math.max(0, i.d - i.ss / 2));
  return { R: x * fy * 2 * t * len, chi: x, lam, len };
}

/** Tekstit muotoillaan vasta tulostettaessa, koska haku laskee tuhansia vaihtoehtoja. */
export interface Util { u: number; value: () => string; limit: () => string }

/** Kriittinen kiepahdusmomentti [Nmm]: kuorma ulokkeen päässä, yläpinnan korkeudella. */
const mcrCache = new Map<string, number>();
export function criticalMoment(T: Profile, a: number): number {
  if (!canLTB(T)) return Infinity;
  const key = `${T.series}${T.name}${T.forming}${T.h}/${a}`;
  let v = mcrCache.get(key);
  if (v === undefined) {
    if (mcrCache.size > 2000) mcrCache.clear();
    const P = 1e3;
    v = ltbFactor(T, { M: (s) => P * (a - s), L: a, P: [{ P, s: a, zg: T.h / 2 }], ends: "cantilever" }) * P * a;
    mcrCache.set(key, v);
  }
  return v;
}

type Out = Record<string, Util>;
const kN = (x: number) => fi(x / 1e3, 2), kNm = (x: number) => fi(x / 1e6, 2);
const set = (out: Out, id: string, E: number, R: number, value: () => string, limit: () => string) => { out[id] = { u: E / R, value, limit }; };

/** Profiilin tarkistukset yhdelle yhdistelmälle. */
export function profileUtils(i: CantileverInput, A: Actions): Out {
  const out: Out = {}, T = tubeOf(i)!, fy = tubeFy(i, T), Lt = i.L - plateOut(i);
  // Putki seinän päässä
  {
    const Mr = Math.abs(A.Mr), Vr = Math.abs(A.V), N = Math.abs(A.H);
    const comp = Math.max(0, -A.H), cl = classify(T, fy, { N: comp, My: 1 }).cls;
    const VR = vRd(T, fy), NR = T.A * fy, n = N / NR;
    // Luokka 4: tarkistus merkitään ylittyväksi, koska tehollista poikkileikkausta ei lasketa.
    const M0 = mRdY(T, fy, cl, Vr) ?? 0;
    const aw = Math.min(0.5, (T.A - 2 * T.b * T.tf) / T.A); // 6.2.9.1(5)
    const MR = M0 * (cl <= 2 ? Math.min(1, Math.max(0, 1 - n) / (1 - 0.5 * aw)) : Math.max(0, 1 - n));
    // Ulokkeen nurjahdus puristavalla vaakavoimalla: Lcr = 2·Lt, momentti suurennettuna (6.3.1 ja 5.2.2).
    let amp = 1, x = 1;
    if (comp > 0) {
      const Ncr = (Math.PI ** 2 * E * Math.min(T.Iy, T.Iz)) / (2 * Lt) ** 2, lam = Math.sqrt(NR / Ncr);
      if (lam > 0.2 && N / Ncr > 0.04) { x = chi(lam, T.kind !== "I" && i.forming === "hot" ? "a" : "c"); amp = N < Ncr ? 1 / (1 - N / Ncr) : 1e3; }
    }
    const uM = MR > 0 ? (Mr * amp) / MR : 1e3;
    // Kiepahdus 6.3.2; puristuksen kanssa varovainen lineaarinen yhteisvaikutus.
    const W = modulus(T, cl, "y"), b = W && canLTB(T) ? mbRd(T, W, fy, criticalMoment(T, Lt - i.d)) : null;
    if (b) {
      const uN = comp > 0 ? N / (x * NR) : 0;
      out.ltb = { u: uN + (Mr * amp) / b.MbRd, value: () => `MEd = ${kNm(Mr * amp)} kNm${uN > 0 ? `, NEd = ${kN(N)} kN` : ""}`, limit: () => `Mb,Rd = ${kNm(b.MbRd)} kNm (χLT = ${fi(b.chi, 2)})` };
    }
    const u = x < 1 && M0 > 0 ? N / (x * NR) + (Mr * amp) / M0 : uM;
    out.tubeM = { u: Math.max(u, uM, n), value: () => `MEd = ${kNm(Mr * amp)} kNm, NEd = ${kN(A.H)} kN`, limit: () => `MRd = ${kNm(MR)} kNm` };
    set(out, "tubeV", Vr, VR, () => `VEd = ${kN(Vr)} kN`, () => `VRd = ${kN(VR)} kN`);
  }

  if (A.F > 0) {
    const b = wallBearing(i);
    set(out, "wall", A.F, b.R, () => `FEd = ${kN(A.F)} kN`, () => `FRd = ${kN(b.R)} kN`);
  }

  // Hitsi levyyn: ympärihitsaus viivamallina, leikkaus vain pystyhitseille
  {
    const M = Math.abs(A.Mr), N = Math.abs(A.H), V = Math.abs(A.V), g = weldLines(T);
    const Fz = (z: number) => (M * z) / g.I + N / g.len, F = Math.max(Fz(T.h / 2), Math.hypot(Fz(g.zv), V / g.lv));
    const R = Math.min(weldStrength(i.tubeGrade, T.tmax, T.kind !== "I"), weldStrength(i.plateGrade, i.tb)) * i.aw;
    set(out, "weldBase", F, R, () => `Fw,Ed = ${fi(F)} N/mm`, () => `Fw,Rd = ${fi(R)} N/mm (a = ${fi(i.aw, 1)} mm)`);
  }
  return out;
}

/** Hitsiviivat: pituus, neliömomentti [mm³], pystyhitsien pituus ja niiden ylin korkeus akselista. */
export function weldLines(T: Profile) {
  if (T.kind !== "I") return { len: 2 * (T.b + T.h), I: T.h ** 3 / 6 + (T.b * T.h ** 2) / 2, lv: 2 * T.h, zv: T.h / 2 };
  const inner = T.b - T.tw - 2 * T.r, web = T.h - 2 * T.tf - 2 * T.r, zi = T.h / 2 - T.tf;
  return { len: 2 * T.b + 2 * inner + 2 * web, I: (T.b * T.h ** 2) / 2 + 2 * inner * zi ** 2 + web ** 3 / 6, lv: 2 * web, zv: web / 2 };
}

/** Lyhin etäisyys ankkurista (y, z) profiilin hitsattuun ääriviivaan. */
export function weldDistance(T: Profile, y: number, z: number) {
  const H = T.h / 2, B = T.b / 2, over = (v: number, m: number) => Math.max(0, Math.abs(v) - m);
  const flange = Math.hypot(over(y, B), Math.abs(z) - H), web = Math.hypot(Math.abs(y) - (T.kind === "I" ? 0 : B), over(z, H));
  return Math.min(flange, web);
}

export const betonEcm = (fck: number) => 22000 * ((fck + 8) / 10) ** 0.3;
const forcesOf = (i: CantileverInput, A: Actions) =>
  plateForces(A.H, A.M, { hb: i.hb, bb: i.bb, s1: i.s1, As: anchorsOf(i).As, Ec: betonEcm(CONCRETES[i.concrete]) });

/** Pohjalevyn suurin kimmoinen jännitys [MPa]. Jännitys on verrannollinen arvoon 1/tb². */
export function plateStress(i: CantileverInput, pl: PlateForces) {
  const T = tubeOf(i)!, W = (i.tb * i.tb) / 6, d = i.attach === "cast" ? i.ds : i.da;
  const m = weldDistance(T, i.s2 / 2, i.s1 / 2), beff = Math.min(i.bb, 2 * (2 * m + 2 * d));
  const sT = (Math.max(pl.Ttop, pl.Tbot) * m) / (beff * W);
  // Puristettu ulkonema; I-profiililla myös laippojen väliin jäävä osa tukeutuu vain laippaan ja uumaan.
  const e = Math.max(0, (i.hb - T.h) / 2), inside = T.kind === "I" ? Math.min(Math.max(0, pl.x - e), T.b / 2) : 0;
  const side = Math.max((i.bb - T.b) / 2, inside);
  // Reunan ulkonema: puristus vain vyöhykkeellä x, kolmiojakauma reunasta.
  const mEdge = pl.x < e ? ((pl.sigma * pl.x) / 2) * (e - pl.x / 3) : (pl.sigma * e * e) / 2;
  return Math.max(sT, Math.max(mEdge, (pl.sigma * side * side) / 2) / W);
}

/** Ankkurien, betonin ja levyn tarkistukset yhdelle yhdistelmälle. */
export function fixingUtils(i: CantileverInput, A: Actions, sus: Actions, withPlate = true): Out {
  const out: Out = {};
  // Ankkurit ja pohjalevy
  {
    const fck = CONCRETES[i.concrete], pl = forcesOf(i, A);
    const proxy = (x: Actions) => Math.abs(x.M) / i.s1 + Math.max(0, x.H) / 2;
    const same = Math.sign(sus.M) === Math.sign(A.M);
    const alpha = same && proxy(A) > 0 ? Math.min(1, proxy(sus) / proxy(A)) : 0;
    const modes = anchorModes(pl, A.V, alpha, anchorsOf(i), anchorGeometry(i));
    for (const m of [...modes.tension, ...modes.shear]) set(out, m.id, m.E, m.R, () => `voima ${kN(m.E)} kN`, () => `kestävyys ${kN(m.R)} kN`);
    out.inter = { u: Math.max(modes.interSteel, modes.interConc), value: () => `teräs ${fi(modes.interSteel, 2)}, betoni ${fi(modes.interConc, 2)}`, limit: () => "enintään 1,00" };
    out.bearing = { u: pl.sigma / ((0.85 * fck) / 1.5), value: () => `σc = ${fi(pl.sigma, 1)} MPa`, limit: () => `fcd = ${fi((0.85 * fck) / 1.5, 1)} MPa` };
    // Pohjalevy kimmoisena, jotta jäykän levyn oletus pitää (EN 1992-4 6.2.1)
    if (withPlate) {
      const fyb = fyOf(i.plateGrade, i.tb), sig = plateStress(i, pl);
      set(out, "basePlate", sig, fyb, () => `σ = ${fi(sig)} MPa`, () => `fy = ${fi(fyb)} MPa`);
    }
  }
  return out;
}

export const anchorGeometry = (i: CantileverInput): AnchorGeometry =>
  ({ s1: i.s1, s2: i.s2, cTop: i.cTop, cBot: i.cBot, cSide: i.cSide, h: i.hc, fck: CONCRETES[i.concrete] });

/** Putken pään taipuma [mm] ominaiskuormalla F [kN]; self = omapaino mukana. Kiinnitys on jäykkä. */
export function deflection(i: CantileverInput, F: number, self: boolean) {
  const T = tubeOf(i)!, L = i.L - plateOut(i), a = L - i.d, EI = E * T.Iy, P = F * 1e3;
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
  ["tubeM", "Profiilin taivutus ja normaalivoima seinän päässä", "EN 1993-1-1, 6.2.5, 6.2.8, 6.2.9 ja 6.3.1"],
  ["ltb", "Profiilin kiepahdus", "EN 1993-1-1, 6.3.2"],
  ["tubeV", "Profiilin leikkaus", "EN 1993-1-1, 6.2.6"],
  ["wall", "Putken kylkien puristus kuorman kohdalla", "EN 1993-1-8, taulukko 7.11"],
  ["weldBase", "Profiilin hitsi levyyn", "EN 1993-1-8, 4.5.3.3"],
  ["steelN", "Ankkurin teräs, veto", "EN 1992-4, 7.2.1.3"],
  ["pull", "Ankkurin ulosveto", "EN 1992-4, 7.2.1.5"],
  ["bond", "Tartunta ja betonikartio, veto", "EN 1992-4, 7.2.1.6"],
  ["cone", "Betonikartion murtuminen", "EN 1992-4, 7.2.1.4"],
  ["split", "Betonin halkeaminen", "EN 1992-4, 7.2.1.7"],
  ["steelV", "Ankkurin teräs, leikkaus", "EN 1992-4, 7.2.2.3"],
  ["pry", "Betonin vipumurto (pry-out)", "EN 1992-4, 7.2.2.4"],
  ["edge", "Betonin reunan murtuminen kuorman suunnassa", "EN 1992-4, 7.2.2.5"],
  ["side", "Betonin sivureunan murtuminen", "EN 1992-4, 7.2.2.5"],
  ["inter", "Ankkurien veto ja leikkaus yhdessä", "EN 1992-4, 7.2.3"],
  ["bearing", "Betonin puristus pohjalevyn alla", "EN 1992-1-1, 3.1.6"],
  ["basePlate", "Pohjalevyn taivutus, kimmoinen", "EN 1992-4, 6.2.1"],
];

export interface CantileverResult {
  errors: string[]; warnings: string[]; ok: boolean; maxUtil: number; checks: Check[];
  values: {
    A: Actions; combo: string; plate: PlateForces; cls: number; self: number;
    mass: number; // profiili, levy ja tapit [kg]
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
  if (!T) return ["Valitse profiili luettelosta."];
  range(i.L, 60, 2000, "Ulokkeen pituuden (mm)"); range(i.d, 0, 1900, "Kuorman etäisyyden ulokkeen päästä (mm)"); range(i.ss, 10, 1000, "Kuorman tukipituuden (mm)");
  range(i.aw, 3, 15, "Profiilin hitsin a-mitan (mm)");
  range(i.hb, 80, 1000, "Pohjalevyn korkeuden (mm)"); range(i.bb, 80, 1000, "Pohjalevyn leveyden (mm)"); range(i.tb, 6, 60, "Pohjalevyn paksuuden (mm)");
  range(i.s1, 40, 900, "Ankkuririvien välin (mm)"); range(i.s2, 40, 900, "Ankkurien vaakavälin (mm)");
  range(i.hc, 80, 1000, "Betonin paksuuden (mm)");
  range(i.cTop, 30, 1e5, "Ylärivin reunaetäisyyden (mm)"); range(i.cBot, 30, 1e5, "Alarivin reunaetäisyyden (mm)"); range(i.cSide, 30, 1e5, "Sivureunan etäisyyden (mm)");
  if (i.attach === "cast") {
    const p = findPlate(i.castPlate);
    if (!p || Object.entries(plateDims(p, i.turned)).some(([k, x]) => i[k as keyof CantileverInput] !== x)) return ["Valitse kiinnityslevy luettelosta."];
  } else {
    range(i.hef, 40, 500, "Ankkurin tehollisen syvyyden hef (mm)");
    range(i.NRks, 1, 1000, "Ankkurin NRk,s:n (kN)"); range(i.VRks, 1, 1000, "Ankkurin VRk,s:n (kN)");
    if (i.anchor === "mek") range(i.NRkp, 0.5, 500, "Ankkurin NRk,p:n (kN)");
    else { range(i.tauRk, 1, 40, "Tartuntalujuuden τRk (MPa)"); range(i.tauUcr, 1, 40, "Tartuntalujuuden τRk,ucr (MPa)"); range(i.psi0sus, 0, 1, "Kertoimen ψ0sus"); }
    range(i.k8, 1, 2, "Kertoimen k8"); range(i.gInst, 1, 1.4, "Osavarmuusluvun γinst");
    range(i.gMsN, 1, 3, "Osavarmuusluvun γMs,N"); range(i.gMsV, 1, 3, "Osavarmuusluvun γMs,V");
    range(i.hmin, 50, 1000, "Ankkurin hmin:n (mm)"); range(i.cmin, 20, 1000, "Ankkurin cmin:n (mm)"); range(i.smin, 20, 1000, "Ankkurin smin:n (mm)");
  }
  if (!i.cracked && i.attach === "bolt") range(i.ccrSp, 20, 2000, "Ankkurin ccr,sp:n (mm)");
  if (i.loads.length > 8) e.push("Kuormarivejä voi olla enintään 8.");
  for (const l of i.loads) {
    if (![l.F, l.H].every(Number.isFinite)) e.push(`Kuormarivillä "${l.name}" on virheellinen luku.`);
  }
  if (e.length) return e;
  if (i.L - plateOut(i) < 30) e.push("Profiilille ei jää pituutta: suurenna ulokkeen pituutta tai ohenna pohjalevyä.");
  else if (i.L - i.d - i.ss / 2 < plateOut(i) || i.ss > i.L - plateOut(i)) e.push("Kuorma osuu pohjalevyyn tai seinään: pienennä kuorman etäisyyttä ulokkeen päästä tai tukipituutta.");
  if (T.b > i.bb || T.h > i.hb) e.push("Profiili ei mahdu levylle.");
  const dia = i.attach === "cast" ? i.ds : i.da;
  if (i.s1 + 2.4 * dia > i.hb || i.s2 + 2.4 * dia > i.bb) e.push("Ankkurit ovat liian lähellä levyn reunaa.");
  if (i.attach === "bolt" && Math.max((i.s1 - T.h) / 2, (i.s2 - T.b) / 2) < 1.2 * i.da + 1.2 * i.aw) e.push("Ankkurin mutteri osuu profiiliin tai sen hitsiin: suurenna ankkuriväliä.");
  return e;
}

export interface Case { f: number[]; g: number; label: string }

/** Murtorajatilan yhdistelmät, joista samat kuormat antavat toistot on poistettu. */
export function casesOf(i: Pick<CantileverInput, "loads" | "KFI">): Case[] {
  const seen = new Set<string>(), out: Case[] = [];
  for (const c of ulsCombos(i.loads, i.KFI)) {
    const s = (k: "F" | "H", q: boolean) => i.loads.reduce((t, l, n) => t + c.f[n] * l[k] * (q && l.type !== "G" ? LOAD_TYPES[l.type].psi2 : 1), 0).toPrecision(9);
    const key = [s("F", false), s("H", false), s("F", true), s("H", true), c.gSelf].join();
    if (!seen.has(key)) { seen.add(key); out.push({ f: c.f, g: c.gSelf, label: c.label }); }
  }
  return out;
}
/** Yhdistelmän voimasuureet ja niiden pitkäaikainen osuus. */
export function caseActions(i: CantileverInput, c: Case, sw = selfWeight(i)) {
  return { A: actions(i, c.f, c.g, sw), sus: actions(i, c.f.map((f, k) => f * (i.loads[k].type === "G" ? 1 : LOAD_TYPES[i.loads[k].type].psi2)), c.g, sw) };
}

/** Vähimmäismitat: jälkiasennetulla ankkurilla tuotteen arvot, kiinnityslevyllä teknisen ohjeen cmin = smin ja hmin = hef + th + 20 mm sekä c ≥ 0,5·hef. */
export function minimums(i: CantileverInput) {
  if (i.attach === "bolt") return { h: i.hmin, c: i.cmin, s: i.smin };
  const p = findPlate(i.castPlate)!, c = plateMin(p);
  return { h: p.hef + studOf(p).th + 20, c: Math.max(c, 0.5 * p.hef), s: c };
}

export function design(i: CantileverInput): CantileverResult {
  const errors = validate(i);
  if (errors.length) return { errors, warnings: [], ok: false, maxUtil: 0, checks: [], values: null };
  const T = tubeOf(i)!, sw = selfWeight(i), worst: Record<string, Util> = {}, cast = i.attach === "cast";
  let gov: { A: Actions; combo: string } | null = null, Hmin = 0;
  for (const c of casesOf(i)) {
    const { A, sus } = caseActions(i, c, sw);
    for (const [id, u] of Object.entries({ ...profileUtils(i, A), ...fixingUtils(i, A, sus) })) if (!worst[id] || u.u > worst[id].u) worst[id] = u;
    if (!gov || Math.abs(A.M) > Math.abs(gov.A.M)) gov = { A, combo: c.label };
    Hmin = Math.min(Hmin, A.H);
  }
  const checks: Check[] = TITLES.filter(([id]) => worst[id]).map(([id, title, clause]) => {
    const w = worst[id];
    if (id === "wall" && T.kind === "I") { title = "Uuman kestävyys kuorman kohdalla"; clause = "EN 1993-1-5, luku 6"; }
    if (cast) title = title.replace("Ankkurin", "Tapin").replace("Ankkurien", "Tappien").replace("pohjalevyn", "kiinnityslevyn").replace("Pohjalevyn", "Kiinnityslevyn");
    return { id, title, clause, value: w.value(), limit: w.limit(), util: w.u, ok: w.u <= 1 + 1e-9 };
  });
  const defl = slsDeflection(i), limit = i.L / i.deflLimit;
  checks.push({
    id: "defl", title: "Ulokkeen pään taipuma", clause: "EN 1990, ominaisyhdistelmä", value: `${fi(Math.abs(defl), 2)} mm${defl < 0 ? " ylöspäin" : ""}`,
    limit: `raja ${fi(limit, 2)} mm`, util: Math.abs(defl) / limit, ok: Math.abs(defl) <= limit + 1e-9,
  });
  const c = Math.min(i.cTop, i.cBot, i.cSide), min = minimums(i), geo = i.hc >= min.h && c >= min.c && Math.min(i.s1, i.s2) >= min.s;
  checks.push({
    id: "geo", title: cast ? "Tapin vähimmäismitat" : "Ankkurin vähimmäismitat", clause: cast ? "Valmistajan tekninen ohje" : "Tuotteen ETA", util: null, ok: geo,
    value: `h = ${fi(i.hc)}, c = ${fi(c)}, s = ${fi(Math.min(i.s1, i.s2))} mm`, limit: `vähintään ${fi(min.h)}, ${fi(min.c)} ja ${fi(min.s)} mm`,
  });
  const warnings: string[] = [];
  const maxUtil = Math.max(...checks.map((x) => x.util ?? 0));
  const plate = forcesOf(i, gov!.A);
  const fy = tubeFy(i, T), cls = classify(T, fy, { N: Math.max(0, -Hmin), My: 1 }).cls;
  if (cls === 4) warnings.push("Profiili kuuluu poikkileikkausluokkaan 4, jota laskuri ei mitoita. Valitse paksumpi seinämä.");
  return {
    errors, warnings, checks, maxUtil, ok: checks.every((x) => x.ok),
    values: {
      A: gov!.A, combo: gov!.combo, plate, cls, self: sw.V, mass: steelMass(i), defl, limit,
      Fk: i.loads.reduce((t, l) => t + l.F, 0), Hk: i.loads.reduce((t, l) => t + l.H, 0),
    },
  };
}

/** Teräksen massa [kg]: profiili, levy ja kiinnityslevyn tapit. */
export function steelMass(i: CantileverInput) {
  const studs = i.attach === "cast" ? (4 * Math.PI * i.ds ** 2 * Math.max(0, i.hefS - i.tb)) / 4 : 0;
  return (tubeOf(i)!.A * (i.L - plateOut(i)) + i.hb * i.bb * i.tb + studs) * 7.85e-6;
}

/** Esimerkki. Kuormat, putken koko ja ankkurin arvot ovat oletuksia. */
export const DEFAULT_INPUT: CantileverInput = {
  L: 260, d: 0, ss: 80, series: "SHS", tube: "100x100x5", flat: false, forming: "cold", tubeGrade: "S355", aw: 4,
  attach: "bolt", ds: 16, hefS: 157, castPlate: "200x200-162", turned: false,
  plateGrade: "S355", hb: 200, bb: 200, tb: 15, s1: 140, s2: 140,
  concrete: "C25/30", hc: 180, cTop: 85, cBot: 125, cSide: 1000,
  anchor: "mek", da: 12, hef: 70, NRks: 40, VRks: 25, NRkp: 12, tauRk: 7, tauUcr: 12, psi0sus: 0.6, k8: 2, gInst: 1, gMsN: 1.5, gMsV: 1.25,
  cracked: true, denseRebar: false, ccrSp: 140, hmin: 140, cmin: 70, smin: 70,
  KFI: 1, deflLimit: 200,
  loads: [{ name: "Betonisokkeli", type: "G", F: 5, H: 0 }],
};
