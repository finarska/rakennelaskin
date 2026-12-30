/** Nurjahdus- ja kiepahduskäyrät, SFS-EN 1993-1-1 6.3.1 ja 6.3.2 sekä Suomen kansallinen liite. */
import { E_STEEL, G_STEEL, GAMMA } from "./materials";
import type { Profile } from "./profiles";

export type Curve = "a0" | "a" | "b" | "c" | "d";
export const ALPHA: Record<Curve, number> = { a0: 0.13, a: 0.21, b: 0.34, c: 0.49, d: 0.76 }; // taulukot 6.1 ja 6.3

/** Nurjahduksen pienennystekijä χ (6.49). */
export function chi(lambda: number, curve: Curve): number {
  if (lambda <= 0.2) return 1;
  const f = 0.5 * (1 + ALPHA[curve] * (lambda - 0.2) + lambda ** 2);
  return Math.min(1, 1 / (f + Math.sqrt(f * f - lambda * lambda)));
}

/** Kiepahduskäyrä ja sen vakiot, 6.3.2.3 (FI). Kun h/b ≥ 3,1, käytetään yleistä menettelyä 6.3.2.2. */
export function ltbCurve(p: Profile): { curve: Curve; l0: number; beta: number } {
  const hb = p.h / p.b, cold = p.forming === "cold";
  if (hb < 3.1) return { curve: cold ? (hb <= 2 ? "c" : "d") : hb <= 2 ? "b" : "c", l0: cold ? 0.2 : 0.4, beta: cold ? 1 : 0.75 };
  return { curve: p.kind === "I" ? "b" : "d", l0: 0.2, beta: 1 }; // taulukko 6.4: valssattu I, h/b > 2: b; muut: d
}

/** Kiepahduksen pienennystekijä χLT (6.56/6.57). FI: muunnoskerroin f = 1,0. */
export function chiLT(p: Profile, lambda: number): number {
  const { curve, l0, beta } = ltbCurve(p);
  if (lambda <= l0) return 1;
  const f = 0.5 * (1 + ALPHA[curve] * (lambda - l0) + beta * lambda ** 2);
  return Math.min(1, 1 / lambda ** 2, 1 / (f + Math.sqrt(f * f - beta * lambda * lambda)));
}

/** Neliöputki, pyöreä putki ja matala suorakaideputki eivät kiepahda (6.3.2.1(2)). */
export const canLTB = (p: Profile) => p.kind === "I" || (p.kind === "RHS" && p.h > p.b);

/** Kiepahduskestävyys (6.55) [Nmm]. W = luokan mukainen taivutusvastus. */
export function mbRd(p: Profile, W: number, fy: number, Mcr: number) {
  const lambda = Math.sqrt((W * fy) / Mcr), x = canLTB(p) ? chiLT(p, lambda) : 1;
  return { lambda, chi: x, MbRd: (x * W * fy) / GAMMA.M1 };
}

export interface McrInput {
  /** Momentti M(s) [Nmm] kohdassa s ∈ [0, L]; etumerkillä ei ole väliä, kunhan se on sama logiikka koko matkalla. */
  M: (s: number) => number;
  L: number; // kiepahdusväli [mm]
  /** Poikittaiskuormat ja niiden vaikutuskorkeus zg vääntökeskiöstä ylöspäin [mm]. Alaspäin vaikuttava kuorma on positiivinen. */
  q?: { q: number; zg: number }[]; // N/mm
  P?: { P: number; s: number; zg: number }[]; // N, s mm
  /** "fork": haarukkatuet välin päissä. "cantilever": s = 0 jäykästi kiinni, s = L vapaa. */
  ends?: "fork" | "cantilever";
}

/**
 * Kimmoinen kriittinen kiepahdusmomentti kaksoissymmetriselle profiilille mielivaltaisella momenttikuviolla.
 * Energiamenetelmä: kiertymä φ sinisarjana (ulokkeella 1 − cos), sivusiirtymä eliminoitu, u'' = −Mφ/EIz.
 * Palauttaa kuormakertoimen acr; Mcr = acr·max|M|. Kiepahtamaton kuormitus: Infinity.
 */
export function ltbFactor(p: Profile, x: McrInput): number {
  const n = 10, m = 240, L = x.L, canti = x.ends === "cantilever";
  const mat = () => Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const K = mat(), Q1 = mat(), Q2 = mat();
  const k = Array.from({ length: n }, (_, j) => (canti ? ((2 * j + 1) * Math.PI) / (2 * L) : ((j + 1) * Math.PI) / L));
  const clamp = canti && p.Iw > 0; // ilman käyristymisjäykkyyttä φ' ei ole estetty kiinnityksessä
  const f = (s: number) => k.map((w) => (clamp ? 1 - Math.cos(w * s) : Math.sin(w * s)));
  const d1 = (s: number) => k.map((w) => w * (clamp ? Math.sin(w * s) : Math.cos(w * s)));
  const d2 = (s: number) => k.map((w) => w * w * (clamp ? Math.cos(w * s) : -Math.sin(w * s)));
  const qz = (x.q ?? []).reduce((t, l) => t + l.q * l.zg, 0);
  for (let j = 0; j <= m; j++) {
    const s = (j * L) / m, w = ((j === 0 || j === m ? 1 : j % 2 ? 4 : 2) * L) / m / 3; // Simpson
    const a = f(s), b = d1(s), c = d2(s), mm = x.M(s) ** 2 / (E_STEEL * p.Iz);
    for (let r = 0; r < n; r++) for (let t = r; t < n; t++) {
      K[r][t] += w * (E_STEEL * p.Iw * c[r] * c[t] + G_STEEL * p.It * b[r] * b[t]);
      Q2[r][t] += w * mm * a[r] * a[t];
      Q1[r][t] += w * qz * a[r] * a[t];
    }
  }
  for (const l of x.P ?? []) {
    const a = f(l.s);
    for (let r = 0; r < n; r++) for (let t = r; t < n; t++) Q1[r][t] += l.P * l.zg * a[r] * a[t];
  }
  const sc = K.map((row, r) => 1 / Math.sqrt(row[r]));
  /** Onko K − aQ1 − a²Q2 positiividefiniitti (Cholesky)? */
  const stable = (a: number) => {
    const C = mat();
    for (let r = 0; r < n; r++) for (let t = 0; t <= r; t++) {
      let v = (K[t][r] - a * Q1[t][r] - a * a * Q2[t][r]) * sc[r] * sc[t];
      for (let i = 0; i < t; i++) v -= C[r][i] * C[t][i];
      if (r === t) { if (v <= 1e-12) return false; C[r][r] = Math.sqrt(v); } else C[r][t] = v / C[t][t];
    }
    return true;
  };
  let hi = 1e-3;
  while (stable(hi)) { hi *= 1.5; if (hi > 1e7) return Infinity; }
  let lo = hi / 1.5;
  if (hi === 1e-3) lo = 0;
  for (let j = 0; j < 45; j++) { const c = (lo + hi) / 2; if (stable(c)) lo = c; else hi = c; }
  return lo;
}
