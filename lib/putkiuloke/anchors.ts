/**
 * Pohjalevyn ankkurien mitoitus, SFS-EN 1992-4:2018 (luvut 6 ja 7.2): jälkiasennetut ankkurit ja betoniin
 * valetun kiinnityslevyn kannalliset tapit. Kaksi riviä, kaksi ankkuria rivissä. Yksiköt: N, mm, MPa.
 * Jälkiasennettujen ankkurien tuotekohtaiset arvot annetaan lähtötietoina.
 */
import { ES } from "../seina/materials";

export interface AnchorInput {
  anchor: "mek" | "kem"; // mekaaninen tai kemiallinen
  cast?: boolean; // betoniin valettu kannallinen tappi (k1 = 8,9 / 12,7)
  coneFactor?: number; // valmistajan taulukkoarvo / laskettu kartion kestävyys, enintään 1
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

export interface Stud { dh: number; k: number; th: number; fu: number; fy: number }
/**
 * Kiinnityslevyn tapit: kannan halkaisija dh ja paksuus k piirtoa varten, th = kannan tasapaksu osa [mm].
 * STUDS: kannalliset tapit EN ISO 13918 SD1, S235J2+C450. BARS: kannalliset harjatangot B500B (Strong-levyt).
 */
const SD = { fu: 450, fy: 350 }, B500B = { th: 4, fu: 550, fy: 500 };
export const STUDS: Record<number, Stud> = { 10: { dh: 19, k: 7, th: 7, ...SD }, 13: { dh: 25, k: 8, th: 8, ...SD }, 16: { dh: 32, k: 8, th: 8, ...SD } };
export const BARS: Record<number, Stud> = { 16: { dh: 38, k: 10, ...B500B }, 20: { dh: 46, k: 12, ...B500B }, 25: { dh: 55, k: 13, ...B500B } };

/** Tapin ominaisarvot mitoista: 7.2.1.3, 7.2.1.5 (k2 = 7,5 / 10,5, dh enintään 6·th + d), 7.2.2.3 (k6 = 0,6 tai 0,5) ja taulukko 4.1. */
export function studValues(d: number, hef: number, cracked: boolean, fck: number, S: Stud) {
  const A = (Math.PI * d * d) / 4, Ah = (Math.PI / 4) * (Math.min(S.dh, 6 * S.th + d) ** 2 - d * d);
  return {
    cast: true, anchor: "mek" as const, da: d, hef, As: A,
    NRks: (A * S.fu) / 1e3, VRks: ((S.fu <= 500 ? 0.6 : 0.5) * A * S.fu) / 1e3, NRkp: ((cracked ? 7.5 : 10.5) * Ah * fck) / 1e3,
    k8: hef < 60 ? 1 : 2, gInst: 1, gMsN: Math.max(1.4, (1.2 * S.fu) / S.fy),
    gMsV: S.fu <= 800 && S.fy / S.fu <= 0.8 ? Math.max(1.25, S.fu / S.fy) : 1.5,
  };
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
  const H = p.hb / 2, EA = 2 * p.As * ES, B = p.Ec * p.bb;
  // Yksikkökaarevuudella, puristusvyöhykkeen korkeus x alareunasta: ε(y) = y − (x − H), y levyn keskeltä ylös.
  const at = (x: number) => {
    const T1 = EA * Math.max(0, p.s1 / 2 - x + H), T2 = EA * Math.max(0, -p.s1 / 2 - x + H), C = (B * x * x) / 2;
    return { N: T1 + T2 - C, M: ((T1 - T2) * p.s1) / 2 + C * (H - x / 3), T1, T2 };
  };
  const g = (x: number) => { const r = at(x); return r.N * M - N * r.M; };
  if (g(0) <= 0) { // koko levy irti betonista
    if (N <= 0) return { Ttop: 0, Tbot: 0, sigma: 0, x: 0 };
    return { Ttop: N / 2 + M / p.s1, Tbot: N / 2 - M / p.s1, sigma: 0, x: 0 };
  }
  if (g(2 * H) >= 0) // koko levy puristettu
    return { Ttop: 0, Tbot: 0, sigma: -N / (p.hb * p.bb) + (6 * M) / (p.bb * p.hb ** 2), x: 2 * H };
  let a = 0, b = 2 * H;
  for (let j = 0; j < 45; j++) { const m = (a + b) / 2; if (g(m) > 0) a = m; else b = m; }
  const x = (a + b) / 2, r = at(x), k = Math.abs(M) > 0 ? M / r.M : N / r.N;
  return { Ttop: k * r.T1, Tbot: k * r.T2, sigma: k * p.Ec * x, x };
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

export const coneBasic = (a: AnchorInput, fck: number) => (a.cast ? (a.cracked ? 8.9 : 12.7) : a.cracked ? 7.7 : 11) * Math.sqrt(fck) * a.hef ** 1.5 * (a.coneFactor ?? 1);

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

/**
 * Betonin reunan murtuminen, 7.2.2.5, reunaa lähimmälle ankkuririville: c1 = etäisyys tarkasteltavaan reunaan,
 * s = rivin ankkuriväli, ca ja cb = rivin päiden etäisyydet poikittaisiin reunoihin.
 */
function edgeCone(edge: number, s: number, ca: number, cb: number, a: AnchorInput, g: AnchorGeometry) {
  // Kapea ja ohut rakenneosa: c1 korvataan arvolla c1' (kaava 7.49), muuten tulos on tarpeettoman varovainen.
  const wide = Math.max(ca, cb), near = Math.min(ca, cb), narrow = wide < 1.5 * edge && g.h < 1.5 * edge;
  const c1 = narrow ? Math.min(edge, Math.max(wide / 1.5, g.h / 1.5, s / 3)) : edge;
  const lf = Math.min(a.hef, a.da <= 24 ? 12 * a.da : Math.max(8 * a.da, 300));
  const al = 0.1 * Math.sqrt(lf / c1), be = 0.1 * (a.da / c1) ** 0.2;
  const V0 = (a.cracked ? 1.7 : 2.4) * a.da ** al * lf ** be * Math.sqrt(g.fck) * c1 ** 1.5;
  const area = ((Math.min(ca, 1.5 * c1) + Math.min(cb, 1.5 * c1) + Math.min(s, 3 * c1)) * Math.min(g.h, 1.5 * c1)) / (4.5 * c1 * c1);
  const psiS = Math.min(1, 0.7 + (0.3 * near) / (1.5 * c1));
  const psiH = Math.max(1, Math.sqrt((1.5 * c1) / g.h));
  return { R: V0 * area * psiS * psiH, V0, area, psiS, psiH };
}
/** Leikkaus kohti ylä- tai alareunaa: koko leikkaus reunaa lähimmälle riville. */
export const edgeResistance = (edge: number, a: AnchorInput, g: AnchorGeometry) => edgeCone(edge, g.s2, g.cSide, g.cSide, a, g);
/** Leikkaus sivureunan suuntaan: ψα,V = 2, ja reunaa lähimmälle sarakkeelle tulee puolet leikkauksesta (6.2.2.2). */
export const sideEdgeResistance = (a: AnchorInput, g: AnchorGeometry) => 2 * edgeCone(g.cSide, g.s1, g.cTop, g.cBot, a, g).R;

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
    const far = Math.max(10 * a.hef, 60 * a.da);
    if (c1 < far) shear.push({ id: "edge", E: Va, R: edgeResistance(c1, a, g).R / gMc });
    if (g.cSide < far) shear.push({ id: "side", E: Va / 2, R: sideEdgeResistance(a, g) / gMc });
  }
  const u = (m: Mode[], steel: boolean) => Math.max(0, ...m.filter((x) => x.id.startsWith("steel") === steel).map((x) => x.E / x.R));
  // Taulukko 7.3: teräs neliöllisesti, betoni eksponentilla 1,5.
  const interSteel = u(tension, true) ** 2 + u(shear, true) ** 2;
  const interConc = Math.min(1e3, u(tension, false)) ** 1.5 + Math.min(1e3, u(shear, false)) ** 1.5;
  return { tension, shear, interSteel, interConc };
}
