/**
 * Teräspilarin mitoitus: valssattu I- tai H-profiili, neliö-, suorakaide- tai pyöreä putki.
 * SFS-EN 1993-1-1 + Suomen kansallinen liite; palo SFS-EN 1993-1-2.
 *
 * Suunnat: "y" = taivutus vahvemman akselin y–y ympäri, "z" = taivutus heikomman akselin z–z ympäri.
 * Pyöreässä putkessa molempien suuntien momentit yhdistetään resultantiksi.
 */
import { lateral, type Check } from "../seina/design";
import { LOAD_TYPES, fireCombos, ulsCombos, type Combo, type LoadType } from "../seina/loads";
import { deflectionShape } from "../palkki/statics";
import { chiFi, kET, kp02T, kyT, sectionFactor, unprotectedTime } from "../teras/fire";
import { E_STEEL, strength, type Steel } from "../teras/materials";
import { findProfile, profilesOf, type AnySeries, type Profile } from "../teras/profiles";
import { classify, effectiveArea, vPlRd, vRd } from "../teras/section";
import { canLTB, chi, ltbFactor, mbRd, type Curve } from "../teras/stability";
import { bucklingCurves, cm, interaction, ncr, ncrT } from "./stability";

/** Yhden suunnan ominaisrasitukset. Tuettu pilari käyttää arvoja Mt, Mb ja q, mastopilari arvoja Mt, H ja q. */
export interface AxisLoad {
  Mt: number; // momentti yläpäässä [kNm]
  Mb: number; // momentti alapäässä [kNm]
  H: number; // vaakavoima yläpäässä [kN]
  q: number; // tasainen vaakakuorma [kN/m]
}
export interface SteelLoad { name: string; type: LoadType; N: number; y: AxisLoad; z: AxisLoad }
export type AxisKey = "y" | "z";
export type SteelFire = "-" | "R 15" | "R 30" | "R 60" | "R 90" | "R 120";

export interface SteelColumnInput {
  series: AnySeries;
  profile: string;
  forming: "cold" | "hot"; // vain putket
  steel: Steel;
  l: number; // [mm]
  cantilever: boolean; // mastopilari
  betaY: number; betaZ: number; // Lcr/l
  ltb: boolean; // voiko pilari kiepahtaa
  betaLT: number; // kiepahdustuentojen väli / l
  biaxial: boolean;
  KFI: number;
  drift: number; // vaakasiirtymän raja l/x, 0 = ei tarkisteta
  fire: SteelFire;
  loads: SteelLoad[];
}

export interface SteelCheck extends Check {
  /** Tarkistus ei koske tätä tapausta tai sitä ei voi tehdä. */
  na?: boolean;
}
export interface MemberPoint {
  combo: string; N: number; My: number; Mz: number;
  ny: number; nz: number; Cmy: number; Cmz: number; CmLT: number;
  kyy: number; kyz: number; kzy: number; kzz: number;
  Mcr: number; lLT: number; xLT: number;
  u61: number; u62: number; uLT: number;
}
export interface SteelColumnResult {
  errors: string[]; warnings: string[]; ok: boolean; maxUtil: number;
  checks: SteelCheck[];
  governing: MemberPoint | null;
  comboCount: number;
  values: {
    sec: Profile; fy: number; fu: number; cls: { c: number; y: number; z: number }; Aeff: number;
    NcRd: number; MyRd: number; MzRd: number; VzRd: number; VyRd: number;
    LcrY: number; LcrZ: number; ly: number; lz: number; lT: number | null; slendY: number; slendZ: number;
    curveY: Curve; curveZ: Curve; chiY: number; chiZ: number; NbY: number; NbZ: number;
    selfWeight: number; phi: number | null; drift: number;
    /** Suurin pohjan rasitus toisen kertaluvun lisineen (mastopilari) [kNm]. */
    base: { N: number; My: number; Mz: number } | null;
    thCr: number | null; tUnprotected: number | null; AmV: number;
  } | null;
}

const fi = (x: number, n = 0) => x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });
const STEPS = 20;

