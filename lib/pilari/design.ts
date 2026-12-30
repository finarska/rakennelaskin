/**
 * Teräsbetonipilarin mitoitus, suorakaide tai pyöreä poikkileikkaus.
 * SFS-EN 1992-1-1 + Suomen kansallinen liite; palo EN 1992-1-2 menetelmä A, yhtälö (5.7).
 *
 * Suunnat: "h" = taivutus h-mitan suunnassa, "b" = taivutus b-mitan suunnassa.
 * Pyöreässä pilarissa on yksi suunta, johon molempien suuntien momentit yhdistetään resultantiksi.
 */
import { COVER_DUR, lateral, type Check, type Exposure } from "../seina/design";
import { LOAD_TYPES, ulsCombos, type Combo, type LoadType } from "../seina/loads";
import { CONCRETES, ES, creepCoefficient, type Cement } from "../seina/materials";
import { interactionCurve, mRd, nRdMax, type Section } from "../seina/section";

/** Yhden suunnan ominaisrasitukset. Tuettu pilari käyttää arvoja Mt, Mb ja q, mastopilari arvoja Mt, H ja q. */
export interface AxisLoad {
  Mt: number; // momentti yläpäässä [kNm]
  Mb: number; // momentti alapäässä [kNm]
  H: number; // vaakavoima yläpäässä [kN]
  q: number; // tasainen vaakakuorma [kN/m]
}
export interface ColumnLoad { name: string; type: LoadType; N: number; h: AxisLoad; b: AxisLoad }
export type AxisKey = "h" | "b";
export type Fire = "-" | "R 30" | "R 60" | "R 90" | "R 120" | "R 180" | "R 240";

export interface ColumnInput {
  round: boolean;
  h: number; // sivumitta tai halkaisija [mm]
  b: number; // [mm]
  l: number; // [mm]
  cantilever: boolean; // mastopilari
  betaH: number; betaB: number; // l0/l
  biaxial: boolean;
  concrete: string;
  fyk: number;
  reducedGamma: boolean;
  phi: number;
  nB: number; // tankoja b-sivulla, nurkat mukana
  nH: number; // tankoja h-sivulla, nurkat mukana
  nRound: number;
  phiL: number; sL: number;
  cover: number; // hakaan [mm]
  dCdev: number;
  exposure: Exposure;
  life100: boolean;
  RH: number; t0: number; cement: Cement;
  KFI: number;
  fire: Fire;
  loads: ColumnLoad[];
}

export interface AxisResult {
  M0: number; e2: number; M: number; MRd: number; util: number;
  lambdaLim: number | null; slender: boolean; phiEf: number; Kr: number; Kphi: number;
}
export interface ColumnPoint {
  combo: string; where: string; N: number;
  axes: Partial<Record<AxisKey, AxisResult>>;
  /** Vinon taivutuksen käyttöaste ja eksponentti (5.39); null, kun tarkistusta ei tarvita (5.8.9(3)). */
  biax: { util: number; a: number } | null;
  util: number;
}
export interface ColumnCheck extends Check {
  /** Tarkistusmenetelmä ei sovellu, joten vaatimuksen täyttymistä ei tiedetä. */
  na?: boolean;
}
export interface AxisValues {
  key: AxisKey; depth: number; l0: number; lambda: number; d: number; ei: number; e0: number;
  curve: { N: number; M: number }[];
}
export interface ColumnResult {
  errors: string[];
  warnings: string[];
  ok: boolean;
  maxUtil: number;
  checks: ColumnCheck[];
  governing: ColumnPoint | null;
  points: ColumnPoint[];
  comboCount: number;
  axes: AxisValues[];
  values: {
    fcd: number; fyd: number; phiInf: number; As: number; n: number; rho: number;
    selfWeight: number; NRd0: number; Nmax: number; Ac: number;
  } | null;
}

const fi = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
export const barCount = (i: ColumnInput) => (i.round ? i.nRound : 2 * i.nB + 2 * i.nH - 4);
const edge = (i: ColumnInput) => i.cover + i.phiL + i.phi / 2;

