/** Palkin rasitukset ja taipuman muoto. Yksiköt: kN, m. M > 0 = alapinta vedetty, kuorma ja taipuma alaspäin positiivisia. */
import { LOAD_TYPES, type LoadType } from "../seina/loads";

export type System = "simple" | "cantilever" | "propped" | "fixed";
export const SYSTEMS: Record<System, string> = {
  simple: "Vapaasti tuettu", cantilever: "Uloke", propped: "Vasen pää jäykkä", fixed: "Molemmat päät jäykät",
};

export interface BeamLoad {
  name: string;
  type: LoadType;
  q: number; // tasainen kuorma koko matkalla [kN/m]
  P: number; // pistekuorma [kN]
  a: number; // pistekuorman etäisyys vasemmasta tuesta [mm]
}

/** Tukimomentit [MA, MB] (negatiivinen = yläpinta vedetty). */
function endMoments(sys: System, q: number, P: number, a: number, L: number): [number, number] {
  const b = L - a;
  if (sys === "fixed") return [-(q * L * L) / 12 - (P * a * b * b) / (L * L), -(q * L * L) / 12 - (P * a * a * b) / (L * L)];
  if (sys === "propped") return [-(q * L * L) / 8 - (P * a * b * (L + b)) / (2 * L * L), 0];
  return [0, 0];
}

export function effect(sys: System, l: { q: number; P: number; a: number }, L: number, x: number): { M: number; V: number } {
  const a = l.a / 1000;
  const P = a <= 0 || (a >= L && sys !== "cantilever") ? 0 : l.P; // kuorma suoraan tuella ei rasita palkkia
  if (sys === "cantilever") {
    return { M: -(l.q * (L - x) ** 2) / 2 - (x < a ? P * (a - x) : 0), V: l.q * (L - x) + (x < a ? P : 0) };
  }
  const [MA, MB] = endMoments(sys, l.q, P, a, L);
  const R = (l.q * L) / 2 + (P * (L - a)) / L;
  return {
    M: R * x - (l.q * x * x) / 2 - (x > a ? P * (x - a) : 0) + MA * (1 - x / L) + (MB * x) / L,
    V: R - l.q * x - (x > a ? P : 0) + (MB - MA) / L,
  };
}

/** Taipuma, kun EI = 1: kaksinkertainen integraali momentista [kNm³]. */
export function deflectionShape(sys: System, xs: number[], M: number[]): number[] {
  const w = [0];
  let th = 0;
  for (let k = 1; k < xs.length; k++) {
    const dx = xs[k] - xs[k - 1];
    // M lineaarinen välillä: tarkka integrointi
    w.push(w[k - 1] + th * dx - (dx * dx * (2 * M[k - 1] + M[k])) / 6);
    th -= (dx * (M[k - 1] + M[k])) / 2;
  }
  if (sys === "cantilever") return w;
  const L = xs[xs.length - 1], end = w[w.length - 1];
  return w.map((v, k) => v - (end * xs[k]) / L);
}

export interface Effects {
  xs: number[]; // m
  Mmax: number[]; Mmin: number[]; Vmax: number[]; Vmin: number[]; // MRT-verhokäyrät
  comboMax: string[]; comboMin: string[];
  MqpMax: number; MqpMin: number; MchMax: number; MchMin: number;
  MfiMax: number; MfiMin: number; // palotilanne
  D: number; // suurin pitkäaikainen taipuma, kun EI = 1 [kNm³]
  selfWeight: number; // kN/m
}

/**
 * Verhokäyrät yhtälöistä 6.10a ja 6.10b. Jokainen pysyvä kuorma on kussakin kohdassa joko epäedullinen tai
 * edullinen (0,9) ja jokainen muuttuva kuorma mukana tai poissa, joten ääriarvot saadaan riveittäin summaamalla.
 */