export function validate(i: SteelColumnInput): string[] {
  const e: string[] = [];
  const range = (v: number, a: number, b: number, n: string) => {
    if (!Number.isFinite(v) || v < a || v > b) e.push(`${n} pitää olla välillä ${fi(a, a % 1 ? 1 : 0)}–${fi(b, b % 1 ? 1 : 0)}.`);
  };
  if (!findProfile(i.series, i.profile, i.forming)) e.push("Valitse profiili luettelosta.");
  range(i.l, 500, 30000, "Pilarin korkeuden (mm)");
  const [lo, hi] = i.cantilever ? [2, 3] : [0.1, 1];
  range(i.betaY, lo, hi, "Nurjahduspituuskertoimen y-akselin ympäri");
  // Mastopilari voi olla heikommassa suunnassa tuettu myös yläpäästään
  range(i.betaZ, 0.1, i.cantilever ? 3 : 1, "Nurjahduspituuskertoimen z-akselin ympäri");
  if (i.ltb) range(i.betaLT, 0.1, 1, "Kiepahduspituuskertoimen");
  if (i.loads.length > 8) e.push("Kuormarivejä voi olla enintään 8.");
  for (const l of i.loads) {
    const v = [l.N, ...(["y", "z"] as const).flatMap((k) => (k === "z" && !i.biaxial ? [] : [l[k].Mt, i.cantilever ? l[k].H : l[k].Mb, l[k].q]))];
    if (!v.every(Number.isFinite)) e.push(`Kuormarivillä "${l.name}" on virheellinen luku.`);
  }
  return e;
}

/** Kahta kohtisuoraa tuulta ei yhdistetä: hylätään yhdistelmät, joissa on pelkän y- ja pelkän z-suunnan tuulirivi. */
function crossWind(i: SteelColumnInput, f: number[]) {
  const acts = (a: AxisLoad) => a.Mt !== 0 || (i.cantilever ? a.H !== 0 : a.Mb !== 0) || a.q !== 0;
  const on = i.loads.filter((l, k) => l.type === "W" && f[k] > 0);
  return i.biaxial && on.some((l) => acts(l.y) && !acts(l.z)) && on.some((l) => acts(l.z) && !acts(l.y));
}

/** Ominaisyhdistelmät: kukin muuttuva kuorma mukana tai poissa, kukin tyyppi vuorollaan määräävä. */
function charCombos(rows: { type: LoadType }[]): Combo[] {
  const q = rows.map((r, k) => (r.type !== "G" ? k : -1)).filter((k) => k >= 0);
  const out: Combo[] = [];
  for (let m = 0; m < 1 << q.length; m++) {
    const on = q.filter((_, k) => m & (1 << k));
    const leads: (LoadType | null)[] = on.length ? [...new Set(on.map((k) => rows[k].type))] : [null];
    for (const lead of leads) {
      const f: number[] = rows.map((r) => (r.type === "G" ? 1 : 0));
      for (const k of on) f[k] = rows[k].type === lead ? 1 : LOAD_TYPES[rows[k].type].psi0;
      out.push({ label: "Ominaisyhdistelmä", f, gSelf: 1 });
    }
  }
  return out;
}

export interface Resist { sec: Profile; fy: number; A: number; plY: boolean; plZ: boolean }

/**
 * Poikkileikkauksen käyttöaste normaalivoimalle ja taivutukselle, 6.2.9. N [N], My ja Mz [Nmm] itseisarvoina.
 * rho = leikkauksen pienennys (6.2.8), jolla kerrotaan varovasti koko taivutuskestävyys.
 */
export function sectionUtil(r: Resist, N: number, My: number, Mz: number, rhoY = 0, rhoZ = 0): number {
  const { sec: s, fy } = r;
  const n = N / (r.A * fy);
  const MyR = (r.plY ? s.Wply : s.Wely) * fy * (1 - rhoY), MzR = (r.plZ ? s.Wplz : s.Welz) * fy * (1 - rhoZ);
  if (!(r.plY && r.plZ)) return n + My / MyR + Mz / MzR; // (6.42), (6.44)
  if (n >= 1) return Math.max(n, n + My / MyR + Mz / MzR);
  let y: number, z: number, a: number, b: number;
  if (s.kind === "I") {
    const w = Math.min(0.5, (s.A - 2 * s.b * s.tf) / s.A);
    y = My / (MyR * Math.min(1, (1 - n) / (1 - 0.5 * w))); // (6.36)
    z = Mz / (MzR * (n <= w ? 1 : 1 - ((n - w) / (1 - w)) ** 2)); // (6.37), (6.38)
    [a, b] = [2, Math.max(1, 5 * n)];
  } else if (s.kind === "RHS") {
    const aw = Math.min(0.5, (s.A - 2 * s.b * s.tf) / s.A), af = Math.min(0.5, (s.A - 2 * s.h * s.tw) / s.A);
    y = My / (MyR * Math.min(1, (1 - n) / (1 - 0.5 * aw))); // (6.39)
    z = Mz / (MzR * Math.min(1, (1 - n) / (1 - 0.5 * af))); // (6.40)
    a = b = n < 0.8 ? Math.min(6, 1.66 / (1 - 1.13 * n * n)) : 6;
  } else return Math.max(n, Math.hypot(My, Mz) / (MyR * (1 - n ** 1.7)));
  return Math.max(n, y, z, y <= 1 && z <= 1 ? y ** a + z ** b : 0); // (6.41)
}

const EMPTY: Omit<SteelColumnResult, "errors"> = { warnings: [], ok: false, maxUtil: Infinity, checks: [], governing: null, comboCount: 0, values: null };