export function validate(i: ColumnInput): string[] {
  const e: string[] = [];
  const range = (v: number, a: number, b: number, n: string) => {
    if (!Number.isFinite(v) || v < a || v > b) e.push(`${n} pitää olla välillä ${fi(a, a % 1 ? 1 : 0)}–${fi(b, b % 1 ? 1 : 0)}.`);
  };
  const whole = (v: number, a: number, b: number, n: string) => {
    if (!Number.isInteger(v) || v < a || v > b) e.push(`${n} pitää olla kokonaisluku välillä ${a}–${b}.`);
  };
  range(i.h, 150, 2000, i.round ? "Halkaisijan (mm)" : "Sivumitan h (mm)");
  if (!i.round) range(i.b, 150, 2000, "Sivumitan b (mm)");
  range(i.l, 500, 30000, "Pilarin korkeuden (mm)");
  const [lo, hi] = i.cantilever ? [2, 3] : [0.5, 1];
  range(i.betaH, lo, hi, i.round ? "Nurjahduspituuskertoimen" : "Nurjahduspituuskertoimen h-suunnassa");
  // Mastopilari voi olla b-suunnassa tuettu myös yläpäästään
  if (!i.round) range(i.betaB, i.cantilever ? 0.5 : lo, hi, "Nurjahduspituuskertoimen b-suunnassa");
  range(i.phi, 6, 40, "Pääteräksen halkaisijan (mm)");
  if (i.round) whole(i.nRound, 4, 40, "Pääterästen määrän");
  else {
    whole(i.nB, 2, 12, "Tankojen määrän b-sivulla");
    whole(i.nH, 2, 12, "Tankojen määrän h-sivulla");
  }
  range(i.phiL, 5, 20, "Haan halkaisijan (mm)");
  range(i.sL, 40, 1000, "Hakavälin (mm)");
  range(i.cover, 5, 150, "Betonipeitteen (mm)");
  range(i.dCdev, 0, 30, "Mittapoikkeaman Δcdev (mm)");
  range(i.RH, 20, 100, "Suhteellisen kosteuden (%)");
  range(i.t0, 1, 1000, "Kuormituksen alkamisiän (d)");
  if (i.loads.length > 8) e.push("Kuormarivejä voi olla enintään 8.");
  for (const l of i.loads) {
    const v = [l.N, ...(["h", "b"] as const).flatMap((k) => (k === "b" && !i.biaxial ? [] : [l[k].Mt, i.cantilever ? l[k].H : l[k].Mb, l[k].q]))];
    if (!v.every(Number.isFinite)) e.push(`Kuormarivillä "${l.name}" on virheellinen luku.`);
  }
  if (!e.length && 2 * edge(i) + i.phi >= (i.round ? i.h : Math.min(i.h, i.b)))
    e.push("Raudoitus ei mahdu pilariin: pienennä betonipeitettä tai teräskokoa, tai kasvata pilaria.");
  return e;
}

/** Eksponentti a kaavaan (5.39), n = NEd/NRd. */
export function biaxialExponent(n: number, round = false): number {
  if (round) return 2;
  if (n <= 0.1) return 1;
  if (n <= 0.7) return 1 + (0.5 * (n - 0.1)) / 0.6;
  return Math.min(2, 1.5 + (0.5 * (n - 0.7)) / 0.3);
}

/** Palonkestoaika [min], EN 1992-1-2 yhtälö (5.7), kun αcc = 0,85. l0 [m], a ja bPrime [mm]. */
export function fireResistance(mu: number, a: number, l0: number, bPrime: number, n: number): number {
  const sum = 83 * (1 - mu) + 1.6 * (Math.min(a, 80) - 30) + 9.6 * (5 - Math.max(l0, 2)) + 0.09 * Math.min(bPrime, 450) + (n > 4 ? 12 : 0);
  return 120 * Math.pow(Math.max(0, sum) / 120, 1.8);
}

/** Kahta kohtisuoraa tuulta ei yhdistetä: hylätään yhdistelmät, joissa on pelkän h- ja pelkän b-suunnan tuulirivi. */
function crossWind(i: ColumnInput, f: number[]) {
  const acts = (a: AxisLoad) => a.Mt !== 0 || (i.cantilever ? a.H !== 0 : a.Mb !== 0) || a.q !== 0;
  const on = i.loads.filter((l, k) => l.type === "W" && f[k] > 0);
  return i.biaxial && on.some((l) => acts(l.h) && !acts(l.b)) && on.some((l) => acts(l.b) && !acts(l.h));
}

/** Palotilanteen yhdistelmät: määräävä lumi tai tuuli ψ1, muut ψ2 (EN 1991-1-2 4.3.1(2), FI). */
export function fireCombos(rows: { type: LoadType }[]): Combo[] {
  const psi1: Partial<Record<LoadType, number>> = { S1: 0.4, S2: 0.5, W: 0.2 };
  const q = rows.map((r, k) => (r.type !== "G" ? k : -1)).filter((k) => k >= 0);
  const out: Combo[] = [];
  for (let m = 0; m < 1 << q.length; m++) {
    const on = q.filter((_, k) => m & (1 << k));
    for (const lead of [null, ...new Set(on.map((k) => rows[k].type).filter((t) => psi1[t]))]) {
      const f: number[] = rows.map((r) => (r.type === "G" ? 1 : 0));
      for (const k of on) f[k] = rows[k].type === lead ? psi1[lead]! : LOAD_TYPES[rows[k].type].psi2;
      out.push({ label: "Palotilanne", f, gSelf: 1 });
    }
  }
  return out;
}

