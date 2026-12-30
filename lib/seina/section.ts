/**
 * Poikkileikkauksen N–M-kestävyys, SFS-EN 1992-1-1 kohta 6.1.
 * Betonille suorakaiteen muotoinen jännitysjakauma (3.1.7(3)), λ = 0,8 ja η = 1,0 (fck ≤ 50 MPa).
 * Teräs kimmoinen–ideaaliplastinen. Yksiköt sisäisesti N, mm; puristus positiivinen.
 */
import { EPS_C3, EPS_CU3, ES } from "./materials";

export interface Section {
  b: number; // mm
  h: number; // mm
  fcd: number; // MPa
  fyd: number; // MPa
  /** Raudoituskerrokset: y = etäisyys puristetusta reunasta [mm], As [mm²]. Symmetrinen. */
  layers: { y: number; As: number }[];
  /** Pyöreä poikkileikkaus, halkaisija h (b ei vaikuta). */
  round?: boolean;
}

/** Puristettu ympyrän segmentti, korkeus a: voima ja momentti. Lujuus 0,9·fcd, koska leveys kapenee reunaa kohti (3.1.7(3)). */
function segment(s: Section, a: number) {
  const R = s.h / 2, t = Math.acos(Math.max(-1, 1 - a / R)), f = 0.9 * s.fcd;
  return { N: f * R * R * (t - Math.sin(t) * Math.cos(t)), M: (f * 2 * (R * Math.sin(t)) ** 3) / 3, f };
}

/** Voimasuureet neutraaliakselin syvyydellä x. */
export function forces(s: Section, x: number): { N: number; M: number } {
  const a = Math.min(0.8 * x, s.h);
  const c = s.round ? segment(s, a) : { N: s.b * a * s.fcd, M: s.b * a * s.fcd * (s.h / 2 - a / 2), f: s.fcd };
  let N = c.N;
  let M = c.M;
  const yC = (1 - EPS_C3 / EPS_CU3) * s.h; // kiertopiste, kun koko poikkileikkaus on puristettu (kuva 6.1)
  for (const l of s.layers) {
    const eps = x <= s.h ? (EPS_CU3 * (x - l.y)) / x : (EPS_C3 * (x - l.y)) / (x - yC);
    let sig = Math.max(-s.fyd, Math.min(s.fyd, ES * eps));
    if (l.y < a) sig -= c.f; // teräksen syrjäyttämä betoni
    N += sig * l.As;
    M += sig * l.As * (s.h / 2 - l.y);
  }
  return { N, M };
}

export function nRdMax(s: Section): number {
  return forces(s, 1e9 * s.h).N;
}
export function nRdMin(s: Section): number {
  return -s.layers.reduce((t, l) => t + l.As, 0) * s.fyd;
}

/** Momenttikestävyys annetulla normaalivoimalla [Nmm]; null, jos N on kestävyysalueen ulkopuolella. */
export function mRd(s: Section, N: number): number | null {
  if (N >= nRdMax(s) || N <= nRdMin(s)) return null;
  let lo = Math.log(1e-6 * s.h), hi = Math.log(1e6 * s.h); // N(x) kasvaa x:n mukana
  for (let i = 0; i < 70; i++) {
    const mid = (lo + hi) / 2;
    if (forces(s, Math.exp(mid)).N < N) lo = mid;
    else hi = mid;
  }
  // alaraja: N(x) ≤ N, jolloin epäjatkuvuuskohdassakaan kestävyyttä ei yliarvioida merkittävästi
  return Math.max(0, forces(s, Math.exp(lo)).M);
}

/** Yhteisvaikutuskäyrän pisteet (kN, kNm). */
export function interactionCurve(s: Section, n = 80): { N: number; M: number }[] {
  const max = nRdMax(s), min = nRdMin(s);
  const pts = [{ N: min / 1e3, M: 0 }];
  for (let i = 1; i < n; i++) {
    const N = min + ((max - min) * i) / n;
    pts.push({ N: N / 1e3, M: (mRd(s, N) ?? 0) / 1e6 });
  }
  pts.push({ N: max / 1e3, M: (mRd(s, max * (1 - 1e-6)) ?? 0) / 1e6 }, { N: max / 1e3, M: 0 });
  return pts;
}