export function designSteelColumn(i: SteelColumnInput): SteelColumnResult {
  const errors = validate(i);
  if (errors.length) return { errors, ...EMPTY };

  const sec = findProfile(i.series, i.profile, i.forming)!, open = sec.kind === "I", chs = sec.kind === "CHS";
  const { fy, fu } = strength(i.steel, sec.tmax, !open), s460 = i.steel.startsWith("S460");
  const L = i.l / 1000, gSelf = (sec.A * 78.5) / 1e6; // kN/m
  const warnings: string[] = [], checks: SteelCheck[] = [];
  const add = (id: string, title: string, clause: string, value: string, limit: string, util: number | null, ok: boolean, na = false) =>
    checks.push({ id, title, clause, value, limit, util, ok, na });

  // Rasitukset [kN, kNm]; xi = 0 ylhäällä, 1 alhaalla
  const wdir = (l: SteelLoad, dir: number) => (l.type === "W" ? dir : 1);
  const mom = (k: AxisKey, f: number[], xi: number, dir: number) => (k === "z" && !i.biaxial ? 0 : i.loads.reduce((s, l, r) => {
    const a = l[k], x = xi * L;
    const m = i.cantilever ? a.Mt + a.H * x + (a.q * x * x) / 2 : a.Mt + (a.Mb - a.Mt) * xi + lateral(a.q, a.q, L, xi).M;
    return s + f[r] * wdir(l, dir) * m;
  }, 0));
  const shr = (k: AxisKey, f: number[], xi: number, dir: number) => (k === "z" && !i.biaxial ? 0 : i.loads.reduce((s, l, r) => {
    const a = l[k];
    return s + f[r] * wdir(l, dir) * (i.cantilever ? a.H + a.q * xi * L : lateral(a.q, a.q, L, xi).V + (a.Mb - a.Mt) / L);
  }, 0));
  const Nat = (c: Combo, xi: number) => i.loads.reduce((s, l, k) => s + c.f[k] * l.N, 0) + c.gSelf * gSelf * L * xi;
  const xs = Array.from({ length: STEPS + 1 }, (_, k) => k / STEPS);
  const hasLateral = (k: AxisKey) => i.loads.some((l) => l[k].q !== 0);

  // Hoikkuudet ja nurjahdus
  const LcrY = (chs ? Math.max(i.betaY, i.betaZ) : i.betaY) * i.l, LcrZ = (chs ? Math.max(i.betaY, i.betaZ) : i.betaZ) * i.l;
  const acts = (k: AxisKey) => (k === "y" || i.biaxial) && i.loads.some((l) => l[k].Mt !== 0 || l[k].q !== 0 || (i.cantilever ? l[k].H : l[k].Mb) !== 0);
  const hasMy = acts("y") || (chs && acts("z")), hasMz = !chs && acts("z");
  /** Luokat puristuksessa ja kummankin akselin taivutuksessa. k = ε:n kerroin, palossa 0,85 (EN 1993-1-2 4.2.2). */
  const classes = (N: number, k: number) => {
    const g = (a: { N?: number; My?: number; Mz?: number }) => classify(sec, fy / k ** 2, { ...a, N: (a.N ?? 0) / k ** 2 }).cls;
    if (open) { const b = hasMy || hasMz ? g({ N, My: 1, Mz: 1 }) : 1; return { c: g({ N: 1 }), y: hasMy ? b : 1, z: hasMz ? b : 1 }; }
    return { c: g({ N: 1 }), y: hasMy ? g({ N, My: 1 }) : 1, z: hasMz ? g({ N, Mz: 1 }) : 1 };
  };
  const pure = classes(0, 1);
  const Aeff = effectiveArea(sec, fy) ?? sec.A; // pyöreä putki luokassa 4 hylätään alempana
  const NRk = Aeff * fy;
  const NcrY = ncr(sec.Iy, LcrY), NcrZ = ncr(sec.Iz, LcrZ);
  const ly = Math.sqrt(NRk / NcrY), lz = Math.sqrt(NRk / NcrZ);
  const cv = bucklingCurves(sec, s460);
  const chiY = chi(ly, cv.y);
  const lT = open ? Math.sqrt(NRk / ncrT(sec, LcrZ)) : null;
  const chiZf = chi(lz, cv.z), chiZ = lT === null ? chiZf : Math.min(chiZf, chi(lT, cv.z)); // vääntönurjahdus 6.3.1.4
  const LLT = i.betaLT * i.l, ltb = i.ltb && canLTB(sec);

  /**
   * Taivutuksen poikkileikkausluokat, kun N otetaan huomioon uumassa. Jos poikkileikkaus on pelkässä taivutuksessa
   * enintään luokkaa 3, luokan 4 vaikutus tulee vain puristuksen teholliseen alaan (6.2.9.3) ja taivutus on kimmoinen.
   */
  const bendClasses = (N: number, k: number) => {
    const c = classes(Math.max(0, N), k), b = classes(0, k);
    return { c: c.c, y: c.y === 4 && b.y < 4 ? 3 : c.y, z: c.z === 4 && b.z < 4 ? 3 : c.z };
  };
  const resist = (N: number): Resist & { cls: { c: number; y: number; z: number } } => {
    const cls = bendClasses(N, 1);
    return { sec, fy, A: N > 0 ? Aeff : sec.A, plY: cls.y <= 2, plZ: cls.z <= 2, cls };
  };
  const peak = (f: (xi: number) => number) => xs.reduce((m, x) => Math.max(m, Math.abs(f(x))), 0);
  /** Cm: sivusiirtyvä 0,9; lyhyemmällä tuentavälillä momenttikuvio ei koske koko jännettä, joten vähintään 0,9. */
  const cmOf = (k: AxisKey, c: Combo, dir: number) => {
    const beta = k === "y" ? i.betaY : i.betaZ;
    if (i.cantilever) return k === "z" && beta <= 1 ? 1 : 0.9;
    const v = cm(mom(k, c.f, 0, dir), mom(k, c.f, 1, dir), mom(k, c.f, 0.5, dir), hasLateral(k));
    return beta < 1 ? Math.max(0.9, v) : v;
  };

  /**
   * Mcr [Nmm] momenttikuviolle. Kolme pistettä määrää kuvion (paraabeli), joten samanlaiset kuviot lasketaan kerran.
   * Osavälillä oletetaan tasainen momentti, koska pahin väli voi olla lähes tasaisesti rasitettu.
   */
  const freeTop = i.cantilever && i.betaZ > 1 && i.betaLT >= 1;
  const mcrCache = new Map<string, number>();
  const mcrOf = (c: Combo, dir: number) => {
    const p = peak((x) => mom("y", c.f, x, dir));
    if (p < 1e-9) return Infinity;
    let v = [0, 0.5, 1].map((x) => Math.round((mom("y", c.f, freeTop ? 1 - x : x, dir) / p) * 50) / 50);
    if (i.betaLT < 1 || !open) v = [1, 1, 1]; // putkella kiepahdus ei yleensä määrää, joten varovainen kuvio riittää
    if (v[1] < 0 || (v[1] === 0 && v[0] < 0)) v = v.map((x) => -x);
    const key = v.join("|");
    let m = mcrCache.get(key);
    if (m === undefined) {
      const M = (s: number) => { const x = s / LLT; return v[0] * (1 - x) * (1 - 2 * x) + 4 * v[1] * x * (1 - x) + v[2] * x * (2 * x - 1); };
      m = ltbFactor(sec, { M: (s) => M(s) * 1e6, L: LLT, ends: freeTop ? "cantilever" : "fork" }) * 1e6;
      mcrCache.set(key, m);
    }
    return m;
  };

  const member = (c: Combo, dir: number): MemberPoint => {
    const N = Math.max(0, Nat(c, 1), Nat(c, 0)) * 1e3;
    let My = peak((x) => mom("y", c.f, x, dir)) * 1e6, Mz = peak((x) => mom("z", c.f, x, dir)) * 1e6;
    let Cmy = cmOf("y", c, dir), Cmz = cmOf("z", c, dir);
    if (chs) {
      My = peak((x) => Math.hypot(mom("y", c.f, x, dir), mom("z", c.f, x, dir))) * 1e6;
      if (Mz > 0) Cmy = Math.max(Cmy, Cmz, 0.9);
      Mz = 0;
      Cmz = Cmy;
    }
    const r = resist(N), plastic = r.plY && r.plZ;
    const MyRk = (r.plY ? sec.Wply : sec.Wely) * fy, MzRk = (r.plZ ? sec.Wplz : sec.Welz) * fy;
    const full = !i.cantilever && i.betaLT >= 1;
    const Mcr = ltb ? mcrOf(c, dir) : Infinity;
    const lt = ltb && My > 0 ? mbRd(sec, MyRk / fy, fy, Mcr) : { lambda: 0, chi: 1 }, lLT = lt.lambda, xLT = lt.chi;
    const CmLT = full ? cm(mom("y", c.f, 0, dir), mom("y", c.f, 1, dir), mom("y", c.f, 0.5, dir), hasLateral("y")) : 1;
    const ny = N / (chiY * NRk), nz = N / (chiZ * NRk);
    const k = interaction({ open, torsion: ltb && open, plastic, ly, lz, ny, nz, Cmy, Cmz, CmLT, Mz: Mz > 0 });
    const uy = My / (xLT * MyRk), uz = Mz / MzRk;
    return {
      combo: c.label, N: N / 1e3, My: My / 1e6, Mz: Mz / 1e6, ny, nz, Cmy, Cmz, CmLT, ...k,
      Mcr: Mcr / 1e6, lLT, xLT, uLT: uy,
      u61: ny + k.kyy * uy + k.kyz * uz, u62: nz + k.kzy * uy + k.kzz * uz,
    };
  };

  // Alkuvinous poikkileikkaustarkistuksiin, 5.3.2(3)a, vain mastopilari
  const phi = i.cantilever ? (1 / 200) * Math.min(1, Math.max(2 / 3, 2 / Math.sqrt(L))) : null;
  const VzRd = vRd(sec, fy), VyRd = vPlRd(sec, fy, "y");

  const combos = ulsCombos(i.loads, i.KFI).filter((c) => !crossWind(i, c.f));
  const dirs = i.loads.some((l) => l.type === "W") ? [1, -1] : [1];
  const points: MemberPoint[] = [];
  let secMax = { util: -1, N: 0, My: 0, Mz: 0 };
  let shear = { util: 0, V: 0, VRd: VzRd / 1e3, key: "z" };
  let base = { N: 0, My: 0, Mz: 0 };
  let tension = false, worstCls = { c: pure.c, y: 1, z: 1 };

  /** Mastopilarin momentti toisen kertaluvun lisineen; imp = suunta, johon alkuvinous vaikuttaa. */
  const secondOrder = (k: AxisKey, m: number, N: number, xi: number, imp: AxisKey) => {
    const free = i.cantilever && (k === "y" ? i.betaY : i.betaZ) > 1;
    if (!free || N <= 0) return m;
    const a = N * 1e3 / (k === "y" ? NcrY : NcrZ);
    return a >= 1 ? Infinity : (m + (imp === k ? N * phi! * L * xi : 0)) / (1 - a); // (5.4)
  };

  for (const c of combos) for (const dir of dirs) {
    const p = member(c, dir);
    points.push(p);
    const r = resist(p.N * 1e3);
    worstCls = { c: pure.c, y: Math.max(worstCls.y, r.cls.y), z: Math.max(worstCls.z, r.cls.z) };
    for (const xi of xs) {
      const N = Nat(c, xi), Vz = Math.abs(shr("y", c.f, xi, dir)), Vy = Math.abs(shr("z", c.f, xi, dir));
      if (N < 0) tension = true;
      const V = chs ? [Math.hypot(Vz, Vy), 0] : [Vz, Vy];
      const uz = (V[0] * 1e3) / VzRd, uy = (V[1] * 1e3) / VyRd;
      if (uz > shear.util) shear = { util: uz, V: V[0], VRd: VzRd / 1e3, key: "z" };
      if (uy > shear.util) shear = { util: uy, V: V[1], VRd: VyRd / 1e3, key: "y" };
      const rho = (u: number) => (u > 0.5 ? Math.min(1, (2 * u - 1) ** 2) : 0);
      const res = N > 0 ? r : resist(0);
      const my = Math.abs(mom("y", c.f, xi, dir)), mz = Math.abs(mom("z", c.f, xi, dir));
      for (const imp of i.cantilever ? (["y", "z"] as const) : (["y"] as const)) {
        const My = secondOrder("y", my, N, xi, imp), Mz = secondOrder("z", mz, N, xi, imp);
        const util = sectionUtil(res, Math.abs(N) * 1e3, My * 1e6, Mz * 1e6, rho(uz), rho(uy));
        if (util > secMax.util) secMax = { util, N, My, Mz };
        if (i.cantilever && xi === 1) base = { N: Math.max(base.N, N), My: Math.max(base.My, My), Mz: Math.max(base.Mz, Mz) };
      }
    }
  }
  const worst = (f: (p: MemberPoint) => number) => points.reduce((a, p) => (f(p) > f(a) ? p : a));
  const pN = worst((p) => p.nz), pNy = worst((p) => p.ny), g61 = worst((p) => p.u61), g62 = worst((p) => p.u62);
  const governing = worst((p) => Math.max(p.u61, p.u62));

  // Poikkileikkausluokka 4 taivutuksessa jää laskurin ulkopuolelle
  const bend4 = worstCls.y === 4 || worstCls.z === 4;
  const no4 = chs && pure.c === 4;
  const clsText = [`puristus ${pure.c}`, ...(points.some((p) => p.My > 0) ? [`taivutus y ${worstCls.y}`] : []), ...(points.some((p) => p.Mz > 0) ? [`taivutus z ${worstCls.z}`] : [])].join(", ");
  if (no4 || bend4) add("cls", "Poikkileikkausluokka", "EC3 5.5, taulukko 5.2", clsText, "Luokan 4 taivutus ja luokan 4 pyöreä putki eivät kuulu laskuriin. Valitse paksuseinäisempi profiili.", null, false, true);
  else add("cls", "Poikkileikkausluokka", "EC3 5.5, taulukko 5.2", clsText, pure.c === 4 ? `Puristuksessa tehollinen ala ${fi(Aeff)} mm² (EN 1993-1-5)` : "Luokka 1–3: koko ala tehollinen", null, true);

  add("nm", "Poikkileikkaus: normaalivoima ja taivutus", "EC3 6.2.4, 6.2.9",
    `NEd = ${fi(secMax.N)} kN, My,Ed = ${fi(secMax.My, 1)} kNm${secMax.Mz > 0.05 ? `, Mz,Ed = ${fi(secMax.Mz, 1)} kNm` : ""}`,
    `Nc,Rd = ${fi(NRk / 1e3)} kN${i.cantilever ? ", toisen kertaluvun lisä ja alkuvinous mukana" : ""}`, secMax.util, secMax.util <= 1);
  add("v", "Leikkaus", "EC3 6.2.6", `VEd = ${fi(shear.V, 1)} kN`, shear.util ? `Vpl,Rd = ${fi(shear.VRd)} kN` : "Ei leikkausrasitusta", shear.util, shear.util <= 1);
  add("ny", chs ? "Nurjahdus" : "Nurjahdus y-akselin ympäri", "EC3 6.3.1", `NEd = ${fi(pNy.N)} kN`, `Nb,Rd = ${fi((chiY * NRk) / 1e3)} kN (χ = ${fi(chiY, 2)}, käyrä ${cv.y})`, pNy.ny, pNy.ny <= 1);
  if (!chs) add("nz", `Nurjahdus z-akselin ympäri${open && chiZ < chiZf ? ", vääntönurjahdus" : ""}`, open ? "EC3 6.3.1, 6.3.1.4" : "EC3 6.3.1", `NEd = ${fi(pN.N)} kN`, `Nb,Rd = ${fi((chiZ * NRk) / 1e3)} kN (χ = ${fi(chiZ, 2)}, käyrä ${cv.z})`, pN.nz, pN.nz <= 1);
  if (ltb) {
    const p = worst((q) => q.uLT);
    if (p.My > 0) add("lt", "Kiepahdus", "EC3 6.3.2.3, FI: f = 1,0", `My,Ed = ${fi(p.My, 1)} kNm`, `Mb,Rd = ${fi(p.My / p.uLT, 1)} kNm (χLT = ${fi(p.xLT, 2)})`, p.uLT, p.uLT <= 1);
  }
  const bent = points.some((p) => p.My > 0 || p.Mz > 0);
  if (bent) {
    const show = (p: MemberPoint) => `NEd = ${fi(p.N)} kN, My,Ed = ${fi(p.My, 1)} kNm${p.Mz ? `, Mz,Ed = ${fi(p.Mz, 1)} kNm` : ""}`;
    add("i61", "Puristus ja taivutus, y-suunta", "EC3 6.3.3 (6.61), liite B", show(g61), `kyy = ${fi(g61.kyy, 2)}${g61.Mz ? `, kyz = ${fi(g61.kyz, 2)}` : ""}`, g61.u61, g61.u61 <= 1);
    if (!chs) add("i62", "Puristus ja taivutus, z-suunta", "EC3 6.3.3 (6.62), liite B", show(g62), `kzy = ${fi(g62.kzy, 2)}${g62.Mz ? `, kzz = ${fi(g62.kzz, 2)}` : ""}`, g62.u62, g62.u62 <= 1);
  }

  // Vaakasiirtymä ominaisyhdistelmillä
  let drift = 0;
  const slsC = charCombos(i.loads).filter((c) => !crossWind(i, c.f));
  const xm = xs.map((x) => x * L);
  for (const c of slsC) for (const dir of dirs) {
    const d = (["y", "z"] as const).map((k) => {
      if (i.cantilever && k === "z" && i.betaZ <= 1) return 0;
      const m = xs.map((x) => mom(k, c.f, i.cantilever ? 1 - x : x, dir)); // mastossa integrointi juuresta ylös
      const w = Math.max(...deflectionShape(i.cantilever ? "cantilever" : "simple", xm, m).map(Math.abs));
      const a = (Math.max(0, Nat(c, 1)) * 1e3) / (k === "y" ? NcrY : NcrZ);
      return w === 0 ? 0 : a >= 1 ? Infinity : (w * 1e12) / (E_STEEL * (k === "y" ? sec.Iy : sec.Iz)) / (1 - a);
    });
    drift = Math.max(drift, Math.hypot(d[0], d[1]));
  }
  if (i.drift > 0) {
    const lim = i.l / i.drift;
    add("sls", i.cantilever ? "Yläpään siirtymä" : "Taipuma", "EC3 7.2, ominaisyhdistelmä", `${Number.isFinite(drift) ? fi(drift, 1) : "Rajaton"} mm`, `≤ l/${fi(i.drift)} = ${fi(lim, 1)} mm`, drift / lim, drift <= lim);
  }

  // Palo: kriittinen lämpötila ja suojaamattoman pilarin aika
  let thCr: number | null = null, tUn: number | null = null;
  const { AmV, ksh } = sectionFactor(sec, 4);
  if (i.fire !== "-") {
    const fc = classes(0, 0.85);
    const fire4 = fc.c === 4;
    const Afi = fire4 ? Aeff : sec.A; // tehollinen ala huoneenlämmön mukaan
    /** Momenttikuvion kerroin βM, kuva 4.2. Epävarmassa tapauksessa 1,1 (tasainen momentti) on varovaisin. */
    const betaM = (k: AxisKey, c: Combo, dir: number) => {
      if (i.cantilever || (k === "y" ? i.betaY : i.betaZ) < 1 || (chs && i.biaxial)) return 1.1;
      const [a, b] = [mom(k, c.f, 0, dir), mom(k, c.f, 1, dir)], [h, o] = Math.abs(a) >= Math.abs(b) ? [a, b] : [b, a];
      const psi = h === 0 ? 1 : o / h, bPsi = 1.8 - 0.7 * psi;
      const all = xs.map((x) => mom(k, c.f, x, dir)), hi = Math.max(0, ...all), lo = Math.min(0, ...all);
      const mq = Math.abs(mom(k, c.f, 0.5, dir) - (a + b) / 2), dM = hi - lo;
      return dM < 1e-9 ? 1.1 : Math.max(1.1, bPsi + Math.min(1, mq / dM) * (1.3 - bPsi));
    };
    const cmb = fireCombos(i.loads).filter((c) => !crossWind(i, c.f)).flatMap((c) => dirs.map((dir) => {
      const N = Math.max(0, Nat(c, 1), Nat(c, 0)) * 1e3, cls = bendClasses(N, 0.85);
      const k = (a: AxisKey) => peak((x) => mom(a, c.f, x, dir)) * 1e6;
      const My = chs ? peak((x) => Math.hypot(mom("y", c.f, x, dir), mom("z", c.f, x, dir))) * 1e6 : k("y"), Mz = chs ? 0 : k("z");
      const pl = !fire4;
      const MyR = (pl && cls.y <= 2 ? sec.Wply : sec.Wely) * fy, MzR = (pl && cls.z <= 2 ? sec.Wplz : sec.Welz) * fy;
      return { N, My, Mz, MyR, MzR, bY: betaM("y", c, dir), bZ: betaM("z", c, dir), lLT: ltb ? Math.sqrt(MyR / mcrOf(c, dir)) : 0 };
    }));
    const NR = Afi * fy, l20 = [Math.sqrt(NR / NcrY), Math.max(Math.sqrt(NR / NcrZ), lT ? Math.sqrt(NR / ncrT(sec, LcrZ)) : 0)];
    const utilAt = (t: number) => {
      const kE = kET(t), k = fire4 ? kp02T(t) : kyT(t);
      if (k <= 0 || kE <= 0) return Infinity;
      const s = Math.sqrt(k / kE), [lY, lZ] = [l20[0] * s, l20[1] * s];
      const cy = chiFi(l20[0], fy, t), cz = chiFi(l20[1], fy, t);
      return cmb.reduce((m, p) => {
        const ny = p.N / (cy * NR * k), nz = p.N / (cz * NR * k);
        // Yhteisvaikutus 4.2.3.5
        const muY = Math.min(0.8, (2 * p.bY - 5) * lY + 0.44 * p.bY + 0.29), muZ = Math.min(0.8, (1.2 * p.bZ - 3) * lZ + 0.71 * p.bZ - 0.29);
        const muLT = Math.min(0.9, 0.15 * lZ * p.bY - 0.15);
        const kY = Math.min(3, 1 - muY * ny), kZ = Math.min(3, 1 - muZ * nz), kLT = Math.min(1, 1 - muLT * nz);
        const y = p.My / (p.MyR * k), z = p.Mz / (p.MzR * k);
        const xl = p.lLT ? chiFi(p.lLT, fy, t) : 1;
        // Mastossa poikkileikkaus tarkistetaan toisen kertaluvun lisällä
        const amp = i.cantilever ? 1 / Math.max(1e-9, 1 - p.N / (NcrY * kE)) : 1;
        const cs = p.N / (NR * k) + amp * y + (i.cantilever && i.betaZ > 1 ? 1 / Math.max(1e-9, 1 - p.N / (NcrZ * kE)) : 1) * z;
        return Math.max(m, Math.max(ny, nz) + kY * y + kZ * z, nz + kLT * (y / xl) + kZ * z, y / xl, cs);
      }, 0);
    };
    const title = `Palonkesto ${i.fire}, palo joka sivulta`, clause = "EN 1993-1-2 4.2.3, 4.2.5", req = Number(i.fire.slice(2));
    if (no4 || bend4) add("fire", title, clause, "Ei arvioitu", "Poikkileikkausluokka 4", null, false, true);
    else if (utilAt(20) > 1) add("fire", title, clause, "Palotilanteen kuorma ylittää kestävyyden jo huoneenlämmössä", "Suurenna profiilia", null, false);
    else {
      let lo = 20, hi = 1200;
      for (let k = 0; k < 30; k++) { const t = (lo + hi) / 2; if (utilAt(t) <= 1) lo = t; else hi = t; }
      thCr = fire4 ? Math.min(450, lo) : lo; // luokka 4: 4.2.3.6, FI 450 °C
      tUn = unprotectedTime(thCr, AmV, ksh);
      add("fire", title, clause, `θcr = ${fi(Math.floor(thCr))} °C, suojaamattomana ${fi(Math.floor(tUn))} min`,
        tUn >= req ? `≥ ${req} min ilman palosuojausta` : `Mitoita palosuojaus: ${i.fire}, θcr = ${fi(Math.floor(thCr))} °C, Am/V = ${fi(AmV)} 1/m`, null, true, tUn < req);
    }
  }

  const slendY = LcrY / Math.sqrt(sec.Iy / sec.A), slendZ = LcrZ / Math.sqrt(sec.Iz / sec.A);
  if (Math.max(slendY, slendZ) > 200) warnings.push(`Hoikkuus Lcr/i on ${fi(Math.max(slendY, slendZ))}. Yli 200:n hoikkuutta ei suositella pääkannattajille.`);
  if (tension) warnings.push("Pilarissa esiintyy vetoa. Liitokset ja ankkurointi on tarkistettava vedolle.");
  if (ltb && open && hasLateral("y")) warnings.push("Vaakakuorman oletetaan vaikuttavan profiilin keskiöön. Puristetun laipan ulkopintaan kohdistuva kuorma pienentää kiepahduskestävyyttä.");
  if (sec.kind === "RHS" && sec.h / sec.b > 2 && LcrZ / Math.sqrt(sec.Iz / sec.A) > 150) warnings.push("Kapean ja hoikan suorakaideputken kiepahdusta ei ole tarkistettu.");

  return {
    errors: [], warnings, checks, governing, comboCount: combos.length * dirs.length,
    maxUtil: Math.max(...checks.map((c) => c.util ?? 0)), ok: checks.every((c) => c.ok),
    values: {
      sec, fy, fu, cls: worstCls, Aeff, NcRd: NRk / 1e3,
      MyRd: ((worstCls.y <= 2 ? sec.Wply : sec.Wely) * fy) / 1e6, MzRd: ((worstCls.z <= 2 ? sec.Wplz : sec.Welz) * fy) / 1e6,
      VzRd: VzRd / 1e3, VyRd: VyRd / 1e3, LcrY, LcrZ, ly, lz, lT, slendY, slendZ,
      curveY: cv.y, curveZ: cv.z, chiY, chiZ, NbY: (chiY * NRk) / 1e3, NbZ: (chiZ * NRk) / 1e3,
      selfWeight: gSelf * L, phi, drift, base: i.cantilever ? base : null, thCr, tUnprotected: tUn, AmV,
    },
  };
}

