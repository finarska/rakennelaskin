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
  /** Seinän toisella puolella oleva maa, joka tasaa painetta. */
  bal: boolean;
  H2: number; // maan korkeus seinän alareunasta
  state2: "lepo" | "aktiivi";
  g2: number;
  gsat2: number;
  phi2: number;
  hw2: number; // vedenpinnan korkeus alareunasta, 0 = ei vettä
}
export const EARTH_DEFAULT: EarthInput = {
  H: 3, state: "lepo", soils: [{ name: "Sora", t: 3, g: 19, gsat: 21, phi: 36, c: 0 }],
  beta: 0, delta: 0, q: 5, water: false, zw: 2, comp: 0, KFI: 1,
  bal: false, H2: 1, state2: "lepo", g2: 19, gsat2: 21, phi2: 36, hw2: 0,
};

export function validateEarth(i: EarthInput) {
  const e = outOfRange(i, [["H", "Seinän korkeus H", 0.1, 30], ["beta", "Maanpinnan kaltevuus", 0, 45], ["delta", "Seinäkitka δ/φ", 0, 1], ["q", "Pintakuorma q", 0, 500], ["comp", "Tiivistyspaine", 0, 100], ["KFI", "Kuormakerroin KFI", 0.9, 1.1]]);
  if (i.water) e.push(...outOfRange(i, [["zw", "Vedenpinnan syvyys", 0, 100]]));
  if (i.bal) {
    e.push(...outOfRange(i, [["H2", "Toisen puolen maan korkeus", 0.05, 30], ["g2", "Toisen puolen tilavuuspaino γ", 5, 30], ["gsat2", "Toisen puolen kyllästetty tilavuuspaino", 10.5, 30], ["phi2", "Toisen puolen kitkakulma φ′", 10, 50], ["hw2", "Toisen puolen vedenpinnan korkeus", 0, 30]]));
    if (Math.max(i.H2, i.hw2) > i.H) e.push("Toisen puolen maa tai vesi ei voi olla korkeammalla kuin H. Vaihda tarvittaessa puolet keskenään.");
    if (i.gsat2 < i.g2) e.push("Toisen puolen kyllästetty tilavuuspaino ei voi olla pienempi kuin γ.");
  }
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

export interface Bal { z: number; e: number; u: number }
/** Toisen puolen paine syvyyden mukaan ylhäältä alas. */
function balance(i: EarthInput) {
  const zs = i.H - i.H2, zw = i.H - i.hw2, K = i.state2 === "lepo" ? K0(i.phi2) : Kah(i.phi2);
  const cuts = [...new Set([zs, ...(i.hw2 > 0 ? [zw] : []), i.H])].sort((a, b) => a - b);
  let sv = 0;
  const pts: Bal[] = cuts.map((z, k) => {
    if (k && cuts[k - 1] >= zs) sv += (z - cuts[k - 1]) * (i.hw2 > 0 && cuts[k - 1] >= zw ? i.gsat2 - GW : i.g2);
    return { z, e: K * sv, u: Math.max(0, z - zw) * GW };
  });
  const lines = (f: (p: Bal) => number): Line[] => pts.slice(1).map((p, k) => ({ z1: pts[k].z, z2: p.z, a: f(pts[k]), b: f(p) }));
  const soil = lines((p) => p.e), water = lines((p) => p.u);
  return { K, pts, soil: { E: area(soil), M: moment(soil, i.H) }, water: { E: area(water), M: moment(water, i.H) } };
}

/** Lineaarinen arvo syvyydellä z; below valitsee kerrosrajalla alemman kerroksen arvon. */
function at<T extends { z: number }>(p: T[], z: number, f: (x: T) => number, below: boolean) {
  const eps = 1e-9;
  if (z < p[0].z - eps || (z < p[0].z + eps && !below)) return z < p[0].z - eps ? 0 : f(p[0]);
  const same = p.filter((x) => Math.abs(x.z - z) < eps);
  if (same.length) return f(below ? same[same.length - 1] : same[0]);
  const k = p.findIndex((x) => x.z > z), [a, b] = [p[k - 1], p[k]];
  return f(a) + ((f(b) - f(a)) * (z - a.z)) / (b.z - a.z);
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
      // Taitepisteet mukaan myös silloin, kun koheesio tai tiivistyspaine katkaisee suoran.
      for (const y of [...new Set([...g, ...t].flatMap((l) => [l.z1, l.z2]))].sort((a, b) => a - b)) {
        const s0 = sv + ((sv2 - sv) * (y - z1)) / (z2 - z1), e0 = Math.max(lo, K * s0 - red);
        levels.push({ z: y, sv: s0, u: u(y), soil: k, K, e: e0, q: Math.max(lo, K * (s0 + i.q) - red) - e0 });
      }
      sv = sv2;
    }
    z = bot;
  }
  const part = (s: Line[]) => ({ E: area(s), M: moment(s, i.H) });
  const g = part(G), t = part(T), w = part(W), q = { E: t.E - g.E, M: t.M - g.M };
  const b = i.bal ? balance(i) : null, off = b ? { E: b.soil.E + b.water.E, M: b.soil.M + b.water.M } : { E: 0, M: 0 };
  // Tasaava paine on edullinen pysyvä kuorma: 0,9 ilman kerrointa KFI.
  const f = (gG: number, gQ: number, on = 0.9) => ({ E: i.KFI * (gG * (g.E + w.E) + gQ * q.E) - on * off.E, M: i.KFI * (gG * (g.M + w.M) + gQ * q.M) - on * off.M });
  const net: { z: number; main: number; bal: number }[] = [];
  if (b) {
    for (const z of [...new Set([...levels, ...b.pts].map((l) => Math.round(l.z * 1e6) / 1e6))].sort((x, y) => x - y)) {
      for (const below of [false, true]) {
        const n = { z, main: at(levels, z, (l) => l.e + l.q + l.u, below), bal: at(b.pts, z, (l) => l.e + l.u, below) }, last = net[net.length - 1];
        if (!last || last.z !== z || Math.abs(last.main - n.main) > 1e-6) net.push(n);
      }
    }
  }
  const design = [{ label: "6.10a", ...f(1.35, 0) }, { label: "6.10b", ...f(1.15, 1.5) }];
  const alone = [{ label: "6.10a", ...f(1.35, 0, 0) }, { label: "6.10b", ...f(1.15, 1.5, 0) }];
  const gross = { E: g.E + q.E + w.E, M: g.M + q.M + w.M };
  const warnings: string[] = [];
  if (b) {
    warnings.push("Tasaava paine pienentää kuormaa vain, jos toisen puolen maa on aina paikallaan. Tarkista seinä myös ilman sitä, jos maa voidaan kaivaa pois tai puolet täytetään eri aikaan.");
    if (net.some((n) => n.main - n.bal < -1e-6)) warnings.push("Tasaava paine on osalla korkeudesta suurempi kuin varsinainen maanpaine. Seinään kohdistuu siinä paine vastakkaiseen suuntaan.");
  }
  if (i.state === "aktiivi") warnings.push("Aktiivipaine edellyttää, että seinä pääsee siirtymään. Käytä kellarin seinälle ja muulle tuetulle seinälle lepopainetta.");
  if (!i.water) warnings.push("Vedenpainetta ei ole mukana. Varmista, että seinän tausta kuivatetaan.");
  if (i.state === "aktiivi" && i.soils.some((s) => s.c > 0)) warnings.push("Koheesio pienentää maanpainetta. Varmista, että se säilyy koko käyttöiän.");
  return { errors, warnings, values: { levels, coef, soil: g, surcharge: q, water: w, gross, bal: b && { ...b, off }, net, alone, total: { E: gross.E - off.E, M: gross.M - off.M }, design } };
}