export function beamEffects(sys: System, Lmm: number, self: number, loads: BeamLoad[], KFI: number): Effects {
  const L = Lmm / 1000, n = 200;
  const rows: BeamLoad[] = [{ name: "Omapaino", type: "G", q: self, P: 0, a: 0 }, ...loads];
  const set = new Set<number>();
  for (let k = 0; k <= n; k++) set.add((k * L) / n);
  for (const l of loads) {
    const a = l.a / 1000;
    if (l.P && a > 0 && a <= L) for (const x of [a - 1e-6, a, a + 1e-6]) if (x < L) set.add(x);
  }
  const xs = [...set].sort((a, b) => a - b);
  const e = rows.map((r) => xs.map((x) => effect(sys, r, L, x)));
  const leads = [...new Set(loads.filter((l) => l.type !== "G").map((l) => l.type))];

  const env = (get: (r: number, k: number) => number, k: number, s: 1 | -1) => {
    const perm = (sup: number) => rows.reduce((t, r, j) => (r.type === "G" ? t + Math.max(sup * s * get(j, k), 0.9 * s * get(j, k)) : t), 0);
    let best = perm(1.35 * KFI), label = "6.10a";
    const g = perm(1.15 * KFI);
    if (g > best) { best = g; label = "6.10b"; }
    for (const lead of leads) {
      const v = g + rows.reduce((t, r, j) => (r.type === "G" ? t : t + 1.5 * KFI * (r.type === lead ? 1 : LOAD_TYPES[r.type].psi0) * Math.max(0, s * get(j, k))), 0);
      if (v > best + 1e-9) { best = v; label = `6.10b, määräävä: ${LOAD_TYPES[lead].label}`; }
    }
    return { v: s * best, label };
  };
  const m = (j: number, k: number) => e[j][k].M, v = (j: number, k: number) => e[j][k].V;
  const hi = xs.map((_, k) => env(m, k, 1)), lo = xs.map((_, k) => env(m, k, -1));

  /** Käyttörajatila: pysyvät kertoimella 1, muuttuvat epäedullisina. */
  const sls = (get: (r: number, k: number) => number, k: number, s: 1 | -1, psi: (t: LoadType) => number) =>
    s * rows.reduce((t, r, j) => t + (r.type === "G" ? s * get(j, k) : psi(r.type) * Math.max(0, s * get(j, k))), 0);
  const qp = (t: LoadType) => LOAD_TYPES[t].psi2;
  const chars = (leads.length ? leads : ["G" as LoadType]).map((lead) => (t: LoadType) => (t === lead ? 1 : LOAD_TYPES[t].psi0));
  // Palotilanne (6.11, FI): määräävä lumi tai tuuli kertoimella ψ1, muut kertoimella ψ2
  const psi1: Partial<Record<LoadType, number>> = { S1: 0.4, S2: 0.5, W: 0.2 };
  const fires = [qp, ...leads.filter((l) => psi1[l]).map((lead) => (t: LoadType) => (t === lead ? psi1[lead]! : LOAD_TYPES[t].psi2))];
  const ks = xs.map((_, k) => k);
  const top = (f: (k: number) => number) => ks.reduce((t, k) => Math.max(t, f(k)), 0);

  const shapes = e.map((r) => deflectionShape(sys, xs, r.map((p) => p.M)));
  const wd = (j: number, k: number) => shapes[j][k];
  return {
    xs, Mmax: hi.map((p) => p.v), Mmin: lo.map((p) => p.v), comboMax: hi.map((p) => p.label), comboMin: lo.map((p) => p.label),
    Vmax: ks.map((k) => env(v, k, 1).v), Vmin: ks.map((k) => env(v, k, -1).v),
    MqpMax: top((k) => sls(m, k, 1, qp)), MqpMin: -top((k) => -sls(m, k, -1, qp)),
    MchMax: Math.max(...chars.map((c) => top((k) => sls(m, k, 1, c)))),
    MchMin: -Math.max(...chars.map((c) => top((k) => -sls(m, k, -1, c)))),
    MfiMax: Math.max(...fires.map((c) => top((k) => sls(m, k, 1, c)))),
    MfiMin: -Math.max(...fires.map((c) => top((k) => -sls(m, k, -1, c)))),
    D: Math.max(top((k) => sls(wd, k, 1, qp)), top((k) => -sls(wd, k, -1, qp))),
    selfWeight: self,
  };
}
