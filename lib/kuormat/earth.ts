import { outOfRange } from "./util";

/** Maanpaine pystysuoraa seinää vastaan, SFS-EN 1997-1 luku 9. Yksiköt m, kN/m², kN/m ja kNm/m. */

const rad = (a: number) => (a * Math.PI) / 180;
export const GW = 10; // veden tilavuuspaino kN/m³

export interface Soil { name: string; t: number; g: number; gsat: number; phi: number; c: number }
export interface EarthInput {
  H: number; // maata vasten oleva korkeus
  state: "lepo" | "aktiivi";
  soils: Soil[]; // ylhäältä alas; viimeinen kerros jatkuu alareunaan
  beta: number; // maanpinnan kaltevuus ylöspäin seinästä [°]
  delta: number; // seinäkitka δ/φ, vain aktiivipaine
  q: number; // tasainen pintakuorma, muuttuva
  water: boolean;
  zw: number; // vedenpinnan syvyys maanpinnasta
  comp: number; // tiivistyspaineen vähimmäisarvo
  KFI: number;
}
export const EARTH_DEFAULT: EarthInput = {
  H: 3, state: "lepo", soils: [{ name: "Sora", t: 3, g: 19, gsat: 21, phi: 36, c: 0 }],
  beta: 0, delta: 0, q: 5, water: false, zw: 2, comp: 0, KFI: 1,
};

export function validateEarth(i: EarthInput) {
  const e = outOfRange(i, [["H", "Seinän korkeus H", 0.1, 30], ["beta", "Maanpinnan kaltevuus", 0, 45], ["delta", "Seinäkitka δ/φ", 0, 1], ["q", "Pintakuorma q", 0, 500], ["comp", "Tiivistyspaine", 0, 100], ["KFI", "Kuormakerroin KFI", 0.9, 1.1]]);
  if (i.water) e.push(...outOfRange(i, [["zw", "Vedenpinnan syvyys", 0, 100]]));
  if (!i.soils.length) e.push("Lisää vähintään yksi maakerros.");
  i.soils.forEach((s, k) => {
    e.push(...outOfRange(s, [["t", "Paksuus", 0.05, 100], ["g", "Tilavuuspaino γ", 5, 30], ["gsat", "Kyllästetty tilavuuspaino", 10.5, 30], ["phi", "Kitkakulma φ′", 10, 50], ["c", "Koheesio c′", 0, 200]]).map((m) => `Kerros ${k + 1}, ${m[0].toLowerCase()}${m.slice(1)}`));
    if (s.gsat < s.g) e.push(`Kerros ${k + 1}: kyllästetty tilavuuspaino ei voi olla pienempi kuin γ.`);
    if (i.beta >= s.phi) e.push(`Kerros ${k + 1}: maanpinnan kaltevuuden on oltava kitkakulmaa pienempi.`);
  });
  return e;
}

/** Lepopainekerroin, 9.5.2: K0 = (1 − sinφ′)·(1 + sinβ), normaalikonsolidoitu maa. */
export const K0 = (phi: number, beta = 0) => (1 - Math.sin(rad(phi))) * (1 + Math.sin(rad(beta)));

/** Aktiivipaineen vaakakomponentin kerroin, Coulomb, pystysuora seinä. */
export function Kah(phi: number, delta = 0, beta = 0) {
  const p = rad(phi), d = rad(delta), b = rad(beta);
  const r = Math.sqrt((Math.sin(p + d) * Math.sin(p - b)) / (Math.cos(d) * Math.cos(b)));
  return Math.cos(p) ** 2 / (1 + r) ** 2; // Ka·cosδ
}

export interface Level { z: number; sv: number; u: number; soil: number; q: number; e: number; K: number }
type Line = { z1: number; z2: number; a: number; b: number };

