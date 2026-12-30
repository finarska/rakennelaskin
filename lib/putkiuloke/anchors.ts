/**
 * Pohjalevyn jälkiasennettujen ankkurien mitoitus, SFS-EN 1992-4:2018 (luvut 6 ja 7.2).
 * Kaksi riviä, kaksi ankkuria rivissä. Yksiköt: N, mm, MPa. Tuotekohtaiset arvot annetaan lähtötietoina.
 */
import { ES } from "../seina/materials";

export interface AnchorInput {
  anchor: "mek" | "kem"; // mekaaninen tai kemiallinen
  da: number; hef: number;
  NRks: number; VRks: number; // teräksen ominaiskestävyydet [kN/ankkuri]
  NRkp: number; // ulosveto [kN/ankkuri], mekaaninen
  tauRk: number; tauUcr: number; psi0sus: number; // tartuntalujuudet [MPa], kemiallinen
  k8: number;
  gInst: number; gMsN: number; gMsV: number;
  cracked: boolean;
  denseRebar: boolean; // raudoitusväli alle 150 mm → pintakerroksen lohkeilukerroin
  ccrSp: number; hmin: number; cmin: number; smin: number;
}

export interface AnchorGeometry {
  s1: number; s2: number; // rivien pystyväli ja ankkurien vaakaväli
  cTop: number; cBot: number; cSide: number; // reunaetäisyydet lähimmästä ankkurista
  h: number; // betonin paksuus
  fck: number;
}

/** Ankkurien teholliset jännityspinta-alat [mm²]. */
export const AS: Record<number, number> = { 8: 36.6, 10: 58, 12: 84.3, 16: 157, 20: 245, 24: 353 };

export interface PlateForces { Ttop: number; Tbot: number; sigma: number; x: number }

/**
 * Voimat jäykän levyn alla (6.2.1): tasopysyy tasona, betoni lineaarinen ja vain puristettuna, ankkurit vain vedettyinä.
 * N veto +, M + kun yläreuna on vedetty. sigma = suurin puristusjännitys, x = puristusvyöhykkeen korkeus.
 */
export function plateForces(N: number, M: number, p: { hb: number; bb: number; s1: number; As: number; Ec: number }): PlateForces {
  if (M < 0) { const r = plateForces(N, -M, p); return { ...r, Ttop: r.Tbot, Tbot: r.Ttop }; }
  const H = p.hb / 2, EA = 2 * p.As * ES;
  // ε(y) = e + k·y, y levyn keskeltä ylös
  const at = (e: number, k: number) => {
    const T1 = EA * Math.max(0, e + (k * p.s1) / 2), T2 = EA * Math.max(0, e - (k * p.s1) / 2);
    let C = 0, Mc = 0, x = 0;
    const lo = e - k * H, hi = e + k * H;
    if (lo < 0) {
      x = hi <= 0 ? 2 * H : -lo / k;
      const a = -lo, b = hi <= 0 ? -hi : 0; // puristusjännitys ala- ja yläpäässä / Ec
      C = p.Ec * p.bb * x * (a + b) / 2;
      const arm = (x * (a + 2 * b)) / (3 * (a + b)); // alareunasta
      Mc = C * (H - arm);
    }
    return { N: T1 + T2 - C, M: ((T1 - T2) * p.s1) / 2 + Mc, T1, T2, sigma: p.Ec * Math.max(0, -lo), x };
  };
  const solveE = (k: number) => {
    const span = k * H + (Math.abs(N) + 1) / Math.min(EA, p.Ec * p.bb * H) + 1e-12;
    let a = -span, b = span;
    for (let j = 0; j < 60; j++) { const m = (a + b) / 2; if (at(m, k).N < N) a = m; else b = m; }
    return at((a + b) / 2, k);
  };
  let k1 = 0, k2 = 1e-9;
  while (solveE(k2).M < M && k2 < 1) k2 *= 4;
  for (let j = 0; j < 50; j++) { const m = (k1 + k2) / 2; if (solveE(m).M < M) k1 = m; else k2 = m; }
  const r = solveE(k2);
  return { Ttop: r.T1, Tbot: r.T2, sigma: r.sigma, x: r.x };
}

/** Murtokartion kestävyys vedossa ilman osavarmuuslukua, 7.2.1.4 (myös halkaisu 7.2.1.7 omalla reunaetäisyydellään). */
export function cone(N0: number, ccr: number, rows: { top: number; bot: number }, a: AnchorInput, g: AnchorGeometry) {
  const T = rows.top + rows.bot, both = rows.top > 0 && rows.bot > 0;
  const up = rows.top > 0 ? g.cTop : g.cTop + g.s1, down = rows.bot > 0 ? g.cBot : g.cBot + g.s1;
  const height = Math.min(ccr, up) + (both ? Math.min(g.s1, 2 * ccr) : 0) + Math.min(ccr, down);
  const width = 2 * Math.min(ccr, g.cSide) + Math.min(g.s2, 2 * ccr);
  const area = (height * width) / (2 * ccr) ** 2;
  const psiS = Math.min(1, 0.7 + (0.3 * Math.min(up, down, g.cSide)) / ccr);
  const psiRe = a.denseRebar ? Math.min(1, 0.5 + a.hef / 200) : 1;
  const eN = both ? (Math.abs(rows.top - rows.bot) / T) * (g.s1 / 2) : 0;
  const psiEc = 1 / (1 + (2 * eN) / (2 * ccr));
  return { R: N0 * area * psiS * psiRe * psiEc, area, psiS, psiRe, psiEc };
}

