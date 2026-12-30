/** Teräksen lämpötila ja lujuus palossa, SFS-EN 1993-1-2. Lämpötilat °C. */
import { epsilon } from "./materials";
import type { Profile } from "./profiles";

const TH = [20, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200];
const KY = [1, 1, 1, 1, 1, 0.78, 0.47, 0.23, 0.11, 0.06, 0.04, 0.02, 0];
const KE = [1, 1, 0.9, 0.8, 0.7, 0.6, 0.31, 0.13, 0.09, 0.0675, 0.045, 0.0225, 0];
const KP02 = [1, 1, 0.89, 0.78, 0.65, 0.53, 0.3, 0.13, 0.07, 0.05, 0.03, 0.02, 0]; // taulukko E.1, luokka 4
const lerp = (ys: number[], t: number) => {
  const k = Math.min(TH.length - 2, Math.max(0, TH.findIndex((x) => x >= t) - 1));
  return ys[k] + ((ys[k + 1] - ys[k]) * (Math.min(1200, Math.max(20, t)) - TH[k])) / (TH[k + 1] - TH[k]);
};
/** Taulukko 3.1: myötölujuuden ja kimmokertoimen pienennyskertoimet. */
export const kyT = (t: number) => lerp(KY, t);
export const kET = (t: number) => lerp(KE, t);
/** 0,2-rajan pienennyskerroin poikkileikkausluokassa 4. */
export const kp02T = (t: number) => lerp(KP02, t);

/** Stabiiliuden pienennystekijä palossa (4.6)/(4.15); lambda = hoikkuus huoneenlämpötilassa. */
export function chiFi(lambda: number, fy: number, t: number): number {
  const l = lambda * Math.sqrt(kyT(t) / Math.max(1e-9, kET(t))), f = 0.5 * (1 + 0.65 * epsilon(fy) * l + l * l);
  return Math.min(1, 1 / (f + Math.sqrt(Math.max(0, f * f - l * l))));
}

/** Suojaamattoman profiilin poikkileikkaustekijä Am/V [1/m] ja varjostuskerroin ksh. sides 3 = yläpinta suojassa laatan alla. */
export function sectionFactor(p: Profile, sides: 3 | 4): { AmV: number; ksh: number } {
  if (p.kind === "CHS") return { AmV: ((Math.PI * p.h) / p.A) * 1e3, ksh: 1 }; // aina joka puolelta
  const top = sides === 3 ? p.b : 0;
  const box = 2 * (p.h + p.b) - top;
  const per = p.kind === "I" ? 2 * p.h + 4 * p.b - 2 * p.tw - (8 - 2 * Math.PI) * p.r - top : box - (8 - 2 * Math.PI) * p.r * (sides === 3 ? 0.5 : 1);
  return { AmV: (per / p.A) * 1e3, ksh: p.kind === "I" ? Math.min(1, (0.9 * box) / per) : 1 };
}

function specificHeat(t: number) {
  if (t < 600) return 425 + 0.773 * t - 1.69e-3 * t * t + 2.22e-6 * t ** 3;
  if (t < 735) return 666 + 13002 / (738 - t);
  if (t < 900) return 545 + 17820 / (t - 731);
  return 650;
}

/** Suojaamattoman teräksen lämpötila standardipalossa ajan min [min] kuluttua (4.25). */
export function unprotectedTemp(AmV: number, ksh: number, min: number): number {
  let t = 20;
  const dt = 5;
  for (let s = dt / 2; s < min * 60; s += dt) {
    const g = 20 + 345 * Math.log10((8 * s) / 60 + 1);
    const h = 25 * (g - t) + 0.7 * 5.67e-8 * ((g + 273) ** 4 - (t + 273) ** 4);
    t += ((ksh * AmV) / (specificHeat(t) * 7850)) * h * dt;
  }
  return t;
}

/** Aika [min], jossa suojaamaton teräs saavuttaa lämpötilan crit; enintään 240. */
export function unprotectedTime(crit: number, AmV: number, ksh: number): number {
  let lo = 0, hi = 240;
  if (unprotectedTemp(AmV, ksh, hi) < crit) return hi;
  for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (unprotectedTemp(AmV, ksh, m) < crit) lo = m; else hi = m; }
  return lo;
}
