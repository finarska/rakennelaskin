/**
 * Puristetun ja taivutetun terässauvan stabiilius.
 * SFS-EN 1993-1-1 6.3 ja liite B (menetelmä 2) sekä Suomen kansallinen liite.
 * Pienennystekijät χ ja χLT sekä kiepahdusmomentti ovat tiedostossa lib/teras/stability.ts. Yksiköt N ja mm.
 */
import { E_STEEL as E, G_STEEL as G } from "../teras/materials";
import type { Profile } from "../teras/profiles";
import type { Curve } from "../teras/stability";

/**
 * Valssatun I-profiilin nurjahduskäyrät, taulukko 6.2.
 * S460: heikomman suunnan käyrä a eikä a0 (h/b > 1,2, tf ≤ 40) ja b eikä a (FI, luvun γM1 = 1,0 ehto).
 */
export function curvesI(h: number, b: number, tf: number, s460: boolean): { y: Curve; z: Curve } {
  if (h / b > 1.2) {
    if (tf <= 40) return s460 ? { y: "a0", z: "a" } : { y: "a", z: "b" };
    return s460 ? { y: "a", z: "b" } : { y: "b", z: "c" };
  }
  if (tf <= 100) return s460 ? { y: "a", z: "b" } : { y: "b", z: "c" };
  return s460 ? { y: "c", z: "c" } : { y: "d", z: "d" };
}
/** Nurjahduskäyrät y- ja z-akselin ympäri. Putket: kuumamuovattu a (S460 a0), kylmämuovattu c. */
export function bucklingCurves(p: Profile, s460: boolean): { y: Curve; z: Curve } {
  if (p.kind === "I") return curvesI(p.h, p.b, p.tf, s460);
  const c: Curve = p.forming === "cold" ? "c" : s460 ? "a0" : "a";
  return { y: c, z: c };
}

export const ncr = (I: number, l0: number) => (Math.PI ** 2 * E * I) / l0 ** 2;
/** Vääntönurjahdus, kaksoissymmetrinen avoin poikkileikkaus. i0² = (Iy + Iz)/A. */
export const ncrT = (p: { A: number; Iy: number; Iz: number; It: number; Iw: number }, l0: number) =>
  (p.A / (p.Iy + p.Iz)) * (G * p.It + (Math.PI ** 2 * E * p.Iw) / l0 ** 2);

/** Tasaisen momentin kerroin Cm, taulukko B.3. Momenttikuvio on lineaarinen tai siihen lisätään tasainen poikittaiskuorma. */
export function cm(M0: number, M1: number, Ms: number, lateral: boolean): number {
  const [Mh, Mo] = Math.abs(M0) >= Math.abs(M1) ? [M0, M1] : [M1, M0];
  const psi = Mh === 0 ? 1 : Mo / Mh;
  if (!lateral) return Math.max(0.4, 0.6 + 0.4 * psi);
  if (Math.abs(Ms) <= Math.abs(Mh)) {
    if (Mh === 0) return 1;
    const a = Ms / Mh;
    return Math.max(0.4, a >= 0 ? 0.2 + 0.8 * a : psi >= 0 ? 0.1 - 0.8 * a : 0.1 * (1 - psi) - 0.8 * a);
  }
  const a = Mh / Ms;
  return a >= 0 || psi >= 0 ? 0.95 + 0.05 * a : 0.95 + 0.05 * a * (1 + 2 * psi);
}

export interface KInput {
  open: boolean; // I-profiili (muuten putki)
  torsion: boolean; // sauva on herkkä vääntömuodonmuutoksille (taulukko B.2)
  plastic: boolean; // poikkileikkausluokka 1 tai 2
  ly: number; lz: number; // muunnetut hoikkuudet
  ny: number; nz: number; // NEd / (χ·NRk/γM1)
  Cmy: number; Cmz: number; CmLT: number;
  Mz: boolean; // onko taivutusta heikommassa suunnassa
}

/** Yhteisvaikutustekijät, taulukot B.1 ja B.2. */
export function interaction(i: KInput) {
  const { ly, lz, ny, nz, Cmy, Cmz } = i;
  let kyy: number, kzz: number, kyz: number, kzy: number;
  if (i.plastic) {
    kyy = Cmy * (1 + Math.min(Math.max(ly - 0.2, 0), 0.8) * ny);
    kzz = i.open ? Cmz * (1 + Math.min(Math.max(2 * lz - 0.6, 0), 1.4) * nz) : Cmz * (1 + Math.min(Math.max(lz - 0.2, 0), 0.8) * nz);
    kyz = 0.6 * kzz;
    kzy = 0.6 * kyy;
  } else {
    kyy = Cmy * (1 + 0.6 * Math.min(ly, 1) * ny);
    kzz = Cmz * (1 + 0.6 * Math.min(lz, 1) * nz);
    kyz = kzz;
    kzy = 0.8 * kyy;
  }
  if (i.torsion) {
    const t = ((i.plastic ? 0.1 : 0.05) * nz) / (i.CmLT - 0.25);
    kzy = 1 - Math.min(lz, 1) * t;
    if (i.plastic && lz < 0.4) kzy = Math.min(0.6 + lz, kzy);
  } else if (!i.Mz) kzy = 0; // taulukon B.1 huomautus: N ja My
  return { kyy, kyz, kzy, kzz };
}