interface Axis {
  key: AxisKey;
  depth: number; // poikkileikkauksen korkeus taivutussuunnassa
  bw: number; dV: number; Asl: number; // leikkaustarkistus
  l0: number; lambda: number; d: number; ei: number; e0: number;
  M(f: number[], xi: number, dir: number): number;
  V(f: number[], xi: number, dir: number): number;
  lateral: boolean;
  mrd(N: number): number; // [kNm], 0 kun N on kestävyyden ulkopuolella
  curve(): { N: number; M: number }[];
}

const MID = [0.4, 0.45, 0.5, 0.55, 0.6];

export function designColumn(i: ColumnInput): ColumnResult {
  const errors = validate(i);
  if (errors.length)
    return { errors, warnings: [], ok: false, maxUtil: Infinity, checks: [], governing: null, points: [], comboCount: 0, axes: [], values: null };

  const warnings: string[] = [];
  const checks: ColumnCheck[] = [];
  const L = i.l / 1000;
  const fck = CONCRETES[i.concrete];
  const gc = i.reducedGamma ? 1.35 : 1.5, gs = i.reducedGamma ? 1.1 : 1.15;
  const fcd = (0.85 * fck) / gc, fyd = i.fyk / gs;
  const Ac = i.round ? (Math.PI * i.h ** 2) / 4 : i.b * i.h;
  const n = barCount(i), A1 = (Math.PI * i.phi ** 2) / 4, As = n * A1;
  const a1 = edge(i);
  const rs = i.h / 2 - a1; // pyöreän pilarin terässäde
  const minDim = i.round ? i.h : Math.min(i.h, i.b);
  const omega = (As * fyd) / (Ac * fcd);
  const h0 = i.round ? i.h / 2 : (i.b * i.h) / (i.b + i.h);
  const phiInf = creepCoefficient(fck, h0, i.RH, i.t0, i.cement);
  const gSelf = (25 * Ac) / 1e6; // kN/m

  const wdir = (l: ColumnLoad, dir: number) => (l.type === "W" ? dir : 1);
  const sumM = (k: AxisKey, f: number[], xi: number, dir: number) => i.loads.reduce((s, l, r) => {
    const a = l[k], x = xi * L;
    const m = i.cantilever ? a.Mt + a.H * x + (a.q * x * x) / 2 : a.Mt + (a.Mb - a.Mt) * xi + lateral(a.q, a.q, L, xi).M;
    return s + f[r] * wdir(l, dir) * m;
  }, 0);
  const sumV = (k: AxisKey, f: number[], xi: number, dir: number) => i.loads.reduce((s, l, r) => {
    const a = l[k];
    return s + f[r] * wdir(l, dir) * (i.cantilever ? a.H + a.q * xi * L : lateral(a.q, a.q, L, xi).V + (a.Mb - a.Mt) / L);
  }, 0);

  const makeAxis = (key: AxisKey): Axis => {
    const depth = i.round || key === "h" ? i.h : i.b, width = key === "h" ? i.b : i.h;
    let secs: Section[];
    if (i.round) {
      // Tangot pahimpaan asentoon: tanko reunalla tai kaksi tankoa symmetrisesti reunan molemmin puolin
      secs = [0, 0.5].map((off) => ({
        b: i.h, h: i.h, fcd, fyd, round: true,
        layers: Array.from({ length: n }, (_, k) => ({ y: i.h / 2 - rs * Math.cos((2 * Math.PI * (k + off)) / n), As: A1 })),
      }));
    } else {
      const face = key === "h" ? i.nB : i.nH, side = key === "h" ? i.nH : i.nB;
      const layers = Array.from({ length: side }, (_, k) => ({
        y: a1 + ((depth - 2 * a1) * k) / (side - 1), As: (k === 0 || k === side - 1 ? face : 2) * A1,
      }));
      secs = [{ b: width, h: depth, fcd, fyd, layers }];
    }
    const is = Math.sqrt(secs[0].layers.reduce((s, x) => s + x.As * (x.y - depth / 2) ** 2, 0) / As);
    const l0 = (key === "h" || i.round ? i.betaH : i.betaB) * i.l;
    const alphaH = Math.min(1, Math.max(2 / 3, 2 / Math.sqrt(L)));
    const cache = new Map<number, number>();
    const act = (f: typeof sumM) => (c: number[], xi: number, dir: number) =>
      !i.biaxial ? (key === "h" ? f("h", c, xi, dir) : 0)
        : i.round ? Math.hypot(f("h", c, xi, dir), f("b", c, xi, dir)) : f(key, c, xi, dir);
    const ds = (2 * rs) / Math.PI; // vedetyn terässegmentin painopiste keskeltä
    return {
      key, depth, l0, lambda: l0 / (i.round ? i.h / 4 : depth / Math.sqrt(12)),
      d: depth / 2 + is, // (5.35)
      ei: ((1 / 200) * alphaH * l0) / 2, e0: Math.max(depth / 30, 20),
      dV: i.round ? i.h / 2 + ds : depth - a1,
      bw: i.round ? 2 * Math.sqrt((i.h / 2) ** 2 - ds ** 2) : width,
      Asl: i.round ? As / 2 : (key === "h" ? i.nB : i.nH) * A1,
      M: act(sumM), V: act(sumV),
      lateral: (i.round && i.biaxial) || i.loads.some((l) => l[key].q !== 0),
      mrd(N) {
        let m = cache.get(N);
        if (m === undefined) cache.set(N, (m = Math.min(...secs.map((s) => mRd(s, N * 1e3) ?? 0)) / 1e6));
        return m;
      },
      curve() {
        const c = secs.map((s) => interactionCurve(s));
        return c[0].map((p, k) => ({ N: p.N, M: Math.min(...c.map((x) => x[k].M)) }));
      },
    };
  };
  const axes: Axis[] = i.round ? [makeAxis("h")] : [makeAxis("h"), makeAxis("b")];
  const NRd = (Ac * fcd + As * fyd) / 1e3; // 5.8.9(4)
  const lamRatio = i.round ? 1 : axes[0].lambda / axes[1].lambda;

  const Nat = (f: number[], g: number, xi: number) => i.loads.reduce((s, l, k) => s + f[k] * l.N, 0) + g * gSelf * L * xi;
  const fqp = i.loads.map((l) => LOAD_TYPES[l.type].psi2);
  /** Itseisarvoltaan suurin 1. kertaluvun momentti toisen kertaluvun tarkastelukohdassa. */
  const m0crit = (ax: Axis, f: number[], dir: number) => i.cantilever
    ? Math.abs(ax.M(f, 1, dir))
    : Math.max(...MID.map((x) => Math.abs(ax.M(f, x, dir))), 0.4 * Math.max(Math.abs(ax.M(f, 0, dir)), Math.abs(ax.M(f, 1, dir)))); // 5.8.8.2(2)
  const Nqp = Nat(fqp, 1, i.cantilever ? 1 : 0.6);
  const m0qp = new Map(axes.map((ax) => [ax.key, m0crit(ax, fqp, 1)]));

  const combine = (N: number, M: number[]) => {
    const u = axes.map((ax, k) => {
      const R = ax.mrd(N);
      return { MRd: R, util: R > 0 ? M[k] / R : Infinity };
    });
    let biax: ColumnPoint["biax"] = null;
    if (axes.length === 2) {
      const [r1, r2] = [M[0] / axes[0].depth, M[1] / axes[1].depth]; // (5.38b); N supistuu suhteesta pois
      if (Math.min(r1, r2) > 0 && (lamRatio > 2 || lamRatio < 0.5 || Math.min(r1, r2) > 0.2 * Math.max(r1, r2))) {
        const a = biaxialExponent(N / NRd);
        biax = { a, util: Number.isFinite(u[0].util + u[1].util) ? (u[0].util ** a + u[1].util ** a) ** (1 / a) : Infinity };
      }
    }
    return { u, biax, util: Math.max(...u.map((x) => x.util), biax?.util ?? 0) };
  };

  /** Mittaepätarkkuus vaikuttaa vuorollaan kummassakin suunnassa (5.8.9(2)). */
  const analyse = (c: Combo, dir: number): ColumnPoint[] => {
    const out: ColumnPoint[] = [];
    const point = (where: string, N: number, m0: (ax: Axis) => number, second: boolean) => {
      const Np = Math.max(N, 0);
      for (const imp of axes) {
        const res = axes.map((ax) => {
          const ei = ax === imp ? ax.ei : 0, e0 = ax === imp ? ax.e0 : 0;
          const M0 = m0(ax) + (Np * ei) / 1000;
          let e2 = 0, Kr = 1, Kphi = 1, phiEf = 0, slender = false;
          let lambdaLim: number | null = null;
          const nn = (Np * 1e3) / (Ac * fcd);
          if (second && nn > 0) {
            const M0qp = m0qp.get(ax.key)! + (Math.max(Nqp, 0) * ei) / 1000;
            phiEf = M0 > 0 ? phiInf * Math.min(1, M0qp / M0) : phiInf; // (5.19)
            const Mt = ax.M(c.f, 0, dir), Mb = ax.M(c.f, 1, dir);
            const [M01, M02] = Math.abs(Mt) < Math.abs(Mb) ? [Mt, Mb] : [Mb, Mt];
            const rm = i.cantilever || ax.lateral || Math.abs(M02) <= (Np * ax.ei) / 1000 ? 1 : M01 / M02;
            lambdaLim = (20 * (1 / (1 + 0.2 * phiEf)) * Math.sqrt(1 + 2 * omega) * (1.7 - rm)) / Math.sqrt(nn); // (5.13N)
            slender = ax.lambda > lambdaLim;
            if (slender) {
              const nu = 1 + omega;
              Kr = Math.max(0, Math.min(1, (nu - nn) / (nu - 0.4))); // (5.36)
              Kphi = Math.max(1, 1 + (0.35 + fck / 200 - ax.lambda / 150) * phiEf); // (5.37)
              e2 = ((Kr * Kphi * (fyd / ES)) / (0.45 * ax.d)) * (ax.l0 ** 2 / 10); // (5.33), (5.34)
            }
          }
          return { M0, e2, M: Math.max(M0 + (Np * e2) / 1000, (Np * e0) / 1000), lambdaLim, slender, phiEf, Kr, Kphi };
        });
        const { u, biax, util } = combine(N, res.map((r) => r.M));
        out.push({
          combo: c.label, where, N, biax, util,
          axes: Object.fromEntries(axes.map((ax, k) => [ax.key, { ...res[k], ...u[k] }])),
        });
      }
    };
    const at = (xi: number) => (ax: Axis) => Math.abs(ax.M(c.f, xi, dir));
    point("Yläpää", Nat(c.f, c.gSelf, 0), at(0), false);
    if (i.cantilever) point("Alapää", Nat(c.f, c.gSelf, 1), at(1), true);
    else {
      point("Alapää", Nat(c.f, c.gSelf, 1), at(1), false);
      for (const xi of [0.6, 0.4]) point("Keskialue", Nat(c.f, c.gSelf, xi), (ax) => m0crit(ax, c.f, dir), true);
    }
    return out;
  };

  // Leikkaus: betonin kestävyys tai haat, joista lasketaan kaksi leikettä
  const Asw = 2 * (Math.PI * i.phiL ** 2) / 4;
  const shearRd = (ax: Axis, N: number) => {
    const k = Math.min(2, 1 + Math.sqrt(200 / ax.dV)), rho = Math.min(0.02, ax.Asl / (ax.bw * ax.dV));
    const scp = Math.min(0.2 * fcd, (N * 1e3) / Ac);
    const v = Math.max((0.18 / gc) * k * Math.cbrt(100 * rho * fck), 0.035 * k ** 1.5 * Math.sqrt(fck)) + 0.15 * scp; // (6.2)
    const c = Math.max(0, (v * ax.bw * ax.dV) / 1e3);
    const usable = i.sL <= 0.75 * ax.dV && Asw / (i.sL * ax.bw) >= (0.08 * Math.sqrt(fck)) / i.fyk; // 9.2.2(5), (6)
    if (!usable) return { VRd: c, links: false };
    const z = 0.9 * ax.dV, nu1 = 0.6 * (1 - fck / 250), eff = i.round ? Math.PI / 4 : 1;
    const perCot = ((Asw / i.sL) * z * fyd * eff) / 1e3, cmax = (ax.bw * z * nu1 * fcd) / 1e3;
    const cot = Math.min(2.5, Math.max(1, Math.sqrt(Math.max(0, cmax / perCot - 1)))); // VRd,s = VRd,max, rajat 1–2,5
    const s = Math.min(perCot * cot, cmax / (cot + 1 / cot)); // (6.8), (6.9)
    return s > c ? { VRd: s, links: true } : { VRd: c, links: false };
  };

  const combos = ulsCombos(i.loads, i.KFI).filter((c) => !crossWind(i, c.f));
  const dirs = i.loads.some((l) => l.type === "W") ? [1, -1] : [1];
  const points: ColumnPoint[] = [];
  let shear = { util: 0, V: 0, VRd: 0, links: false, key: "h" as AxisKey };
  let Nmax = 0;
  for (const c of combos) for (const dir of dirs) {
    points.push(...analyse(c, dir));
    for (const xi of [0, 1]) {
      const N = Nat(c.f, c.gSelf, xi);
      Nmax = Math.max(Nmax, N);
      for (const ax of axes) {
        const V = Math.abs(ax.V(c.f, xi, dir));
        if (V < 1e-9) continue;
        const r = shearRd(ax, N), util = r.VRd > 0 ? V / r.VRd : Infinity;
        if (util > shear.util) shear = { util, V, ...r, key: ax.key };
      }
    }
  }
  const worst = (f: (p: ColumnPoint) => number) => points.reduce((a, p) => (f(p) > f(a) ? p : a));
  const governing = worst((p) => p.util);

  const add = (id: string, title: string, clause: string, value: string, limit: string, util: number | null, ok: boolean, na = false) =>
    checks.push({ id, title, clause, value, limit, util, ok, na });

  for (const ax of axes) {
    const p = worst((q) => q.axes[ax.key]!.util), r = p.axes[ax.key]!;
    add(`nm-${ax.key}`, i.round ? "Taivutus ja normaalivoima" : `Taivutus ${ax.key}-suunnassa ja normaalivoima`, "EC2 5.8.8, 6.1",
      `MEd = ${fi(r.M, 1)} kNm, kun NEd = ${fi(p.N)} kN`,
      r.util === Infinity ? "Normaalivoima ylittää kestävyyden" : `MRd = ${fi(r.MRd, 1)} kNm`, r.util, r.util <= 1);
  }
  if (!i.round) {
    const p = worst((q) => q.biax?.util ?? 0);
    if (p.biax) add("biax", "Vino taivutus", "EC2 5.8.9, yhtälö (5.39)",
      `MEdh = ${fi(p.axes.h!.M, 1)} kNm, MEdb = ${fi(p.axes.b!.M, 1)} kNm, NEd = ${fi(p.N)} kN`,
      p.biax.util === Infinity ? "Normaalivoima ylittää kestävyyden" : `eksponentti a = ${fi(p.biax.a, 2)}`, p.biax.util, p.biax.util <= 1);
    else add("biax", "Vino taivutus", "EC2 5.8.9(3)", "Ei tarvitse tarkistaa", "Ehdot (5.38a) ja (5.38b) täyttyvät", null, true);
  }
  add("v", i.round || !shear.util ? "Leikkaus" : `Leikkaus ${shear.key}-suunnassa`, shear.links ? "EC2 6.2.3" : "EC2 6.2.2", `VEd = ${fi(shear.V, 1)} kN`,
    shear.util ? `${shear.links ? "VRd,s" : "VRd,c"} = ${fi(shear.VRd, 1)} kN` : "Ei leikkausrasitusta", shear.util, shear.util <= 1);

  // Raudoitussäännöt
  const sMin = Math.max((0.1 * Nmax * 1e3) / fyd, 0.002 * Ac), sMax = 0.06 * Ac;
  add("asmin", "Pääraudoitus vähintään", "EC2 9.5.2(2)", `As = ${fi(As)} mm²`, `≥ max(0,1·NEd/fyd; 0,002·Ac) = ${fi(sMin)} mm²`, sMin / As, As >= sMin);
  add("asmax", "Pääraudoitus enintään", "EC2 9.5.2(3), FI: 0,06·Ac", `As = ${fi(As)} mm²`, `≤ ${fi(sMax)} mm²`, As / sMax, As <= sMax);
  add("phi", "Pääteräksen koko", "EC2 9.5.2(1)", `ø ${fi(i.phi)} mm`, "≥ 8 mm", null, i.phi >= 8);
  const lMin = Math.max(6, i.phi / 4);
  add("link", "Haan koko", "EC2 9.5.3(1)", `ø ${fi(i.phiL)} mm`, `≥ max(6; ø/4) = ${fi(lMin, lMin % 1 ? 1 : 0)} mm`, null, i.phiL >= lMin);
  const slMax = Math.min(15 * i.phi, minDim, 400);
  add("sl", "Hakaväli", "EC2 9.5.3(3), FI: 15ø", `${fi(i.sL)} mm`, `≤ scl,tmax = ${fi(slMax)} mm`, i.sL / slMax, i.sL <= slMax);
  const gapB = (i.b - 2 * a1) / (i.nB - 1), gapH = (i.h - 2 * a1) / (i.nH - 1);
  const clear = (i.round ? 2 * rs * Math.sin(Math.PI / n) : Math.min(gapB, gapH)) - i.phi, clearMin = Math.max(20, i.phi, 16 + 5);
  add("clear", "Terästen vapaa väli", "EC2 8.2(2), dg = 16 mm", `${fi(clear)} mm`, `≥ ${fi(clearMin)} mm`, null, clear >= clearMin);

  const cDur = COVER_DUR[i.exposure] + (i.life100 && !["X0", "XC1"].includes(i.exposure) ? 5 : 0);
  const need = (p: number) => Math.max(p, cDur, 10) + i.dCdev;
  const cReq = Math.max(need(i.phiL), need(i.phi) - i.phiL);
  add("cover", "Betonipeitteen nimellisarvo", "EC2 4.4.1, FI: taulukko cmin,dur", `cnom = ${fi(i.cover)} mm`,
    `≥ ${fi(cReq)} mm (cmin,dur ${fi(cDur)} + Δcdev ${fi(i.dCdev)}, tartunta huomioitu)`, null, i.cover >= cReq);

  if (i.fire !== "-") {
    const clause = "EN 1992-1-2 5.3.2, yhtälö (5.7)", title = `Palonkesto ${i.fire}, palo useammalta kuin yhdeltä sivulta`;
    const l0fi = Math.max(...axes.map((a) => a.l0)) / 1000;
    const bP = i.round ? i.h : Math.min((2 * Ac) / (i.b + i.h), 1.2 * minDim);
    const fp = dedupe(fireCombos(i.loads).filter((c) => !crossWind(i, c.f)).flatMap((c) => dirs.flatMap((d) => analyse(c, d))));
    const eRel = Math.max(...fp.flatMap((p) => axes.map((ax) => (p.N > 0 ? (p.axes[ax.key]!.M0 * 1000) / p.N / ax.depth : Infinity))));
    const why = [
      i.cantilever && "pilari ei ole jäykistetyssä rakenteessa",
      l0fi > 6 && `l0,fi = ${fi(l0fi, 1)} m > 6 m`,
      eRel > 0.4 && "epäkeskisyys e > emax = 0,4·h",
      As >= 0.04 * Ac && "As ≥ 0,04·Ac",
      bP < 200 && "pilarin mitta alle 200 mm",
      a1 < 25 && "a < 25 mm",
    ].filter(Boolean);
    if (why.length) add("fire", title, clause, `Menetelmä A ei sovellu: ${why.join(", ")}.`, "Tarkista palonkesto muulla menetelmällä", null, false, true);
    else {
      const mu = Math.max(...fp.map((p) => {
        // μfi = NEd,fi/NRd, kun epäkeskisyys pysyy samana: haetaan kerroin t, jolla kestävyys saavutetaan
        const M = axes.map((ax) => p.axes[ax.key]!.M);
        let lo = 0, hi = (NRd / p.N) * 1.01;
        for (let k = 0; k < 24; k++) {
          const t = (lo + hi) / 2;
          if (combine(p.N * t, M.map((m) => m * t)).util <= 1) lo = t; else hi = t;
        }
        return lo > 0 ? 1 / lo : Infinity;
      }));
      const R = Number.isFinite(mu) ? fireResistance(mu, a1, l0fi, bP, n) : 0, req = Number(i.fire.slice(2));
      add("fire", title, clause, `R = ${fi(Math.floor(R))} min, μfi = ${Number.isFinite(mu) ? fi(mu, 2) : "yli 1"}, a = ${fi(a1)} mm, l0,fi = ${fi(l0fi, 1)} m`,
        `≥ ${req} min`, null, R >= req && mu <= 1);
    }
  }

  if (!i.round && Math.max(i.h, i.b) > 4 * minDim) warnings.push("Pidempi sivu on yli 4 × lyhyempi sivu: rakenne mitoitetaan seinänä (EC2 9.5.1(1)).");
  if (!i.round) {
    const far = Math.max(i.nB > 2 ? Math.floor((i.nB - 1) / 2) * gapB : 0, i.nH > 2 ? Math.floor((i.nH - 1) / 2) * gapH : 0) - i.phi;
    if (far > 150) warnings.push(`Sivun keskellä oleva tanko on ${fi(far)} mm päässä nurkkatangosta. Se on sidottava lisähaalla, koska raja on 150 mm (EC2 9.5.3(6)).`);
  } else if (n < 6) warnings.push("Pyöreään pilariin suositellaan vähintään 6 päätankoa.");
  warnings.push(`Hakaväli tihennetään arvoon ${fi(Math.min(i.sL, 0.6 * slMax))} mm palkin tai laatan lähellä pilarin suuremman mitan matkalla ja jatkoksissa, joissa ø > 14 mm (EC2 9.5.3(4)).`);
  if (points.some((p) => p.N < 0)) warnings.push("Pilarissa esiintyy vetoa. Raudoituksen ankkurointi ja jatkokset on tarkistettava vedolle.");
  if (axes.some((a) => a.lambda > 140)) warnings.push("Hoikkuus λ on yli 140. Pilari on poikkeuksellisen hoikka, joten harkitse suurempaa poikkileikkausta.");

  return {
    errors: [], warnings, checks, governing, maxUtil: Math.max(governing.util, shear.util), comboCount: combos.length * dirs.length,
    ok: checks.every((c) => c.ok),
    points: dedupe(points),
    axes: axes.map((a) => ({ key: a.key, depth: a.depth, l0: a.l0, lambda: a.lambda, d: a.d, ei: a.ei, e0: a.e0, curve: a.curve() })),
    values: {
      fcd, fyd, phiInf, As, n, rho: As / Ac, selfWeight: gSelf * L, Nmax, Ac,
      NRd0: nRdMax({ b: i.b, h: i.h, fcd, fyd, round: i.round, layers: [{ y: i.h / 2, As }] }) / 1e3,
    },
  };
}

