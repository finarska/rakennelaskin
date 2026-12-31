/**
 * Teräsbetoniseinän mitoitus 1 m levyiselle kaistalle.
 * SFS-EN 1992-1-1 + Suomen kansallinen liite; palomitoitus taulukko 5.4, SFS-EN 1992-1-2.
 */
import { CONCRETES, ES, creepCoefficient, type Cement } from "./materials";
import { LOAD_TYPES, fireCombos, ulsCombos, type Combo, type LoadRow } from "./loads";
import { interactionCurve, mRd, nRdMax, type Section } from "./section";

export type Exposure = "X0" | "XC1" | "XC2" | "XC3/XC4" | "XD1/XS1" | "XD2/XS2" | "XD3/XS3";
export const COVER_DUR: Record<Exposure, number> = {
  X0: 10, XC1: 10, XC2: 20, "XC3/XC4": 25, "XD1/XS1": 30, "XD2/XS2": 35, "XD3/XS3": 40,
};
export type Fire = "-" | "REI 30" | "REI 60" | "REI 90" | "REI 120" | "REI 180" | "REI 240";

export interface WallInput {
  h: number; // paksuus [mm]
  lw: number; // vapaa korkeus [mm]
  L: number; // seinän pituus [mm]
  beta: number; // nurjahduspituuskerroin l0/lw
  concrete: string;
  fyk: number;
  reducedGamma: boolean;
  twoLayers: boolean;
  phiV: number; sV: number;
  phiH: number; sH: number;
  verticalOutside: boolean;
  cover: number; // nimellinen betonipeite uloimpaan teräkseen
  dCdev: number;
  exposure: Exposure;
  life100: boolean;
  RH: number; t0: number; cement: Cement;
  KFI: number;
  fire: Fire;
  fireSides: 1 | 2;
  loads: LoadRow[];
}

export interface Check {
  id: string;
  title: string;
  clause: string;
  value: string;
  limit: string;
  util: number | null; // käyttöaste, jos mielekäs
  ok: boolean;
}

export interface SectionResult {
  combo: string;
  where: string;
  N: number; // kN/m
  M0: number; // 1. kertaluvun momentti epätarkkuuksineen [kNm/m]
  e2: number; // mm
  M: number; // mitoitusmomentti [kNm/m]
  MRd: number;
  util: number;
  lambdaLim: number | null;
  slender: boolean;
  phiEf: number;
  Kr: number;
  Kphi: number;
}

export interface WallResult {
  errors: string[];
  warnings: string[];
  ok: boolean;
  maxUtil: number;
  checks: Check[];
  governing: SectionResult | null;
  points: SectionResult[];
  curve: { N: number; M: number }[];
  comboCount: number;
  values: {
    fcd: number; fyd: number; gc: number; gs: number; phiInf: number;
    AsV: number; AsH: number; rhoV: number; d: number;
    l0: number; lambda: number; ei: number; e0: number; selfWeight: number; NRdMax: number;
  } | null;
}

const fi = (x: number, n = 0) =>
  x.toLocaleString("fi-FI", { minimumFractionDigits: n, maximumFractionDigits: n });

/** Taulukko 5.4: [vähimmäispaksuus, a] sarakkeille μfi 0,35 (1-/2-puolinen) ja 0,7 (1-/2-puolinen). */
export const FIRE_TABLE: Record<Exclude<Fire, "-">, [number, number][]> = {
  "REI 30": [[100, 10], [120, 10], [120, 10], [120, 10]],
  "REI 60": [[110, 10], [120, 10], [130, 10], [140, 10]],
  "REI 90": [[120, 20], [140, 10], [140, 25], [170, 25]],
  "REI 120": [[150, 25], [160, 25], [160, 35], [220, 35]],
  "REI 180": [[180, 40], [200, 45], [210, 50], [270, 55]],
  "REI 240": [[230, 55], [250, 55], [270, 60], [350, 60]],
};