/** Kevyin saman profiilisarjan profiili, joka täyttää tarkistukset. Palosuojauksen tarve ei estä valintaa. */
export function suggest(i: SteelColumnInput): SteelColumnInput | null {
  for (const p of profilesOf(i.series, i.forming).sort((a, b) => a.mass - b.mass)) {
    const c = { ...i, profile: p.name };
    const r = designSteelColumn(c);
    if (!r.errors.length && r.ok) return c;
  }
  return null;
}

const zero: AxisLoad = { Mt: 0, Mb: 0, H: 0, q: 0 };
export const emptyLoad = (p: Partial<SteelLoad> = {}): SteelLoad => ({ name: "Kuorma", type: "G", N: 0, y: { ...zero }, z: { ...zero }, ...p });

export const DEFAULT_INPUT: SteelColumnInput = {
  series: "HEA", profile: "HEA 200", forming: "cold", steel: "S355", l: 4500, cantilever: false,
  betaY: 1, betaZ: 1, ltb: true, betaLT: 1, biaxial: false, KFI: 1, drift: 300, fire: "R 60",
  loads: [
    emptyLoad({ name: "Katto", N: 180, y: { ...zero, Mt: 9 } }),
    emptyLoad({ name: "Lumi", type: "S2", N: 260, y: { ...zero, Mt: 13 } }),
    emptyLoad({ name: "Tuuli", type: "W", y: { ...zero, q: 3 } }),
  ],
};