export const coneBasic = (a: AnchorInput, fck: number) => (a.cracked ? 7.7 : 11) * Math.sqrt(fck) * a.hef ** 1.5;

/** Yhdistetty ulosveto ja murtokartio, 7.2.1.6 (kemiallinen ankkuri). alphaSus = pitkäaikaisen kuorman osuus. */
export function bondResistance(rows: { top: number; bot: number }, alphaSus: number, a: AnchorInput, g: AnchorGeometry) {
  const psiSus = Math.min(1, a.psi0sus + 1 - alphaSus);
  const N0 = psiSus * a.tauRk * Math.PI * a.da * a.hef;
  const scr = Math.min(7.3 * a.da * Math.sqrt(psiSus * a.tauUcr), 3 * a.hef);
  const both = rows.top > 0 && rows.bot > 0, n = both ? 4 : 2;
  const s = both ? (g.s1 + g.s2) / 2 : g.s2;
  const tauC = ((a.cracked ? 7.7 : 11) / (Math.PI * a.da)) * Math.sqrt(a.hef * g.fck);
  const g0 = Math.max(1, Math.sqrt(n) - (Math.sqrt(n) - 1) * (a.tauRk / tauC) ** 1.5);
  const psiG = Math.max(1, g0 - Math.sqrt(Math.min(1, s / scr)) * (g0 - 1));
  const c = cone(N0, scr / 2, rows, a, g);
  return { ...c, R: c.R * psiG, psiSus, psiG };
}

/** Betonin reunan murtuminen reunaa kohti leikattaessa, 7.2.2.5. Koko leikkaus reunaa lähimmälle riville. */
export function edgeResistance(c1: number, a: AnchorInput, g: AnchorGeometry) {
  const lf = Math.min(a.hef, 12 * a.da);
  const al = 0.1 * Math.sqrt(lf / c1), be = 0.1 * (a.da / c1) ** 0.2;
  const V0 = (a.cracked ? 1.7 : 2.4) * a.da ** al * lf ** be * Math.sqrt(g.fck) * c1 ** 1.5;
  const c2 = Math.min(g.cSide, 1.5 * c1);
  const area = ((2 * c2 + Math.min(g.s2, 3 * c1)) * Math.min(g.h, 1.5 * c1)) / (4.5 * c1 * c1);
  const psiS = Math.min(1, 0.7 + (0.3 * g.cSide) / (1.5 * c1));
  const psiH = Math.max(1, Math.sqrt((1.5 * c1) / g.h));
  return { R: V0 * area * psiS * psiH, V0, area, psiS, psiH };
}

export interface Mode { id: string; E: number; R: number } // N

/** Kaikki murtotavat mitoitusarvoina. V alaspäin +. */
export function anchorModes(f: { Ttop: number; Tbot: number }, V: number, alphaSus: number, a: AnchorInput, g: AnchorGeometry) {
  const gMc = 1.5 * a.gInst, T = f.Ttop + f.Tbot, one = Math.max(f.Ttop, f.Tbot) / 2;
  // Mitätön veto toisessa rivissä jätetään pois ryhmästä: laskennan pyöristys ei saa muuttaa pinta-alaa.
  const rows = { top: f.Ttop > 1e-3 * T ? f.Ttop : 0, bot: f.Tbot > 1e-3 * T ? f.Tbot : 0 };
  const tension: Mode[] = [], N0c = coneBasic(a, g.fck);
  if (T > 1) {
    tension.push({ id: "steelN", E: one, R: (a.NRks * 1e3) / a.gMsN });
    if (a.anchor === "mek") tension.push({ id: "pull", E: one, R: (a.NRkp * 1e3) / gMc });
    else tension.push({ id: "bond", E: T, R: bondResistance(rows, alphaSus, a, g).R / gMc });
    tension.push({ id: "cone", E: T, R: cone(N0c, 1.5 * a.hef, rows, a, g).R / gMc });
    if (!a.cracked) {
      const Np = a.anchor === "mek" ? a.NRkp * 1e3 : a.tauRk * Math.PI * a.da * a.hef;
      tension.push({ id: "split", E: T, R: cone(Math.min(Np, N0c), a.ccrSp, rows, a, g).R / gMc });
    }
  }
  const shear: Mode[] = [], Va = Math.abs(V);
  if (Va > 1) {
    const all = { top: 1, bot: 1 };
    let cp = cone(N0c, 1.5 * a.hef, all, a, g).R;
    if (a.anchor === "kem") cp = Math.min(cp, bondResistance(all, alphaSus, a, g).R);
    shear.push({ id: "steelV", E: Va / 4, R: (a.VRks * 1e3) / a.gMsV });
    shear.push({ id: "pry", E: Va, R: (a.k8 * cp) / gMc });
    const c1 = V > 0 ? g.cBot : g.cTop;
    // 7.2.2.5(1): reunan murtumista ei tarkisteta, jos reunat ovat vähintään max(10·hef; 60·d) päässä.
    if (c1 < Math.max(10 * a.hef, 60 * a.da)) shear.push({ id: "edge", E: Va, R: edgeResistance(c1, a, g).R / gMc });
  }
  const u = (m: Mode[], steel: boolean) => Math.max(0, ...m.filter((x) => x.id.startsWith("steel") === steel).map((x) => x.E / x.R));
  // Taulukko 7.3: teräs neliöllisesti, betoni eksponentilla 1,5.
  const interSteel = u(tension, true) ** 2 + u(shear, true) ** 2;
  const interConc = Math.min(1e3, u(tension, false)) ** 1.5 + Math.min(1e3, u(shear, false)) ** 1.5;
  return { tension, shear, interSteel, interConc };
}
