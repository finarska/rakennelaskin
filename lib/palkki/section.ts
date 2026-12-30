/**
 * Taivutettu suorakaide- tai T-poikkileikkaus. y mitataan puristetusta reunasta [mm].
 * Murtorajatila: suorakaiteen muotoinen jännitysjakauma 3.1.7(3); käyttörajatila: kimmoteoria.
 */
import { EPS_CU3, ES } from "../seina/materials";

export interface Layer { y: number; As: number }
export interface TSection {
  h: number;
  bw: number;
  bf: number; // puristuspuolen laipan leveys (= bw, jos laippaa ei ole)
  hf: number;
  /** Laippa vedetyllä puolella (tukimomentti): vaikuttaa vain halkeilemattomaan jäykkyyteen. */
  bt?: number;
  ht?: number;
  tension: Layer[];
  compression: Layer[]; // tyhjä, jos puristusteräksiä ei hyödynnetä
}

/** Puristetun alueen pinta-ala ja staattinen momentti reunan suhteen, kun korkeus on a. */
function block(s: TSection, a: number) {
  const f = Math.min(a, s.hf);
  return { A: s.bw * a + (s.bf - s.bw) * f, S: (s.bw * a * a) / 2 + ((s.bf - s.bw) * f * f) / 2 };
}

export function momentResistance(s: TSection, fcd: number, fyd: number) {
  const bars = [...s.tension, ...s.compression];
  const at = (x: number) => {
    const a = Math.min(0.8 * x, s.h), c = block(s, a);
    let N = c.A * fcd, M = -c.S * fcd;
    for (const l of bars) {
      let sig = Math.max(-fyd, Math.min(fyd, (ES * EPS_CU3 * (x - l.y)) / x));
      if (l.y < a) sig -= fcd;
      N += sig * l.As;
      M -= sig * l.As * l.y;
    }
    return { N, M };
  };
  let lo = 1e-6, hi = 10 * s.h;
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2;
    if (at(mid).N < 0) lo = mid; else hi = mid;
  }
  const yMax = Math.max(...s.tension.map((l) => l.y));
  return { M: at(lo).M, x: lo, epsS: (EPS_CU3 * (yMax - lo)) / lo };
}

/** Haljennut poikkileikkaus: neutraaliakseli, hitausmomentti ja raudoituksen staattinen momentti. */
export function cracked(s: TSection, ae: number) {
  const bars = [...s.tension, ...s.compression];
  let lo = 0, hi = s.h;
  for (let k = 0; k < 60; k++) {
    const x = (lo + hi) / 2, c = block(s, x);
    if (c.A * x - c.S + ae * bars.reduce((t, l) => t + l.As * (x - l.y), 0) < 0) lo = x; else hi = x;
  }
  const x = lo, f = Math.min(x, s.hf);
  const I = (s.bw * x ** 3) / 3 + (s.bf - s.bw) * (f ** 3 / 12 + f * (x - f / 2) ** 2) + ae * bars.reduce((t, l) => t + l.As * (l.y - x) ** 2, 0);
  const Ss = bars.reduce((t, l) => t + l.As * (l.y - x), 0);
  return { x, I, Ss };
}

/** Halkeilematon muunnettu poikkileikkaus. */
export function uncracked(s: TSection, ae: number) {
  const parts: [number, number, number][] = [[s.bw * s.h, s.h / 2, (s.bw * s.h ** 3) / 12]]; // A, y, I0
  if (s.bf > s.bw) parts.push([(s.bf - s.bw) * s.hf, s.hf / 2, ((s.bf - s.bw) * s.hf ** 3) / 12]);
  if (s.bt && s.ht && s.bt > s.bw) parts.push([(s.bt - s.bw) * s.ht, s.h - s.ht / 2, ((s.bt - s.bw) * s.ht ** 3) / 12]);
  const bars = [...s.tension, ...s.compression];
  for (const l of bars) parts.push([(ae - 1) * l.As, l.y, 0]);
  const A = parts.reduce((t, p) => t + p[0], 0);
  const x = parts.reduce((t, p) => t + p[0] * p[1], 0) / A;
  const I = parts.reduce((t, p) => t + p[2] + p[0] * (p[1] - x) ** 2, 0);
  const Ss = bars.reduce((t, l) => t + l.As * (l.y - x), 0);
  return { x, I, Ss };
}