function dedupe(p: ColumnPoint[]): ColumnPoint[] {
  const m = new Map<string, ColumnPoint>();
  for (const x of p) m.set([x.where, x.N.toFixed(1), x.axes.h!.M.toFixed(2), x.axes.b?.M.toFixed(2)].join("|"), x);
  return [...m.values()];
}

/**
 * Etsii pienimmän pääraudoituksen ja sille haat niin, että raudoituksen tarkistukset täyttyvät.
 * Jos palonkesto ei täyty millään, palauttaa muut ehdot täyttävän raudoituksen. Betonipeitettä ehdotus ei muuta.
 */
export function suggest(i: ColumnInput): ColumnInput | null {
  const layouts = i.round ? [6, 8, 10, 12, 16].map((nRound) => ({ nRound }))
    : [2, 3, 4, 5, 6].flatMap((nB) => [2, 3, 4, 5, 6].map((nH) => ({ nB, nH })));
  const cand = [12, 16, 20, 25, 32].flatMap((phi) => layouts.map((l) => {
    const c = { ...i, phi, phiL: Math.max(8, Math.ceil(phi / 4)), ...l };
    return { c, As: barCount(c) * phi * phi };
  })).sort((x, y) => x.As - y.As || barCount(x.c) - barCount(y.c));
  let fallback: ColumnInput | null = null;
  let tries = 0;
  const passes = (c: ColumnInput, skip: string[]) => {
    const r = designColumn(c);
    return !r.errors.length && r.checks.every((x) => x.ok || skip.includes(x.id));
  };
  for (const { c } of cand) {
    const lim = Math.min(15 * c.phi, c.round ? c.h : Math.min(c.b, c.h), 400);
    const spacing = [400, 350, 300, 250, 200, 150, 100].filter((s) => s <= lim);
    if (!spacing.length) continue;
    // Hakaväli vaikuttaa vain leikkaukseen, joten muut ehdot tarkistetaan ensin kerran
    if (!passes({ ...c, sL: spacing[0], fire: "-" }, ["cover", "v"])) continue;
    const sL = spacing.find((s) => passes({ ...c, sL: s, fire: "-" }, ["cover"]));
    if (!sL) continue;
    const s = { ...c, sL };
    if (i.fire === "-" || passes(s, ["cover"])) return s;
    fallback ??= s;
    // Palonkestoa ei haeta loputtomiin: raudoitus vaikuttaa siihen vähän, ratkaisevia ovat mitat ja peite
    if (++tries >= 12 || designColumn(s).checks.some((x) => x.id === "fire" && x.na)) return fallback;
  }
  return fallback;
}