export function validate(i: WallInput): string[] {
  const e: string[] = [];
  const range = (v: number, a: number, b: number, n: string) => {
    if (!Number.isFinite(v) || v < a || v > b) e.push(`${n} pitää olla välillä ${fi(a, a % 1 ? 1 : 0)}–${fi(b, b % 1 ? 1 : 0)}.`);
  };
  range(i.h, 80, 1000, "Seinän paksuuden (mm)");
  range(i.lw, 500, 20000, "Seinän korkeuden (mm)");
  range(i.L, 100, 200000, "Seinän pituuden (mm)");
  range(i.beta, 0.5, 1, "Nurjahduspituuskertoimen");
  range(i.phiV, 5, 40, "Pystyteräksen halkaisijan (mm)");
  range(i.phiH, 5, 40, "Vaakateräksen halkaisijan (mm)");
  range(i.sV, 40, 1000, "Pystyterästen jaon (mm)");
  range(i.sH, 40, 1000, "Vaakaterästen jaon (mm)");
  range(i.cover, 5, 150, "Betonipeitteen (mm)");
  range(i.dCdev, 0, 30, "Mittapoikkeaman Δcdev (mm)");
  range(i.RH, 20, 100, "Suhteellisen kosteuden (%)");
  range(i.t0, 1, 1000, "Kuormituksen alkamisiän (d)");
  if (i.loads.length > 8) e.push("Kuormarivejä voi olla enintään 8.");
  for (const l of i.loads) {
    if (![l.N, l.eTop, l.eBot, l.qTop, l.qBot].every(Number.isFinite)) e.push(`Kuormarivillä "${l.name}" on virheellinen luku.`);
  }
  if (!e.length && i.twoLayers && 2 * layerDepth(i) >= i.h - i.phiV)
    e.push("Kaksi raudoituskerrosta ei mahdu seinään: pienennä betonipeitettä tai teräskokoa, tai valitse keskeinen raudoitus.");
  return e;
}

/** Pystyteräksen painopisteen etäisyys pinnasta kahdessa kerroksessa. */
function layerDepth(i: WallInput) {
  return i.cover + (i.verticalOutside ? 0 : i.phiH) + i.phiV / 2;
}

/** Momentti [kNm/m] ja leikkausvoima [kN/m] vaakapaineesta yksiaukkoisena, ξ = 0 ylhäällä. H [m]. */
export function lateral(qTop: number, qBot: number, H: number, xi: number) {
  const x = xi * H, dq = qBot - qTop;
  const RT = (qTop * H) / 2 + (dq * H) / 6;
  return {
    M: RT * x - (qTop * x * x) / 2 - (dq * x * x * x) / (6 * H),
    V: RT - qTop * x - (dq * x * x) / (2 * H),
  };
}

/** Keskialueen tarkastelupisteet; kohdassa 0,4 lineaarinen kuvio antaa tarkalleen 0,6·M02 + 0,4·M01. */
const MID = [0.4, 0.45, 0.5, 0.55, 0.6];

