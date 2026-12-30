/** Poikkileikkausluokat (EN 1993-1-1 taulukko 5.2) ja poikkileikkauksen kestävyydet (6.2). Voimat N, momentit Nmm. */
import { E_STEEL, epsilon, GAMMA } from "./materials";
import type { Profile } from "./profiles";

export type SectionClass = 1 | 2 | 3 | 4;
export interface Part { name: "uuma" | "laippa" | "seinämä"; ct: number; limits: [number, number, number]; cls: SectionClass }

/** Mitoitusrasitus luokitusta varten. N > 0 = puristus [N]; momenteista vain itseisarvo ja nollasta poikkeaminen vaikuttavat. */
export interface Action { N?: number; My?: number; Mz?: number }

const part = (name: Part["name"], ct: number, limits: [number, number, number]): Part =>
  ({ name, ct, limits, cls: ct <= limits[0] ? 1 : ct <= limits[1] ? 2 : ct <= limits[2] ? 3 : 4 });

const NONE: [number, number, number] = [Infinity, Infinity, Infinity];

/** Kahdelta reunalta tuettu osa, jonka oman tason suuntainen taivutus ja normaalivoima rasittavat. */
function internal(e: number, bend: boolean, N: number, nWeb: number, nTot: number): [number, number, number] {
  if (!bend) return N > 0 ? [33 * e, 38 * e, 42 * e] : NONE;
  const a = Math.min(1, 0.5 * (1 + N / nWeb)); // puristusvyöhykkeen osuus plastisessa jakaumassa
  const psi = Math.min(1, (2 * N) / nTot - 1); // reunajännitysten suhde kimmoisessa jakaumassa
  if (a <= 0 || psi <= -40) return NONE;
  const l12: [number, number] = a > 0.5 ? [(396 * e) / (13 * a - 1), (456 * e) / (13 * a - 1)] : [(36 * e) / a, (41.5 * e) / a];
  const l3 = psi > -1 ? (42 * e) / (0.67 + 0.33 * psi) : 62 * e * (1 - psi) * Math.sqrt(-psi);
  return [l12[0], l12[1], Math.max(l3, l12[1])];
}

/**
 * Poikkileikkausluokka. Pelkkä puristus: { N }, pelkkä taivutus: { My } tai { Mz }.
 * Uuman α ja ψ lasketaan annetulla N:llä (plastinen ja kimmoinen jakauma), joten anna mitoitusarvo.
 * I-profiilin laippa ja putken vinossa taivutuksessa kaikki seinämät luokitellaan varmalla puolella tasaisen puristuksen mukaan.
 */
export function classify(p: Profile, fy: number, a: Action): { cls: SectionClass; parts: Part[] } {
  const e = epsilon(fy), N = a.N ?? 0, my = !!a.My, mz = !!a.Mz, nTot = p.A * fy;
  const parts: Part[] = [];
  if (p.kind === "CHS") {
    if (N > 0 || my || mz) parts.push(part("seinämä", p.h / p.tw, [50 * e * e, 70 * e * e, 90 * e * e]));
  } else if (p.kind === "I") {
    const cf = (p.b - p.tw - 2 * p.r) / 2, cw = p.h - 2 * p.tf - 2 * p.r;
    if (N > 0 || my || mz) parts.push(part("laippa", cf / p.tf, [9 * e, 10 * e, 14 * e]));
    parts.push(part("uuma", cw / p.tw, internal(e, my, N, cw * p.tw * fy, nTot)));
  } else {
    const t = p.tw, ch = p.h - 3 * t, cb = p.b - 3 * t;
    const comp: [number, number, number] = [33 * e, 38 * e, 42 * e];
    // seinämä h: My taivuttaa sitä omassa tasossaan, Mz puristaa sen tasaisesti
    parts.push(part("uuma", ch / t, mz ? comp : internal(e, my, N, 2 * ch * t * fy, nTot)));
    parts.push(part("laippa", cb / t, my ? comp : internal(e, mz, N, 2 * cb * t * fy, nTot)));
  }
  return { cls: Math.max(1, ...parts.map((x) => x.cls)) as SectionClass, parts };
}

