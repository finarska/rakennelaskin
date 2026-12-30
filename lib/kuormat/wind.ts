import { clamp, interp, outOfRange } from "./util";

/** Tuulikuorma, SFS-EN 1991-1-4 ja ympäristöministeriön asetus 7/16. Yksiköt m, m/s ja kN/m². */

export type Terrain = "0" | "I" | "II" | "III" | "IV";
export const TERRAINS: Record<Terrain, { label: string; z0: number; zmin: number }> = {
  "0": { label: "0, avomeri tai rannikko", z0: 0.003, zmin: 1 },
  I: { label: "I, järvi tai laakea alue", z0: 0.01, zmin: 1 },
  II: { label: "II, matala kasvillisuus", z0: 0.05, zmin: 2 },
  III: { label: "III, esikaupunki, metsä", z0: 0.3, zmin: 5 },
  IV: { label: "IV, kaupunkikeskusta", z0: 1, zmin: 10 },
};
const RHO = 1.25; // kg/m³ (FI)

export interface WindInput {
  terrain: Terrain;
  vb: number; // tuulennopeuden modifioimaton perusarvo vb,0
  co: number; // pinnanmuotokerroin
  x: number; // rakennuksen sivu X
  y: number; // rakennuksen sivu Y
  h: number; // korkeus maasta; tasakatolla katon reunaan ilman kaidetta
  cpiMax: number;
  cpiMin: number;
  cscd: number;
  area: number; // tarkasteltavan osan kuormitusala m²
  roof: boolean; // tasakaton vyöhykkeet mukaan
  hp: number; // kaiteen korkeus
}
export const WIND_DEFAULT: WindInput = { terrain: "II", vb: 21, co: 1, x: 20, y: 12, h: 8, cpiMax: 0.2, cpiMin: -0.3, cscd: 1, area: 10, roof: true, hp: 0 };

export function validateWind(i: WindInput) {
  const e = outOfRange(i, [
    ["vb", "Tuulennopeuden perusarvo", 10, 50], ["co", "Pinnanmuotokerroin", 1, 2], ["x", "Sivu X", 1, 500], ["y", "Sivu Y", 1, 500], ["h", "Korkeus h", 1, 200],
    ["cpiMax", "Sisäpuolinen paine, suurin", 0, 0.9], ["cpiMin", "Sisäpuolinen paine, pienin", -0.9, 0], ["cscd", "Rakennekerroin", 0.7, 2], ["area", "Kuormitusala", 0.1, 10000], ["hp", "Kaiteen korkeus", 0, 10],
  ]);
  if (!e.length && i.roof && i.h + i.hp > 200) e.push("Korkeus kaiteineen saa olla enintään 200 m.");
  return e;
}

/** Puuskanopeuspaine qp(z) kaavoista (4.3)–(4.8). Maastoluokassa 0 kr = 0,18 (FI). */
export function gust(z: number, t: Terrain, vb = 21, co = 1) {
  const { z0, zmin } = TERRAINS[t];
  const kr = t === "0" ? 0.18 : 0.19 * (z0 / 0.05) ** 0.07;
  const ln = Math.log(Math.max(z, zmin) / z0);
  const cr = kr * ln, vm = cr * co * vb, Iv = 1 / (co * ln);
  return { kr, cr, vm, Iv, qp: ((1 + 7 * Iv) * 0.5 * RHO * vm ** 2) / 1000 };
}

/** Ulkopuolinen painekerroin kuormitusalalle A, kuva 7.2. */
export const cpeA = (c10: number, c1: number, A: number) => c1 - (c1 - c10) * clamp(Math.log10(A), 0, 1);

/** Taulukko 7.1; h/d > 5 käyttää arvoa h/d = 5 (FI). [cpe,10; cpe,1] */
export function wallCpe(zone: "A" | "B" | "C" | "D" | "E", hd: number): [number, number] {
  if (zone === "A") return [-1.2, -1.4];
  if (zone === "B") return [-0.8, -1.1];
  if (zone === "C") return [-0.5, -0.5];
  if (zone === "D") return [interp(hd, [0.25, 1], [0.7, 0.8]), 1];
  const c = interp(hd, [0.25, 1, 5], [-0.3, -0.5, -0.7]);
  return [c, c];
}

/** Taulukko 7.2, tasakatto: teräväreunainen räystäs tai kaide. Alle hp/h = 0,025 kaide jätetään huomiotta. */
export function roofCpe(zone: "F" | "G" | "H", hph: number): [number, number] {
  const T = { F: [[-1.8, -2.5], [-1.6, -2.2], [-1.4, -2], [-1.2, -1.8]], G: [[-1.2, -2], [-1.1, -1.8], [-0.9, -1.6], [-0.8, -1.4]], H: [[-0.7, -1.2], [-0.7, -1.2], [-0.7, -1.2], [-0.7, -1.2]] }[zone];
  if (hph < 0.025) return T[0] as [number, number];
  const at = (k: number) => interp(hph, [0.025, 0.05, 0.1], T.slice(1).map((r) => r[k]));
  return [at(0), at(1)];
}

/** Korkeusvyöhykkeet kuvan 7.4 mukaan alhaalta ylös: [alareuna, yläreuna], ze = yläreuna. */
export function strips(h: number, b: number): [number, number][] {
  if (h <= b) return [[0, h]];
  if (h <= 2 * b) return [[0, b], [b, h]];
  const n = Math.ceil((h - 2 * b) / b - 1e-9), s = (h - 2 * b) / n;
  return [[0, b], ...Array.from({ length: n }, (_, k) => [b + k * s, b + (k + 1) * s] as [number, number]), [h - b, h]];
}