export function designWall(i: WallInput): WallResult {
  const errors = validate(i);
  if (errors.length)
    return { errors, warnings: [], ok: false, maxUtil: Infinity, checks: [], governing: null, points: [], curve: [], comboCount: 0, values: null };

  const warnings: string[] = [];
  const checks: Check[] = [];
  const b = 1000, Ac = b * i.h, H = i.lw / 1000;
  const fck = CONCRETES[i.concrete];
  const gc = i.reducedGamma ? 1.35 : 1.5, gs = i.reducedGamma ? 1.1 : 1.15;
  const fcd = (0.85 * fck) / gc, fyd = i.fyk / gs;
  const nL = i.twoLayers ? 2 : 1;
  const a1 = i.twoLayers ? layerDepth(i) : i.h / 2;
  const As1 = ((Math.PI * i.phiV ** 2) / 4) * (b / i.sV);
  const AsV = nL * As1;
  const AsH = nL * ((Math.PI * i.phiH ** 2) / 4) * (1000 / i.sH);
  const sec: Section = {
    b, h: i.h, fcd, fyd,
    layers: i.twoLayers ? [{ y: a1, As: As1 }, { y: i.h - a1, As: As1 }] : [{ y: i.h / 2, As: As1 }],
  };
  const d = i.h - a1;

  // Hoikkuus ja epätarkkuudet
  const l0 = i.beta * i.lw;
  const lambda = (l0 * Math.sqrt(12)) / i.h;
  const alphaH = Math.min(1, Math.max(2 / 3, 2 / Math.sqrt(H)));
  const ei = ((1 / 200) * alphaH * l0) / 2;
  const e0 = Math.max(i.h / 30, 20);
  const phiInf = creepCoefficient(fck, i.h, i.RH, i.t0, i.cement); // h0 = 2Ac/u = h
  const omega = (AsV * fyd) / (Ac * fcd);
  const gSelf = (25 * i.h) / 1000; // kN/m²

  // Tuuli voi vaikuttaa kumpaankin suuntaan: dir = ±1 kääntää tuulirivien vaakapaineen
  const pdir = (l: LoadRow, dir: number) => (l.type === "W" ? dir : 1);
  const M0at = (f: number[], xi: number, dir = 1) =>
    i.loads.reduce((s, l, k) => {
      const e = l.eTop + (l.eBot - l.eTop) * xi;
      return s + f[k] * ((l.N * e) / 1000 + pdir(l, dir) * lateral(l.qTop, l.qBot, H, xi).M);
    }, 0);
  const Nat = (f: number[], g: number, xi: number) => i.loads.reduce((s, l, k) => s + f[k] * l.N, 0) + g * gSelf * H * xi;
  const Vat = (f: number[], xi: number, dir: number) =>
    i.loads.reduce((s, l, k) => s + f[k] * (pdir(l, dir) * lateral(l.qTop, l.qBot, H, xi).V + (l.N * (l.eBot - l.eTop)) / 1000 / H), 0);
  const hasLateral = i.loads.some((l) => l.qTop !== 0 || l.qBot !== 0);
  const fqp = i.loads.map((l) => LOAD_TYPES[l.type].psi2);
  const M0qpMid = Math.max(...MID.map((x) => Math.abs(M0at(fqp, x)) + (Nat(fqp, 1, x) * ei) / 1000));

  const utilOf = (N: number, M: number) => {
    const m = mRd(sec, N * 1e3);
    return m === null || m <= 0 ? { MRd: 0, util: Infinity } : { MRd: m / 1e6, util: M / (m / 1e6) };
  };

  // alwaysSlender: 2. kertaluvun vaikutus mukaan myös, kun λ ≤ λlim (palotilanteen pienellä NEd,fi:llä λlim on suuri)
  const analyse = (c: Combo, dir: number, alwaysSlender = false): SectionResult[] => {
    const res: SectionResult[] = [];
    // Päät: 1. kertaluvun momentti
    for (const [xi, where] of [[0, "Yläpää"], [1, "Alapää"]] as const) {
      const N = Nat(c.f, c.gSelf, xi), Np = Math.max(N, 0);
      const M0 = Math.abs(M0at(c.f, xi, dir)) + (Np * ei) / 1000;
      const M = Math.max(M0, (Np * e0) / 1000);
      res.push({ combo: c.label, where, N, M0, e2: 0, M, ...utilOf(N, M), lambdaLim: null, slender: false, phiEf: 0, Kr: 1, Kphi: 1 });
    }
    // Keskialue: 2. kertaluvun vaikutukset nimellisen kaarevuuden menetelmällä
    const N = Nat(c.f, c.gSelf, 0.6), Nlow = Nat(c.f, c.gSelf, 0.4);
    const Mt = M0at(c.f, 0), Mb = M0at(c.f, 1);
    const M02 = Math.max(Math.abs(Mt), Math.abs(Mb));
    const Mmid = Math.max(...MID.map((x) => Math.abs(M0at(c.f, x, dir))), 0.4 * M02); // 5.8.8.2(2)
    // Raskaampi N antaa suuremman lisämomentin, kevyempi voi antaa pienemmän MRd:n
    for (const Nm of [N, Nlow]) {
      const Np = Math.max(Nm, 0);
      const M0 = Mmid + (Np * ei) / 1000;
      const n = (Np * 1e3) / (Ac * fcd);
      const phiEf = M0 > 0 ? phiInf * Math.min(1, M0qpMid / M0) : phiInf; // (5.19)
      let e2 = 0, Kr = 1, Kphi = 1, lambdaLim = Infinity, slender = false;
      if (n > 0) {
        const M01 = Math.abs(Mt) < Math.abs(Mb) ? Mt : Mb, M02s = M01 === Mt ? Mb : Mt;
        const rm = hasLateral || M02 <= (Np * ei) / 1000 ? 1 : M01 / M02s;
        lambdaLim = (20 * (1 / (1 + 0.2 * phiEf)) * Math.sqrt(1 + 2 * omega) * (1.7 - rm)) / Math.sqrt(n); // (5.13N)
        slender = alwaysSlender || lambda > lambdaLim;
        if (slender) {
          const nu = 1 + omega;
          Kr = Math.max(0, Math.min(1, (nu - n) / (nu - 0.4))); // (5.36)
          Kphi = Math.max(1, 1 + (0.35 + fck / 200 - lambda / 150) * phiEf); // (5.37)
          e2 = ((Kr * Kphi * (fyd / ES)) / (0.45 * d)) * (l0 ** 2 / 10); // (5.33), (5.34)
        }
      }
      const M = Math.max(M0 + (Np * e2) / 1000, (Np * e0) / 1000);
      res.push({ combo: c.label, where: "Keskialue", N: Nm, M0, e2, M, ...utilOf(Nm, M), lambdaLim, slender, phiEf, Kr, Kphi });
    }
    return res;
  };

  const combos = ulsCombos(i.loads, i.KFI);
  let points: SectionResult[] = [];
  let shear = { util: 0, V: 0, VRd: 0, combo: "" };
  const rhoL = Math.min(0.02, As1 / (b * d));
  const k = Math.min(2, 1 + Math.sqrt(200 / d));
  const dirs = i.loads.some((l) => l.type === "W" && (l.qTop !== 0 || l.qBot !== 0)) ? [1, -1] : [1];
  for (const c of combos) for (const dir of dirs) {
    points.push(...analyse(c, dir));
    for (const xi of [0, 1]) {
      const N = Nat(c.f, c.gSelf, xi);
      const V = Math.abs(Vat(c.f, xi, dir));
      const scp = Math.min(0.2 * fcd, (N * 1e3) / Ac);
      const vRd = Math.max((0.18 / gc) * k * Math.cbrt(100 * rhoL * fck), 0.035 * k ** 1.5 * Math.sqrt(fck)) + 0.15 * scp; // (6.2)
      const VRd = Math.max(0, (vRd * b * d) / 1e3);
      const util = V === 0 ? 0 : VRd > 0 ? V / VRd : Infinity;
      if (util > shear.util) shear = { util, V, VRd, combo: c.label };
    }
  }
  const governing = points.reduce((a, p) => (p.util > a.util ? p : a));
  const NRd0 = nRdMax(sec) / 1e3;

  const add = (id: string, title: string, clause: string, value: string, limit: string, util: number | null, ok: boolean) =>
    checks.push({ id, title, clause, value, limit, util, ok });

  add("nm", "Taivutus ja normaalivoima", "EC2 5.8.8, 6.1",
    `MEd = ${fi(governing.M, 1)} kNm/m, kun NEd = ${fi(governing.N)} kN/m`,
    governing.util === Infinity ? "Normaalivoima ylittää kestävyyden" : `MRd = ${fi(governing.MRd, 1)} kNm/m`,
    governing.util, governing.util <= 1);
  add("v", "Leikkaus seinän tasoa vastaan", "EC2 6.2.2", `VEd = ${fi(shear.V, 1)} kN/m`,
    shear.combo ? `VRd,c = ${fi(shear.VRd, 1)} kN/m` : "Ei leikkausrasitusta", shear.util, shear.util <= 1);

  // Raudoituksen vähimmäis- ja enimmäismäärät sekä jaot
  const vMin = 0.002 * Ac, vMax = 0.06 * Ac;
  add("asvmin", "Pystyraudoitus vähintään", "EC2 9.6.2(1)", `As,v = ${fi(AsV)} mm²/m`, `≥ 0,002·Ac = ${fi(vMin)} mm²/m`, vMin / AsV, AsV >= vMin);
  add("asvmax", "Pystyraudoitus enintään", "EC2 9.6.2(1), FI: 0,06·Ac", `As,v = ${fi(AsV)} mm²/m`, `≤ ${fi(vMax)} mm²/m`, AsV / vMax, AsV <= vMax);
  const sMaxV = Math.min(3 * i.h, 400);
  add("sv", "Pystyterästen jako", "EC2 9.6.2(3)", `${fi(i.sV)} mm`, `≤ min(3h; 400) = ${fi(sMaxV)} mm`, i.sV / sMaxV, i.sV <= sMaxV);
  const hMin = Math.max(0.25 * AsV, 0.001 * Ac);
  add("ash", "Vaakaraudoitus vähintään", "EC2 9.6.3(1)", `As,h = ${fi(AsH)} mm²/m`, `≥ max(0,25·As,v; 0,001·Ac) = ${fi(hMin)} mm²/m`, hMin / AsH, AsH >= hMin);
  add("sh", "Vaakaterästen jako", "EC2 9.6.3(2)", `${fi(i.sH)} mm`, "≤ 400 mm", i.sH / 400, i.sH <= 400);
  const clear = Math.min(i.sV - i.phiV, i.sH - i.phiH), clearMin = Math.max(20, i.phiV, i.phiH, 16 + 5);
  add("clear", "Terästen vapaa väli", "EC2 8.2(2), dg = 16 mm", `${fi(clear)} mm`, `≥ ${fi(clearMin)} mm`, null, clear >= clearMin);

  // Betonipeite
  const cDur = COVER_DUR[i.exposure] + (i.life100 && !["X0", "XC1"].includes(i.exposure) ? 5 : 0);
  if (i.twoLayers) {
    const need = (phi: number) => Math.max(phi, cDur, 10) + i.dCdev;
    const outer = i.verticalOutside ? i.phiV : i.phiH, inner = i.verticalOutside ? i.phiH : i.phiV;
    const cReq = Math.max(need(outer), need(inner) - outer);
    add("cover", "Betonipeitteen nimellisarvo", "EC2 4.4.1, FI: taulukko cmin,dur", `cnom = ${fi(i.cover)} mm`,
      `≥ ${fi(cReq)} mm (cmin,dur ${fi(cDur)} + Δcdev ${fi(i.dCdev)}, tartunta huomioitu)`, null, i.cover >= cReq);
  } else {
    const c = i.h / 2 - i.phiV / 2 - i.phiH;
    const cReq = Math.max(i.phiV, i.phiH, cDur, 10) + i.dCdev;
    add("cover", "Betonipeite keskeisessä raudoituksessa", "EC2 4.4.1", `c = ${fi(c)} mm`, `≥ ${fi(cReq)} mm`, null, c >= cReq);
  }

  // Palo
  if (i.fire !== "-") {
    // Likiarvoa ηfi = 0,7 ei käytetä Suomessa (EN 1992-1-2 2.4.2(3), FI): kuormat lasketaan palotilanteen yhdistelmistä.
    // μfi = NEd,fi/NRd, kun epäkeskisyys pysyy samana: haetaan kerroin t, jolla kestävyys saavutetaan
    const fp = dedupe(fireCombos(i.loads).flatMap((c) => dirs.flatMap((dir) => analyse(c, dir, true))));
    const mu = Math.max(...fp.map((p) => {
      if (p.N <= 0) return p.util;
      let lo = 0, hi = (NRd0 / p.N) * 1.01;
      for (let k = 0; k < 40; k++) {
        const t = (lo + hi) / 2;
        if (utilOf(p.N * t, p.M * t).util <= 1) lo = t; else hi = t;
      }
      return lo > 0 ? 1 / lo : Infinity;
    }));
    const row = FIRE_TABLE[i.fire];
    const [hReq, aReq] = row[(mu <= 0.35 ? 0 : 2) + (i.fireSides - 1)];
    const a = i.twoLayers ? a1 : i.h / 2;
    const slim = i.lw / i.h <= 40;
    add("fire", `Palonkesto ${i.fire}, ${i.fireSides === 1 ? "yksipuolinen" : "kaksipuolinen"} palo`, "EN 1992-1-2 5.4.2, taulukko 5.4",
      `h = ${fi(i.h)} mm, a = ${fi(a)} mm, μfi = ${Number.isFinite(mu) ? fi(mu, 2) : "yli 0,7"}`,
      `h ≥ ${hReq} mm, a ≥ ${aReq} mm, μfi ≤ 0,7, lw/h ≤ 40`, null, i.h >= hReq && a >= aReq && slim && mu <= 0.7 + 1e-9);
  }

  if (i.L < 4 * i.h) warnings.push("Seinän pituus on alle 4 × paksuus: rakenne on mitoitettava pilarina (EC2 9.6.1(1)).");
  if (AsV > 0.02 * Ac) warnings.push("Pystyraudoitus ylittää 0,02·Ac: tarvitaan haat pilarin sääntöjen mukaan (EC2 9.6.4(1)).");
  if (i.twoLayers && i.phiV > 16 && !(!i.verticalOutside && i.cover + i.phiH > 2 * i.phiV))
    warnings.push("Uloimmat pystyteräkset sidotaan haoilla, vähintään 4 kpl/m² (EC2 9.6.4(2)).");
  else if (i.twoLayers && i.verticalOutside) warnings.push("Kun pystyteräkset ovat uloimpana, tarvitaan sidehaat vähintään 4 kpl/m², ellei käytetä hitsattuja verkkoja (EC2 9.6.4(2)).");
  if (!i.twoLayers) warnings.push("Keskeisessä raudoituksessa vähimmäisraudoitusta ei voi jakaa molempiin pintoihin (EC2 9.6.2(2)). Tarkista halkeilu ja käsittelytilanteet erikseen.");
  if (points.some((p) => p.N < 0)) warnings.push("Seinässä esiintyy vetoa. Raudoituksen ankkurointi ja jatkokset on tarkistettava vedolle.");
  if (lambda > 140) warnings.push("Hoikkuus λ on yli 140. Seinä on poikkeuksellisen hoikka, joten harkitse paksumpaa seinää.");

  const maxUtil = Math.max(governing.util, shear.util);
  return {
    errors: [], warnings, checks, governing, comboCount: combos.length * dirs.length, maxUtil,
    ok: checks.every((c) => c.ok),
    points: dedupe(points), curve: interactionCurve(sec),
    values: {
      fcd, fyd, gc, gs, phiInf, AsV, AsH, rhoV: AsV / Ac, d, l0, lambda, ei, e0,
      selfWeight: gSelf * H, NRdMax: NRd0,
    },
  };
}