const zero: AxisLoad = { Mt: 0, Mb: 0, H: 0, q: 0 };
export const emptyLoad = (p: Partial<ColumnLoad> = {}): ColumnLoad => ({ name: "Kuorma", type: "G", N: 0, h: { ...zero }, b: { ...zero }, ...p });

export const DEFAULT_INPUT: ColumnInput = {
  round: false, h: 380, b: 380, l: 3600, cantilever: false, betaH: 1, betaB: 1, biaxial: false,
  concrete: "C35/45", fyk: 500, reducedGamma: false,
  phi: 20, nB: 3, nH: 3, nRound: 8, phiL: 8, sL: 300, cover: 35, dCdev: 10,
  exposure: "XC1", life100: false, RH: 50, t0: 28, cement: "N", KFI: 1, fire: "R 60",
  loads: [
    emptyLoad({ name: "Yläkerrat", N: 900 }),
    emptyLoad({ name: "Yläkerrat", type: "A", N: 350 }),
    emptyLoad({ name: "Palkki", N: 150, h: { ...zero, Mt: 30 } }),
    emptyLoad({ name: "Palkki", type: "A", N: 60, h: { ...zero, Mt: 12 } }),
    emptyLoad({ name: "Tuuli", type: "W", h: { ...zero, q: 2 } }),
  ],
};