const area = (s: Line[]) => s.reduce((x, l) => x + ((l.a + l.b) / 2) * (l.z2 - l.z1), 0);
/** Staattinen momentti alareunan suhteen. */
const moment = (s: Line[], H: number) => s.reduce((x, l) => {
  const t = l.z2 - l.z1, m = H - l.z2; // kolmiot: a yläreunassa, b alareunassa
  return x + (l.a * t / 2) * (m + (2 * t) / 3) + (l.b * t / 2) * (m + t / 3);
}, 0);
/** max(suora, raja) paloina. */
function atLeast(l: Line, lo: number): Line[] {
  const { a, b, z1, z2 } = l;
  if (a >= lo && b >= lo) return [l];
  if (a <= lo && b <= lo) return [{ z1, z2, a: lo, b: lo }];
  const z = z1 + ((lo - a) / (b - a)) * (z2 - z1);
  return a < lo ? [{ z1, z2: z, a: lo, b: lo }, { z1: z, z2, a: lo, b }] : [{ z1, z2: z, a, b: lo }, { z1: z, z2, a: lo, b: lo }];
}

export function earth(i: EarthInput) {
  const errors = validateEarth(i);
  if (errors.length) return { errors, warnings: [] as string[], values: null };
  const zw = i.water ? i.zw : Infinity;
  const levels: Level[] = [], G: Line[] = [], T: Line[] = [], W: Line[] = [];
  let z = 0, sv = 0;
  const coef = i.soils.map((s) => (i.state === "lepo" ? K0(s.phi, i.beta) : Kah(s.phi, s.phi * i.delta, i.beta)));
  for (let k = 0; k < i.soils.length && z < i.H - 1e-9; k++) {
    const s = i.soils[k], K = coef[k], bot = k === i.soils.length - 1 ? i.H : Math.min(i.H, z + s.t);
    const red = i.state === "aktiivi" ? 2 * s.c * Math.sqrt(K) : 0; // koheesio pienentää vain aktiivipainetta
    const cuts = [z, ...(zw > z && zw < bot ? [zw] : []), bot];
    for (let n = 1; n < cuts.length; n++) {
      const [z1, z2] = [cuts[n - 1], cuts[n]], wet = z1 >= zw - 1e-9, sv2 = sv + (z2 - z1) * (wet ? s.gsat - GW : s.g);
      const u = (y: number) => Math.max(0, y - zw) * GW;
      const lo = Math.max(0, i.comp);
      const line = (q: number) => atLeast({ z1, z2, a: K * (sv + q) - red, b: K * (sv2 + q) - red }, lo);
      const g = line(0), t = line(i.q);
      G.push(...g); T.push(...t);
      if (wet) W.push({ z1, z2, a: u(z1), b: u(z2) });
      levels.push({ z: z1, sv, u: u(z1), soil: k, K, e: g[0].a, q: t[0].a - g[0].a }, { z: z2, sv: sv2, u: u(z2), soil: k, K, e: g[g.length - 1].b, q: t[t.length - 1].b - g[g.length - 1].b });
      sv = sv2;
    }
    z = bot;
  }
  const part = (s: Line[]) => ({ E: area(s), M: moment(s, i.H) });
  const g = part(G), t = part(T), w = part(W), q = { E: t.E - g.E, M: t.M - g.M };
  const f = (gG: number, gQ: number) => ({ E: i.KFI * (gG * (g.E + w.E) + gQ * q.E), M: i.KFI * (gG * (g.M + w.M) + gQ * q.M) });
  const design = [{ label: "6.10a", ...f(1.35, 0) }, { label: "6.10b", ...f(1.15, 1.5) }];
  const warnings: string[] = [];
  if (i.state === "aktiivi") warnings.push("Aktiivipaine edellyttää, että seinä pääsee siirtymään. Käytä kellarin seinälle ja muulle tuetulle seinälle lepopainetta.");
  if (!i.water) warnings.push("Vedenpainetta ei ole mukana. Varmista, että seinän tausta kuivatetaan.");
  if (i.state === "aktiivi" && i.soils.some((s) => s.c > 0)) warnings.push("Koheesio pienentää maanpainetta. Varmista, että se säilyy koko käyttöiän.");
  return { errors, warnings, values: { levels, coef, soil: g, surcharge: q, water: w, total: { E: g.E + q.E + w.E, M: g.M + q.M + w.M }, design } };
}