function dedupe(p: SectionResult[]): SectionResult[] {
  const m = new Map<string, SectionResult>();
  for (const x of p) m.set(`${x.where}|${x.N.toFixed(1)}|${x.M.toFixed(2)}`, x);
  return [...m.values()];
}

/** Etsii pienimmän pystyteräsmäärän (ja sille vaakaraudoituksen), jolla raudoituksen tarkistukset täyttyvät; strict vaatii myös peitteen ja palon. */
export function suggest(i: WallInput, strict = false): WallInput | null {
  if (validate({ ...i, twoLayers: false }).length) return null;
  const S = [100, 125, 150, 200, 250, 300, 400];
  const area = (p: number, s: number) => (p * p) / s;
  const vs = [8, 10, 12, 16, 20, 25].flatMap((p) => S.map((s) => ({ p, s }))).sort((x, y) => area(x.p, x.s) - area(y.p, y.s) || x.p - y.p);
  const hs = [8, 10, 12, 16].flatMap((p) => S.map((s) => ({ p, s }))).sort((x, y) => area(x.p, x.s) - area(y.p, y.s) || x.p - y.p);
  const nL = i.twoLayers ? 2 : 1;
  const As = (p: number, s: number) => (nL * Math.PI * p * p * 250) / s;
  for (const v of vs) {
    if (As(v.p, v.s) < 2 * i.h || v.s > 3 * i.h) continue;
    const hz = hs.find((x) => As(x.p, x.s) >= Math.max(0.25 * As(v.p, v.s), i.h));
    if (!hz) continue;
    const c = { ...i, phiV: v.p, sV: v.s, phiH: hz.p, sH: hz.s };
    const r = designWall(c);
    if (r.errors.length) continue;
    // Peite ja palo riippuvat myös lähtötiedoista, joita ehdotus ei muuta
    if (r.checks.every((x) => x.ok || (!strict && (x.id === "cover" || x.id === "fire")))) return c;
  }
  return null;
}

export const DEFAULT_INPUT: WallInput = {
  h: 200, lw: 3000, L: 6000, beta: 1, concrete: "C30/37", fyk: 500, reducedGamma: false,
  twoLayers: true, phiV: 10, sV: 200, phiH: 8, sH: 200, verticalOutside: false,
  cover: 25, dCdev: 10, exposure: "XC1", life100: false, RH: 50, t0: 28, cement: "N",
  KFI: 1, fire: "REI 60", fireSides: 1,
  loads: [
    { name: "Yläkerrat", type: "G", N: 250, eTop: 0, eBot: 0, qTop: 0, qBot: 0 },
    { name: "Yläkerrat", type: "A", N: 60, eTop: 0, eBot: 0, qTop: 0, qBot: 0 },
    { name: "Välipohja", type: "G", N: 35, eTop: 50, eBot: 0, qTop: 0, qBot: 0 },
    { name: "Välipohja", type: "A", N: 12, eTop: 50, eBot: 0, qTop: 0, qBot: 0 },
    { name: "Tuuli", type: "W", N: 0, eTop: 0, eBot: 0, qTop: 0.8, qBot: 0.8 },
  ],
};