/** Tehollinen ala tasaisessa puristuksessa, luokka 4 (EN 1993-1-5, 4.4). Luokissa 1–3 palauttaa A:n. CHS luokka 4: null (EN 1993-1-6). */
export function effectiveArea(p: Profile, fy: number): number | null {
  const c = classify(p, fy, { N: 1 }), e = epsilon(fy);
  if (c.cls < 4) return p.A;
  if (p.kind === "CHS") return null;
  let A = p.A;
  for (const x of c.parts) if (x.cls === 4) {
    const out = p.kind === "I" && x.name === "laippa";
    const l = x.ct / (28.4 * e * Math.sqrt(out ? 0.43 : 4));
    const rho = Math.min(1, out ? (l - 0.188) / l ** 2 : (l - 0.22) / l ** 2); // (4.3) ja (4.2), ψ = 1
    const t = x.name === "uuma" ? p.tw : p.tf, n = p.kind === "RHS" ? 2 : out ? 4 : 1;
    A -= n * (1 - rho) * x.ct * t * t;
  }
  return A;
}

/** Taivutuskestävyyteen käytettävä taivutusvastus luokan mukaan. Luokalle 4 null. */
export function modulus(p: Profile, cls: SectionClass, axis: "y" | "z"): number | null {
  if (cls === 4) return null;
  return axis === "y" ? (cls === 3 ? p.Wely : p.Wply) : cls === 3 ? p.Welz : p.Wplz;
}

/** Plastinen leikkauskestävyys (6.18) [N]. z = pystykuorma, y = vaakakuorma. */
export const vPlRd = (p: Profile, fy: number, axis: "y" | "z") => ((axis === "z" ? p.Avz : p.Avy) * fy) / Math.sqrt(3) / GAMMA.M0;

/** Uuman leikkauslommahduskestävyys jäykistämättömänä (EN 1993-1-5, 5.2–5.3, η = 1,0, ei-jäykkä pääty) [N]; null, jos tarkistusta ei tarvita. */
export function vBwRd(p: Profile, fy: number): number | null {
  if (p.kind === "CHS") return null;
  const e = epsilon(fy), hw = p.kind === "I" ? p.h - 2 * p.tf : p.h - 3 * p.tw, n = p.kind === "I" ? 1 : 2;
  if (hw / p.tw <= 72 * e) return null;
  const l = hw / (86.4 * p.tw * e);
  return (Math.min(1, 0.83 / l) * n * hw * p.tw * fy) / Math.sqrt(3) / GAMMA.M1;
}

/** Leikkauskestävyys pystykuormalle, lommahdus huomioituna [N]. */
export const vRd = (p: Profile, fy: number) => Math.min(vPlRd(p, fy, "z"), vBwRd(p, fy) ?? Infinity);

/** Taivutuskestävyys y-akselin ympäri, leikkauksen vaikutus 6.2.8 [Nmm]. Luokka 4: null. */
export function mRdY(p: Profile, fy: number, cls: SectionClass, V = 0): number | null {
  const W = modulus(p, cls, "y");
  if (W === null) return null;
  const vpl = vPlRd(p, fy, "z"), M = (W * fy) / GAMMA.M0;
  if (Math.abs(V) <= 0.5 * vpl) return M;
  const rho = Math.min(1, ((2 * Math.abs(V)) / vpl - 1) ** 2);
  if (p.kind === "I") {
    const Aw = (p.h - 2 * p.tf) * p.tw;
    return Math.min(M, ((p.Wply - (rho * Aw * Aw) / (4 * p.tw)) * fy) / GAMMA.M0); // (6.30)
  }
  return M * (1 - rho); // varmalla puolella: koko poikkileikkauksen lujuutta pienennetään
}

/** Uuman kestävyys pistemäiselle kuormalle ilman jäykisteitä (EN 1993-1-5 luku 6) [N]. end = tuki palkin päässä, muuten kuorma kentässä. */
export function patchRd(p: Profile, fy: number, ss: number, end: boolean): number | null {
  if (p.kind !== "I") return null;
  const hw = p.h - 2 * p.tf, { tw, tf } = p, s = Math.min(ss, hw);
  const kF = end ? Math.min(6, 2 + (6 * s) / hw) : 6;
  const Fcr = (0.9 * kF * E_STEEL * tw ** 3) / hw;
  const m1 = p.b / tw;
  const run = (m2: number) => {
    let ly = s + 2 * tf * (1 + Math.sqrt(m1 + m2));
    if (end) {
      const le = Math.min((kF * E_STEEL * tw * tw) / (2 * fy * hw), s);
      ly = Math.min(ly, le + tf * Math.sqrt(m1 / 2 + (le / tf) ** 2 + m2), le + tf * Math.sqrt(m1 + m2));
    }
    const l = Math.sqrt((ly * tw * fy) / Fcr);
    return { l, F: (Math.min(1, 0.5 / l) * ly * tw * fy) / GAMMA.M1 };
  };
  const a = run(0.02 * (hw / tf) ** 2);
  return a.l > 0.5 ? a.F : run(0).F;
}