export interface WindZone { id: string; width: number; c10: number; c1: number; c: number }
export interface ZoneRow extends WindZone { ze: number; z1: number; z2: number; qp: number; press: number; suct: number }
export interface RoofRow { id: string; size: string; c: number; press: number; suct: number }
export interface WindDir {
  key: "x" | "y"; b: number; d: number; e: number; hd: number;
  zones: WindZone[]; strips: { z1: number; z2: number; qp: number }[]; rows: ZoneRow[];
  corr: number; F: number; M: number; friction: boolean; dynamic: boolean; roof: RoofRow[]; roofE: number;
}

/** key = sivu, jota vastaan tuuli puhaltaa kohtisuoraan (b = tämän sivun pituus). */
function direction(i: WindInput, key: "x" | "y"): WindDir {
  const b = i[key], d = key === "x" ? i.y : i.x, hd = i.h / d, e = Math.min(b, 2 * i.h);
  const q = (z: number) => gust(z, i.terrain, i.vb, i.co).qp;
  const mk = (id: "A" | "B" | "C" | "D" | "E", width: number): WindZone => {
    const [c10, c1] = wallCpe(id, hd);
    return { id, width, c10, c1, c: cpeA(c10, c1, i.area) };
  };
  const a = Math.min(e / 5, d), bz = Math.min(e, d) - a;
  const zones = [mk("A", a), mk("B", bz), mk("C", d - a - bz), mk("D", b), mk("E", b)].filter((z) => z.width > 1e-9);
  const st = strips(i.h, b).map(([z1, z2]) => ({ z1, z2, qp: q(z2) }));
  // Sisäpuolinen paine lasketaan korkeudella h, joka on suurin ulkopinnan ze.
  const qi = q(i.h), up = i.cpiMax * qi, un = i.cpiMin * qi;
  const net = (qp: number, c: number) => ({ press: qp * c - un, suct: qp * c - up });
  const rows = zones.flatMap((z) => st.map((s) => ({ ...z, ze: s.z2, ...s, ...net(s.qp, z.c) })));

  // Kokonaisvoima 5.3(3): seinien D ja E paineet, sisäpuolinen paine kumoutuu. 7.2.2(3): korrelaatiokerroin.
  const corr = interp(hd, [1, 5], [0.85, 1]);
  const dc = wallCpe("D", hd)[0] - wallCpe("E", hd)[0];
  let F = 0, M = 0;
  for (const s of st) { const f = i.cscd * corr * dc * s.qp * b * (s.z2 - s.z1); F += f; M += (f * (s.z1 + s.z2)) / 2; }

  const roof: RoofRow[] = [];
  const H = i.h + i.hp, re = Math.min(b, 2 * H);
  if (i.roof) {
    const qr = q(H), qir = Math.max(qi, qr), n = (v: number) => v.toLocaleString("fi-FI", { maximumFractionDigits: 2 });
    const row = (id: string, size: string, c: number) => roof.push({ id, size, c, press: qr * c - i.cpiMin * qir, suct: qr * c - i.cpiMax * qir });
    const c = (z: "F" | "G" | "H") => cpeA(...roofCpe(z, i.hp / i.h), i.area);
    const edge = Math.min(re / 10, d);
    row("F", `2 × ${n(re / 4)} × ${n(edge)}`, c("F"));
    row("G", `${n(b - re / 2)} × ${n(edge)}`, c("G"));
    if (d > re / 10) row("H", `${n(b)} × ${n(Math.min(re / 2, d) - re / 10)}`, c("H"));
    if (d > re / 2) { row("I", `${n(b)} × ${n(d - re / 2)}`, -0.2); row("I", `${n(b)} × ${n(d - re / 2)}`, 0.2); }
  }
  return {
    key, b, d, e, hd, zones, strips: st, rows, corr, F, M, roof, roofE: re,
    friction: 2 * d * i.h + b * d > 4 * 2 * b * i.h, // 5.3(4)
    dynamic: i.h >= 15 && !(i.h < 100 && i.h < 4 * d), // 6.2(1)
  };
}

export function wind(i: WindInput) {
  const errors = validateWind(i);
  if (errors.length) return { errors, warnings: [] as string[], values: null };
  const dirs = [direction(i, "x"), direction(i, "y")], g = gust(i.h, i.terrain, i.vb, i.co);
  const all = dirs.flatMap((d) => d.rows);
  const warnings: string[] = [];
  if (i.cscd === 1 && dirs.some((d) => d.dynamic)) warnings.push("Rakennuksen korkeus on vähintään 15 m ja yli nelinkertainen syvyyteen nähden tai vähintään 100 m. Laske rakennekerroin cscd tarkemmin (EN 1991-1-4, 6.3).");
  else if (i.cscd === 1 && i.h >= 15) warnings.push("Arvo cscd = 1 edellyttää kehärakennusta, jossa on jäykistäviä seiniä (EN 1991-1-4, 6.2(1)). Muuten laske rakennekerroin.");
  if (dirs.some((d) => d.friction)) warnings.push("Tuulen suuntaisten pintojen ala on yli nelinkertainen kohtisuoriin pintoihin nähden. Lisää kitkavoima kokonaisvoimaan (EN 1991-1-4, 5.3(4) ja 7.5). Laskuri ei laske sitä.");
  return {
    errors, warnings,
    values: { g, dirs, maxPress: all.reduce((a, r) => (r.press > a.press ? r : a)), maxSuct: all.reduce((a, r) => (r.suct < a.suct ? r : a)) },
  };
}
